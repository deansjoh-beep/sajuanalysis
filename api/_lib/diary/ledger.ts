import type { SheetTab } from './googleSheets.js';

/**
 * 운세 다이어리 주문 대장 — 열 이름·상태값·행 규칙의 단일 소스(HANDOFF_PHASE2 §2).
 *
 * - 열은 이름으로 찾는다(열 순서를 코드가 가정하지 않는다). 없는 열이 있으면 즉시 오류.
 * - 행은 지우지 않는다. 취소·환불도 상태와 메모로 남긴다.
 * - 이 대장은 이름·생년월일·연락처·이메일을 담는다(OWNER 결정, 2026-12-21). Postgres(codes/orders)에는
 *   여전히 개인정보를 넣지 않는다 — 다이어리의 개인정보는 이 시트에만 있다.
 */

export const LEDGER_COLUMNS = [
  '주문ID', '채널', '채널주문번호', '결제일시', '상품', '금액', '이름', '성별', '생년월일', '양력음력',
  '태어난시각', '연락처', '이메일', '배송주소', '사주코드', '상태', '상태변경일시', 'PDF링크',
  '업체주문번호', '송장번호', '실패횟수', '메모',
] as const;
export type LedgerColumn = (typeof LEDGER_COLUMNS)[number];

export const DIARY_STATUS = {
  received: '접수',
  waitingInfo: '정보 대기',
  generating: '생성 중',
  delivered: '전달 완료',
  // 실물(5단계) 이후 상태 — 지금은 쓰지 않지만 값은 고정
  orderReady: '발주 준비',
  awaitingApproval: '승인 대기',
  ordered: '발주 완료',
  shipping: '배송 중',
  done: '완료',
  exception: '예외',
} as const;
export type DiaryStatus = (typeof DIARY_STATUS)[keyof typeof DIARY_STATUS];

/** 상품 열 값 — PDF(신년운세+다이어리+캘린더 종합 묶음)·DRY(다이어리 단품)·CAL(운세 캘린더), 실물은 5단계에서 추가. */
export type LedgerProduct = 'PDF' | 'DRY' | 'CAL' | '실물';

export interface LedgerRow {
  /** 시트의 1-based 행 번호(1행은 열 이름) */
  rowNumber: number;
  get(col: LedgerColumn): string;
}

/** 주문 폼에서 받는 고객 정보 — 시트에만 기록된다. */
export interface DiaryOrderInfo {
  name: string;
  /** '남' | '여' */
  gender: string;
  /** YYYY-MM-DD */
  birthDate: string;
  /** '양력' | '음력' | '음력(윤달)' */
  calendar: string;
  /** HH:MM 또는 '모름' */
  birthTime: string;
  phone: string;
  email: string;
}

const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;

/**
 * 요청 본문 → 정규화된 고객 정보 + 빠진 항목. 형식이 틀린 값은 빈 값으로 보고 '빠짐'에 넣는다
 * (결제는 이미 끝난 뒤라 거부하지 않고 '정보 대기'로 돌린다).
 */
export function normalizeDiaryInfo(raw: unknown): { info: DiaryOrderInfo; missing: string[] } {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const s = (k: string, max = 100) => (typeof o[k] === 'string' ? (o[k] as string).trim().slice(0, max) : '');
  const name = s('name', 40);
  const gender = ['남', '여'].includes(s('gender')) ? s('gender') : '';
  const birthDate = /^\d{4}-\d{2}-\d{2}$/.test(s('birthDate')) ? s('birthDate') : '';
  const calendar = ['양력', '음력', '음력(윤달)'].includes(s('calendar')) ? s('calendar') : '';
  const bt = s('birthTime');
  const birthTime = bt === '모름' || /^([01]\d|2[0-3]):[0-5]\d$/.test(bt) ? bt : '';
  const phoneDigits = s('phone').replace(/[^\d]/g, '');
  const phone = /^01\d{8,9}$/.test(phoneDigits) ? phoneDigits.replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2-$3') : '';
  const emailRaw = s('email', 254);
  const email = EMAIL_RE.test(emailRaw) ? emailRaw : '';
  const info = { name, gender, birthDate, calendar, birthTime, phone, email };
  const labels: Record<keyof DiaryOrderInfo, string> = {
    name: '이름', gender: '성별', birthDate: '생년월일', calendar: '양력음력', birthTime: '태어난시각', phone: '연락처', email: '이메일',
  };
  const missing = (Object.keys(labels) as Array<keyof DiaryOrderInfo>).filter((k) => !info[k]).map((k) => labels[k]);
  return { info, missing };
}

/** 다이어리 생성에 꼭 필요한 정보(연락처는 없어도 만들 수 있다). */
const REQUIRED_FOR_BUILD = ['이름', '성별', '생년월일', '양력음력', '태어난시각'];

export function kstNowIso(now = new Date()): string {
  const t = new Date(now.getTime() + 9 * 3_600_000).toISOString().slice(0, 19);
  return `${t}+09:00`;
}

export class Ledger {
  private constructor(
    private readonly tab: SheetTab,
    private readonly header: string[],
    private readonly rows: string[][],
  ) {}

  static async load(tab: SheetTab): Promise<Ledger> {
    const all = await tab.readAll();
    const header = all[0] ?? [];
    const missing = LEDGER_COLUMNS.filter((c) => !header.includes(c));
    if (missing.length) throw new Error(`주문 대장 열 없음: ${missing.join(', ')}`);
    return new Ledger(tab, header, all.slice(1));
  }

