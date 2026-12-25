/**
 * 신년운세 리포트의 근거 — 다이어리와 같은 계산에서 달 별점·좋은 날·조심할 날·부딪히는 자리·대운 교체일을 뽑는다.
 * 별점과 날짜는 여기서만 정한다: 모델은 이 사실에 맞는 문장만 쓰고, 달마다 붙는 별점 줄은 코드가 찍는다.
 * 별점 규칙(monthStars)은 다이어리(scripts/diary/writer/facts.ts)와 같은 함수라 묶음 안에서 서로 어긋나지 않는다.
 */
import KoreanLunarCalendar from 'korean-lunar-calendar';
import type { SajuAnalysis } from '../analysis/schema';
import { buildProfile, daeunTimeline, type Natal } from './profile';
import { ganjiOfYear, KO, sipsin, STEMS, BRANCHES, type DayResult, type Element, type Rating } from './sajucal';

const STEM_EL: Record<string, Element> = Object.fromEntries([...STEMS].map((c, i) => [c, '木木火火土土金金水水'[i] as Element]));
const BRANCH_EL: Record<string, Element> = Object.fromEntries([...BRANCHES].map((c, i) => [c, '水土木木土火火土金金土水'[i] as Element]));
const WD = '일월화수목금토';
const GOOD_RATINGS: Rating[] = ['◎◎', '◎'];

const monthOf = (r: DayResult) => Number(r.date.slice(5, 7));
/** 달의 기둥 — 그달 절입 뒤 기준 */
export const monthPillarOf = (days: DayResult[], m: number): string => days.filter((r) => monthOf(r) === m).at(-1)!.month_p;
const pillarScore = (gz: string, w: Record<Element, number>) => w[STEM_EL[gz[0]]] + w[BRANCH_EL[gz[1]]];

/** 12달 별점(index 0 = 1월) — 달 기운이 맞는 순위(같으면 날 평균), ★5 1달·★4 4달·★3 3달·★2 4달 */
export function monthStars(days: DayResult[], w: Record<Element, number>): { stars: number[]; order: number[] } {
  const avg = (m: number) => { const rs = days.filter((r) => monthOf(r) === m); return rs.reduce((s, r) => s + r.score, 0) / rs.length; };
  const order = [...Array(12).keys()].map((i) => i + 1)
    .sort((a, b) => pillarScore(monthPillarOf(days, b), w) - pillarScore(monthPillarOf(days, a), w) || avg(b) - avg(a) || a - b);
  const byRank = [5, 4, 4, 4, 4, 3, 3, 3, 2, 2, 2, 2];
  return { stars: order.map((_, i) => byRank[order.indexOf(i + 1)]), order };
}

/** 음력 생일 → 양력(한국 음력) */
export function toSolarBirth(date: string, isLunar: boolean, isLeap: boolean): string {
  if (!isLunar) return date;
  const [y, m, d] = date.split('-').map(Number);
  const c = new KoreanLunarCalendar();
  if (!c.setLunarDate(y, m, d, isLeap)) throw new Error('음력 날짜 변환 실패');
  const s = c.getSolarCalendar();
  return `${s.year}-${String(s.month).padStart(2, '0')}-${String(s.day).padStart(2, '0')}`;
}

