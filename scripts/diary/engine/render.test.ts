/**
 * 렌더러 — 골든(원본 1인용 입력)이 다루지 않는 갈래: 그해 대운 교체 없음, 태어난 시각 모름, 글 이스케이프.
 * 가짜 명식·가짜 글만 쓴다(실제 인물 데이터 없음).
 */
import { describe, expect, it } from 'vitest';
import { rateYear, type DiaryProfile } from '../../../src/lib/diary/sajucal.ts';
import type { DiaryContent } from './content.ts';
import type { DiaryInput } from './input.ts';
import { renderAnnualPages } from './annual.ts';
import { renderQuarterPages } from './quarter.ts';
import { calendarIssues, monthFoot, renderCalendarHtml, type CalendarInput } from './calendar.ts';

const PROFILE: DiaryProfile = {
  natal: { year: '甲子', month: '丙寅', day: '庚午', hour: '壬午' },
  daeun: [['2020-03-01', '丁卯'], ['2030-03-01', '戊辰']],
  weights: { 木: -1, 火: 1, 土: 2, 金: 1, 水: -1.5 },
};

const s = (n: number) => '가'.repeat(n);
const pair = (a: string): [string, string] => [a, '짧은 글이에요'];

function fakeContent(days: DiaryInput['days'], year: number): DiaryContent {
  const months: DiaryContent['months'] = {};
  const life: DiaryContent['life'] = {};
  for (let m = 1; m <= 12; m++) {
    months[m] = { gz: '갑자월', theme: '테마', stars: 3, text: s(40), flow: s(30), info: s(10), adv: s(10), kw: '기반' };
    life[m] = {
      theme: '테마', why: s(30),
      areas: [['일·사업', s(20), s(10)], ['돈·투자', s(20), s(10)], ['사람·가족', s(20), s(10)], ['건강·몸', s(20), s(10)]],
      lucky: [pair('색'), pair('방향'), pair('음식'), pair('습관')], check: ['하나', '둘', '셋', '넷'],
    };
  }
  const notes: Record<string, string> = {};
  for (const r of Object.values(days)) {
    if (r.date.startsWith(`${year}-`) && ['◎◎', '◎', '▲▲'].includes(r.rating)) notes[r.date.slice(5).replace('-', '/')] = s(40);
  }
  const KWS = { 정관: '명예', 편관: '도전', 정인: '도움', 편인: '아이디어', 비견: '동료', 겁재: '경쟁', 식신: '실력', 상관: '말·재능', 정재: '안정된 돈', 편재: '큰돈' };
  const tenGods = Object.keys(KWS);
  const tip = Object.fromEntries(tenGods.map((g) => [g, '팁이에요']));
  const best = Object.values(days).filter((r) => r.date.startsWith(`${year}-`) && r.rating.startsWith('◎')).slice(0, 5);
  const worst = Object.values(days).filter((r) => r.date.startsWith(`${year}-`) && r.rating === '▲▲').slice(0, 5);
  return {
    year,
    person: { name: '<script>홍길동', display_ilju: '경오일주' },
    story: { who: '나는 **굵게** 쓴 & 사람', year: s(50) },
    year_summary: { oneliner: s(20), boost: [pair('색'), pair('방향'), pair('습관'), pair('사람')] },
    quarters: { 1: { oneliner: s(20), body: s(80) }, 2: { oneliner: s(20), body: s(80) }, 3: { oneliner: s(20), body: s(80) }, 4: { oneliner: s(20), body: s(80) } },
    months, life, notes,
    tip_rules: { KW: KWS, POS: tip, NEG: tip, TAGN: {}, TAGP: {} },
    annual: {
      good: [s(30), s(30), s(30), s(30)], bad: [s(30), s(30), s(30), s(30)], flow_summary: s(40),
      periods: [pair('1월'), pair('2~3월'), pair('4~7월'), pair('8~10월'), pair('11~12월')],
      areas: [pair('일·사업'), pair('돈·재물'), pair('사람·관계'), pair('건강·몸')],
      best: best.map((r) => [r.date, s(30)]), worst: worst.map((r) => [r.date, s(30)]),
      purpose_note: s(30), boost_intro: s(30),
      boost_extra: [pair('음식'), pair('장소'), pair('피하면 좋은 것')], animal_days: s(40),
      quarter_themes: ['하나', '둘', '셋', '넷'],
    },
    daeun: { current_text: s(40), next_text: s(40), next_short: '흙과 불', changes: [s(20), s(20)], prepare: ['하나', '둘', '셋', '넷'], closing: s(40) },
  };
}

function input(): DiaryInput {
  const days: DiaryInput['days'] = {};
  for (const y of [2026, 2027, 2028]) for (const r of rateYear(PROFILE, y)) days[r.date] = r;
  return {
    year: 2027,
    content: fakeContent(days, 2027),
    days,
    natal: { ...PROFILE.natal, hour: null },
    birth: { date: '1984-03-05', calendar: '양력', hourBranch: null },
    daeunChange: null,
    daeun: { current: { start: '2020-03-01', ganji: '丁卯' }, next: { start: '2030-03-01', ganji: '戊辰' } },
  };
}

