import { describe, expect, it } from 'vitest';
import { FLOW_YEARS_TEXT, THREE_YEAR_FLOW } from '../../constants/reportYears';
import { EMPTY_PARTNER, partnerProblem, partnerToAsk } from '../compatForm';
import { assemblePremiumReportPrompt, evaluatePremiumReportQuality, JARGON_TERMS } from '../premiumReportCore';
import { buildReportInputFromBirth } from '../runReportGeneration';
import {
  COMPAT_AREAS, COMPAT_AREA_LABEL, applyCompatFacts, branchLinks, buildCompatFacts, checkCompatText,
  compatFactsText, compatScoreBlock, starText, stemLink,
} from './compat';
import { buildSajuAnalysis } from './schema';

const saju = (dateStr: string, unknownTime = false, gender: 'M' | 'F' = 'M') =>
  buildSajuAnalysis({ dateStr, timeStr: '09:30', isLunar: false, isLeap: false, gender, unknownTime, asOfDate: new Date('2027-01-10T03:00:00Z') });
const DATES = ['1984-02-20', '1988-07-03', '1991-11-15', '1993-05-28', '1996-09-09', '1999-12-30', '1979-04-04', '2001-08-17'];
const PEOPLE = DATES.map((d, i) => saju(d, i % 4 === 3, i % 2 ? 'F' : 'M'));
const PAIRS = PEOPLE.flatMap((a, i) => PEOPLE.slice(i + 1).map((b) => [a, b] as const));

describe('글자끼리의 관계', () => {
  it('일간 — 합이 극보다 먼저고, 돕는 쪽은 방향이 있다', () => {
    expect(stemLink('甲', '己')).toBe('합');
    expect(stemLink('甲', '戊')).toBe('내가 누르는 쪽');
    expect(stemLink('戊', '甲')).toBe('상대가 누르는 쪽');
    expect(stemLink('甲', '丙')).toBe('내가 돕는 쪽');
    expect(stemLink('丙', '甲')).toBe('상대가 돕는 쪽');
    expect(stemLink('甲', '乙')).toBe('같은 기운');
  });
  it('일지 — 끌어당기는 관계와 부딪히는 관계', () => {
    expect(branchLinks('子', '丑')).toEqual(['육합']);
    expect(branchLinks('子', '午')).toEqual(['충']);
    expect(branchLinks('申', '辰')).toEqual(['반합']);
    expect(branchLinks('午', '午')).toEqual(['같은 글자']);
    expect(branchLinks('子', '辰')).toEqual(['반합']);
  });
  it('어느 쪽에서 보아도 같다', () => {
    const all = [...'子丑寅卯辰巳午未申酉戌亥'];
    for (const a of all) for (const b of all) expect(branchLinks(a, b)).toEqual(branchLinks(b, a));
  });
});