/** 십성 → 생활에서 벌어지는 일. scenes 는 달마다 다른 장면을 쓰게 돌려 가며 준다. day 는 그날 하면 좋은 일 / 피할 일. */
interface GodEvent { good: string; bad: string; goodScenes: string[]; badScenes: string[]; goodDay: string[]; badDay: string[] }
const EVENTS: Record<string, GodEvent> = {
  비견: {
    good: '뜻 맞는 동료와 힘을 합치는 일', bad: '고집이 부딪히거나 내 몫을 나눠야 하는 일',
    goodScenes: ['오래 연락이 뜸하던 친구가 같이 해 보자고 연락한다', '나와 똑같은 고민을 하는 사람을 만나 일이 쉬워진다', '모임에서 자연스럽게 내 편이 생긴다'],
    badScenes: ['서로 자기 방식이 맞다고 우기다 시간이 간다', '같이 한 일의 몫을 두고 서운해진다', '친한 사이라 대충 넘긴 약속이 문제가 된다'],
    goodDay: ['함께할 일 정하기', '오랜 친구에게 먼저 연락하기', '역할 나누기'], badDay: ['고집 겨루기', '"내가 맞다"고 끝까지 우기기', '친하다고 대충 약속하기'],
  },
  겁재: {
    good: '경쟁에서 앞서거나 사람 덕을 보는 일', bad: '사람 때문에 돈이 나가는 일',
    goodScenes: ['여럿이 신청한 자리에서 내가 뽑힌다', '경쟁자였던 사람이 일을 소개해 준다', '미루던 가격 흥정이 내 쪽으로 기운다'],
    badScenes: ['"금방 갚을게"라는 부탁을 받는다', '모임 회비와 경조사가 한꺼번에 몰린다', '분위기에 끌려 내가 계산하고 온다'],
    goodDay: ['신청서 내기', '가격 흥정하기', '경쟁이 있는 자리에 나서기'], badDay: ['돈 빌려주기', '보증이나 대신 결제해 주기', '분위기에 끌려 돈 내기'],
  },
  식신: {
    good: '내 솜씨로 결과를 내고 즐기는 일', bad: '일을 너무 벌여 몸이 지치는 일',
    goodScenes: ['취미로 하던 것을 사람들이 찾는다', '맛있는 자리와 여행 약속이 늘어난다', '손에 익은 일로 칭찬을 듣는다'],
    badScenes: ['하겠다고 한 일이 세 개를 넘어 주말이 사라진다', '늦은 저녁과 야식이 늘어 아침이 무겁다', '시작한 일은 많은데 끝난 일이 없다'],
    goodDay: ['내가 만든 것 보여 주기', '좋아하는 일에 시간 쓰기', '고마운 사람과 밥 먹기'], badDay: ['새 일 벌이기', '늦은 술자리', '과식과 무리한 일정'],
  },
  상관: {
    good: '말이나 글, 발표로 눈에 띄는 일', bad: '말이 앞서 윗사람이나 가족과 부딪히는 일',
    goodScenes: ['내가 쓴 글이나 의견이 여러 사람에게 퍼진다', '회의에서 던진 한마디가 채택된다', '새로운 방법을 내놓아 주목받는다'],
    badScenes: ['농담으로 한 말이 다르게 전해진다', '틀린 것을 바로잡다가 미운털이 박힌다', '홧김에 보낸 메시지를 지우고 싶어진다'],
    goodDay: ['발표하기', '글이나 의견 올리기', '새로운 방법 제안하기'], badDay: ['홧김에 메시지 보내기', '남의 실수를 그 자리에서 지적하기', '농담으로 속마음 말하기'],
  },
  편재: {
    good: '거래나 부수입처럼 뜻밖의 돈이 들어오는 일', bad: '큰돈이 갑자기 나가는 일',
    goodScenes: ['잊고 있던 돈이 돌아온다', '아는 사람이 거래를 연결해 준다', '팔려고 내놓은 것이 제값에 나간다'],
    badScenes: ['"너만 알고 있어"로 시작하는 투자 이야기를 듣는다', '차나 가전이 고장 나 목돈이 든다', '싸게 나왔다는 말에 필요 없는 것을 산다'],
    goodDay: ['거래와 협상', '안 쓰는 물건 팔기', '돈 되는 사람 소개받기'], badDay: ['투자 결정하기', '큰돈 보내기', '할인에 끌려 비싼 것 사기'],
  },
  정재: {
    good: '꾸준한 수입이 늘고 돈이 모이는 일', bad: '생활비와 고정비가 새는 일',
    goodScenes: ['다달이 들어오는 돈이 한 줄 늘어난다', '밀린 돈을 제때 받는다', '적금 하나를 끝까지 채운다'],
    badScenes: ['쓰지 않는 구독료가 몇 달째 빠져나간 것을 발견한다', '보험료나 관리비가 올라 있다', '작은 배달 주문이 모여 큰돈이 되어 있다'],
    goodDay: ['적금 들기', '밀린 돈 받기', '다달이 나가는 돈 한 줄 줄이기'], badDay: ['충동구매', '할부로 사기', '작은 배달 주문 여러 번 하기'],
  },
  편관: {
    good: '어려운 일을 맡아 인정받는 일', bad: '무리한 부탁과 마감에 쫓기는 일',
    goodScenes: ['아무도 안 맡으려던 일이 나에게 오고, 그 일로 이름이 알려진다', '급한 문제를 내가 해결한다', '부담스럽던 자리에서 오히려 실력이 드러난다'],
    badScenes: ['"이번만 좀 부탁해요"가 세 번째 이어진다', '마감 두 개가 같은 주에 겹친다', '긴장이 풀리지 않아 어깨와 목이 뭉친다'],
    goodDay: ['어려운 일 맡겠다고 말하기', '미룬 문제 부딪쳐 풀기', '운동 강도 높이기'], badDay: ['부탁에 그 자리에서 대답하기', '마감 겹쳐 잡기', '참고 버티기'],
  },
  정관: {
    good: '자리나 이름을 공식적으로 인정받는 일', bad: '규칙과 평가에 묶여 답답한 일',
    goodScenes: ['직함이나 역할이 하나 더 붙는다', '모임이나 일터에서 대표로 나서 달라는 말을 듣는다', '기다리던 심사나 결과가 좋게 나온다'],
    badScenes: ['절차를 다시 밟으라는 연락을 받는다', '윗사람이 세세한 것까지 확인한다', '내 뜻보다 규칙이 먼저인 자리에 앉는다'],
    goodDay: ['면접이나 보고 잡기', '공식 약속 잡기', '윗사람에게 할 말 꺼내기'], badDay: ['규칙 건너뛰기', '약속 시간 어기기', '윗사람 앞에서 따지기'],
  },
  편인: {
    good: '새로운 공부나 아이디어가 풀리는 일', bad: '생각이 많아 결정이 늦어지고 잠을 설치는 일',
    goodScenes: ['며칠 막혔던 문제가 산책하다 풀린다', '우연히 본 책이나 강의에 푹 빠진다', '남들이 지나친 허점을 내가 먼저 본다'],
    badScenes: ['새벽까지 검색만 하고 결정은 못 한다', '상대의 짧은 답장을 여러 번 다시 읽는다', '장바구니에 담아 둔 것을 두 달째 고민한다'],
    goodDay: ['공부 시작하기', '계획 종이에 쓰기', '혼자 생각할 시간 비워 두기'], badDay: ['밤늦게 결정하기', '같은 고민 되풀이하기', '혼자 짐작하고 끊어 내기'],
  },
  정인: {
    good: '윗사람의 도움을 받거나 서류가 풀리는 일', bad: '남에게 기대다 일이 늦어지는 일',
    goodScenes: ['먼저 묻지 않았는데 선배가 방법을 알려 준다', '미루던 자격증이나 증명서가 해결된다', '부모님이나 어른이 뜻밖의 도움을 준다'],
    badScenes: ['"알아서 해 주겠지" 하고 기다린 일이 그대로 있다', '서류 한 장이 빠져 두 번 걸음한다', '걱정하는 말이 간섭으로 들린다'],
    goodDay: ['밀린 서류 마무리하기', '선배에게 도움 청하기', '증명서나 자격증 신청하기'], badDay: ['읽지 않고 서명하기', '남이 해 주기만 기다리기', '서류 없이 말로만 약속하기'],
  },
};
/** 그 일이 생기는 까닭 — '왜냐하면' 문장의 재료. 들어오는 글자가 나를 나타내는 글자와 맺는 관계를 쉬운 말로 옮긴 것 */
const BECAUSE: Record<string, string> = {
  비견: '나를 나타내는 글자와 똑같은 종류의 글자가 들어와, 내 편도 늘고 고집도 세져요',
  겁재: '나와 닮았지만 욕심이 다른 글자가 들어와, 사람이 모이고 경쟁도 생겨요',
  식신: '내 힘을 밖으로 꺼내 쓰는 글자가 들어와, 하고 싶은 일이 늘고 체력도 그만큼 써요',
  상관: '속에 있던 말을 끌어내는 글자가 들어와, 말과 표현이 평소보다 세져요',
  편재: '크게 들고 나는 돈의 글자가 들어와, 돈의 움직임이 커져요',
  정재: '다달이 쓰고 모으는 돈의 글자가 들어와, 살림살이가 눈에 띄어요',
  편관: '나를 단련시키는 글자가 들어와, 맡는 일이 무거워져요',
  정관: '자리와 규칙을 뜻하는 글자가 들어와, 공식적인 일이 앞에 놓여요',
  편인: '혼자 깊이 생각하게 하는 글자가 들어와, 머리가 바빠져요',
  정인: '나를 키우고 돌보는 글자가 들어와, 어른과 서류가 내 편이 돼요',
};
/** 주말에는 면접·관공서 일을 할 수 없으니 바꿔 권한다 */
const WEEKEND: Record<string, string[]> = { 정관: ['어른과 식사 약속 잡기', '중요한 사람 만나기'], 정인: ['선배나 어른에게 도움 청하기', '낼 서류 미리 챙기기'] };
/** 원국 자리 → 부딪히거나 손잡을 때 움직이는 생활 영역 */
const SEATS: Array<[keyof Natal, string, string]> = [
  ['year', '태어난 해의 글자', '집안 어른·오래된 인연'],
  ['month', '태어난 달의 글자', '일터·부모 형제'],
  ['day', '태어난 날의 글자', '배우자나 가장 가까운 사람·내 몸'],
  ['hour', '태어난 시간의 글자', '자녀·아랫사람·앞으로의 계획'],
];
const CLASH = ['子午', '丑未', '寅申', '卯酉', '辰戌', '巳亥'];
const PAIR = ['子丑', '寅亥', '卯戌', '辰酉', '巳申', '午未'];
const isIn = (table: string[], a: string, b: string) => table.some((p) => p === a + b || p === b + a);

