/**
 * 엔진 결과(plan) → 작가에게 줄 사실 목록. 날짜·등급·간지·별점은 모두 여기서 정하고, 작가는 문장만 쓴다.
 * 전문용어가 새지 않도록 관계 태그는 T1·T2… 와 쉬운 뜻으로만 넘기고, 오행은 불·흙·쇠·물·나무로 바꾼다.
 * 고객 이름은 넘기지 않는다.
 */
import { analyzeByRulesFromGanzhi } from '../../../src/lib/analysis/rules/index.ts';
import type { DayResult, Element } from '../../../src/lib/diary/sajucal.ts';
import { hg, termMap } from '../engine/common.ts';
import type { DiaryPlan } from '../engine/plan.ts';
import { diaryTemperature } from '../engine/profile.ts';
import { BASE_TIP_RULES } from './rules.ts';

const EL_PLAIN: Record<Element, string> = { 木: '나무', 火: '불', 土: '흙', 金: '쇠', 水: '물' };
const STEM_EL: Record<string, Element> = Object.fromEntries([...'甲乙丙丁戊己庚辛壬癸'].map((c, i) => [c, '木木火火土土金金水水'[i] as Element]));
const BRANCH_EL: Record<string, Element> = Object.fromEntries([...'子丑寅卯辰巳午未申酉戌亥'].map((c, i) => [c, '水土木木土火火土金金土水'[i] as Element]));
const ANIMAL: Record<string, string> = { 子: '쥐', 丑: '소', 寅: '호랑이', 卯: '토끼', 辰: '용', 巳: '뱀', 午: '말', 未: '양', 申: '원숭이', 酉: '닭', 戌: '개', 亥: '돼지' };
/** 달 → 그달을 여는 절기 */
const JEOL: Record<number, string> = { 1: '소한', 2: '입춘', 3: '경칩', 4: '청명', 5: '입하', 6: '망종', 7: '소서', 8: '입추', 9: '백로', 10: '한로', 11: '입동', 12: '대설' };
const GOOD = new Set(['◎◎', '◎', '○']);
const BAD = new Set(['▲▲', '▲']);

export interface DayFact {
  /** content.notes 의 키 MM/DD */
  key: string;
  date: string;
  weekday: string;
  rating: string;
  /** 한글 일진, 예: 무진일 */
  ganji: string;
  /** 그날 기운 한 단어(KW), 예: 도움 */
  keyword: string;
  /** 관계 태그의 쉬운 뜻 */
  tags_plain: string[];
  score: number;
}

export interface MonthFacts {
  month: number;
  /** 한글 월건, 예: 무신월 */
  gz: string;
  /** 렌더러 info 칸 그대로, 예: 8월 8일(입추)부터 무신월이에요 */
  info: string;
  stars: number;
  /** 그달 기운이 나와 어떻게 만나는지 — 쉬운 말 요약 */
  relation: string;
  good_days: number;
  bad_days: number;
  /** 해설을 써야 하는 날(◎◎·◎·▲▲) — notes 키와 정확히 같다 */
  note_days: DayFact[];
}

export interface TagFact { id: string; name: string; effect: '반가움' | '부담'; hint: string; count: number }

export interface PersonFacts {
  ilju: string;
  me: string;
  strength: string;
  temperature: string;
  welcome: string[];
  burden: string[];
  natal_elements: string;
  year_pillar: string;
  year_relation: string;
  daeun_current: string;
  daeun_next: string | null;
  daeun_change_date: string | null;
  birth_time_known: boolean;
}

export interface YearFacts {
  year: number;
  person: PersonFacts;
  months: MonthFacts[];
  best: DayFact[];
  worst: DayFact[];
  animals: { good: string[]; bad: string[] };
  best_half_month: number;
  tags: TagFact[];
}

const WD = ['일', '월', '화', '수', '목', '금', '토'];
const weekdayOf = (iso: string) => WD[new Date(`${iso}T00:00:00Z`).getUTCDay()];

/** 받침 있는 오행 이름(불·물·흙)은 과·이, 없는 것(쇠·나무)은 와·가 */
const hasBatchim = (w: string) => (w.charCodeAt(w.length - 1) - 0xac00) % 28 !== 0;
const wa = (w: string) => (hasBatchim(w) ? '과' : '와');
const ga = (w: string) => (hasBatchim(w) ? '이' : '가');

