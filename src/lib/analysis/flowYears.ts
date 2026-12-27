/**
 * 앞으로 3년의 판정 — 첫 화면의 무료 대답과 유료 직업·연애 리포트가 같은 값을 쓴다(OWNER 2026-12-27).
 * 첫 화면에서 "2027년이 좋습니다"라고 한 손님이 리포트에서 다른 해를 권하는 글을 받지 않게 하기 위해서다.
 * 기준을 바꿀 때는 여기만 고친다.
 */
import { THREE_YEAR_FLOW } from '../../constants/reportYears.js';
import { getHongyeom, isChung } from '../../utils/saju.js';
import { branchLinks } from './compat.js';
import { CONTROLLED_BY, CONTROLS, PRODUCED_BY, PRODUCES, STEM_ELEMENT, branchMainStem } from './rules/tables.js';
import type { SajuAnalysis } from './schema.js';

export type FlowLevel = '좋음' | '보통' | '천천히';
export interface FlowYear { year: number; level: FlowLevel; /** 배우자 자리가 부딪히는 해(연애만) */ clash?: boolean }
export interface FlowYears { kind: 'move' | 'love'; years: FlowYear[]; /** 권하는 해. 없으면 빈 배열 */ best: number[]; /** 연애: 뚜렷한 해인지 */ strong: boolean }

const elementsOf = (gz: string) => [STEM_ELEMENT[gz[0]], STEM_ELEMENT[branchMainStem(gz[1])]];

/** 자리를 옮기기 좋은 해 — 필요한 기운과 그것을 돕는 기운이 들어오는 만큼(driveProfile의 시기 판정과 같은 기준) */
export function moveYears(a: SajuAnalysis): FlowYears | null {
  const need = a.rules?.yongshin.element;
  if (!need) return null;
  const years = THREE_YEAR_FLOW.map(({ year, hanja }): FlowYear => {
    const n = elementsOf(hanja).filter((e) => e === need || e === PRODUCED_BY[need]).length;
    return { year, level: n === 2 ? '좋음' : n === 1 ? '보통' : '천천히' };
  });
  const best = years.filter((y) => y.level === '좋음').map((y) => y.year);
  return { kind: 'move', years, best, strong: best.length > 0 };
}

const PEACH: Record<string, string> = Object.fromEntries(
  [['申子辰', '酉'], ['寅午戌', '卯'], ['巳酉丑', '午'], ['亥卯未', '子']].flatMap(([g, t]) => [...g].map((b) => [b, t])),
);

/** 새 인연이 가까워지는 해 — 인연을 뜻하는 기운, 배우자 자리와의 짝, 매력이 드러나는 해, 표현하는 기운 */
export function loveYears(a: SajuAnalysis): FlowYears | null {
  const stem = a.myeongsik[2]?.stem?.hanja, branch = a.myeongsik[2]?.branch?.hanja;
  if (!stem || !branch) return null;
  const me = STEM_ELEMENT[stem];
  const partner = a.meta.input.gender === 'M' ? CONTROLS[me] : CONTROLLED_BY[me];
  const scored = THREE_YEAR_FLOW.map(({ year, hanja }) => {
    const els = elementsOf(hanja), links = branchLinks(branch, hanja[1]);
    const n = els.filter((e) => e === partner).length * 2 + els.filter((e) => e === PRODUCES[me]).length
      + (links.includes('육합') ? 2 : links.includes('반합') ? 1 : 0)
      + (PEACH[branch] === hanja[1] || getHongyeom(stem) === hanja[1] ? 1 : 0);
    return { year, n, clash: isChung(branch, hanja[1]) };
  });
  const top = Math.max(...scored.map((f) => f.n));
  const years = scored.map(({ year, n, clash }): FlowYear => ({ year, clash, level: !n ? '천천히' : n === top ? '좋음' : '보통' }));
  return { kind: 'love', years, best: years.filter((y) => y.level === '좋음').map((y) => y.year), strong: top >= 2 };
}

const WORDS = {
  move: {
    좋음: '자리를 옮기거나 새로 시작하기 좋은 해',
    보통: '좋은 일과 부담이 함께 오는 해. 조건이 맞을 때만 움직인다',
    천천히: '새 자리에 적응하는 데 힘이 많이 드는 해. 지금 자리에서 준비하고 다진다',
  },
  love: {
    좋음: '새로운 인연이 들어오기 가장 쉬운 해',
    보통: '만날 기회가 조금 있는 해',
    천천히: '새로운 만남은 적은 해. 먼저 만나러 나가는 노력이 필요하다',
  },
};

