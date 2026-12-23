/**
 * smartstore-sync — 스마트스토어 주문 수집·발주 확인·발송 처리 (HANDOFF_PHASE3). 노트북에서 10분마다 + 밤 배치 앞뒤로 실행.
 *   설정은 한 번: powershell -ExecutionPolicy Bypass -File scripts\smartstore\setup-windows.ps1
 *
 *   npm run smartstore-sync -- probe        # 연결 점검: 토큰 + 최근 24시간 변경 주문 수 + 상세 응답의 칸 이름(값은 안 보여 줌)
 *   npm run smartstore-sync -- run --dry    # 무엇을 할지 출력만(대장·API 쓰기 없음, 조회 위치도 그대로)
 *   npm run smartstore-sync -- run          # 실제 실행 (cron 으로 10분마다)
 *
 * 필요한 환경변수(.env.local, 저장소에 커밋 금지):
 *   NAVER_COMMERCE_CLIENT_ID, NAVER_COMMERCE_CLIENT_SECRET   — 커머스API센터 내스토어 애플리케이션(이 컴퓨터의 인터넷 IP 등록)
 *   SS_PRODUCT_ID_DIARY, SS_PRODUCT_ID_CAL                   — 상품 번호 → 대장 상품 열
 *   GOOGLE_SA_JSON, DIARY_SHEET_ID                           — 주문 대장
 *   APP_URL, ADMIN_ACCESS_TOKEN                              — 사이트 관리자 API 로 사주 코드 발급, 정보 입력 링크
 *   SS_DELIVERY_METHOD (선택)                                — 발송 처리 배송 방법을 강제(기본은 주문에 적힌 방법)
 *   SS_STATE_FILE (선택, 기본 ~/smartstore-sync/state.json)  — 마지막 조회 시각
 * 문자 안내(정보 대기)는 문자 서비스가 정해지면 deps.sms 에 붙인다 — 지금은 대장 메모에 "문자 미발송"만 남긴다.
 * 기록: ~/smartstore-sync/logs/YYYY-MM-DD.log (주문ID·상품주문번호만, 개인정보 없음) + 시트 '오늘' 탭 요약 줄.
 */
import dotenv from 'dotenv';
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { isDiarySheetConfigured, orderTab, summaryTab } from '../api/_lib/diary/googleSheets.ts';
import { FORTUNE_PRODUCTS } from '../src/lib/diary/products.ts';
import { buildMyeongsikFromBirth } from '../src/lib/buildMyeongsik.ts';
import { CommerceApiError, QUOTA_LIMIT, createCommerceApi } from './smartstore/commerceApi.ts';
import { siteAdmin } from './smartstore/siteAdmin.ts';
import { SUMMARY_PREFIX, mergeSummary, runSync, type IssueRequest, type SyncState } from './smartstore/syncCore.ts';
import { splitOptionText } from './smartstore/options.ts';

dotenv.config();
dotenv.config({ path: '.env.local', override: false });

const HOME = join(homedir(), 'smartstore-sync');
const LOG_DIR = join(HOME, 'logs');
const LOCK = join(HOME, 'run.lock');
const STATE_FILE = process.env.SS_STATE_FILE || join(HOME, 'state.json');

const kstNow = () => new Date(Date.now() + 9 * 3_600_000).toISOString();

function makeLogger() {
  mkdirSync(LOG_DIR, { recursive: true });
  const file = join(LOG_DIR, `${kstNow().slice(0, 10)}.log`);
  return (line: string) => {
    const stamped = `${kstNow().slice(11, 19)} ${line}`;
    console.log(stamped);
    appendFileSync(file, `${stamped}\n`, 'utf8');
  };
}

function api() {
  const clientId = (process.env.NAVER_COMMERCE_CLIENT_ID || '').trim();
  const clientSecret = (process.env.NAVER_COMMERCE_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) throw new Error('NAVER_COMMERCE_CLIENT_ID / NAVER_COMMERCE_CLIENT_SECRET 미설정');
  return createCommerceApi({ clientId, clientSecret });
}

/** 사주 코드 발급은 사이트 관리자 API 로 — 같은 상품주문번호면 같은 코드(orders.order_no = ss-{상품주문번호}) */
async function issueCodeViaSite(req: IssueRequest): Promise<string> {
  const i = req.info;
  const myeongsik = i
    ? buildMyeongsikFromBirth({
        dateStr: i.birthDate,
        timeStr: i.birthTime === '모름' ? '12:00' : i.birthTime,
        isLunar: i.calendar !== '양력',
        isLeap: i.calendar === '음력(윤달)',
        gender: i.gender === '남' ? 'M' : 'F',
        unknownTime: i.birthTime === '모름',
      })
    : null;
  const out = await siteAdmin('ss-issue', { productOrderId: req.productOrderId, product: FORTUNE_PRODUCTS[req.kind].dbProduct, amount: req.amount, myeongsik });
  if (typeof out.code !== 'string' || !out.code) throw new Error('사이트 ss-issue 응답에 코드가 없음');
  return out.code;
}

/** 실패 이유 한 줄. 네이버가 거절했으면 지금 인터넷 주소(IP)를 붙인다 — 집 IP 가 바뀌면 커머스API센터에 다시 등록해야 한다. */
async function explain(e: unknown): Promise<string> {
  const base = (e instanceof Error ? `${e.name}: ${e.message}` : String(e)).replace(/\s+/g, ' ').slice(0, 200);
  if (e instanceof CommerceApiError && e.code === QUOTA_LIMIT) return `네이버 시간당 호출 제한 — 다음 회차에 다시 시도해요 (${e.code})`;
  if (!(e instanceof CommerceApiError) || !(e.status === 401 || e.status === 403 || /IP/.test(`${e.code} ${e.message}`))) return base;
  const ip = await fetch('https://api.ipify.org', { signal: AbortSignal.timeout(5000) }).then((r) => r.text()).catch(() => '확인 실패');
  return `${base} (${e.code}) — 지금 IP ${ip} 가 커머스API센터 허용 IP 와 같은지 확인`;
}