export interface FactDay { date: string; month: number; day: number; label: string; /** 그날 하면 좋은 일, 조심할 날이면 피할 일 */ act: string }
export interface MonthFact {
  month: number;
  ganzhi: string;
  /** 그달 두 글자가 나와 맺는 관계(십성) — 근거 섹션에만 쓴다 */
  gods: string[];
  stars: number;
  /** 이달 흐름이 시작되는 날(절입) */
  startDay: number;
  events: Array<{ tone: '반가움' | '부담' | '보통'; text: string; scene: string; because: string }>;
  clash: string[];
  pair: string[];
  good: FactDay[];
  caution: FactDay[];
}
/** 그 주제의 일이 생기는 달과, 그중 가장 나은 달·조심할 달. tone 은 그 달에 그 주제가 나에게 반가운지 */
interface TopicFact { months: number[]; best: number; bestTone: '반가움' | '부담' | '보통'; worst: number; worstTone: '반가움' | '부담' | '보통' }
export interface YearlyFacts {
  year: number;
  months: MonthFact[];
  bestMonth: number;
  hardestMonth: number;
  bestDays: FactDay[];
  worstDays: FactDay[];
  yearEvents: MonthFact['events'];
  /** 전년과 비교할 때 쓰는 전년의 일 */
  lastYearEvents: MonthFact['events'];
  yearClash: string[];
  yearPair: string[];
  daeunNow: { ganzhi: string; events: MonthFact['events'] };
  /** 그해 안에 10년 흐름이 바뀌면 그날과 새 흐름 */
  daeunChange: { date: string; label: string; ganzhi: string; events: MonthFact['events'] } | null;
  daeunNext: { ganzhi: string; startYear: number; events: MonthFact['events'] } | null;
  topics: { money: TopicFact; work: TopicFact; people: TopicFact };
  unknownTime: boolean;
  /** 나를 나타내는 글자, 반가운 기운·부담스러운 기운(센 순서) */
  me: { stem: string; welcome: Element[]; burden: Element[] };
}

