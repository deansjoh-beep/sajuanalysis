/**
 * LLM 작가 — plan(엔진 계산) → DiaryContent. HANDOFF 4단계.
 *
 * 호출: ①사주 이야기 1회 + ②월별 12회(동시 4개) → ③분기·연간판 정리 1회. 고객 이름은 보내지 않는다.
 * 호출마다: 스키마(structured outputs)로 모양 고정 → rules.ts 로 길이·금지어·해요체 검사 →
 * 걸린 칸만 다시 쓰게 해서 그 칸만 바꿔 넣는다(최대 2회). 그래도 남은 문제는 issues 로 돌려준다(배치가 실패로 센다).
 */
import type { DiaryContent, LifeContent, Pair, Triple } from '../engine/content.ts';
import type { DiaryPlan } from '../engine/plan.ts';
import { buildFacts, type YearFacts } from './facts.ts';
import { monthCall, storyCall, SYSTEM_PROMPT, yearCall, type CallSpec, type MonthOut, type StoryOut, type YearOut } from './prompt.ts';
import { BASE_TIP_RULES, checkFields, checkWholeContent, type WriterIssue } from './rules.ts';

export interface LlmRequest { label: string; system: string; user: string; schema: Record<string, unknown> }
export interface LlmUsage { model: string; inputTokens: number; outputTokens: number; cacheReadTokens: number }
export interface LlmResponse { json: unknown; usage: LlmUsage }
/** 작가 모델 호출 — 운영은 anthropic.ts, 테스트는 가짜 */
export type Llm = (req: LlmRequest) => Promise<LlmResponse>;

export const MAX_RETRIES = 2;
const CONCURRENCY = 4;

export interface WriteResult { content: DiaryContent; issues: string[]; usage: LlmUsage[]; facts: YearFacts }

const getPath = (o: unknown, p: string[]): unknown => p.reduce<unknown>((x, k) => (x && typeof x === 'object' ? (x as Record<string, unknown>)[k] : undefined), o);
function setPath(o: Record<string, unknown>, p: string[], v: unknown) {
  let x = o;
  for (const k of p.slice(0, -1)) x = x[k] as Record<string, unknown>;
  x[p[p.length - 1]] = v;
}
/** 문제 경로 → 바꿔 넣을 단위. 시기(periods)는 앞뒤가 이어져야 해서 통째로, notes 키는 '/'가 있어 그대로 둔다. */
function unitOf(path: string): string[] {
  if (path.startsWith('periods.')) return ['periods'];
  if (path.startsWith('notes.')) return ['notes', path.slice(6)];
  if (path.startsWith('best.') || path.startsWith('worst.')) return [path.slice(0, path.indexOf('.')), path.slice(path.indexOf('.') + 1)];
  return path.split('.');
}

async function runCall<T>(llm: Llm, spec: CallSpec<T>, names: string[], usage: LlmUsage[]): Promise<{ out: T; issues: WriterIssue[] }> {
  const check = (o: T) => [...checkFields(spec.fields(o), names), ...(spec.extra?.(o) ?? [])];
  let r = await llm({ label: spec.label, system: SYSTEM_PROMPT, user: spec.user, schema: spec.schema });
  usage.push(r.usage);
  const out = r.json as T;
  let issues = check(out);
  for (let i = 0; i < MAX_RETRIES && issues.length; i++) {
    const user = `${spec.user}

## 이전 초안
${JSON.stringify(out)}

## 고칠 곳
${issues.map((x) => `- ${x.path}: ${x.message}`).join('\n')}

고칠 곳만 고치고 나머지 칸은 이전 초안 그대로 두어, 같은 형식의 JSON 전체를 다시 내 주세요.`;
    r = await llm({ label: `${spec.label}#retry${i + 1}`, system: SYSTEM_PROMPT, user, schema: spec.schema });
    usage.push(r.usage);
    const units = new Map(issues.map((x) => { const u = unitOf(x.path); return [u.join('\u0000'), u]; }));
    for (const u of units.values()) {
      const v = getPath(r.json, u);
      if (v !== undefined) setPath(out as Record<string, unknown>, u, v);
    }
    issues = check(out);
  }
  return { out, issues };
}

async function pool<T>(n: number, jobs: Array<() => Promise<T>>): Promise<T[]> {
  const out: T[] = new Array(jobs.length);
  let next = 0;
  await Promise.all([...Array(Math.min(n, jobs.length))].map(async () => {
    while (next < jobs.length) { const i = next++; out[i] = await jobs[i](); }
  }));
  return out;
}

const N = (n: number) => [...Array(n).keys()].map((i) => String(i + 1));

