import { createSign } from 'node:crypto';

/**
 * 운세 다이어리 주문 대장(Google Sheets) REST 클라이언트 — 의존성 없이 서비스 계정 JWT 로 인증한다.
 *
 * 환경변수(저장소에 커밋 금지):
 * - GOOGLE_SA_JSON   : 서비스 계정 키 JSON 문자열(또는 base64). 시트에 편집자로 공유돼 있어야 한다.
 * - DIARY_SHEET_ID   : 주문 대장 스프레드시트 ID.
 * - DIARY_SHEET_TAB  : (선택) 주문 탭 이름. 없으면 '오늘'이 아닌 첫 번째 탭.
 *
 * 웹(server.ts·api/payment.ts·api/code.ts)과 노트북 배치(scripts/diary-batch.ts)가 같이 쓴다.
 */

interface ServiceAccount {
  client_email: string;
  private_key: string;
}

export function isDiarySheetConfigured(): boolean {
  return Boolean(readServiceAccount() && (process.env.DIARY_SHEET_ID || '').trim());
}

function readServiceAccount(): ServiceAccount | null {
  const raw = (process.env.GOOGLE_SA_JSON || '').trim();
  if (!raw) return null;
  try {
    const json = raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
    const parsed = JSON.parse(json) as Partial<ServiceAccount>;
    if (!parsed.client_email || !parsed.private_key) return null;
    return { client_email: parsed.client_email, private_key: parsed.private_key.replace(/\\n/g, '\n') };
  } catch {
    return null;
  }
}

const b64url = (v: string | Buffer) =>
  Buffer.from(v).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

let cachedToken: { token: string; exp: number } | null = null;

async function accessToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.exp - 60 > now) return cachedToken.token;
  const sa = readServiceAccount();
  if (!sa) throw new Error('GOOGLE_SA_JSON 미설정 또는 형식 오류');
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/spreadsheets',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    }),
  );
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${claim}`);
  const assertion = `${header}.${claim}.${b64url(signer.sign(sa.private_key))}`;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Google 토큰 발급 실패 status=${res.status}`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { token: data.access_token, exp: now + data.expires_in };
  return data.access_token;
}

const API = 'https://sheets.googleapis.com/v4/spreadsheets';

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const id = (process.env.DIARY_SHEET_ID || '').trim();
  if (!id) throw new Error('DIARY_SHEET_ID 미설정');
  const res = await fetch(`${API}/${id}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
    signal: AbortSignal.timeout(15_000),
  });
  // 본문에 개인정보(행 값)가 섞일 수 있으므로 상태 코드만 오류에 남긴다.
  if (!res.ok) throw new Error(`Google Sheets 호출 실패 ${init.method || 'GET'} status=${res.status}`);
  return (await res.json()) as T;
}

const quoteTab = (tab: string) => `'${tab.replace(/'/g, "''")}'`;

async function sheetTitles(): Promise<string[]> {
  const meta = await call<{ sheets: Array<{ properties: { title: string } }> }>('?fields=sheets.properties.title');
  return meta.sheets.map((s) => s.properties.title);
}

/** 시트 한 탭에 대한 최소 연산. ledger.ts 는 이 인터페이스만 본다(테스트는 메모리 구현). */
export interface SheetTab {
  /** 1행(열 이름)을 포함한 전체 값. 각 행은 문자열 배열(빈 칸은 ''). */
  readAll(): Promise<string[][]>;
  append(row: string[]): Promise<void>;
  /** rowNumber 는 시트의 1-based 행 번호. 0-based 열 인덱스 → 값. */
  updateCells(rowNumber: number, cells: Record<number, string>): Promise<void>;
  /** 탭 전체를 주어진 값으로 덮어쓴다(요약 탭용). */
  overwrite(rows: string[][]): Promise<void>;
}

function colLetter(i: number): string {
  let s = '';
  let n = i + 1;
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export function googleSheetTab(tab: string): SheetTab {
  const range = (r: string) => encodeURIComponent(`${quoteTab(tab)}!${r}`);
  return {
    async readAll() {
      const data = await call<{ values?: string[][] }>(`/values/${range('A:Z')}?valueRenderOption=FORMATTED_VALUE`);
      return (data.values ?? []).map((row) => row.map((v) => String(v ?? '')));
    },
    async append(row) {
      await call(`/values/${range('A1')}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
        method: 'POST',
        body: JSON.stringify({ values: [row] }),
      });
    },
    async updateCells(rowNumber, cells) {
      const data = Object.entries(cells).map(([col, value]) => ({
        range: `${quoteTab(tab)}!${colLetter(Number(col))}${rowNumber}`,
        values: [[value]],
      }));
      if (!data.length) return;
      await call('/values:batchUpdate', {
        method: 'POST',
        body: JSON.stringify({ valueInputOption: 'RAW', data }),
      });
    },
    async overwrite(rows) {
      await call(`/values/${range('A:Z')}:clear`, { method: 'POST', body: '{}' });
      await call(`/values/${range('A1')}?valueInputOption=RAW`, { method: 'PUT', body: JSON.stringify({ values: rows }) });
    },
  };
}

/** 주문 탭 — DIARY_SHEET_TAB 또는 '오늘'이 아닌 첫 탭. */
export async function orderTab(): Promise<SheetTab> {
  const explicit = (process.env.DIARY_SHEET_TAB || '').trim();
  if (explicit) return googleSheetTab(explicit);
  const titles = await sheetTitles();
  const title = titles.find((t) => t !== SUMMARY_TAB && t !== COUPON_TAB);
  if (!title) throw new Error('주문 대장에 주문 탭이 없습니다');
  return googleSheetTab(title);
}

export const SUMMARY_TAB = '오늘';
export const COUPON_TAB = '무료쿠폰';

/** 무료 쿠폰 발행 대장 탭 — 없으면 맨 뒤에 만든다(배치가 첫 탭을 주문 탭으로 보므로 앞에 두지 않는다). */
export async function couponTab(): Promise<SheetTab> {
  if (!(await sheetTitles()).includes(COUPON_TAB)) {
    await call(':batchUpdate', { method: 'POST', body: JSON.stringify({ requests: [{ addSheet: { properties: { title: COUPON_TAB } } }] }) });
  }
  return googleSheetTab(COUPON_TAB);
}

/** 요약 탭 — 없으면 만들어서 돌려준다(배치 전용). */
export async function summaryTab(): Promise<SheetTab> {
  const titles = await sheetTitles();
  if (!titles.includes(SUMMARY_TAB)) {
    await call(':batchUpdate', {
      method: 'POST',
      body: JSON.stringify({ requests: [{ addSheet: { properties: { title: SUMMARY_TAB, index: 0 } } }] }),
    });
  }
  return googleSheetTab(SUMMARY_TAB);
}
