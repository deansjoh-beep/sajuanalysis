import type { CatalogId } from '../productCatalog';

/**
 * 문답형 첫 화면의 질문 8개와 한 줄로 놓는 기타 질문 5개 — 되묻는 말, 단추 글, 이어지는 리포트.
 * 이름과 가격은 여기 적지 않고 productCatalog에서 읽는다. 대답 계산(answers.ts)은 무거워서 생일을 받을 때 따로 불러온다.
 */
export type TopicId = 'year' | 'move' | 'money' | 'love' | 'match' | 'work' | 'stuck' | 'self' | 'biz' | 'exam' | 'health' | 'house' | 'people';

export interface Topic {
  q: string;
  /** 기타 질문 줄에 놓을 짧은 이름. 없으면 여덟 가지 대표 질문 */
  short?: string;
  lead: string;
  /** 생일 입력 단추 */
  submit: string;
  product: CatalogId;
  /** 리포트에 더 담긴 것 */
  more: string[];
  buy: string;
  also?: { product: CatalogId; label: string };
}

const JOB = ['나에게 맞는 직업과 분야', '지금부터 할 일'];
const YEAR = ['열두 달마다 생길 일과 하면 좋은 일', '가장 좋은 달과 그달의 좋은 날', '돈, 일, 사람마다 때가 언제인지', '조심할 날과 그날 피할 일'];
const LIFE = ['돈, 일, 사랑, 건강을 나누어 본 풀이', '10년마다 바뀌는 긴 흐름 전체', '나를 움직이는 것과 가장 행복한 때', '적어 주신 고민에 대한 답'];
export const TOPICS: Record<TopicId, Topic> = {
  year: { q: '2027년, 나에게 어떤 해일까요?', lead: '같은 2027년도 사주에 따라 다릅니다.', submit: '내 2027년 보기', product: 'yearly2027Solo', more: YEAR, buy: '내 2027년 자세히 보기', also: { product: 'yearly2027', label: '운세캘린더도 함께 받기' } },
  move: { q: '회사를 옮겨도 될까요?', lead: '옮기기 좋은 때는 사람마다 다릅니다.', submit: '내 때 확인하기', product: 'jobCareer', more: ['2027년부터 2029년까지 해마다의 일 흐름', '옮길 때와 기다릴 때', ...JOB], buy: '옮길 때 자세히 보기' },
  money: { q: '돈이 왜 안 모일까요?', lead: '돈이 새는 곳은 성격에 따라 다릅니다.', submit: '이유 확인하기', product: 'jobCareer', more: ['내가 돈을 버는 방식과 지키는 방식', '2027년부터 2029년까지 해마다의 흐름', ...JOB], buy: '돈 흐름 자세히 보기' },
  love: { q: '언제 좋은 사람을 만날까요?', lead: '인연이 가까워지는 때를 함께 찾아보겠습니다.', submit: '내 인연 보기', product: 'loveMarriage', more: ['내가 사랑하는 방식과 매력', '2027년부터 2029년까지 해마다의 인연', '어울리는 배우자와 결혼의 때', '관계를 오래 이어 가는 방법'], buy: '내 인연 자세히 보기' },
  match: { q: '우리 둘, 잘 맞을까요?', lead: '먼저 본인의 정보를 넣어 주세요. 상대의 정보는 다음에 여쭙겠습니다.', submit: '다음', product: 'compat', more: ['별점 다섯 가지와 그 이유', '다툼이 되풀이되는 까닭과 푸는 방법', '2027년부터 2029년까지 둘의 흐름', '둘이 함께 해 볼 것'], buy: '우리 둘 자세히 보기' },
  work: { q: '나는 어떤 일을 잘할까요?', lead: '잘하는 일과 오래 할 수 있는 일을 함께 보겠습니다.', submit: '내 일 확인하기', product: 'jobCareer', more: ['타고난 일의 그릇', '2027년부터 2029년까지 일의 흐름', ...JOB], buy: '내 일 자세히 보기' },
  stuck: { q: '요즘 왜 이렇게 안 풀릴까요?', lead: '때의 문제인지, 다른 까닭이 있는지 보겠습니다.', submit: '까닭 확인하기', product: 'premium', more: ['10년마다 바뀌는 긴 흐름 전체', '돈, 일, 사랑, 건강을 나누어 본 풀이', '나를 움직이는 것과 가장 행복한 때', '적어 주신 고민에 대한 답'], buy: '내 흐름 자세히 보기' },
  self: { q: '나는 어떤 사람일까요?', lead: '타고난 성격과 마음이 편한 때를 보겠습니다.', submit: '나를 확인하기', product: 'premium', more: ['타고난 사주 전체 풀이', '10년마다 바뀌는 긴 흐름', '돈, 일, 사랑, 건강을 나누어 본 풀이', '나를 움직이는 것과 가장 행복한 때'], buy: '나에 대해 자세히 보기' },
  biz: { short: '사업', q: '내 사업을 시작해도 될까요?', lead: '시작하기 좋은 때와 맞는 방식을 함께 보겠습니다.', submit: '내 때 확인하기', product: 'jobCareer', more: ['2027년부터 2029년까지 해마다의 일 흐름', '벌일 때와 기다릴 때', ...JOB], buy: '사업의 때 자세히 보기' },
  exam: { short: '시험', q: '시험과 공부, 어떻게 준비할까요?', lead: '공부가 잘되는 방법은 사람마다 다릅니다.', submit: '내 방법 보기', product: 'yearly2027Solo', more: YEAR, buy: '내 2027년 자세히 보기' },
  health: { short: '건강', q: '건강을 위해 무엇을 챙길까요?', lead: '몸과 마음이 편해지는 생활을 보겠습니다.', submit: '챙길 것 보기', product: 'premium', more: LIFE, buy: '내 흐름 자세히 보기' },
  house: { short: '이사', q: '이사는 언제가 좋을까요?', lead: '2027년 열두 달 가운데 편한 때를 찾아보겠습니다.', submit: '좋은 때 보기', product: 'yearly2027Solo', more: YEAR, buy: '내 2027년 자세히 보기' },
  people: { short: '인간관계', q: '사람 사이가 왜 힘들까요?', lead: '편안한 사이와 지치는 사이를 나누어 보겠습니다.', submit: '까닭 확인하기', product: 'premium', more: LIFE, buy: '나에 대해 자세히 보기' },
};
const ALL_IDS = Object.keys(TOPICS) as TopicId[];
/** 대표 질문 여덟 가지 */
export const TOPIC_IDS = ALL_IDS.filter((id) => !TOPICS[id].short);
/** 한 줄로 놓는 기타 질문 */
export const MORE_IDS = ALL_IDS.filter((id) => TOPICS[id].short);
/** 대답을 들은 뒤 이어서 물어볼 만한 질문 */
export const NEXT: Record<TopicId, TopicId[]> = {
  year: ['move', 'money', 'love'], move: ['work', 'money', 'stuck'], money: ['work', 'year', 'move'], love: ['match', 'self', 'year'],
  match: ['love', 'self', 'year'], work: ['move', 'money', 'self'], stuck: ['year', 'self', 'move'], self: ['work', 'love', 'stuck'],
  biz: ['money', 'work', 'year'], exam: ['work', 'year', 'self'], health: ['stuck', 'year', 'self'], house: ['year', 'move', 'money'], people: ['self', 'love', 'stuck'],
};