export async function writeContent(plan: DiaryPlan, year: number, person: { name: string; hanja?: string }, llm: Llm): Promise<WriteResult> {
  const facts = buildFacts(plan, year);
  // 이름은 모델에 보내지 않으므로 본문 이름 검사는 하지 않는다 — '한결'·'보람' 같은 이름이 일반 낱말과 겹쳐 헛걸림만 난다
  const names: string[] = [];
  const usage: LlmUsage[] = [];
  const issues: string[] = [];
  const note = (label: string, xs: WriterIssue[]) => issues.push(...xs.map((x) => `글 ${label} ${x.path}: ${x.message}`));

  type Res = { out: unknown; issues: WriterIssue[] };
  const all = await pool<Res>(CONCURRENCY, [
    () => runCall<StoryOut>(llm, storyCall(facts), names, usage),
    ...facts.months.map((m) => () => runCall<MonthOut>(llm, monthCall(facts, m), names, usage)),
  ]);
  const story = all[0] as { out: StoryOut; issues: WriterIssue[] };
  const monthsOut = all.slice(1) as Array<{ out: MonthOut; issues: WriterIssue[] }>;
  note('사주 이야기', story.issues);
  monthsOut.forEach((r, i) => note(`${i + 1}월`, r.issues));
  const M = (m: number) => monthsOut[m - 1].out;

  const yr = await runCall<YearOut>(llm, yearCall(facts, Object.fromEntries(facts.months.map((m) => [m.month, M(m.month)])), story.out.story_year), names, usage);
  note('연간', yr.issues);
  const Y = yr.out, S = story.out;

  const months: DiaryContent['months'] = {};
  const life: DiaryContent['life'] = {};
  const notes: DiaryContent['notes'] = {};
  for (const f of facts.months) {
    const o = M(f.month);
    months[f.month] = { gz: f.gz, theme: o.theme, stars: f.stars, text: o.text, flow: o.flow, info: f.info, adv: o.adv, kw: o.kw };
    const area = (k: 'work' | 'money' | 'people' | 'health', l: string): Triple => [l, o.life[k].main, o.life[k].sub];
    life[f.month] = {
      theme: o.life.theme, why: o.life.why,
      areas: [area('work', '일·사업'), area('money', '돈·투자'), area('people', '사람·가족'), area('health', '건강·몸')],
      lucky: [['색', o.life.lucky.color], ['방향', o.life.lucky.direction], ['음식', o.life.lucky.food], ['습관', o.life.lucky.habit]],
      check: N(4).map((k) => o.life.check[k]),
    } satisfies LifeContent;
    for (const d of f.note_days) notes[d.key] = o.notes[d.key];
  }

  const TAGP: Record<string, string> = {}, TAGN: Record<string, string> = {};
  for (const t of facts.tags) (t.effect === '반가움' ? TAGP : TAGN)[t.name] = S.tags[t.id];

  const content: DiaryContent = {
    year,
    person: { name: person.name, ...(person.hanja ? { hanja: person.hanja } : {}), display_ilju: facts.person.ilju },
    story: { who: S.story_who, year: S.story_year },
    year_summary: {
      oneliner: `${year}년 한마디 — ${S.year_oneliner}`,
      boost: [['색', S.boost.color], ['방향', S.boost.direction], ['습관', S.boost.habit], ['사람', S.boost.people]],
    },
    quarters: Object.fromEntries(N(4).map((q) => [q, { oneliner: `${q}분기 한마디 — ${Y.quarters[q].oneliner}`, body: Y.quarters[q].body }])),
    months, life, notes,
    tip_rules: { ...BASE_TIP_RULES, TAGP, TAGN },
    annual: {
      good: N(4).map((k) => Y.good[k]), bad: N(4).map((k) => Y.bad[k]), flow_summary: Y.flow_summary,
      periods: N(5).map((k): Pair => [Y.periods[k].label, Y.periods[k].text]),
      areas: [['일·사업', Y.areas.work], ['돈·재물', Y.areas.money], ['사람·관계', Y.areas.people], ['건강·몸', Y.areas.health]],
      best: facts.best.map((d): Pair => [d.date, Y.best[d.date]]),
      worst: facts.worst.map((d): Pair => [d.date, Y.worst[d.date]]),
      purpose_note: Y.purpose_note, boost_intro: Y.boost_intro,
      boost_extra: [['음식', Y.boost_extra.food], ['장소', Y.boost_extra.place], ['피하면 좋은 것', Y.boost_extra.avoid]],
      animal_days: Y.animal_days,
      quarter_themes: N(4).map((k) => Y.quarter_themes[k]),
    },
    daeun: {
      current_text: S.daeun.current_text, next_text: S.daeun.next_text, next_short: S.daeun.next_short,
      changes: N(2).map((k) => S.daeun.changes[k]), prepare: N(4).map((k) => S.daeun.prepare[k]), closing: S.daeun.closing,
    },
  };
  note('전체', checkWholeContent(content));
  // 엔진 목록과 notes 키가 정확히 같아야 한다(spec)
  const want = facts.months.flatMap((m) => m.note_days.map((d) => d.key)).sort();
  const got = Object.keys(notes).filter((k) => notes[k]).sort();
  if (want.join() !== got.join()) issues.push(`글 notes 키가 엔진 목록과 달라요(${got.length}/${want.length})`);
  return { content, issues, usage, facts };
}
