/**
 * diary-batch — 운세 다이어리·운세 캘린더 밤 배치 (HANDOFF_PHASE2 §3-E·F). 노트북에서 매일 21:00 자동 실행.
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
import { appendFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { isDiarySheetConfigured, orderTab, summaryTab } from '../api/_lib/diary/googleSheets.ts';
import { sendDiaryMail } from '../api/_lib/diary/email.ts';
import { purgeOldDiaryPdfs, uploadDiaryPdfs } from '../api/_lib/diary/storage.ts';
import { DIARY_STATUS, Ledger } from '../api/_lib/diary/ledger.ts';
import { markBatchRun } from './ai/usage.ts';
import { runBatch, summaryRows } from './diary/batchCore.ts';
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

async function main() {
  const [cmd, ...flags] = process.argv.slice(2);
  if (cmd !== 'run') {
    console.log('사용법: npm run diary-batch -- run [--dry]');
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
    log(`[dry] 접수 ${count(DIARY_STATUS.received)} · 정보 대기 ${count(DIARY_STATUS.waitingInfo)} · 생성 중 ${count(DIARY_STATUS.generating)} · 예외 ${count(DIARY_STATUS.exception)}`);
    return;
  }

  // 같은 노트북에서 두 번 겹쳐 돌지 않게(launchd 재시도·수동 실행 겹침)
  mkdirSync(HOME, { recursive: true });
  if (existsSync(LOCK)) {
    log(`[중단] 실행 중 표식(${LOCK})이 있음 — 이전 실행이 비정상 종료됐다면 파일을 지우고 다시 실행`);
    process.exit(1);
  }
  writeFileSync(LOCK, String(process.pid));
  markBatchRun(); // 고객 주문은 시험 비용 한도로 막지 않는다
  log('[시작] diary-batch run');
  try {
    syncSmartstore(log);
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
      purgeOld: () => purgeOldDiaryPdfs(),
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
    syncSmartstore(log);
  } catch (error) {
    log(`[오류] ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  } finally {
    rmSync(LOCK, { force: true });
  }
}

void main();