export function buildYearlyFacts(
  analysis: SajuAnalysis,
  birth: { birthDate: string; isLunar: boolean; isLeap: boolean; unknownTime: boolean },
  year: number,
): YearlyFacts {
  const [yp, mp, dp, hp] = analysis.myeongsik.map((p) => p.ganzhi);
  const natal: Natal = { year: yp, month: mp, day: dp, hour: birth.unknownTime || hp === '??' ? null : hp };
  const timeline = daeunTimeline(toSolarBirth(birth.birthDate, birth.isLunar, birth.isLeap), analysis.daeun);
  const { profile, days: rated } = buildProfile({ natal, daeun: timeline, year });
  const days = rated.filter((r) => r.date.startsWith(`${year}-`)).sort((a, b) => (a.date < b.date ? -1 : 1));
  const w = profile.weights;

  const toneOf = (v: number) => (v > 0 ? '반가움' as const : v < 0 ? '부담' as const : '보통' as const);
  const godsOf = (gz: string) => sipsin(natal.day[0], gz).split('/').map((god, i) => ({ god, tone: toneOf(w[i === 0 ? STEM_EL[gz[0]] : BRANCH_EL[gz[1]]]) }));
  const used = new Map<string, number>(); // 같은 일이 여러 달에 나와도 장면은 다르게
  const eventsOf = (gz: string): MonthFact['events'] => {
    const seen = new Set<string>();
    return godsOf(gz).flatMap(({ god, tone }) => {
      const e = EVENTS[god];
      if (!e || seen.has(god)) return [];
      seen.add(god);
      const scenes = tone === '부담' ? e.badScenes : e.goodScenes;
      const n = used.get(god + tone) ?? 0;
      used.set(god + tone, n + 1);
      return [{ tone, text: tone === '보통' ? `${e.good} / ${e.bad}` : tone === '반가움' ? e.good : e.bad, scene: scenes[n % scenes.length], because: BECAUSE[god] }];
    });
  };
  const seatsOf = (table: string[], gz: string) =>
    SEATS.flatMap(([k, name, area]) => (natal[k] && isIn(table, natal[k]![1], gz[1]) ? [`${name}(${area})`] : []));
  const toDay = (r: DayResult): FactDay => {
    const month = monthOf(r), day = Number(r.date.slice(8, 10));
    const god = sipsin(natal.day[0], r.ganji).split('/')[0];
    const wd = WD[new Date(`${r.date}T00:00:00Z`).getUTCDay()];
    const acts = r.rating === '▲▲' ? EVENTS[god].badDay : ((wd === '토' || wd === '일') && WEEKEND[god]) || EVENTS[god].goodDay;
    return { date: r.date, month, day, label: `${month}월 ${day}일(${wd})`, act: acts[(month + day) % acts.length] };
  };
  const chrono = (rs: DayResult[]) => rs.slice(0, 3).sort((a, b) => (a.date < b.date ? -1 : 1)).map(toDay);

  const { stars, order } = monthStars(days, w);
  const months = stars.map((s, i): MonthFact => {
    const month = i + 1;
    const rs = days.filter((r) => monthOf(r) === month);
    const gz = monthPillarOf(days, month);
    return {
      month,
      ganzhi: gz,
      gods: godsOf(gz).map((g) => g.god),
      stars: s,
      startDay: Number(rs.find((r) => r.month_p === gz)!.date.slice(8, 10)),
      events: eventsOf(gz),
      clash: seatsOf(CLASH, gz),
      pair: seatsOf(PAIR, gz),
      good: chrono(rs.filter((r) => GOOD_RATINGS.includes(r.rating)).sort((a, b) => b.score - a.score || (a.date < b.date ? -1 : 1))),
      caution: chrono(rs.filter((r) => r.rating === '▲▲').sort((a, b) => a.score - b.score || (a.date < b.date ? -1 : 1))),
    };
  });

  // 한 해 최고·최저 날 — 다이어리와 같게 한 달에 하루씩 5일
  const pick5 = (rs: DayResult[]) => {
    const out: DayResult[] = [];
    for (const r of rs) if (out.length < 5 && !out.some((x) => monthOf(x) === monthOf(r))) out.push(r);
    return out.map(toDay);
  };
  const byScore = (rating: Rating, dir: 1 | -1) => days.filter((r) => r.rating === rating).sort((a, b) => dir * (a.score - b.score) || (a.date < b.date ? -1 : 1));

  // 주제별로 가장 좋은 달과 조심할 달 — 그 주제의 기운이 들어오는 달만 놓고 순위를 본다
  const topicOf = (names: string[]): TopicFact => {
    const has = (m: number) => godsOf(months[m - 1].ganzhi).filter((g) => names.includes(g.god));
    const hit = order.filter((m) => has(m).length > 0);
    // 같은 주제가 반가운 달을 앞에 — 별점이 높아도 그 주제가 부담이면 '좋은 달'이라고 하지 않는다
    const rank = (m: number) => Math.max(...has(m).map((g) => ({ 반가움: 1, 보통: 0, 부담: -1 })[g.tone]));
    const list = [...hit].sort((a, b) => rank(b) - rank(a) || order.indexOf(a) - order.indexOf(b));
    const best = list[0], worst = list[list.length - 1];
    const tone = (m: number) => toneOf(rank(m));
    return { months: [...hit].sort((a, b) => a - b), best, bestTone: tone(best), worst, worstTone: tone(worst) };
  };

  const elementsBy = (f: (v: number) => boolean) =>
    (Object.entries(w) as Array<[Element, number]>).filter(([, v]) => f(v)).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([e]) => e);

  const jan1 = `${year}-01-01`;
  const cur = Math.max(0, timeline.filter(([d]) => d <= jan1).length - 1);
  const next = timeline[cur + 1] ?? null;
  const changes = next && next[0].startsWith(`${year}-`) ? next : null;
  const yearGz = days[days.length - 1].year_p;
  return {
    year,
    months,
    bestMonth: order[0],
    hardestMonth: order[11],
    bestDays: pick5(byScore('◎◎', -1)),
    worstDays: pick5(byScore('▲▲', 1)),
    yearEvents: eventsOf(yearGz),
    lastYearEvents: eventsOf(ganjiOfYear(year - 1)),
    yearClash: seatsOf(CLASH, yearGz),
    yearPair: seatsOf(PAIR, yearGz),
    daeunNow: { ganzhi: timeline[cur][1], events: eventsOf(timeline[cur][1]) },
    daeunChange: changes
      ? { date: changes[0], label: `${Number(changes[0].slice(5, 7))}월 ${Number(changes[0].slice(8, 10))}일`, ganzhi: changes[1], events: eventsOf(changes[1]) }
      : null,
    daeunNext: next ? { ganzhi: next[1], startYear: Number(next[0].slice(0, 4)), events: eventsOf(next[1]) } : null,
    unknownTime: natal.hour === null,
    me: {
      stem: natal.day[0],
      welcome: elementsBy((v) => v > 0),
      burden: elementsBy((v) => v < 0),
    },
    topics: { money: topicOf(['정재', '편재']), work: topicOf(['정관', '편관', '식신', '상관']), people: topicOf(['비견', '겁재', '정인', '편인']) },
  };
}