function pillarPlain(gz: string, w: Record<Element, number>): string {
  const role = (e: Element) => (w[e] > 0 ? '반가운 기운' : w[e] < 0 ? '부담스러운 기운' : '보통');
  const s = EL_PLAIN[STEM_EL[gz[0]]], b = EL_PLAIN[BRANCH_EL[gz[1]]];
  const rs = role(STEM_EL[gz[0]]), rb = role(BRANCH_EL[gz[1]]);
  return s === b ? `${s}(${rs})${ga(s)} 겹쳐 들어와요` : `${s}(${rs})${wa(s)} ${b}(${rb})${ga(b)} 들어와요`;
}

/** 달 기운(월건 천간+지지)이 나와 맞는 정도 — 별점 기준(원본 손 별점과 순위 상관 0.94) */
const pillarScore = (gz: string, w: Record<Element, number>) => w[STEM_EL[gz[0]]] + w[BRANCH_EL[gz[1]]];

function tagHint(name: string, good = true): string {
  if (name.endsWith('복음')) return '같은 고민이 되풀이돼요';
  if (name.endsWith('국')) return good ? '반가운 기운이 크게 모여요' : '부담스러운 기운이 크게 모여요';
  if (name.endsWith('합')) return good ? '손발이 맞아요' : '좋은 기운이 묶여 버려요';
  if (name.endsWith('충')) return good ? '부딪혀서 오히려 풀려요' : '부딪혀요, 흔들려요';
  if (name.endsWith('형')) return '꼬여요';
  return '기운이 얽혀요';
}

