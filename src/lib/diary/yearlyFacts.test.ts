import { describe, expect, test, vi } from 'vitest';
import { planDiary } from '../../../scripts/diary/engine/plan.ts';
import { buildFacts } from '../../../scripts/diary/writer/facts.ts';
import { assemblePremiumReportPrompt, evaluatePremiumReportQuality } from '../premiumReportCore';
import { buildReportInputFromBirth } from '../runReportGeneration';
import { applyYearlyFacts, checkYearlyText, type YearlyFacts } from './yearlyFacts';

const factsOf = (dateStr: string, timeStr: string, o: { isLunar?: boolean; unknownTime?: boolean; gender?: 'M' | 'F' } = {}) =>
  assemblePremiumReportPrompt(buildReportInputFromBirth({ dateStr, timeStr, isLunar: !!o.isLunar, gender: o.gender ?? 'M', unknownTime: !!o.unknownTime }, 'yearly2027'));

const CASES: Array<[string, string, { isLunar?: boolean; unknownTime?: boolean; gender?: 'M' | 'F' }]> = [
  ['1990-05-15', '14:30', {}],
  ['1985-11-02', '06:10', { gender: 'F' }],
  ['1978-03-08', '09:00', { isLunar: true }],
  ['2001-07-21', '12:00', { unknownTime: true, gender: 'F' }],
];

// 1년치 일진을 두 번 계산해 다른 작업과 함께 돌면 5초를 넘긴다
vi.setConfig({ testTimeout: 30_000 });

describe('신년운세 계산된 근거', () => {
  test.each(CASES)('%s %s: 별점·날짜·대운 교체일이 다이어리와 같다', (date, time, o) => {
    const f = factsOf(date, time, o).yearlyFacts!;
    const plan = planDiary({ birthDate: date, birthTime: o.unknownTime ? '모름' : time, calendar: o.isLunar ? '음력' : '양력', gender: o.gender === 'F' ? '여' : '남' }, 2027);
    const d = buildFacts(plan, 2027);
    expect(f.months.map((m) => m.stars)).toEqual(d.months.map((m) => m.stars));
    expect(f.daeunChange?.date ?? null).toBe(plan.daeunChange?.date ?? null);
    for (const m of f.months) {
      const notes = new Map(d.months[m.month - 1].note_days.map((n) => [n.date, n]));
      for (const x of m.good) expect(notes.get(x.date)?.rating).toMatch(/^◎/);
      for (const x of m.caution) expect(notes.get(x.date)?.rating).toBe('▲▲');
      for (const x of [...m.good, ...m.caution]) expect(x.label).toContain(`(${notes.get(x.date)!.weekday})`);
    }
    expect([...f.bestDays.map((x) => x.date)].sort()).toEqual(d.best.map((x) => x.date));
    expect([...f.worstDays.map((x) => x.date)].sort()).toEqual(d.worst.map((x) => x.date));
  });

  test('프롬프트에 근거 블록과 전용 규칙이 들어가고, 2026 일년운세에는 안 들어간다', () => {
    const p = factsOf('1990-05-15', '14:30');
    expect(p.user).toContain('[계산된 근거]');
    expect(p.system.trimEnd()).toMatch(/앞 달과 다른 장면인가\.$/);
    const old = assemblePremiumReportPrompt(buildReportInputFromBirth({ dateStr: '1990-05-15', timeStr: '14:30', isLunar: false, gender: 'M', unknownTime: false }, 'yearly2026'));
    expect(old.yearlyFacts).toBeUndefined();
    expect(old.user).not.toContain('[계산된 근거]');
    expect(old.system).not.toContain('해요체입니다');
  });
});