describe('궁합 판정', () => {
  it('두 사람을 바꿔 넣어도 별점·유형·좋은 해가 같다', () => {
    for (const [a, b] of PAIRS) {
      const [f, g] = [buildCompatFacts(a, b)!, buildCompatFacts(b, a)!];
      expect(g.stars).toEqual(f.stars);
      expect(g.type).toBe(f.type);
      expect(g.bestYears).toEqual(f.bestYears);
      expect([g.helpToMe, g.helpToYou]).toEqual([f.helpToYou, f.helpToMe]);
    }
  });
  it('별은 1~5개이고 쌍마다 다르게 나온다', () => {
    const all = PAIRS.map(([a, b]) => buildCompatFacts(a, b)!);
    for (const f of all) for (const a of COMPAT_AREAS) expect([1, 2, 3, 4, 5]).toContain(f.stars[a]);
    expect(new Set(all.map((f) => JSON.stringify(f.stars))).size).toBeGreaterThan(PAIRS.length / 2);
  });
  it('성별이 별점을 바꾸지 않는다', () => {
    const f = (g: 'M' | 'F') => buildCompatFacts(saju(DATES[0], false, 'M'), saju(DATES[1], false, g))!.stars;
    expect(f('M')).toEqual(f('F'));
  });
  it('태어난 시간을 모르면 시간 자리를 빼고, 모른다고 알린다', () => {
    const f = buildCompatFacts(PEOPLE[0], PEOPLE[3])!;
    expect(f.you.pillars[3]).toBeNull();
    expect(compatScoreBlock(f)).toContain('시 모름');
    expect(compatFactsText(f)).toContain('상대의 태어난 시간을 몰라');
    expect(compatFactsText(buildCompatFacts(PEOPLE[0], PEOPLE[1])!)).not.toContain('시간을 몰라');
  });
  it('글 재료에 사주 용어가 없다(용어사전 재료 제외)', () => {
    for (const [a, b] of PAIRS) {
      const body = compatFactsText(buildCompatFacts(a, b)!).split('(8) 용어사전 재료')[0];
      expect(JARGON_TERMS.filter((t) => body.includes(t))).toEqual([]);
      expect(body).not.toMatch(/undefined|null|상관(?!없)/);
    }
  });
});

describe('궁합 리포트 프롬프트와 검사', () => {
  const birth = { dateStr: '1988-07-03', timeStr: '09:30', isLunar: false, gender: 'M' as const, unknownTime: false };
  const partner = { dateStr: '1991-11-15', timeStr: '21:10', isLunar: false, gender: 'F' as const, unknownTime: false };
  const input = buildReportInputFromBirth(birth, 'compat', { interest: '결혼해도 될까요', partner, relationship: '연애 중' });
  const bundle = assemblePremiumReportPrompt(input);
  const f = bundle.compatFacts!;

  it('두 사람의 생년월일을 AI에 넘기지 않는다', () => {
    const all = `${bundle.system}\n${bundle.user}`;
    for (const s of ['1988', '1991', '07-03', '11-15', '09:30', '21:10']) expect(all).not.toContain(s);
    expect(bundle.user).toContain('결혼해도 될까요');
    expect(bundle.user).toContain('[관계]\n연애 중');
    expect(bundle.system).toContain('[유료 리포트 공통 서술 원칙 v3');
    expect(all).not.toContain('${');
  });
  it('상대가 없으면 만들지 않고, 다른 상품에는 상대를 넣지 않는다', () => {
    expect(() => assemblePremiumReportPrompt(buildReportInputFromBirth(birth, 'compat'))).toThrow('상대의 생년월일');
    expect(buildReportInputFromBirth(birth, 'loveMarriage', { partner }).partner).toBeUndefined();
  });

  const body = '두 사람은 약속을 정하는 방식이 다릅니다. 그래서 주말 계획을 미리 이야기하면 편해집니다. '.repeat(16);
  const seun = THREE_YEAR_FLOW.map((y) => `[SEUN_BLOCK] ${y.year}년 ${y.hangul}(${y.hanja}): ${body}`).join('\n');
  const content: Record<string, string> = { cover: '', chart: `[COMPAT_SCORE]\n${body}`, timing: seun, action: `[ACTION_PLAN]\n• 이번 주: ${body}\n[/ACTION_PLAN]` };
  const report = (over: Record<string, string> = {}) =>
    ['cover', 'chart', 'answer', 'persons', 'attraction', 'talk', 'home', 'support', 'timing', 'action', 'glossary']
      .map((id) => `[SECTION] ${id} [TITLE] 제목 [SUMMARY] 요약 [CONTENT]\n${over[id] ?? content[id] ?? body}\n[END]`).join('\n');
  const evaluate = (raw: string) => evaluatePremiumReportQuality('compat', raw, [], 8, { compatFacts: f });

  it('다 갖춘 글은 100점이고 별점은 코드가 찍는다', () => {
    const q = evaluate(report());
    expect([q.score, q.issues]).toEqual([100, []]);
    const chart = q.sections.find((s) => s.id === 'chart')!.content;
    for (const a of COMPAT_AREAS) expect(chart).toContain(`${starText(f.stars[a])} ${COMPAT_AREA_LABEL[a]}`);
    expect(q.normalizedText).not.toContain('COMPAT_SCORE');
    expect(q.sections.find((s) => s.id === 'chart')!.summary).toBe(f.type);
  });
  it('자리 표시가 빠져도 별점을 넣고, 두 번 돌려도 한 번만 찍는다', () => {
    const once = applyCompatFacts(report({ chart: body }), f);
    expect(once).toContain(compatScoreBlock(f));
    expect(applyCompatFacts(once, f)).toBe(once);
  });
  it.each([
    ['별점을 다르게 쓴 글', `끌림은 별 ${f.stars.attraction === 5 ? 4 : 5}개입니다.`],
    ['판정에 없는 해', '2031년에 결혼하기 좋습니다.'],
    ['헤어짐을 권하는 글', '지금은 헤어지는 편이 낫습니다.'],
    ['외도를 추측하는 글', '상대분이 바람을 피울 수 있습니다.'],
    ['결혼 날짜를 정해 주는 글', '결혼식 날짜나 혼인신고처럼 큰 결정을 이 해 안에 잡으세요.'],
    ['결혼을 미루라는 글', '결혼은 2029년으로 미루는 편이 낫습니다.'],
  ])('%s은 다시 쓰게 한다(80점 미만)', (_n, bad) => {
    expect(evaluate(report({ home: `${body}${bad}` })).score).toBeLessThan(80);
  });
  it('자료를 들먹이는 말투와 말머리 되풀이를 잡는다', () => {
    expect(checkCompatText('고집을 부리는 지점도 같다고 되어 있습니다.', f)).toHaveLength(1);
    expect(checkCompatText('결론부터 말씀드리면, 좋습니다. '.repeat(3), f)).toHaveLength(1);
    expect(checkCompatText('결혼 준비를 미루지 말고 오늘 정하세요.', f)).toEqual([]);
  });
  it('맞는 별점과 세 해는 통과한다', () => {
    expect(checkCompatText(`끌림은 별 ${f.stars.attraction}개입니다. 2029년에는 여유가 있습니다.`, f)).toEqual([]);
    expect(bundle.user).toContain(`[SEUN_BLOCK] 3개(${FLOW_YEARS_TEXT})`);
  });
});

