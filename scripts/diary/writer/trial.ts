/**
 * 작가 시험 생성 — 가짜 명식으로 글 → 5권 PDF 까지 끝까지 돌리고, 검사 결과·토큰·비용을 보여 준다.
 * 실제 API 를 부르므로 돈이 든다(명식 1개 ≈ 호출 14~20번).
 *
 *   npx tsx scripts/diary/writer/trial.ts --out <폴더> [--count 1] [--from 0] [--model claude-opus-5-5] [--no-pdf]
 *
 * 결과(content.json·PDF)는 --out 폴더에만 쓴다. 저장소 안 폴더를 주지 말 것.
 */
import dotenv from 'dotenv';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderDiaryBooks } from '../engine/index.ts';
import { planDiary, type BirthInput } from '../engine/plan.ts';
import { anthropicWriter } from './anthropic.ts';
import { writeContent } from './index.ts';

dotenv.config();
dotenv.config({ path: '.env.local', override: false });

/** 가짜 명식 3개 — 실제 인물 아님. 시각 모름·음력·그해 큰 운 교체 없음 갈래를 섞었다. */
const CHARTS: Array<{ id: string; birth: BirthInput }> = [
  { id: 'trial-a', birth: { birthDate: '1988-03-14', calendar: '양력', birthTime: '07:30', gender: '여' } },
  { id: 'trial-b', birth: { birthDate: '1975-11-02', calendar: '음력', birthTime: '모름', gender: '남' } },
  { id: 'trial-c', birth: { birthDate: '1996-07-21', calendar: '양력', birthTime: '22:10', gender: '남' } },
];
/** $/1M 토큰 — claude-api 스킬 표(2026-11) */
const PRICE: Record<string, { input: number; output: number; cacheRead: number }> = {
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1 },
  'claude-sonnet-5': { input: 2, output: 10, cacheRead: 0.2 },
};
const KRW_PER_USD = 1400;

const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const out = arg('--out');
if (!out) throw new Error('--out <폴더> 를 주세요(저장소 밖)');
const count = Number(arg('--count') ?? 1);
const from = Number(arg('--from') ?? 0);
const model = arg('--model');
const llm = anthropicWriter(model ? { model } : {});

for (const c of CHARTS.slice(from, from + count)) {
  const t0 = Date.now();
  const plan = planDiary(c.birth, 2027);
  const w = await writeContent(plan, 2027, { name: '시험' }, llm);
  const dir = join(out, c.id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'content.json'), JSON.stringify(w.content, null, 1));
  let issues = w.issues;
  if (!process.argv.includes('--no-pdf')) {
    const r = await renderDiaryBooks({ year: 2027, content: w.content, days: plan.days, natal: plan.natal, birth: plan.birth, daeunChange: plan.daeunChange, daeun: plan.daeun });
    for (const [e, pdf] of Object.entries(r.files)) writeFileSync(join(dir, `${e}.pdf`), pdf!);
    issues = [...issues, ...r.issues];
  }
  let usd = 0;
  for (const u of w.usage) {
    const p = PRICE[u.model] ?? PRICE['claude-opus-5-5'];
    usd += ((u.inputTokens - u.cacheReadTokens) * p.input + u.cacheReadTokens * p.cacheRead + u.outputTokens * p.output) / 1e6;
  }
  const models = [...new Set(w.usage.map((u) => u.model))].join(',');
  console.log(`${c.id}: 호출 ${w.usage.length}번(${models}), 입력 ${w.usage.reduce((s, u) => s + u.inputTokens, 0)} / 출력 ${w.usage.reduce((s, u) => s + u.outputTokens, 0)} 토큰, `
    + `≈ $${usd.toFixed(2)} (₩${Math.round(usd * KRW_PER_USD).toLocaleString()}), ${Math.round((Date.now() - t0) / 1000)}초`);
  console.log(issues.length ? `  남은 문제 ${issues.length}건:\n  - ${issues.join('\n  - ')}` : '  검사 통과');
}
