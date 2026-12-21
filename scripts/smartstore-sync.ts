/**
 * smartstore-sync — 스마트스토어 주문 수집·발주 확인·발송 처리 (HANDOFF_PHASE3). 고정 IP 서버에서 10분마다 실행.
 *
 *   npm run smartstore-sync -- probe        # 연결 점검: 토큰 + 최근 24시간 변경 주문 수 + 상세 응답의 칸 이름(값은 안 보여 줌)
 *   npm run smartstore-sync -- run --dry    # 무엇을 할지 출력만(대장·API 쓰기 없음, 조회 위치도 그대로)
 *   npm run smartstore-sync -- run          # 실제 실행 (cron 으로 10분마다)
 *
 * 필요한 환경변수(.env.local, 저장소에 커밋 금지):
 *   NAVER_COMMERCE_CLIENT_ID, NAVER_COMMERCE_CLIENT_SECRET   — 커머스API센터 내스토어 애플리케이션(이 서버 IP 등록)
 *   SS_PRODUCT_ID_DIARY, SS_PRODUCT_ID_CAL                   — 상품 번호 → 대장 상품 열
 *   GOOGLE_SA_JSON, DIARY_SHEET_ID                           — 주문 대장
 *   DATABASE_URL                                             — 사주 코드 발급(운영 Neon)
 *   APP_URL                                                  — 정보 입력 링크
 *   SS_DELIVERY_METHOD (선택, 기본 DIRECT_DELIVERY)          — 발송 처리 배송 방법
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
import { createCommerceApi } from './smartstore/commerceApi.ts';
import { mergeSummary, runSync, type IssueRequest, type SyncState } from './smartstore/syncCore.ts';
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

/** 같은 상품주문번호면 같은 코드 — orders.order_no = ss-{상품주문번호} */
async function issueCodeInDb(req: IssueRequest): Promise<string> {
  const { getDb } = await import('../db/client.ts');
  const { codes, orders } = await import('../db/schema.ts');
  const { issueCode } = await import('../db/code.ts');
  const { eq } = await import('drizzle-orm');
  const db = await getDb();
  const orderNo = `ss-${req.productOrderId}`;
  const [existing] = await db.select({ code: codes.code }).from(orders).innerJoin(codes, eq(orders.codeId, codes.id)).where(eq(orders.orderNo, orderNo));
  if (existing) return existing.code;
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
  const issued = await issueCode(db, myeongsik);
  await db.insert(orders).values({
    orderNo, paymentKey: 'smartstore', codeId: issued.id, product: FORTUNE_PRODUCTS[req.kind].dbProduct, status: 'paid', amount: req.amount,
  });
  return issued.code;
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
  if (!dry && !(process.env.DATABASE_URL || process.env.POSTGRES_URL)) { log('[중단] DATABASE_URL 미설정 — 사주 코드를 발급할 수 없음'); process.exit(1); }
  if (!process.env.SS_PRODUCT_ID_DIARY || !process.env.SS_PRODUCT_ID_CAL) log('[주의] SS_PRODUCT_ID_DIARY / SS_PRODUCT_ID_CAL 중 비어 있는 값 — 그 상품 주문은 예외로 들어감');

  mkdirSync(HOME, { recursive: true });
  // 앞 회차가 아직 돌고 있으면 건너뛴다(30분 넘은 잠금은 죽은 것으로 본다)
  if (existsSync(LOCK) && Date.now() - statSync(LOCK).mtimeMs < 30 * 60_000) { log('[건너뜀] 앞 회차 실행 중'); return; }
  writeFileSync(LOCK, String(process.pid));
  try {
    const summary = await runSync({ api: api(), tab: await orderTab(), issueCode: issueCodeInDb, siteUrl, loadState, saveState, log, dry });
    log(`[끝] 변경 ${summary.changes} · 새 주문 ${summary.recorded} · 정보 대기 ${summary.waitingInfo} · 발주 확인 ${summary.confirmed} · 발송 처리 ${summary.dispatched} · 취소 요청 ${summary.cancelRequests}`);
    if (!dry) {
      const tab = await summaryTab();
      await tab.overwrite(mergeSummary(await tab.readAll(), summary));
    }
  } catch (e) {
    log(`[실패] ${(e instanceof Error ? `${e.name}: ${e.message}` : String(e)).replace(/\s+/g, ' ').slice(0, 200)}`);
    process.exitCode = 1;
  } finally {
    rmSync(LOCK, { force: true });
  }
}

main().then(() => process.exit(process.exitCode ?? 0)).catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