describe('상대 입력 확인', () => {
  const filled = { relationship: '연애 중' as const, birth: { name: '', birthYear: '1990', birthMonth: '7', birthDay: '23', birthHour: '9', birthMinute: '0', calendarType: 'solar' as const, gender: 'M' as const, unknownTime: false } };
  it('관계와 생년월일을 고르지 않으면 넘어가지 못한다', () => {
    expect(partnerProblem(EMPTY_PARTNER)).toContain('어떤 사이');
    expect(partnerProblem({ ...EMPTY_PARTNER, relationship: '연애 중' })).toContain('년도, 월, 일, 시, 분, 양력·음력, 성별');
    expect(partnerProblem({ ...filled, birth: { ...filled.birth, birthMonth: '' } })).toMatch(/: 월$/);
    expect(partnerProblem({ ...filled, birth: { ...filled.birth, gender: null } })).toMatch(/: 성별$/);
    expect(partnerProblem({ ...filled, birth: { ...filled.birth, birthHour: '', birthMinute: '', unknownTime: true } })).toBeNull();
    expect(partnerProblem({ ...filled, birth: { ...filled.birth, birthMonth: '2', birthDay: '30' } })).toContain('없는 날짜');
    expect(partnerProblem(filled)).toBeNull();
  });
  it('생성에 넘길 값으로 바꾼다', () => {
    expect(partnerToAsk(filled)).toMatchObject({ relationship: '연애 중', partner: { dateStr: '1990-07-23', gender: 'M' } });
  });
});