const starText = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n);
const eventText = (es: MonthFact['events'], scene = false) => es.map((e) => `${e.text}[${e.tone}]${scene ? ` (장면 소재: ${e.scene})` : ''}`).join(' + ');
const daysText = (ds: FactDay[]) => ds.map((d) => `${d.label} ${d.act}`).join(' / ') || '없음';
/** 질문의 답이 되는 달 — 모델이 주제를 섞지 않게(이직을 돈 기준으로 답하는 등) 코드가 정해 준다 */
const answerText = (f: YearlyFacts, t: TopicFact, no: string) => {
  if (t.bestTone === '부담') return no;
  const good = f.months.find((m) => m.month === t.best)?.good ?? [];
  return `답은 ${t.best}월. 그달의 좋은 날 ${good.map((d) => d.label).join(', ')}`;
};

const topicText = (t: TopicFact) => [
  t.bestTone === '부담' ? `이 주제의 일이 생기는 ${t.months.join('·')}월이 모두 [부담]. 지키는 달. 그중 가장 덜한 달 ${t.best}월` : `좋은 달 ${t.best}월`,
  t.worstTone === '부담' ? `가장 조심할 달 ${t.worst}월` : `크게 나쁜 달은 없음, 속도를 늦출 달 ${t.worst}월`,
].join('. ');