  private idx(col: LedgerColumn): number {
    return this.header.indexOf(col);
  }

  all(): LedgerRow[] {
    return this.rows.map((r, i) => ({ rowNumber: i + 2, get: (c: LedgerColumn) => r[this.idx(c)] ?? '' }));
  }

  find(pred: (r: LedgerRow) => boolean): LedgerRow | undefined {
    return this.all().find(pred);
  }

  /** 다음 주문ID — 같은 날짜의 UI- 행 개수 + 1 (UI-YYYYMMDD-####). */
  nextOrderId(prefix: 'UI' | 'SS', kstDate: string): string {
    const day = kstDate.replace(/-/g, '');
    const head = `${prefix}-${day}-`;
    const n = this.all().filter((r) => r.get('주문ID').startsWith(head)).length + 1;
    return `${head}${String(n).padStart(4, '0')}`;
  }

  async append(values: Partial<Record<LedgerColumn, string>>): Promise<number> {
    const row = this.header.map((h) => values[h as LedgerColumn] ?? '');
    await this.tab.append(row);
    this.rows.push(row);
    return this.rows.length + 1;
  }

  async update(row: LedgerRow, values: Partial<Record<LedgerColumn, string>>): Promise<void> {
    const cells: Record<number, string> = {};
    const target = this.rows[row.rowNumber - 2];
    for (const [k, v] of Object.entries(values)) {
      const i = this.idx(k as LedgerColumn);
      cells[i] = v ?? '';
      if (target) target[i] = v ?? '';
    }
    await this.tab.updateCells(row.rowNumber, cells);
  }

  async setStatus(row: LedgerRow, status: DiaryStatus, extra: Partial<Record<LedgerColumn, string>> = {}, now = new Date()) {
    await this.update(row, { ...extra, 상태: status, 상태변경일시: kstNowIso(now) });
  }
}

/** 신년운세 주문에 딸려 나가는 운세 캘린더 행의 메모 — 금액은 0(결제액은 신년운세 주문에 있다) */
export const INCLUDED_WITH_YEARLY = '2027 신년운세 구매에 포함';

export interface RecordUiOrderInput {
  channelOrderNo: string;
  amount: number;
  product: LedgerProduct;
  code: string;
  info: DiaryOrderInfo;
  missing: string[];
  /** 메모 앞에 남길 글 */
  memo?: string;
  paidAt?: Date;
}

export interface RecordUiOrderResult {
  orderId: string;
  status: DiaryStatus;
  /** false 면 같은 결제가 이미 기록돼 있었다(중복 요청) */
  created: boolean;
}

/**
 * 유아이 채널 결제 1건을 대장에 기록. 같은 채널주문번호가 이미 있으면 새 행을 만들지 않는다.
 * 필수 정보(생성에 필요한 항목)가 다 있으면 '접수', 아니면 '정보 대기'.
 */
export async function recordUiOrder(tab: SheetTab, input: RecordUiOrderInput): Promise<RecordUiOrderResult> {
  const ledger = await Ledger.load(tab);
  const existing = ledger.find((r) => r.get('채널') === '유아이' && r.get('채널주문번호') === input.channelOrderNo);
  if (existing) {
    return { orderId: existing.get('주문ID'), status: existing.get('상태') as DiaryStatus, created: false };
  }
  const paidAt = input.paidAt ?? new Date();
  const kst = kstNowIso(paidAt);
  const orderId = ledger.nextOrderId('UI', kst.slice(0, 10));
  const lacksBuildInfo = input.missing.some((m) => REQUIRED_FOR_BUILD.includes(m));
  const status: DiaryStatus = lacksBuildInfo ? DIARY_STATUS.waitingInfo : DIARY_STATUS.received;
  const { info } = input;
  await ledger.append({
    주문ID: orderId,
    채널: '유아이',
    채널주문번호: input.channelOrderNo,
    결제일시: kst,
    상품: input.product,
    금액: String(input.amount),
    이름: info.name,
    성별: info.gender,
    생년월일: info.birthDate,
    양력음력: info.calendar,
    태어난시각: info.birthTime,
    연락처: info.phone,
    이메일: info.email,
    사주코드: input.code,
    상태: status,
    상태변경일시: kst,
    실패횟수: '0',
    메모: [input.memo, input.missing.length ? `빠진 정보: ${input.missing.join(', ')}` : ''].filter(Boolean).join(' / '),
  });
  return { orderId, status, created: true };
}

/** 사주 코드로 가장 최근 다이어리 주문 행. */
export function latestByCode(ledger: Ledger, code: string): LedgerRow | undefined {
  const rows = ledger.all().filter((r) => r.get('사주코드') === code);
  return rows[rows.length - 1];
}

/** 고객에게 보여 줄 진행 단계(개인정보 없음). */
export type DiaryPublicStage = 'waitingInfo' | 'received' | 'generating' | 'ready' | 'problem';

export function publicStage(status: string): DiaryPublicStage {
  switch (status) {
    case DIARY_STATUS.waitingInfo:
      return 'waitingInfo';
    case DIARY_STATUS.received:
      return 'received';
    case DIARY_STATUS.generating:
      return 'generating';
    case DIARY_STATUS.delivered:
    case DIARY_STATUS.done:
      return 'ready';
    default:
      return 'problem';
  }
}
