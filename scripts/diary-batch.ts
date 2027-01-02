/**
 * diary-batch — 운세 다이어리·운세 캘린더 제작·발송 (HANDOFF_PHASE2 §3-E·F). 노트북에서 실행.
 *
 *   npm run diary-batch -- watch        # 주문 감시: 20초마다 대장을 보고 새 주문을 바로 만든다(작업 스케줄러가 늘 켜 둠)
 *                                        한 시간마다 스스로 끝나고 1분 안에 다시 켜진다(새 코드 반영·멈춤 복구).
 *   밤 실행(run)은 놓친 주문·입력 요청 재발송·90일 지난 파일 정리용으로 하루 한 번 남긴다.
 *
 *   npm run diary-batch -- run          # 실제 실행
 *   npm run diary-batch -- run --dry    # 대장만 읽고 무엇을 할지 출력(아무것도 바꾸지 않음)
 *
 * 필요한 환경변수(.env.local, 저장소에 커밋 금지):
 *   GOOGLE_SA_JSON, DIARY_SHEET_ID, (DIARY_SHEET_TAB)  — 주문 대장
 *   FIREBASE_SERVICE_ACCOUNT_JSON 또는 저장소 루트 service-account.json — PDF 저장소
 *   RESEND_API_KEY, FROM_EMAIL, APP_URL                — 안내 메일
 *   ADMIN_ACCESS_TOKEN (선택)                          — 전달 완료 주문을 사이트 DB 에서 generated 로
 *   NAVER_COMMERCE_CLIENT_ID / _SECRET (선택)          — 있으면 배치 앞뒤로 스마트스토어 수집
 *
 * 기록: ~/diary-batch/logs/YYYY-MM-DD.log (주문ID만, 개인정보 없음) + 시트 '오늘' 탭 요약.
 * 작업 폴더(os.tmpdir()/diary-batch/<주문ID>)는 업로드 뒤 지운다.
 */
import dotenv from 'dotenv';
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { isDiarySheetConfigured, orderTab, summaryTab } from '../api/_lib/diary/googleSheets.ts';
import { sendDiaryMail, sendOwnerAlert } from '../api/_lib/diary/email.ts';
import { purgeOldDiaryPdfs, uploadDiaryPdfs } from '../api/_lib/diary/storage.ts';
import { DIARY_STATUS, Ledger } from '../api/_lib/diary/ledger.ts';
import { markBatchRun } from './ai/usage.ts';
import { hasWork, runBatch, summaryRows, type BatchSummary } from './diary/batchCore.ts';
import { acquireLock } from './diary/runLock.ts';
import { generateFortune } from './diary/generate.ts';
import { SUMMARY_PREFIX } from './smartstore/syncCore.ts';
import { siteAdmin } from './smartstore/siteAdmin.ts';
import { FORTUNE_PRODUCTS, type FortuneKind } from '../src/lib/diary/products.ts';

dotenv.config();
dotenv.config({ path: '.env.local', override: false });

const HOME = join(homedir(), 'diary-batch');
const LOG_DIR = join(HOME, 'logs');
const LOCK = join(HOME, 'run.lock');

function kstDate(): string {
  return new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
}

function makeLogger() {
  mkdirSync(LOG_DIR, { recursive: true });
  const file = join(LOG_DIR, `${kstDate()}.log`);
  return (line: string) => {
    const stamped = `${new Date(Date.now() + 9 * 3_600_000).toISOString().slice(11, 19)} ${line}`;
    console.log(stamped);
    appendFileSync(file, `${stamped}\n`, 'utf8');
  };
}

async function markGenerated(code: string, kind: FortuneKind): Promise<void> {
  if (!(process.env.ADMIN_ACCESS_TOKEN || '').trim()) return;
  await siteAdmin('mark-generated', { code, product: FORTUNE_PRODUCTS[kind].dbProduct });
}

