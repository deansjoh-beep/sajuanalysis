import { buildSajuAnalysis } from '../../src/lib/analysis/schema';
import { isValidBirthDate } from '../../src/utils/birthDate';
import { detectChungEffect } from '../../src/lib/analysis/rules/hapchung-effect';
import { scoreStrength } from '../../src/lib/analysis/rules/strength-score';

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
export const valid = isValidBirthDate;