async function loadState(): Promise<SyncState> {
  if (!existsSync(STATE_FILE)) return {};
  return JSON.parse(readFileSync(STATE_FILE, 'utf8')) as SyncState;
}
async function saveState(s: SyncState): Promise<void> {
  mkdirSync(dirname(STATE_FILE), { recursive: true });
  const tmp = `${STATE_FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(s), 'utf8');
  writeFileSync(STATE_FILE, readFileSync(tmp)); // 윈도우에서도 안전하게 덮어쓰기
  rmSync(tmp, { force: true });
}

/** 응답 모양만 본다 — 칸 이름과 옵션 라벨만 출력하고 값(고객 정보)은 출력하지 않는다 */
async function probe() {
  const a = api();
  const end = new Date();
  const changes = await a.lastChanged(new Date(end.getTime() - 24 * 3_600_000), end);
  console.log('토큰 발급: 성공');
  const byType: Record<string, number> = {};
  for (const c of changes) byType[c.lastChangedType] = (byType[c.lastChangedType] ?? 0) + 1;
  console.log('최근 24시간 변경 주문:', changes.length, JSON.stringify(byType));
  const first = changes[0];
  if (!first) return console.log('상세 응답 확인할 주문 없음 — 주문이 들어온 뒤 다시 실행해 보세요');
  const [d] = await a.details([first.productOrderId]);
  if (!d) return console.log('상세 응답이 비었어요 — 응답 경로(ORDER_PATHS.query)를 확인하세요');
  const keys = (o: unknown) => (o && typeof o === 'object' ? Object.keys(o as object).join(', ') : String(o));
  const raw = d.raw as Record<string, unknown>;
  console.log('상세 응답 최상위 칸:', keys(raw));
  if (raw.order) console.log('order 칸:', keys(raw.order));
  if (raw.productOrder) console.log('productOrder 칸:', keys(raw.productOrder));
  console.log('상품 번호 칸 있음:', Boolean(d.productId), '/ 상태:', d.productOrderStatus || '(없음)');
  console.log('옵션 라벨:', splitOptionText(d.productOption).map(([l]) => l).join(' | ') || '(옵션 글 없음 — 옵션 칸 위치 확인 필요)');
}

async function main() {
  const [cmd, ...flags] = process.argv.slice(2);
  if (cmd === 'probe') return probe();
  if (cmd !== 'run') {
    console.log('사용법: npm run smartstore-sync -- probe | run [--dry]');
    process.exit(cmd ? 1 : 0);
  }
  const log = makeLogger();
  const dry = flags.includes('--dry');
  if (!isDiarySheetConfigured()) { log('[중단] GOOGLE_SA_JSON / DIARY_SHEET_ID 미설정'); process.exit(1); }
  const siteUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (!siteUrl) { log('[중단] APP_URL 미설정'); process.exit(1); }
  if (!dry && !(process.env.ADMIN_ACCESS_TOKEN || '').trim()) { log('[중단] ADMIN_ACCESS_TOKEN 미설정 — 사주 코드를 발급할 수 없음'); process.exit(1); }
  if (!process.env.SS_PRODUCT_ID_DIARY || !process.env.SS_PRODUCT_ID_CAL) log('[주의] SS_PRODUCT_ID_DIARY / SS_PRODUCT_ID_CAL 중 비어 있는 값 — 그 상품 주문은 예외로 들어감');

  mkdirSync(HOME, { recursive: true });
  // 앞 회차가 아직 돌고 있으면 건너뛴다(30분 넘은 잠금은 죽은 것으로 본다)
  if (existsSync(LOCK) && Date.now() - statSync(LOCK).mtimeMs < 30 * 60_000) { log('[건너뜀] 앞 회차 실행 중'); return; }
  writeFileSync(LOCK, String(process.pid));
  try {
    const summary = await runSync({ api: api(), tab: await orderTab(), issueCode: issueCodeViaSite, siteUrl, loadState, saveState, log, dry });
    log(`[끝] 변경 ${summary.changes} · 새 주문 ${summary.recorded} · 정보 대기 ${summary.waitingInfo} · 발주 확인 ${summary.confirmed} · 발송 처리 ${summary.dispatched} · 취소 요청 ${summary.cancelRequests}`);
    if (!dry) {
      const tab = await summaryTab();
      await tab.overwrite(mergeSummary(await tab.readAll(), summary));
    }
  } catch (e) {
    const reason = await explain(e);
    log(`[실패] ${reason}`);
    // 시트 '오늘' 탭에도 남긴다 — 다음 성공 회차가 지운다
    if (!dry) {
      const label = `${SUMMARY_PREFIX}오류`;
      await summaryTab()
        .then(async (tab) => tab.overwrite([...(await tab.readAll()).filter((r) => r[0] !== label), [label, `${kstNow().slice(0, 16).replace('T', ' ')} ${reason}`]]))
        .catch(() => log('[주의] 요약 탭에 오류를 적지 못함'));
    }
    process.exitCode = 1;
  } finally {
    rmSync(LOCK, { force: true });
  }
}

// process.exit() 를 부르지 않는다 — 윈도우에서 fetch 연결이 닫히는 중에 끝내면 Node 가 비정상 종료(UV_HANDLE_CLOSING)한다.
main().catch(async (e) => {
  console.error(await explain(e));
  process.exitCode = 1;
});