describe('다이어리 렌더러 — 일반화 갈래', () => {
  const inp = input();
  const annual = renderAnnualPages(inp).join('');

  it('쪽수: 연간판 32쪽, 분기판 4의 배수', () => {
    expect(renderAnnualPages(inp)).toHaveLength(32);
    for (const q of [1, 2, 3, 4] as const) expect(renderQuarterPages(inp, q).length % 4).toBe(0);
  });

  it('그해 대운 교체가 없으면 "새 10년" 문구 대신 지금 대운·새해 문구', () => {
    expect(annual).toContain('10년 큰 운의 흐름');
    expect(annual).toContain('지금은 정묘 운이 흐르고 있어요.');
    expect(annual).not.toContain('새 10년에 가져갈 것');
    const q4 = renderQuarterPages(inp, 4).join('');
    expect(q4).toContain('새해를 맞으며');
    expect(q4).not.toContain('새 10년을 맞으며');
    expect(renderQuarterPages(inp, 1).join('')).not.toContain('10년으로 넘어가요');
  });

  it('태어난 시각 모름 — 시주 칸·뒤표지에서 시를 뺀다', () => {
    expect(annual).toContain('<td>모름</td>');
    expect(annual).toContain('1984년 3월 5일(양력) 태어난 시각 모름');
    expect(annual).toContain('태어난 사주 갑자년 · 병인월 · 경오일</p>');
  });

  it('글은 이스케이프하고 **굵게** 만 <b> 로', () => {
    expect(annual).toContain('&lt;script&gt;홍길동');
    expect(annual).not.toContain('<script>');
    expect(annual).toContain('나는 <b>굵게</b> 쓴 &amp; 사람');
  });

  it('2027년 설날은 한국 음력(2/7 = 음 1.1)', () => {
    const q1 = renderQuarterPages(inp, 1).join('');
    expect(q1).toMatch(/설날<\/span><span class="wd-l">음 1\.1<\/span>/);
  });
});

describe('운세 캘린더(CAL) — 14쪽', () => {
  const base = input();
  const cal = (over: Partial<CalendarInput> = {}): CalendarInput => ({
    year: base.year, content: base.content, days: base.days, natal: base.natal, birth: base.birth,
    daeunList: PROFILE.daeun, ...over,
  });

  it('총정리 1 + 월별 요약 1 + 달력 12 = 14쪽', () => {
    const html = renderCalendarHtml(cal());
    expect(html.match(/<section class="page">/g)).toHaveLength(14);
    expect(html).toContain('한 해 운세 총정리');
    expect(html).toContain('2027년 월별 운세 요약');
    for (let m = 1; m <= 12; m++) expect(html).toContain(`2027년 ${m}월 `);
  });

  it('해설이 모두 있으면 검사 통과, 빠지면 그 날을 알려 준다', () => {
    expect(calendarIssues(cal())).toEqual([]);
    const [first] = Object.keys(base.content.notes);
    const notes = { ...base.content.notes };
    delete notes[first];
    const issues = calendarIssues(cal({ content: { ...base.content, notes } }));
    expect(issues).toHaveLength(1);
    expect(issues[0]).toContain(`해설 누락: ${first}`);
  });

  it('넘친 쪽만 촘촘하게 그리고, 나머지 쪽은 그대로 둔다', () => {
    const plain = renderCalendarHtml(cal());
    expect(plain).not.toContain('tight');
    const html = renderCalendarHtml(cal(), new Set([3]));
    expect(html.match(/<section class="page tight">/g)).toHaveLength(1);
    expect(html.split('<section class="page tight">')[1]).toContain('2027년 1월 ');
    expect(html.match(/<section class="page">/g)).toHaveLength(13);
  });

  it('이름·글은 이스케이프하고 **굵게**만 살린다', () => {
    const html = renderCalendarHtml(cal());
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;홍길동 님');
    expect(html).toContain('나는 <b>굵게</b> 쓴 &amp; 사람');
  });

  it('태어난 시각 모름 — 시주 칸은 ?, 생일 줄은 "태어난 시각 모름"', () => {
    const html = renderCalendarHtml(cal());
    expect(html).toContain('?<br>?');
    expect(html).toContain('1984년 3월 5일(양력) 태어난 시각 모름 · 경오일주(庚午日柱)');
  });

  it('달력 아래 줄 — 테마 | 좋은 날 | 조심할 날 | 조언', () => {
    const foot = monthFoot(base.content, 2027, base.days, 1);
    expect(foot.startsWith('테마 — ')).toBe(true);
    expect(foot.split(' | ').length).toBeGreaterThanOrEqual(2);
  });
});
