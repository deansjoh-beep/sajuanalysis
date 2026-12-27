// "2027년, 나에게 어떤 해일까요?" 핵심 대답. AI 없이 유료 신년운세와 같은 계산(buildYearlyFacts)에서 고른다.
import { buildSajuAnalysis } from '../analysis/schema';
import { buildYearlyFacts } from '../diary/yearlyFacts';

export interface Birth { date: string; time: string | null; cal: 'solar' | 'lunar' | 'leap'; gender: 'M' | 'F' }

/** 한 해 첫 글자가 나에게 뜻하는 일. [반가울 때, 부담일 때] */
const HEAD: Record<string, [string, string]> = {
  비견: ['내 편이 늘어나는 해입니다', '내 고집을 살펴야 하는 해입니다'],
  겁재: ['사람 덕을 보는 해입니다', '사람 사이의 돈을 조심할 해입니다'],
  식신: ['내 솜씨가 빛나는 해입니다', '일을 줄여야 편해지는 해입니다'],
  상관: ['내 말과 글이 눈에 띄는 해입니다', '말을 한 번 더 고를 해입니다'],
  편재: ['돈의 기회가 넓어지는 해입니다', '큰돈을 지켜야 하는 해입니다'],
  정재: ['꾸준히 모으는 해입니다', '새는 돈부터 막을 해입니다'],
  편관: ['어려운 일을 맡아 인정받는 해입니다', '맡을 일을 가려야 하는 해입니다'],
  정관: ['내 자리와 이름이 올라가는 해입니다', '규칙과 평가에 신경 쓸 해입니다'],
  편인: ['새로운 배움이 풀리는 해입니다', '생각을 줄이고 정해야 하는 해입니다'],
  정인: ['윗사람의 도움이 들어오는 해입니다', '기다리지 말고 직접 챙길 해입니다'],
};
const EL: Record<string, string> = { 木: '나무', 火: '불', 土: '흙', 金: '쇠', 水: '물' };
const TONE = { 반가움: '반가운 기운', 부담: '부담이 되는 기운', 보통: '좋지도 나쁘지도 않은 기운' } as const;
const list = (ms: number[]) => ms.map((m) => `${m}월`).join(', ');

export function answer2027(b: Birth) {
  const a = buildSajuAnalysis({ dateStr: b.date, timeStr: b.time ?? '12:00', isLunar: b.cal !== 'solar', isLeap: b.cal === 'leap', gender: b.gender, unknownTime: !b.time });
  const f = buildYearlyFacts(a, { birthDate: b.date, isLunar: b.cal !== 'solar', isLeap: b.cal === 'leap', unknownTime: !b.time }, 2027);
  const STEMS = '甲乙丙丁戊己庚辛壬癸';
  // 2027년은 정미(丁未)년: 첫 글자는 불, 둘째 글자는 흙
  const god = ['상관', '식신', '겁재', '비견', '정인', '편인', '정관', '편관', '정재', '편재'][STEMS.indexOf(f.me.stem)];
  const toneOf = (e: '火' | '土') => (f.me.welcome.includes(e) ? '반가움' : f.me.burden.includes(e) ? '부담' : '보통') as keyof typeof TONE;
  const fire = toneOf('火'), earth = toneOf('土');
  const [first, second] = f.yearEvents;

  // 이어지는 좋은 달 가운데 가장 긴 구간
  let run: number[] = [], cur: number[] = [];
  for (const m of f.months) { cur = m.stars >= 4 ? [...cur, m.month] : []; if (cur.length > run.length) run = cur; }
  // 제목과 10년 흐름에서 이미 말한 일은 되풀이하지 않는다
  const said = new Set([first?.text, second?.text, f.daeunChange?.events[0]?.text]);
  const isNew = (e: { tone: string; text: string }) => e.tone === '반가움' && !said.has(e.text);
  const goodMonth = f.months.find((m) => run.includes(m.month) && m.events.some(isNew));
  const goodEvent = goodMonth?.events.find(isNew);
  const slow = f.months.filter((m) => m.stars === 2);
  const slowMonth = slow.find((m) => m.events.some((e) => e.tone === '부담'));
  const slowEvent = slowMonth?.events.find((e) => e.tone === '부담');

  return {
    pillars: a.myeongsik.map((p) => (p.ganzhi === '??' || !p.stem || !p.branch ? null : [p.stem.hangul, p.branch.hangul])),
    head: fire === '보통' ? '하기에 따라 달라지는 해입니다' : HEAD[god][fire === '반가움' ? 0 : 1],
    why: fire === earth
      ? `2027년에는 불과 흙의 기운이 들어옵니다. 둘 다 이 사주에는 ${TONE[fire]}입니다.`
      : `2027년에는 불과 흙의 기운이 들어옵니다. 이 사주에 불은 ${TONE[fire]}이고, 흙은 ${TONE[earth]}입니다.`,
    events: [first, second].filter(Boolean).map((e) => ({ tone: e.tone, text: e.text })),
    months: f.months.map((m) => ({ month: m.month, level: m.stars >= 4 ? '좋음' : m.stars === 3 ? '보통' : '조심' })),
    good: { more: list(f.months.filter((m) => m.stars >= 4 && !run.includes(m.month)).map((m) => m.month)), when: run.length > 1 ? `${run[0]}월부터 ${run[run.length - 1]}월까지` : list(run), text: goodEvent ? `${goodMonth!.month}월에는 ${goodEvent.text}이 생기기 쉽습니다.` : '열두 달 가운데 흐름이 편한 때입니다.' },
    slow: { when: list(slow.map((m) => m.month)), text: slowEvent ? `${slowMonth!.month}월에는 ${slowEvent.text}을 조심하세요.` : '새 일을 벌이기보다 하던 일을 마무리하세요.' },
    decade: f.daeunChange
      ? { title: `${f.daeunChange.label}, 10년 흐름이 바뀝니다`, text: `지금까지의 10년이 끝나고 새로운 10년이 시작됩니다. 새 흐름의 중심은 ${f.daeunChange.events[0].text}입니다.` }
      : f.daeunNext ? { title: `지금의 10년 흐름은 ${f.daeunNext.startYear}년에 바뀝니다`, text: `2027년은 그 안에서 ${f.daeunNext.startYear - 2027 <= 3 ? '마무리를 준비하는' : '한창 이어 가는'} 해입니다.` } : null,
    me: `나를 나타내는 글자는 ${a.dayMaster.hangul}(${f.me.stem})입니다. 반가운 기운은 ${f.me.welcome.map((e) => EL[e]).join(', ')}, 부담이 되는 기운은 ${f.me.burden.map((e) => EL[e]).join(', ')}입니다.`,
  };
}