/** 프롬프트에 넣는 계산 결과 */
export function yearlyFactsText(f: YearlyFacts): string {
  const seats = (clash: string[], pair: string[]) =>
    [clash.length ? `부딪힘: ${clash.join(', ')}` : '', pair.length ? `손잡음: ${pair.join(', ')}` : ''].filter(Boolean).join(' | ');
  return [
    `한 해 전체: ${eventText(f.yearEvents)}${f.yearClash.length + f.yearPair.length ? ` | ${seats(f.yearClash, f.yearPair)}` : ''}`,
    `비교용 ${f.year - 1}년: ${eventText(f.lastYearEvents)}`,
    `상반기(1~6월) 별점: ${f.months.slice(0, 6).map((m) => `${m.month}월 ${m.stars}개`).join(', ')} / 하반기(7~12월) 별점: ${f.months.slice(6).map((m) => `${m.month}월 ${m.stars}개`).join(', ')}`,
    `가장 좋은 달: ${f.bestMonth}월 / 가장 조심할 달: ${f.hardestMonth}월`,
    `돈: ${topicText(f.topics.money)}`,
    `일: ${topicText(f.topics.work)}`,
    `사람: ${topicText(f.topics.people)}`,
    `질문이 이직·승진·사업·시험·일이면 '일'로 답한다: ${answerText(f, f.topics.work, '올해는 옮기지 않는 쪽이 낫다')}`,
    `질문이 저축·투자·집·모아 둔 돈이면 '돈'으로 답한다: ${answerText(f, f.topics.money, '올해는 옮기지 않고 그대로 둔다')}`,
    `질문이 연애·결혼·가족·동료면 '사람'으로 답한다: ${answerText(f, f.topics.people, '올해는 서두르지 않는 쪽이 낫다')}`,
    `한 해 최고의 날(좋은 순서, 하면 좋은 일): ${daysText(f.bestDays)}`,
    `한 해 가장 조심할 날(센 순서, 피할 일): ${daysText(f.worstDays)}`,
    `지금 10년 흐름: ${eventText(f.daeunNow.events)}`,
    f.daeunChange
      ? `10년 흐름이 바뀌는 날: ${f.year}년 ${f.daeunChange.label}. 그 전날까지는 지금 10년 흐름의 마무리이고, 새 흐름은 이날부터다. 새 흐름: ${eventText(f.daeunChange.events)}`
      : `10년 흐름은 ${f.year}년 안에 바뀌지 않는다.${f.daeunNext ? ` 다음 흐름은 ${f.daeunNext.startYear}년부터: ${eventText(f.daeunNext.events)}` : ''}`,
    f.unknownTime ? '태어난 시간을 모른다. chart 섹션 끝에 "태어난 시간을 알면 더 자세히 볼 수 있어요."를 한 번만 쓴다.' : '태어난 시간을 안다. 시간을 알면 더 볼 수 있다는 말은 쓰지 않는다.',
    '',
    ...f.months.map((m) =>
      [
        `${m.month}월 ${m.ganzhi} ${starText(m.stars)}`,
        eventText(m.events, true),
`이유: ${m.clash.length ? `이달의 글자가 ${m.clash.join(', ')}와 정면으로 부딪힌다` : m.events[m.month % m.events.length].because}${m.pair.length ? `. 그리고 이달의 글자가 ${m.pair.join(', ')}와 손을 잡는다` : ''}`,
        `좋은 날(하면 좋은 일): ${daysText(m.good)}`,
        `조심할 날(피할 일): ${daysText(m.caution)}`,
      ].join(' | ')),
  ].join('\n');
}

const GOD_HANJA: Record<string, string> = { 비견: '比肩', 겁재: '劫財', 식신: '食神', 상관: '傷官', 편재: '偏財', 정재: '正財', 편관: '偏官', 정관: '正官', 편인: '偏印', 정인: '正印' };
const EL_PLAIN: Record<Element, string> = { 木: '나무', 火: '불', 土: '흙', 金: '쇠', 水: '물' };
const hangul = (gz: string) => [...gz].map((c) => KO[c]).join('');

/** 근거 섹션 — 용어와 계산을 섞어 쓰면 틀리기 쉬워 모델에게 맡기지 않고 계산값으로 쓴다 */
export function groundsSection(f: YearlyFacts): string {
  const gods = [...new Set(f.months.flatMap((m) => m.gods))];
  const els = (es: Element[]) => es.map((e) => `${EL_PLAIN[e]}(${e})`).join(', ');
  return [
    '[SECTION] glossary [TITLE] 근거가 궁금한 분께 [SUMMARY] 별점과 날짜는 이렇게 나왔어요 [CONTENT]',
    '**별점과 날짜**',
    `나를 나타내는 글자(일간)는 ${f.me.stem}(${KO[f.me.stem]})이에요. 여덟 글자의 균형을 보면 나에게 반가운 기운은 ${els(f.me.welcome)}, 부담스러운 기운은 ${els(f.me.burden)}이에요.`,
    '별점은 그달에 들어오는 두 글자가 반가운 기운에 가까운 순서로 매겼어요. 별 다섯 개가 한 달, 네 개가 네 달, 세 개가 세 달, 두 개가 네 달이에요. 좋은 날과 조심할 날도 하루하루의 글자를 같은 기준으로 견주어 골랐어요.',
    '',
    '**달마다 들어오는 글자**',
    ...f.months.map((m) => `- ${m.month}월 ${m.ganzhi}(${hangul(m.ganzhi)}): ${[...new Set(m.gods)].join('·')}${m.clash.length ? `. ${m.clash.map((c) => c.split('(')[0]).join(', ')}와 부딪힘(충)` : ''}${m.pair.length ? `. ${m.pair.map((c) => c.split('(')[0]).join(', ')}와 손잡음(합)` : ''}`),
    '',
    '**위에 나온 이름의 뜻**',
    ...gods.map((g) => `- ${g}(${GOD_HANJA[g]}): ${BECAUSE[g].split(', ').slice(1).join(', ')}.`),
    '',
    '**10년 흐름(대운)**',
    f.daeunChange
      ? `${f.year}년 ${f.daeunChange.label}에 ${f.daeunNow.ganzhi}(${hangul(f.daeunNow.ganzhi)}) 대운에서 ${f.daeunChange.ganzhi}(${hangul(f.daeunChange.ganzhi)}) 대운으로 바뀌어요.`
      : `지금은 ${f.daeunNow.ganzhi}(${hangul(f.daeunNow.ganzhi)}) 대운이고, ${f.year}년 안에는 바뀌지 않아요.`,
    '[END]',
  ].join('\n');
}