export function buildFacts(plan: DiaryPlan, year: number): YearFacts {
  const w = plan.profile.weights;
  const days = Object.values(plan.days).filter((r) => r.date.startsWith(`${year}-`)).sort((a, b) => (a.date < b.date ? -1 : 1));
  const mean = days.reduce((s, r) => s + r.score, 0) / days.length;

  // 관계 태그: 그해 2번 이상 나온 것만, 붙은 날 평균 점수로 반가움/부담
  const tagStat = new Map<string, number[]>();
  for (const r of days) for (const t of r.tags) { const n = t.replace(' 이중', ''); tagStat.set(n, [...(tagStat.get(n) ?? []), r.score]); }
  const tags: TagFact[] = [...tagStat.entries()]
    .filter(([, s]) => s.length >= 2)
    .sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1))
    .map(([name, s], i) => {
      const good = s.reduce((x, y) => x + y, 0) / s.length >= mean;
      return { id: `T${i + 1}`, name, effect: good ? '반가움' as const : '부담' as const, hint: tagHint(name, good), count: s.length };
    });
  const tagByName = new Map(tags.map((t) => [t.name, t]));

  const dayFact = (r: DayResult): DayFact => ({
    key: `${r.date.slice(5, 7)}/${r.date.slice(8, 10)}`,
    date: r.date,
    weekday: weekdayOf(r.date),
    rating: r.rating,
    ganji: `${hg(r.ganji)}일`,
    keyword: BASE_TIP_RULES.KW[r.sipsin.split('/')[0]] ?? '',
    tags_plain: r.tags.map((t) => tagByName.get(t.replace(' 이중', ''))?.hint ?? tagHint(t, r.score >= mean)),
    score: r.score,
  });

  const avg = (m: number) => { const rs = days.filter((r) => Number(r.date.slice(5, 7)) === m); return rs.reduce((s, r) => s + r.score, 0) / rs.length; };
  const monthPillar = (m: number) => days.filter((r) => Number(r.date.slice(5, 7)) === m).at(-1)!.month_p; // 그달 절입 뒤
  // 별점: 달 기운 맞음 순위(같으면 날 평균) — 원본 분포대로 ★5 1달, ★4 4달, ★3 3달, ★2 4달
  const order = [...Array(12).keys()].map((i) => i + 1)
    .sort((a, b) => pillarScore(monthPillar(b), w) - pillarScore(monthPillar(a), w) || avg(b) - avg(a) || a - b);
  const STAR_BY_RANK = [5, 4, 4, 4, 4, 3, 3, 3, 2, 2, 2, 2];
  const starOf = (m: number) => STAR_BY_RANK[order.indexOf(m)];

  const terms = termMap(year, 1, year + 1, 1);
  const months: MonthFacts[] = [];
  for (let m = 1; m <= 12; m++) {
    const rs = days.filter((r) => Number(r.date.slice(5, 7)) === m);
    const mp = monthPillar(m);
    // 일진 기준으로 월건이 바뀌는 날(엔진과 같은 날) — 절입 시각이 늦으면 절기 다음 날이 된다
    const start = rs.find((r) => r.month_p === mp)!;
    const jeol = Object.keys(terms).find((d) => d.startsWith(`${year}-${String(m).padStart(2, '0')}`) && terms[d].startsWith(JEOL[m]));
    const sd = Number(start.date.slice(8, 10));
    const when = jeol && jeol !== start.date ? `${JEOL[m]} 다음 날` : JEOL[m];
    months.push({
      month: m,
      gz: `${hg(mp)}월`,
      info: `${m}월 ${sd}일(${when})부터 ${hg(mp)}월이에요`,
      stars: starOf(m),
      relation: `${pillarPlain(mp, w)}. 달 평균은 한 해 평균보다 ${avg(m) >= mean ? '높아요' : '낮아요'}.`,
      good_days: rs.filter((r) => GOOD.has(r.rating)).length,
      bad_days: rs.filter((r) => BAD.has(r.rating)).length,
      note_days: rs.filter((r) => r.rating === '◎◎' || r.rating === '◎' || r.rating === '▲▲').map(dayFact),
    });
  }

  // 올해 최고·최악 5일 — 점수 순으로, 한 달에 하루만(여러 달에 고르게)
  const pick5 = (rs: DayResult[]) => {
    const out: DayResult[] = [];
    for (const r of rs) if (!out.some((x) => x.date.slice(5, 7) === r.date.slice(5, 7)) && out.length < 5) out.push(r);
    return out.sort((a, b) => (a.date < b.date ? -1 : 1)).map(dayFact);
  };
  const best = pick5(days.filter((r) => r.rating === '◎◎').sort((a, b) => b.score - a.score || (a.date < b.date ? -1 : 1)));
  const worst = pick5(days.filter((r) => r.rating === '▲▲').sort((a, b) => a.score - b.score || (a.date < b.date ? -1 : 1)));

  const animalScore = new Map<string, number>();
  for (const r of days) animalScore.set(r.ganji[1], (animalScore.get(r.ganji[1]) ?? 0) + (GOOD.has(r.rating) ? 1 : BAD.has(r.rating) ? -1 : 0));
  const ranked = [...animalScore.entries()].sort((a, b) => b[1] - a[1]);
  const half = months.filter((m) => m.month >= 7).sort((a, b) => b.good_days - a.good_days || a.month - b.month);

  const n = plan.natal;
  const rules = analyzeByRulesFromGanzhi(n);
  const cls = rules?.strength.class ?? '중화';
  const t = diaryTemperature(n);
  const natalChars = [n.year, n.month, n.day, n.hour ?? ''].join('');
  const counts = new Map<string, number>();
  for (const [i, c] of [...natalChars].entries()) { const e = i % 2 === 0 ? STEM_EL[c] : BRANCH_EL[c]; if (e) counts.set(EL_PLAIN[e], (counts.get(EL_PLAIN[e]) ?? 0) + 1); }
  const elems = (f: (v: number) => boolean) => (Object.entries(w) as Array<[Element, number]>).filter(([, v]) => f(v)).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([e]) => EL_PLAIN[e]);
  const yp = days[days.length - 1].year_p;

  return {
    year,
    person: {
      ilju: `${hg(n.day)}일주`,
      me: `${EL_PLAIN[STEM_EL[n.day[0]]]}의 기운`,
      strength: cls.includes('강') ? '기운이 센 편' : cls.includes('약') ? '기운이 약한 편' : '기운이 고른 편',
      temperature: t <= -2 ? '차가운 사주 — 따뜻하게 균형 잡기가 필요' : t >= 2 ? '뜨거운 사주 — 차갑게 식혀 균형 잡기가 필요' : '온도는 보통',
      welcome: elems((v) => v > 0),
      burden: elems((v) => v < 0),
      natal_elements: [...counts.entries()].map(([e, c]) => `${e} ${c}`).join(', '),
      year_pillar: `${hg(yp)}년`,
      year_relation: pillarPlain(yp, w),
      daeun_current: `${hg(plan.daeun.current.ganji)} — ${pillarPlain(plan.daeun.current.ganji, w)}`,
      daeun_next: plan.daeun.next ? `${hg(plan.daeun.next.ganji)} — ${pillarPlain(plan.daeun.next.ganji, w)} (${plan.daeun.next.start.slice(0, 4)}년부터)` : null,
      daeun_change_date: plan.daeunChange?.date ?? null,
      birth_time_known: n.hour !== null,
    },
    months,
    best,
    worst,
    animals: { good: ranked.slice(0, 2).map(([b]) => ANIMAL[b]), bad: ranked.slice(-2).reverse().map(([b]) => ANIMAL[b]) },
    best_half_month: half[0].month,
    tags,
  };
}