/** 스마트스토어 수집 한 회차 — 배치 앞(새 주문 받기)과 뒤(발송 처리). 네이버 키가 없으면 건너뛰고, 실패해도 배치는 계속한다. */
function syncSmartstore(log: (line: string) => void): void {
  if (!process.env.NAVER_COMMERCE_CLIENT_ID || !process.env.NAVER_COMMERCE_CLIENT_SECRET) return;
  const r = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/smartstore-sync.ts', 'run'], { stdio: 'ignore', timeout: 10 * 60_000, windowsHide: true });
  if (r.status !== 0) log('[주의] 스마트스토어 수집 실패 — ~/smartstore-sync/logs 확인');
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const WATCH_INTERVAL_MS = 20_000;
/** 이 시간이 지나면 할 일이 없을 때 끝낸다 — 스케줄러가 1분 안에 새 코드로 다시 켠다 */
const WATCH_LIFETIME_MS = 60 * 60_000;
const LOCK_WAIT_MS = 30 * 60_000;

/** 대장 한 번 처리 + 시트 '오늘' 탭 요약. 잠금을 쥔 채로 부른다. */
async function processOrders(log: (line: string) => void, siteUrl: string, opts: { maxPeople?: number; purge: boolean }): Promise<BatchSummary> {
  const summary = await runBatch({
    tab: await orderTab(),
    generate: async (job, kinds) => {
      const work = join(tmpdir(), 'diary-batch', job.orderId);
      mkdirSync(work, { recursive: true });
      try {
        return await generateFortune(job, kinds);
      } finally {
        rmSync(work, { recursive: true, force: true }); // 개인정보가 담긴 작업 폴더는 남기지 않는다
      }
    },
    upload: uploadDiaryPdfs,
    sendMail: sendDiaryMail,
    markGenerated,
    alertOwner: sendOwnerAlert,
    purgeOld: opts.purge ? () => purgeOldDiaryPdfs() : undefined,
    maxPeople: opts.maxPeople,
    siteUrl,
    log,
  });
  // 스마트스토어 서버가 붙인 요약 줄("스마트스토어 …")은 남긴다
  const sumTab = await summaryTab();
  const serverRows = (await sumTab.readAll()).filter((r) => (r[0] ?? '').startsWith(SUMMARY_PREFIX));
  await sumTab.overwrite([...summaryRows(summary), ...serverRows]);
  log(
    `[끝] 전달 ${summary.delivered} · 실패 ${summary.failed} · 엔진대기 ${summary.skippedEngineNotReady} · 정보 대기 ${summary.waitingInfo} · 예외 ${summary.exceptions}`,
  );
  return summary;
}

/** 주문 감시 — 새 주문이 보이면 한 사람씩 바로 만든다. 일시적인 오류(인터넷 끊김 등)로는 멈추지 않는다. */
async function watch(log: (line: string) => void, siteUrl: string): Promise<void> {
  const until = Date.now() + WATCH_LIFETIME_MS;
  let lastError = '';
  while (Date.now() < until) {
    writeFileSync(join(HOME, 'watch.alive'), new Date().toISOString()); // 감시가 도는지 확인용
    try {
      if (hasWork(await Ledger.load(await orderTab()))) {
        const release = acquireLock(LOCK);
        if (release) {
          try {
            await processOrders(log, siteUrl, { maxPeople: 1, purge: false });
          } finally {
            release();
          }
          lastError = '';
          continue; // 기다리는 다음 주문을 바로 본다
        }
      }
      if (lastError) log('[감시] 다시 연결됨');
      lastError = '';
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg !== lastError) log(`[감시 오류] ${msg} — 계속 다시 시도`);
      lastError = msg;
    }
    await sleep(WATCH_INTERVAL_MS);
  }
}

async function main() {
  const [cmd, ...flags] = process.argv.slice(2);
  if (cmd !== 'run' && cmd !== 'watch') {
    console.log('사용법: npm run diary-batch -- watch | run [--dry]');
    process.exit(cmd ? 1 : 0);
  }
  const log = makeLogger();
  if (!isDiarySheetConfigured()) {
    log('[중단] GOOGLE_SA_JSON / DIARY_SHEET_ID 미설정');
    process.exit(1);
  }
  const siteUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (!siteUrl) {
    log('[중단] APP_URL 미설정 — 메일 링크를 만들 수 없음');
    process.exit(1);
  }

  if (flags.includes('--dry')) {
    const ledger = await Ledger.load(await orderTab());
    const count = (s: string) => ledger.all().filter((r) => r.get('상태') === s).length;
    log(`[dry] 접수 ${count(DIARY_STATUS.received)} · 정보 대기 ${count(DIARY_STATUS.waitingInfo)} · 생성 중 ${count(DIARY_STATUS.generating)} · 예외 ${count(DIARY_STATUS.exception)} · 지금 할 일 ${hasWork(ledger) ? '있음' : '없음'}`);
    return;
  }

  mkdirSync(HOME, { recursive: true });
  markBatchRun(); // 고객 주문은 시험 비용 한도로 막지 않는다
  if (cmd === 'watch') return watch(log, siteUrl);

  // 감시가 주문을 만드는 중이면 끝날 때까지 기다린다
  const giveUp = Date.now() + LOCK_WAIT_MS;
  let release = acquireLock(LOCK);
  while (!release && Date.now() < giveUp) {
    await sleep(WATCH_INTERVAL_MS);
    release = acquireLock(LOCK);
  }
  if (!release) {
    log(`[중단] 다른 실행이 30분 넘게 끝나지 않음(${LOCK})`);
    process.exit(1);
  }
  log('[시작] diary-batch run');
  try {
    syncSmartstore(log);
    await processOrders(log, siteUrl, { purge: true });
    syncSmartstore(log);
  } catch (error) {
    log(`[오류] ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  } finally {
    release();
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
