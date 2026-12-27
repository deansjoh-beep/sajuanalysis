import { buildSajuAnalysis } from '../../src/lib/analysis/schema';
import { isValidBirthDate } from '../../src/utils/birthDate';
import { detectChungEffect } from '../../src/lib/analysis/rules/hapchung-effect';
import { scoreStrength } from '../../src/lib/analysis/rules/strength-score';
import { planDiary } from '../../scripts/diary/engine/plan';
import { analyzeByRulesFromGanzhi } from '../../src/lib/analysis/rules';
import { buildFacts } from '../../scripts/diary/writer/facts';

/** 생년월일 → 여덟 글자. 기존 유아이 만세력 계산을 그대로 쓴다. 브라우저에서는 window.UiSaju.chart 로 부른다. */
export function chart(i: { date: string; time: string | null; cal: 'solar' | 'lunar' | 'leap'; gender: 'M' | 'F' }) {
  const a = buildSajuAnalysis({
    dateStr: i.date,
    timeStr: i.time ?? '12:00',
    isLunar: i.cal !== 'solar',
    isLeap: i.cal === 'leap',
    gender: i.gender,
    unknownTime: !i.time,
  });
  const [year, month, day, hour] = a.myeongsik.map((p) => (p.stem && p.branch && p.ganzhi !== '??' ? { stem: p.stem.hanja, branch: p.branch.hanja } : null));
  if (!year || !month || !day) throw new Error('명식을 계산하지 못했습니다');
  const input = { year, month, day, hour };
  const force = scoreStrength(input, detectChungEffect(input)).elementTotals;
  return {
    day: a.dayMaster.hanja,
    /** 년·월·일·시 순서의 [천간, 지지]. 시간을 모르면 마지막이 null */
    pillars: [year, month, day, hour].map((p) => (p ? [p.stem, p.branch] : null)),
    /** 규칙 엔진(기준서 2장)의 오행별 힘. 나무·불·흙·쇠·물 순서이고 나를 뜻하는 글자는 들어 있지 않다 */
    force: [force.wood, force.fire, force.earth, force.metal, force.water],
  };
}
type Birth = Parameters<typeof chart>[0];
const planOf = (i: Birth) => planDiary({ birthDate: i.date, calendar: i.cal === 'solar' ? '양력' : i.cal === 'lunar' ? '음력' : '음력(윤달)', birthTime: i.time ?? '모름', gender: i.gender === 'M' ? '남' : '여' }, 2027);
/**
 * 나무·불·흙·쇠·물 순서. 0보다 크면 나에게 반가운 기운.
 * 다이어리 가중치는 온도 보정으로 유료 리포트의 기신·구신을 반갑게 볼 때가 있다. 유료 글과 어긋나지 않게 그 기운은 0을 넘기지 않는다.
 */
function welcomeOf({ natal, profile: { weights: w } }: ReturnType<typeof planOf>) {
  const y = analyzeByRulesFromGanzhi(natal)?.yongshin;
  const burden = [y?.gisin[0], y?.gusin[0]];
  return [w['木'], w['火'], w['土'], w['金'], w['水']].map((v, e) => (burden.includes('목화토금수'[e]) ? Math.min(v, 0) : v));
}

/** 다가오는 해와 지금 지나는 10년을 풀 재료. 대운은 유료 리포트와 같은 buildSajuAnalysis 값이다 */
export function ahead(i: Birth) {
  const a = buildSajuAnalysis({ dateStr: i.date, timeStr: i.time ?? '12:00', isLunar: i.cal !== 'solar', isLeap: i.cal === 'leap', gender: i.gender, unknownTime: !i.time });
  const at = a.daeun.findIndex((d) => d.isCurrent);
  const pick = (d: (typeof a.daeun)[number] | undefined) => (d ? { from: d.startYear, stem: d.stem } : null);
  return { welcome: welcomeOf(planOf(i)), decade: at < 0 ? null : { prev: pick(a.daeun[at - 1]), now: pick(a.daeun[at])!, next: pick(a.daeun[at + 1]) } };
}
/**
 * 2027년 열두 달의 세기. 유료 운세캘린더가 별점을 매기는 계산(planDiary → buildFacts)을 그대로 쓴다.
 * 별점은 한 사람의 열두 달을 서로 비교한 순위다. 다른 사람과 비교하는 값이 아니다.
 */
export function flow2027(i: Birth) {
  const plan = planOf(i);
  const days = Object.values(plan.days).filter((d) => d.date.startsWith('2027-'));
  return {
    welcome: welcomeOf(plan),
    months: buildFacts(plan, 2027).months.map((m) => {
      const inMonth = days.filter((d) => Number(d.date.slice(5, 7)) === m.month);
      const pillar = inMonth[inMonth.length - 1].month_p;
      return { month: m.month, stars: m.stars, pillar, from: Number(inMonth.find((d) => d.month_p === pillar)!.date.slice(8)) };
    }),
  };
}
export const valid = isValidBirthDate;