/** 프롬프트에 넣는 확정 판정 */
export function flowYearsText(f: FlowYears | null): string {
  if (!f) return '판정 불가(입력 불충분) — [세운 데이터] 안에서만 서술할 것';
  const topic = f.kind === 'move' ? '이직·창업 등 자리를 옮기는 시기' : '새로운 인연이 들어오는 시기';
  const others = f.years.filter((y) => !f.best.includes(y.year)).map((y) => `${y.year}년`);
  return [
    `※ ${topic}의 확정 판정이다. 고객은 구매 전에 이 판정을 이미 보았다. 다시 판정하거나 순서를 바꾸지 않는다.`,
    ...f.years.map((y) => `${y.year}년: ${y.level} — ${WORDS[f.kind][y.level]}${y.clash ? ' (배우자 자리가 부딪혀 다툼이나 마음의 흔들림이 생기기 쉬우니 서두르지 않는다)' : ''}`),
    f.best.length === 3 ? '세 해가 고르게 좋다. 한 해만 골라 가장 좋다고 쓰지 않는다.'
      : f.best.length ? `가장 권하는 해: ${f.best.map((y) => `${y}년`).join(', ')}. ${others.join(', ')}을 이보다 좋은 때로 쓰지 않는다.`
        : '유난히 좋은 해는 없다. 어느 해를 "가장 좋은 때"로 꼽지 말고 준비하는 방법을 권한다.',
    f.kind === 'move'
      ? '이 판정은 answer, timing, action 섹션에 똑같이 적용한다. 승진이나 성과처럼 자리를 옮기지 않는 일은 따로 말해도 된다.'
      : '이 판정은 answer, love, action 섹션에 똑같이 적용한다. 결혼 시기는 이 판정과 별개로 10년 흐름으로 본다. 이미 만나는 사람이 있으면 새 인연 대신 "두 사람이 가까워지기 쉬운 해"로 풀어 쓴다.',
    '"판정", "좋음", "보통" 같은 표시는 본문에 옮기지 말고 뜻만 풀어 쓴다.',
  ].join('\n');
}

const PRAISE = /가장\s*(?:좋|유리|적합|알맞)|최적|적기|절호|제일\s*좋/;
const TOPIC = {
  move: /이직|옮기|옮길|이동|움직|창업|퇴사|새\s*(?:자리|직장|회사)/,
  love: /인연|만남|만나|소개|연애/,
};
const SECTIONS = { move: ['answer', 'timing', 'action'], love: ['answer', 'love', 'action'] };

/** 글이 판정과 어긋난 곳 — 하나라도 있으면 다시 쓰게 한다 */
export function checkFlowText(sections: Array<{ id: string; summary: string; content: string }>, f: FlowYears): string[] {
  const text = sections.filter((s) => SECTIONS[f.kind].includes(s.id)).map((s) => `${s.summary}\n${s.content}`).join('\n');
  const out: string[] = [];
  const name = f.kind === 'move' ? '자리를 옮기기' : '새 인연을 만나기';
  if (f.best.length && !f.best.some((y) => text.includes(`${y}년`))) {
    out.push(`연도 판정 누락: ${name}에 가장 권하는 해(${f.best.map((y) => `${y}년`).join(', ')})를 본문에서 말하지 않음`);
  }
  const wrong = new Set<number>();
  for (const s of text.split(/(?<=[.!?。])\s+|\n/)) {
    if (!PRAISE.test(s) || !TOPIC[f.kind].test(s) || /결혼|아니|아닙|아닌|않|피하|보다/.test(s)) continue;
    const ys = f.years.map((y) => y.year).filter((y) => s.includes(`${y}년`));
    if (ys.length && !ys.some((y) => f.best.includes(y))) ys.forEach((y) => wrong.add(y));
  }
  if (wrong.size) {
    out.push(`연도 판정 불일치: ${[...wrong].map((y) => `${y}년`).join(', ')}을 ${name} 가장 좋은 때로 씀 → ${f.best.length ? `가장 권하는 해는 ${f.best.map((y) => `${y}년`).join(', ')}` : '유난히 좋은 해는 없음'}`);
  }
  return out;
}
