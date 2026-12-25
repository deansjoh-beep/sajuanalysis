/**
 * 신년운세 PDF 시험 생성 — 가짜 명식 1개. 실제 API 를 부르므로 돈이 든다(호출 1~2번).
 *   npx tsx scripts/diary/yearlyTrial.ts --out <저장소 밖 폴더> [--env <.env.local 경로>]
 */
import dotenv from 'dotenv';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { countPdfPages } from './batchCore.ts';
import { anthropicReportLlm, renderYearlyReport } from './yearlyReport.ts';

const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const out = arg('--out');
if (!out) throw new Error('--out <폴더> 를 주세요(저장소 밖)');
dotenv.config({ path: arg('--env') ?? '.env.local' });

const t0 = Date.now();
let calls = 0;
const llm = anthropicReportLlm();
const r = await renderYearlyReport(
  { dateStr: '1988-03-14', timeStr: '07:30', isLunar: false, gender: 'F', unknownTime: false },
  'TE-STTEST',
  (s, u) => { calls++; return llm(s, u); },
);
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'yearly.pdf'), r.pdf);
console.log(`호출 ${calls}번, ${countPdfPages(r.pdf)}쪽, ${Math.round((Date.now() - t0) / 1000)}초`);
console.log(r.issues.length ? r.issues.join('\n') : '검사 통과');