describe('글 검사', () => {
  const f = factsOf('1990-05-15', '14:30').yearlyFacts!;
  const g = (m: number) => f.months[m - 1].good[0];
  const month = (m: number, title: string, body: string) => `[MONTH_START] ${m}월 甲子(갑자) [MONTH_CONTENT]\n**${title}**\n${body}\n[MONTH_END]`;
  const good = (m: number) => month(m, '돈 얘기가 오가는 달', `중요한 약속은 ${g(m).day}일(${g(m).label.at(-2)})에 잡으세요. 3일 동안은 쉬어 가세요.`);
  const change = (x: YearlyFacts) => (x.daeunChange ? `${x.daeunChange.label}에 바뀌어요.` : '');
  const msgs = (t: string) => checkYearlyText(`${change(f)}${t}`, f).map((x) => x.message);

  test('계산과 맞는 글은 통과한다', () => expect(msgs(good(3))).toEqual([]));

  test('없는 날짜·틀린 요일·합니다체·양해 문장·기운 제목을 잡는다', () => {
    const none = [...Array(28).keys()].map((i) => i + 1).find((d) => d !== f.months[2].startDay && ![...f.months[2].good, ...f.months[2].caution, ...f.bestDays, ...f.worstDays].some((x) => x.month === 3 && x.day === d))!;
    expect(msgs(month(3, '돈이 도는 달', `${none}일에 계약하세요.`)).join()).toContain(`3월 ${none}일`);
    const wd = g(3).label.at(-2) === '월' ? '화' : '월';
    expect(msgs(month(3, '돈이 도는 달', `${g(3).day}일(${wd})에 계약하세요.`)).join()).toContain('계산에 없는 날짜·요일');
    expect(msgs('좋습니다. '.repeat(6)).join()).toContain('합니다체');
    expect(msgs('입력하신 질문이 없어 대신 씁니다').join()).toContain('양해 문장');
    expect(msgs(good(3).replace('돈 얘기가 오가는 달', '유연한 기운이 들어오는 달')).join()).toContain('월 제목');
  });

  test('해가 틀린 날짜와 본문에 옮겨 쓴 지침을 잡는다', () => {
    expect(msgs(`2026년 ${g(3).label}에 바뀌어요.`).join()).toContain('해가 틀린 날짜');
    expect(msgs(`2027년 ${g(3).label}에 만나세요.`).join()).not.toContain('해가 틀린');
    expect(msgs('"버는 해"로 쓰면 안 돼요.').join()).toContain('작성 지침');
  });

  test('이직 질문의 답은 돈이 아니라 일의 달로 정해져 있다', () => {
    for (const [d, t, o] of CASES) {
      const p = assemblePremiumReportPrompt(buildReportInputFromBirth({ dateStr: d, timeStr: t, isLunar: !!o.isLunar, gender: o.gender ?? 'M', unknownTime: !!o.unknownTime }, 'yearly2027'));
      const work = p.yearlyFacts!.topics.work;
      const line = p.user.split('\n').find((l) => l.includes('질문이 이직'))!;
      expect(line).toContain(work.bestTone === '부담' ? '올해는 옮기지 않는' : `답은 ${work.best}월`);
    }
  });

  test('별점 줄은 코드가 찍고, 모델이 쓴 별점과 작업용 글자는 지운다', () => {
    const raw = `[SUB] question\n제목: "1. 질문"\n${month(3, '돈이 도는 달', '★★★★★ 최고\n본문이에요.')}`;
    const once = applyYearlyFacts(raw, f);
    expect(once).not.toMatch(/SUB|question|제목:|최고/);
    expect(once).toContain(`${'★'.repeat(f.months[2].stars)}${'☆'.repeat(5 - f.months[2].stars)} · 좋은 날 ${g(3).label.replace('3월 ', '')}`);
    expect(applyYearlyFacts(once, f)).toBe(once);
  });

  test('달 블록만 있고 섹션 머리가 없으면 채운다', () => {
    const fixed = applyYearlyFacts(`[SECTION] yearly [TITLE] t [SUMMARY] s [CONTENT]\n본문\n[END]\n${good(3)}\n[SECTION] checklist [TITLE] t [SUMMARY] s [CONTENT]\n본문\n[END]`, f);
    const q = evaluatePremiumReportQuality('yearly2027', fixed, [], 8, { yearlyFacts: f });
    expect(q.sections.map((x) => x.id)).toEqual(['yearly', 'monthly', 'checklist', 'glossary']);
    // 근거 섹션은 코드가 쓴다 — 별점·달 글자가 계산값 그대로
    const grounds = q.sections.at(-1)!.content;
    for (const m of f.months) expect(grounds).toContain(`- ${m.month}월 ${m.ganzhi}`);
    expect(grounds).not.toContain('undefined');
  });

  test('계산과 어긋난 날짜 하나만 있어도 보정 대상(80점 미만)이 된다', () => {
    const q = evaluatePremiumReportQuality('yearly2027', `${change(f)}4월 31일에 계약하세요.`, [], 8, { yearlyFacts: f });
    expect(q.score).toBeLessThan(80);
  });
});