// ── 직접 적은 질문 → 가장 가까운 질문 ──
const WORDS: Array<[TopicId, RegExp]> = [
  ['match', /궁합|잘 ?맞|우리 ?둘|이 ?사람|남자 ?친구|여자 ?친구|남친|여친|남편|아내|배우자|헤어진|재회/],
  ['house', /이사(?!람|로|님|진)|집을 ?(?:옮|사)|전세|월세/],
  ['biz', /사업|창업|가게|장사|개업/],
  ['exam', /시험|합격|자격증|공부|수능|입시/],
  ['health', /건강|아프|아파|병원|수면|잠을/],
  ['people', /인간 ?관계|친구|동료|상사|시댁|사람 ?(?:때문|사이)/],
  ['move', /이직|옮기|옮겨|옮길|퇴사|그만두|그만둘|전직/],
  ['money', /돈|재물|저축|투자|빚|수입|부자|월급|재테크/],
  ['love', /연애|결혼|인연|소개팅|좋은 사람|이성|사랑|솔로/],
  ['work', /무슨 일|어떤 일|직업|적성|진로|취업|취직|승진|직장|회사/],
  ['stuck', /안 ?풀|안 ?되|힘들|힘드|지쳤|지쳐|지친|막막|답답|우울|슬럼프|전성기|언제쯤|10년/],
  ['year', /2027|새해|내년|신년|올해|정미년|운세/],
  ['self', /나는|저는|성격|장점|강점|기질|어떤 사람/],
];
export const classify = (q: string): TopicId | null => WORDS.find(([, re]) => re.test(q))?.[0] ?? null;
/** 삶을 끝내고 싶다는 말에는 풀이 대신 도움받을 곳을 먼저 안내한다 */
export const isCrisis = (q: string): boolean => /죽고 ?싶|죽을까|자살|자해|살기 ?싫|사라지고 ?싶/.test(q);

// ── 인사말: 늦은 밤이 먼저, 그다음 1월 1일부터 설날까지 ──
const SEOLLAL: Record<number, string> = { 2027: '02-07', 2028: '01-27', 2029: '02-13' };
export function greeting(d: Date): string {
  const h = d.getHours();
  if (h >= 22 || h < 5) return '늦은 시간까지 고민이 많으셨나요?';
  const md = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return md <= (SEOLLAL[d.getFullYear()] ?? '01-31') ? '새해 복 많이 받으세요. 유아이 운세입니다.' : '잘 오셨습니다. 어떤 고민이든 괜찮습니다.';
}