const MONTH_RE = /(\[MONTH_START\]\s*(\d{1,2})월[^\[]*\[MONTH_CONTENT\])([\s\S]*?)(\[MONTH_END\])/g;

/** 모델이 쓴 글에 별점·날짜 줄을 계산값으로 찍고, 작업용 글자를 지운다. 두 번 돌려도 결과가 같다. */
export function applyYearlyFacts(text: string, f: YearlyFacts): string {
  const first = text.indexOf('[MONTH_START]');
  if (first >= 0 && !/\[SECTION\]\s*monthly/.test(text)) // 달 블록만 쓰고 섹션 머리를 빠뜨린 경우
    text = `${text.slice(0, first)}[SECTION] monthly [TITLE] Part III. 달마다 생길 일 [SUMMARY] 가장 좋은 달은 ${f.bestMonth}월, 가장 조심할 달은 ${f.hardestMonth}월이에요 [CONTENT]\n${text.slice(first).replace(/\[MONTH_END\]\s*(?=\[SECTION\])/, '[MONTH_END]\n[END]\n\n')}`;
  // 섹션이 하나도 없는 깨진 글에는 붙이지 않는다 — '파싱 실패' 판정을 가리지 않게
  if (/\[SECTION\]/.test(text)) text = `${text.replace(/\[SECTION\]\s*glossary[\s\S]*$/, '').trimEnd()}\n\n${groundsSection(f)}`;
  return text
    .replace(/결론부터 말(?:씀드리면|씀드릴게요|하면|할게요)[,.]?\s*/g, '')
    .replace(/절대로?\s+(?=[^.\n]{0,30}(?:마세요|말고|않))/g, '')
    .replace(/\[\s*\/?\s*SUB\s*\][ \t]*(?:question|concern)?[ \t]*/gi, '')
    .replace(/^[ \t]*제목:\s*["“]?(.*?)["”]?[ \t]*$/gm, '**$1**')
    .replace(MONTH_RE, (_all, head: string, n: string, body: string, end: string) => {
      const m = f.months[Number(n) - 1];
      if (!m) return `${head}${body}${end}`;
      const lines = body.trim().split('\n').filter((l) => !/^\s*\**\s*(?:별점|[★☆])/.test(l));
      const short = (ds: FactDay[]) => ds.map((d) => d.label.replace(/^\d+월 /, '')).join(', ');
      const facts = [starText(m.stars), m.good.length ? `좋은 날 ${short(m.good)}` : '', m.caution.length ? `조심할 날 ${short(m.caution)}` : ''].filter(Boolean).join(' · ');
      return `${head}\n${lines[0].trim()}\n\n${facts}\n\n${lines.slice(1).join('\n').trim()}\n${end}`;
    });
}

/** 다시 써야 하는 문제 — heavy 는 하나만 있어도 다시 쓴다 */
export function checkYearlyText(text: string, f: YearlyFacts): Array<{ message: string; heavy: boolean }> {
  const out: Array<{ message: string; heavy: boolean }> = [];
  const body = text.split(/\[SECTION\]\s*glossary/)[0];
  const count = (re: RegExp) => (body.match(re) ?? []).length;

  // 날짜: 계산에 없는 날짜나 틀린 요일
  const known = new Map<string, FactDay>();
  for (const d of [...f.months.flatMap((m) => [...m.good, ...m.caution]), ...f.bestDays, ...f.worstDays]) known.set(`${d.month}/${d.day}`, d);
  const plain = new Set([...f.months.map((m) => `${m.month}/${m.startDay}`), ...(f.daeunChange ? [`${Number(f.daeunChange.date.slice(5, 7))}/${Number(f.daeunChange.date.slice(8, 10))}`] : [])]);
  if (f.daeunChange) { // 교체 전날("12월 2일까지")도 맞는 말이다
    const p = new Date(Date.parse(`${f.daeunChange.date}T00:00:00Z`) - 86_400_000);
    plain.add(`${p.getUTCMonth() + 1}/${p.getUTCDate()}`);
  }
  const wrong = new Set<string>();
  const check = (m: number, d: number, wd?: string) => {
    const k = known.get(`${m}/${d}`);
    if (!k && !plain.has(`${m}/${d}`)) wrong.add(`${m}월 ${d}일`);
    else if (k && wd && !k.label.endsWith(`(${wd})`)) wrong.add(`${m}월 ${d}일(${wd})`);
  };
  const DAY = /(?:(\d{1,2})월\s*)?(?<!\d)(\d{1,2})(?:\s*[~∼-]\s*(\d{1,2}))?일(?:\(([일월화수목금토])\))?(?!\s*(?:동안|간|치|만에|정도|안에|이내|째|전에|뒤|후|에 한 번))/g;
  const scan = (s: string, month: number | null) => {
    for (const x of s.matchAll(DAY)) {
      const m = x[1] ? Number(x[1]) : month;
      if (!m) continue;
      check(m, Number(x[2]), x[3] ? undefined : x[4]);
      if (x[3]) check(m, Number(x[3]), x[4]);
    }
  };
  scan(body.replace(MONTH_RE, ''), null);
  const blocks = [...body.matchAll(MONTH_RE)];
  for (const b of blocks) scan(b[3], Number(b[2]));
  if (wrong.size) out.push({ heavy: true, message: `계산에 없는 날짜·요일: ${[...wrong].join(', ')} → [계산된 근거]의 날짜만 쓸 것` });
  if (f.daeunChange && !body.includes(f.daeunChange.label)) out.push({ heavy: true, message: `10년 흐름이 바뀌는 날(${f.year}년 ${f.daeunChange.label})이 본문에 없음` });
  const otherYear = [...body.matchAll(/(20\d\d)년\s*\d{1,2}월\s*\d{1,2}일/g)].filter((x) => Number(x[1]) !== f.year && Number(x[1]) >= f.year - 1).map((x) => x[0]);
  if (otherYear.length) out.push({ heavy: true, message: `해가 틀린 날짜: ${[...new Set(otherYear)].join(', ')} → 계산된 날짜는 모두 ${f.year}년` });
  if (/(?:해|달|날)["”']?로 (?:쓰면|써야|쓰지)|계산된 근거|\[(?:부담|반가움)\]/.test(body)) out.push({ heavy: true, message: '작성 지침을 본문에 옮겨 씀 → 지울 것' });
  if (/(?:질문|고민|직업|정보)[^.\n]{0,12}(?:없어|비어 있|입력되지|입력하지|미입력)/.test(body)) out.push({ heavy: true, message: '입력이 없다는 양해 문장 → 지우고 바로 내용으로 시작할 것' });

  const titles = blocks.map((b) => b[3].trim().split('\n')[0]);
  const vague = titles.filter((t) => /기운|흐름이/.test(t)).length;
  if (vague) out.push({ heavy: false, message: `월 제목 ${vague}개가 기운 설명 → 겪을 일과 할 일로 쓸 것` });
  const noDate = blocks.filter((b) => ![...b[3].split('\n').filter((l) => !/^[★☆]/.test(l)).join('\n').matchAll(DAY)].length).length;
  if (noDate) out.push({ heavy: false, message: `날짜를 넣은 조언이 없는 달 ${noDate}개` });
  const formal = count(/니다[.!?"”’]/g);
  if (formal > 5) out.push({ heavy: true, message: `합니다체 ${formal}문장 → 해요체로 쓸 것` });
  const hedge = count(/수 (?:도 )?있(?:어|습|으|는)|가능성/g);
  if (hedge > 20) out.push({ heavy: false, message: `흐린 표현("~할 수 있어요", "가능성") ${hedge}번 → 10번 이하로 분명하게 쓸 것` });
  for (const word of ['정리', '점검', '신중', '안정', '한 박자', '챙기']) {
    const n = count(new RegExp(word, 'g'));
    if (n > 10) out.push({ heavy: false, message: `"${word}" ${n}번 반복 → 10번 이하로, 구체적인 행동으로 바꿀 것` });
  }
  const copied = count(/쪽으로 (?:가장 )?(?:좋은|조심)|반가운|들어오는 (?:달|해)|흐름이? (?:겹|동시|함께)|부딪히는 자리|분류돼|(?:날|달)로 (?:잡혀|꼽혀)|별(?:점이)? ?(?:한|두|세|네|다섯) ?개/g);
  if (copied > 6) out.push({ heavy: false, message: `계산 자료 말투를 옮긴 표현("~쪽으로 좋은 날", "반가운 ~", "들어오는 달") ${copied}번 → 생활 장면으로 바꿀 것` });
  const crowded = blocks.filter((b) => [...(b[3].split('이렇게 하세요')[1] ?? '').matchAll(DAY)].length > 3).length;
  if (crowded > 2) out.push({ heavy: false, message: `조언에 날짜를 4개 넘게 나열한 달 ${crowded}개 → 가장 중요한 날 1~2개만 남길 것` });
  const absolute = count(/절대(?!적)|무조건|결론부터/g);
  if (absolute) out.push({ heavy: false, message: `"절대·무조건·결론부터" ${absolute}번 → 쓰지 말 것` });
  if (/\[SUMMARY\]\s*(?:이 사람을 한 줄로|꼭 지킬 한 가지|한 해를 한 줄로|가장 중요한 답 한 줄)\s*\[/.test(body)) out.push({ heavy: true, message: '요약 자리에 안내 문구가 그대로 남음 → 실제 내용으로 쓸 것' });
  if (!f.unknownTime && /태어난 시간을 알면/.test(body)) out.push({ heavy: true, message: '태어난 시간을 아는 고객인데 모른다고 씀 → 지울 것' });
  const prose = body.replace(/^\s*\|.*\|\s*$/gm, ''); // 원국표 머리글은 용어가 있어도 된다
  const terms = ['원국', '용신', '월지', '일지', '지살', '역마', '입고', '십성', '신강', '신약', '희신', '조후', '격국', '천간', '대운', '세운'].filter((t) => prose.includes(t));
  if (terms.length) out.push({ heavy: false, message: `본문에 남은 사주 용어: ${terms.join(', ')} → 생활 언어로 바꿀 것` });
  return out;
}
