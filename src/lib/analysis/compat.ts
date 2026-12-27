/**
 * 궁합 판정 — 두 사람의 명식을 견주어 별점·이유·3년 흐름을 계산한다(결정론, LLM 미사용).
 *
 * 리포트의 별점과 연도 판정은 전부 여기서 나온다. AI는 이 결과를 풀어 쓰기만 한다
 * (같은 두 사람이면 언제 만들어도 같은 별점이 나와야 한다).
 *
 * 재료는 전통 궁합의 네 가지다:
 *   일간끼리(말과 마음) · 일지끼리(함께 사는 생활) · 월지·년지끼리(생활 박자·띠) · 서로의 용신을 상대가 갖고 있는지(도움)
 * 강약·용신·조후는 규칙 엔진(`./rules`) 값을 그대로 쓴다(driveProfile과 같은 원칙).
 *
 * 성별에 따라 다르게 보지 않는다 — "상대가 나에게 어떤 사람인지"는 일간 관계만으로 읽는다.
 * 문구는 본문에 옮겨도 되도록 생활 언어로만 쓴다(서술 원칙 v3). 정식 용어는 terms에만 둔다.
 */
import {
  calculateDeity, getHongyeom, getYukhap, hanjaToHangul,
  isChung, isGwimun, isHae, isHyeong, isPa, isWonjin,
} from '../../utils/saju.js';
import { THREE_YEAR_FLOW } from '../../constants/reportYears.js';
import type { SajuAnalysis } from './schema.js';
import {
  CONTROLS, PRODUCED_BY, PRODUCES, STEM_ELEMENT, branchMainStem, type Ohaeng,
} from './rules/tables.js';

// ── 관계 단계(입력 화면과 공유) ──

export const COMPAT_RELATIONSHIPS = ['썸·관심 있는 사이', '연애 중', '결혼 준비 중', '부부'] as const;
export type CompatRelationship = (typeof COMPAT_RELATIONSHIPS)[number];
export const isCompatRelationship = (v: unknown): v is CompatRelationship =>
  (COMPAT_RELATIONSHIPS as readonly unknown[]).includes(v);

// ── 글자끼리의 관계 ──

export type BranchLink = '육합' | '반합' | '같은 글자' | '충' | '형' | '해' | '원진' | '귀문' | '파';

const SAMHAP = ['申子辰', '巳酉丑', '寅午戌', '亥卯未'];

/** 두 지지의 관계 — 끌어당기는 것부터, 그다음 부딪히는 것(센 순) */
export const branchLinks = (a: string, b: string): BranchLink[] => {
  const out: BranchLink[] = [];
  if (getYukhap(a, b)) out.push('육합');
  if (a !== b && SAMHAP.some((g) => g.includes(a) && g.includes(b))) out.push('반합');
  if (a === b) out.push('같은 글자');
  if (isChung(a, b)) out.push('충');
  if (a !== b && (isHyeong(a, b) || isHyeong(b, a))) out.push('형');
  if (isHae(a, b)) out.push('해');
  if (isWonjin(a, b)) out.push('원진');
  if (isGwimun(a, b)) out.push('귀문');
  if (isPa(a, b)) out.push('파');
  return out;
};

const STEM_HAP = ['甲己', '乙庚', '丙辛', '丁壬', '戊癸'];
export type StemLink = '합' | '같은 기운' | '내가 돕는 쪽' | '상대가 돕는 쪽' | '내가 누르는 쪽' | '상대가 누르는 쪽';

export const stemLink = (me: string, you: string): StemLink => {
  if (STEM_HAP.some((p) => p.includes(me) && p.includes(you) && me !== you)) return '합';
  const [m, y] = [STEM_ELEMENT[me], STEM_ELEMENT[you]];
  if (m === y) return '같은 기운';
  if (PRODUCES[m] === y) return '내가 돕는 쪽';
  if (PRODUCED_BY[m] === y) return '상대가 돕는 쪽';
  return CONTROLS[m] === y ? '내가 누르는 쪽' : '상대가 누르는 쪽';
};

// ── 문구표 ──

const STEM_TEXT: Record<StemLink, string> = {
  합: '두 사람을 나타내는 글자가 서로 끌어당기는 짝이다. 처음 만났을 때부터 편하고, 의견이 달라도 결국 한쪽으로 모인다',
  '같은 기운': '두 사람은 생각하는 방식이 비슷하다. 설명을 길게 하지 않아도 알아듣지만, 고집을 부리는 지점도 같아서 둘 다 물러서지 않을 때가 있다',
  '내가 돕는 쪽': '고객이 먼저 챙기고 맞춰 주는 쪽이다. 상대는 고객 덕분에 힘을 얻고, 고객은 해 준 만큼 돌아오지 않는다고 느끼는 날이 있다',
  '상대가 돕는 쪽': '상대가 먼저 챙기고 맞춰 주는 쪽이다. 고객은 상대 곁에서 힘을 얻고, 상대는 혼자만 애쓴다고 느끼는 날이 있다',
  '내가 누르는 쪽': '결정할 때 고객이 이끄는 쪽이 되기 쉽다. 고객은 답답해서 말한 것인데 상대는 지적으로 듣는 일이 생긴다',
  '상대가 누르는 쪽': '결정할 때 상대가 이끄는 쪽이 되기 쉽다. 상대는 걱정해서 말한 것인데 고객은 간섭으로 듣는 일이 생긴다',
};

/** 배우자 자리(일지)끼리 — 함께 지내는 생활 */
const HOME_TEXT: Record<BranchLink, string> = {
  육합: '자고 먹고 쉬는 방식이 자연스럽게 맞춰진다. 여행을 가거나 같이 살아도 서로 눈치를 덜 본다',
  반합: '같은 목표가 있을 때 손발이 잘 맞는다. 집 구하기나 돈 모으기처럼 함께 정한 일이 있으면 더 가까워진다',
  '같은 글자': '쉬는 방식과 생활 습관이 닮았다. 편하지만 둘 다 미루는 일은 아무도 하지 않게 된다',
  충: '생활 방식이 정반대다. 잠드는 시간, 정리하는 습관, 주말을 보내는 방법이 달라서 규칙을 말로 정해야 편해진다',
  형: '서로 고쳐 주려다 상처를 주기 쉽다. 맞는 말이라도 말투 때문에 다툼이 길어진다',
  해: '서운한 일을 바로 말하지 않고 쌓아 두기 쉽다. 작은 약속을 어긴 일이 오래 남는다',
  원진: '많이 끌리는데 이유 없이 미운 날도 있다. 떨어져 있으면 보고 싶고 붙어 있으면 다투는 일이 되풀이된다',
  귀문: '상대의 표정과 말투를 예민하게 읽는다. 잘 알아주는 장점이 있고, 짐작만으로 속상해지는 단점이 있다',
  파: '잘 진행하던 계획이 사소한 일로 틀어지기 쉽다. 약속은 날짜와 시간까지 정해 두는 편이 낫다',
};
const HOME_NONE = '생활 방식에서 크게 끌어당기거나 부딪히는 점이 없다. 처음에는 밋밋해도 규칙을 정하면 오래 편하게 간다';

/** 태어난 달끼리 — 일과 가족을 대하는 생활 박자 */
const PACE_TEXT: Record<'good' | 'bad' | 'none', string> = {
  good: '일하는 때와 쉬는 때의 박자가 잘 맞는다. 서로의 회사 일과 가족 일을 이해하기 쉽다',
  bad: '바쁜 때와 쉬고 싶은 때가 어긋나기 쉽다. 회사 일이나 양쪽 가족 일로 일정이 부딪힐 수 있다',
  none: '일과 가족을 대하는 박자는 무난하다. 특별히 도와주지도 방해하지도 않는다',
};

/** 상대가 나에게 어떤 사람인가 — 내 일간에서 본 상대 일간(십성) */
export const ROLE: Record<string, string> = {
  비견: '친구처럼 편한 사람. 취향과 속도가 비슷하지만 서로 양보를 기다리다 결정이 늦어질 수 있다',
  겁재: '지기 싫은 마음을 깨우는 사람. 함께 있으면 의욕이 나지만 사소한 일로 겨루게 된다',
  식신: '자꾸 챙겨 주고 싶은 사람. 맛있는 것을 보면 생각나고, 함께 있으면 말이 많아진다',
  상관: '속마음을 다 꺼내게 만드는 사람. 재미있고 솔직해지지만 말이 세게 나가기 쉽다',
  편재: '함께 있으면 새로운 일을 벌이고 싶어지는 사람. 데이트가 즐겁고 돈도 같이 잘 쓴다',
  정재: '책임지고 아껴 주고 싶은 사람. 만날수록 앞으로의 계획을 구체적으로 세우게 된다',
  편관: '긴장되면서도 눈길이 가는 사람. 나를 부지런하게 만들지만 눈치를 보게 될 때도 있다',
  정관: '믿음이 가고 잘 보이고 싶은 사람. 함께 있으면 말과 행동을 바르게 하려고 한다',
  편인: '내 생각을 깊게 만드는 사람. 말없이도 통하는 느낌이 있지만 속을 알기 어려울 때가 있다',
  정인: '기대고 싶은 사람. 힘든 날 먼저 떠오르지만 지나치게 의지하면 상대가 지친다',
};

/** 일간별 연애 방식 — 마음을 보이는 법 / 다툴 때 */
const STYLE: Record<string, { love: string; fight: string }> = {
  甲: { love: '좋아하면 먼저 연락하고 약속도 먼저 잡는다', fight: '옳고 그름부터 따지고, 먼저 사과하는 것을 어려워한다' },
  乙: { love: '상대의 취향을 기억했다가 맞춰 준다', fight: '겉으로는 괜찮다고 하고 며칠 뒤에 서운했다고 말한다' },
  丙: { love: '좋은 감정을 숨기지 않고 바로 표현한다', fight: '크게 화를 내지만 금방 풀리고 먼저 말을 건다' },
  丁: { love: '한 사람에게 집중하고 작은 일까지 챙긴다', fight: '말수가 줄고, 알아주기를 기다린다' },
  戊: { love: '표현은 적어도 약속을 꾸준히 지킨다', fight: '대답을 미루고 시간이 지나기를 기다린다' },
  己: { love: '생활에 필요한 것을 조용히 챙겨 준다', fight: '지난 일까지 기억해 두었다가 한꺼번에 말한다' },
  庚: { love: '돌려 말하지 않고, 한번 마음먹으면 끝까지 지킨다', fight: '결론부터 말하고 빨리 끝내려고 한다' },
  辛: { love: '기준이 분명하고, 특별하게 대해 주기를 바란다', fight: '말 한마디를 오래 기억하고 거리를 둔다' },
  壬: { love: '새로운 곳과 새로운 이야기로 상대를 즐겁게 한다', fight: '답답하면 자리를 피하고 다른 일로 기분을 바꾼다' },
  癸: { love: '상대의 기분을 먼저 알아채고 조용히 맞춘다', fight: '속으로 여러 번 생각하고 혼자 결론을 내린다' },
};

const STEM_STYLE_NAME: Record<string, string> = {
  甲: '곧게 밀고 나가는 추진형', 乙: '유연하게 맞추며 실속을 챙기는 적응형', 丙: '밝고 넓게 드러내는 표현형',
  丁: '한 곳을 집요하게 파는 집중형', 戊: '묵직하게 버티며 중심을 잡는 안정형', 己: '꼼꼼히 가꾸고 돌보는 관리형',
  庚: '단호하게 자르고 결단하는 원칙형', 辛: '섬세하고 예민하게 완성도를 따지는 완성형',
  壬: '폭넓게 받아들이고 판을 키우는 확장형', 癸: '조용히 스며들어 살피는 분석형',
};

const ELEMENT_NAME: Record<Ohaeng, string> = { wood: '나무', fire: '불', earth: '흙', metal: '쇠', water: '물' };
/** 그 기운이 생활에서 뜻하는 힘 — 모델이 지어내지 않게 함께 넘긴다 */
const ELEMENT_FORCE: Record<Ohaeng, string> = {
  wood: '새로 시작하고 넓혀 가는 힘', fire: '밝게 표현하고 사람들과 어울리는 힘', earth: '중심을 잡고 꾸준히 이어 가는 힘',
  metal: '정리하고 결정해서 끝맺는 힘', water: '쉬면서 생각을 가다듬는 힘',
};

/** 필요한 기운을 상대와 함께 채우는 방법 */
const TOGETHER: Record<Ohaeng, string> = {
  wood: '아침 산책이나 나무가 많은 공원 걷기, 새 계획 함께 세우기',
  fire: '햇볕 드는 낮에 만나기, 사람들과 어울리는 자리에 함께 가기, 고마운 일을 소리 내어 말하기',
  earth: '단골 식당 만들기, 매주 같은 요일에 만나기, 함께 집 정리하기',
  metal: '미뤄 둔 일을 함께 끝내기, 돈 쓰는 규칙 정하기, 안 쓰는 물건 정리하기',
  water: '저녁에 조용히 이야기하기, 물가로 짧은 여행 가기, 각자 쉬는 시간 인정하기',
};

// ── 판정 ──

export type CompatArea = 'attraction' | 'talk' | 'home' | 'support' | 'recover';
export const COMPAT_AREAS: CompatArea[] = ['attraction', 'talk', 'home', 'support', 'recover'];
export const COMPAT_AREA_LABEL: Record<CompatArea, string> = {
  attraction: '끌림', talk: '대화', home: '함께하는 생활', support: '서로에게 주는 힘', recover: '다툼 뒤 회복',
};

export type HelpLevel = 'much' | 'some' | 'little';
export type YearMood = 'good' | 'mixed' | 'tired';
export type CompatPerson = {
  pillars: Array<string | null>;
  dayStem: string;
  dayBranch: string;
  yong: Ohaeng;
  unknownTime: boolean;
};
export type CompatYear = {
  year: number; label: string; me: YearMood; you: YearMood;
  meHome: 'pull' | 'shake' | null; youHome: 'pull' | 'shake' | null;
  score: number; text: string;
};
export type CompatFacts = {
  me: CompatPerson;
  you: CompatPerson;
  stem: StemLink;
  day: BranchLink[];
  month: BranchLink[];
  year: BranchLink[];
  /** 내가 본 상대 / 상대가 본 나 (십성) */
  roleOfYou: string;
  roleOfMe: string;
  /** 상대가 나에게 주는 도움 / 내가 상대에게 주는 도움 */
  helpToMe: HelpLevel;
  helpToYou: HelpLevel;
  stars: Record<CompatArea, number>;
  type: string;
  years: CompatYear[];
  /** 둘이 새 일을 벌이기에 가장 편한 해(세 해가 같으면 빈 배열) */
  bestYears: number[];
};

const PULL: BranchLink[] = ['육합', '반합'];
const HARD: BranchLink[] = ['충', '형', '해', '원진'];
const has = (links: BranchLink[], set: BranchLink[]) => links.some((l) => set.includes(l));
const clampStar = (n: number) => Math.min(5, Math.max(1, Math.round(n)));

const personOf = (a: SajuAnalysis): CompatPerson | null => {
  const day = a.myeongsik[2];
  if (!a.rules || !day?.stem || !day.branch) return null;
  const unknownTime = a.meta.input.unknownTime;
  return {
    pillars: a.myeongsik.map((p, i) => (p.stem && p.branch && !(i === 3 && unknownTime) ? p.ganzhi : null)),
    dayStem: day.stem.hanja, dayBranch: day.branch.hanja, yong: a.rules.yongshin.element, unknownTime,
  };
};

const favorable = (p: CompatPerson): Ohaeng[] => [p.yong, PRODUCED_BY[p.yong]];

/** 상대 명식 가운데 내게 필요한 기운(용신·희신)의 비율 */
const helpLevel = (to: CompatPerson, from: CompatPerson): HelpLevel => {
  const els = from.pillars.flatMap((p) => (p ? [STEM_ELEMENT[p[0]], STEM_ELEMENT[branchMainStem(p[1])]] : []));
  const share = els.filter((e) => favorable(to).includes(e)).length / els.length;
  return share >= 0.5 ? 'much' : share >= 0.25 ? 'some' : 'little';
};
const HELP_POINT: Record<HelpLevel, number> = { much: 2, some: 1, little: 0 };

const BEST: Record<CompatArea, string> = {
  attraction: '마음이 먼저 끌리는', talk: '말이 잘 통하는', home: '함께 지내기 편한', support: '서로에게 힘이 되는', recover: '다퉈도 금방 풀리는',
};
const WORST: Record<CompatArea, string> = {
  attraction: '설렘은 일부러 챙겨야 하는', talk: '대화 방법을 맞춰야 하는', home: '생활 규칙을 정해야 하는',
  support: '각자 채울 힘이 필요한', recover: '화해하는 법을 정해야 하는',
};

const typeName = (stars: Record<CompatArea, number>): string => {
  const sorted = [...COMPAT_AREAS].sort((a, b) => stars[b] - stars[a]);
  const [top, low] = [sorted[0], sorted[4]];
  if (stars[top] - stars[low] <= 1) return stars[top] >= 4 ? '모든 면이 고르게 잘 맞는 사이' : '크게 튀는 곳 없이 천천히 맞춰 가는 사이';
  return `${BEST[top]} 사이, ${WORST[low]} 사이`;
};

const MOOD_TEXT: Record<YearMood, string> = { good: '하는 일이 잘 풀리고 여유가 있는 해', mixed: '좋은 일과 부담이 섞인 해', tired: '쉽게 지치는 해' };

const yearText = (y: Omit<CompatYear, 'text' | 'score'>): string => {
  const shake = y.meHome === 'shake' || y.youHome === 'shake';
  const lines = [`고객에게는 ${MOOD_TEXT[y.me]}, 상대에게는 ${MOOD_TEXT[y.you]}`];
  if (y.me === 'tired' && y.you === 'tired') lines.push('둘 다 지치기 쉬우니 큰일을 벌이기보다 쉬는 시간을 먼저 정하는 편이 낫다');
  else if (y.me === 'tired' || y.you === 'tired') lines.push(`${y.me === 'tired' ? '고객이 지칠 때 상대가' : '상대가 지칠 때 고객이'} 해야 할 일을 나눠 맡아 주면 좋다`);
  else if (y.me === 'good' && y.you === 'good') lines.push('둘 다 여유가 있어 함께 새로운 일을 시작하기 좋다');
  if (y.meHome === 'pull' || y.youHome === 'pull') lines.push('두 사람 사이가 가까워지고 함께하는 시간이 늘기 쉽다');
  if (shake) lines.push('이사·이직·생활 시간의 변화로 함께하는 생활이 흔들리기 쉽다. 일정과 돈 이야기를 미리 해 두면 다툼이 준다');
  return lines.join('. ');
};

/** 판정할 수 없는 명식(규칙 엔진 결과 없음)이면 null */
export const buildCompatFacts = (meA: SajuAnalysis, youA: SajuAnalysis): CompatFacts | null => {
  const [me, you] = [personOf(meA), personOf(youA)];
  if (!me || !you) return null;

  const stem = stemLink(me.dayStem, you.dayStem);
  const link = (i: number) => branchLinks(me.pillars[i]![1], you.pillars[i]![1]);
  const [year, month, day] = [link(0), link(1), link(2)];
  const roleOfYou = calculateDeity(me.dayStem, you.dayStem);
  const roleOfMe = calculateDeity(you.dayStem, me.dayStem);
  const helpToMe = helpLevel(me, you);
  const helpToYou = helpLevel(you, me);
  const pressed = stem === '내가 누르는 쪽' || stem === '상대가 누르는 쪽';
  const helped = stem === '내가 돕는 쪽' || stem === '상대가 돕는 쪽';

  // 조후 — 한 사람은 차고 한 사람은 뜨거우면 서로 맞춰 준다
  const temp = (a: SajuAnalysis) => {
    const s = a.rules!.johoo.status;
    return /한랭/.test(s) ? -1 : /조열/.test(s) ? 1 : 0;
  };
  const warmth = temp(meA) * temp(youA);

  // 별점 — 3점(보통)에서 시작해 이유가 있을 때만 더하고 뺀다
  const flirt = [[me, you], [you, me]].filter(([p, q]) => getHongyeom(p.dayStem) === q.dayBranch).length;
  const stars: Record<CompatArea, number> = {
    attraction: clampStar(2 + (stem === '합' ? 2 : pressed ? 1 : helped ? 0.5 : 0) + (has(day, PULL) ? 1 : 0)
      + (has(day, ['충', '원진', '귀문']) ? 0.5 : 0) + flirt * 0.5),
    talk: clampStar(3 + (stem === '합' ? 1.5 : helped ? 1 : stem === '같은 기운' ? 0.5 : -1)
      + (has(month, [...PULL, '같은 글자']) ? 0.5 : 0) - (has(month, HARD) ? 0.75 : 0)),
    home: clampStar(3 + (day.includes('육합') ? 1.5 : day.includes('반합') ? 1 : day.includes('같은 글자') ? 0.5 : 0)
      - (day.includes('충') ? 1.5 : has(day, HARD) ? 1 : 0) + (warmth < 0 ? 0.5 : warmth > 0 ? -0.5 : 0)),
    support: clampStar(1 + HELP_POINT[helpToMe] + HELP_POINT[helpToYou]),
    recover: clampStar(3 + (stem === '합' ? 1 : pressed ? -0.75 : helped ? 0.25 : -0.25)
      + ([year, month, day].filter((l) => has(l, PULL)).length - [year, month, day].filter((l) => has(l, HARD)).length) * 0.75),
  };

  // 3년 흐름
  const mood = (p: CompatPerson, s: string, b: string): YearMood => {
    const n = [STEM_ELEMENT[s], STEM_ELEMENT[branchMainStem(b)]].filter((e) => favorable(p).includes(e)).length;
    return n === 2 ? 'good' : n === 1 ? 'mixed' : 'tired';
  };
  const homeMove = (p: CompatPerson, b: string) => {
    const l = branchLinks(p.dayBranch, b);
    return has(l, ['충', '형']) ? 'shake' as const : has(l, PULL) ? 'pull' as const : null;
  };
  const POINT: Record<YearMood, number> = { good: 2, mixed: 1, tired: 0 };
  const years = THREE_YEAR_FLOW.map((y): CompatYear => {
    const [s, b] = [y.hanja[0], y.hanja[1]];
    const base = { year: y.year, label: `${y.year}년 ${y.hangul}(${y.hanja})`, me: mood(me, s, b), you: mood(you, s, b), meHome: homeMove(me, b), youHome: homeMove(you, b) };
    const score = POINT[base.me] + POINT[base.you]
      + [base.meHome, base.youHome].reduce((n, h) => n + (h === 'pull' ? 0.5 : h === 'shake' ? -1 : 0), 0);
    return { ...base, score, text: yearText(base) };
  });
  const max = Math.max(...years.map((y) => y.score));
  const best = years.filter((y) => y.score === max).map((y) => y.year);

  return {
    me, you, stem, day, month, year, roleOfYou, roleOfMe, helpToMe, helpToYou, stars,
    type: typeName(stars), years, bestYears: best.length === years.length ? [] : best,
  };
};

// ── 글 재료 ──

export const starText = (n: number): string => '★'.repeat(n) + '☆'.repeat(5 - n);

const homeTexts = (links: BranchLink[]): string[] => {
  if (links.length === 0) return [HOME_NONE];
  const pull = links.find((l) => PULL.includes(l) || l === '같은 글자');
  const hard = links.find((l) => l !== pull && !PULL.includes(l) && l !== '같은 글자');
  return [pull, hard].flatMap((l) => (l ? [HOME_TEXT[l]] : []));
};
const paceKey = (l: BranchLink[]) => (has(l, HARD) ? 'bad' : has(l, [...PULL, '같은 글자']) ? 'good' : 'none');

const HELP_TEXT: Record<HelpLevel, string> = {
  much: '많이 갖고 있다. 곁에 있는 것만으로 힘이 나는 편이다',
  some: '어느 정도 갖고 있다. 함께 보내는 방법을 정하면 힘이 된다',
  little: '적게 갖고 있다. 상대에게 바라기보다 스스로 채우는 편이 낫다',
};

const ganzhiKo = (g: string) => `${g}(${hanjaToHangul[g[0]]}${hanjaToHangul[g[1]]})`;
const pillarLine = (p: CompatPerson) =>
  ['년', '월', '일', '시'].map((n, i) => `${n} ${p.pillars[i] ? ganzhiKo(p.pillars[i]!) : '모름'}`).join(' · ');

const LINK_TERM: Record<BranchLink, string> = {
  육합: '육합(六合)', 반합: '반합(半合)', '같은 글자': '동합(同合)', 충: '충(沖)', 형: '형(刑)', 해: '해(害)', 원진: '원진(怨嗔)', 귀문: '귀문(鬼門)', 파: '파(破)',
};

/** 용어사전 재료 — 이번 판정에 실제로 쓴 용어만 */
const terms = (f: CompatFacts): string[] => {
  const links = [...new Set([...f.day, ...f.month])];
  return [
    '일간(日干): 나를 나타내는 글자', '일지(日支): 배우자 자리', '월지(月支): 태어난 달의 글자',
    '용신(用神): 나에게 가장 필요한 기운', '희신(喜神): 필요한 기운을 돕는 기운', '세운(歲運): 그 해 한 해의 흐름',
    ...(f.stem === '합' ? ['천간합(天干合): 두 사람을 나타내는 글자가 끌어당기는 짝'] : []),
    ...links.map((l) => `${LINK_TERM[l]}: ${{ 육합: '서로 끌어당기는 관계', 반합: '같은 목표로 뭉치는 관계', '같은 글자': '닮은 관계', 충: '정면으로 부딪히는 관계', 형: '갈등하며 서로 다듬는 관계', 해: '서운함이 쌓이는 관계', 원진: '끌리면서도 부딪히는 관계', 귀문: '예민하게 알아채는 관계', 파: '계획이 어긋나는 관계' }[l]}`),
    `${f.roleOfYou}·${f.roleOfMe}: 상대가 나에게 어떤 사람인지 보여 주는 이름`,
  ];
};

/** 프롬프트 [궁합 판정] 블록 — 이 블록만이 근거다 */
export const compatFactsText = (f: CompatFacts): string => [
  `두 사람의 유형: ${f.type}`,
  '',
  '(1) 별점(5개 만점, 계산으로 확정된 값)',
  ...COMPAT_AREAS.map((a) => `${COMPAT_AREA_LABEL[a]}: ${f.stars[a]}개`),
  '',
  '(2) 두 사람은 이런 사람',
  ...([['고객', f.me], ['상대', f.you]] as const).flatMap(([who, p]) => [
    `${who}: ${STEM_STYLE_NAME[p.dayStem]}. 마음을 보이는 방법: ${STYLE[p.dayStem].love}. 다툴 때: ${STYLE[p.dayStem].fight}`,
  ]),
  '',
  '(3) 끌림',
  `고객에게 상대는: ${ROLE[f.roleOfYou]}`,
  `상대에게 고객은: ${ROLE[f.roleOfMe]}`,
  '',
  '(4) 대화와 결정',
  STEM_TEXT[f.stem],
  '',
  '(5) 함께하는 생활',
  ...homeTexts(f.day),
  `일과 가족의 박자: ${PACE_TEXT[paceKey(f.month)]}`,
  '',
  '(6) 서로에게 주는 힘',
  `고객에게 가장 필요한 것은 ${ELEMENT_FORCE[f.me.yong]}(${ELEMENT_NAME[f.me.yong]}의 기운). 상대는 이 기운과 그것을 돕는 기운을 ${HELP_TEXT[f.helpToMe]}`,
  `  고객을 채워 주는 함께할 일: ${TOGETHER[f.me.yong]}`,
  `상대에게 가장 필요한 것은 ${ELEMENT_FORCE[f.you.yong]}(${ELEMENT_NAME[f.you.yong]}의 기운). 고객은 이 기운과 그것을 돕는 기운을 ${HELP_TEXT[f.helpToYou]}`,
  `  상대를 채워 주는 함께할 일: ${TOGETHER[f.you.yong]}`,
  '',
  '(7) 3년 흐름',
  ...f.years.map((y) => `${y.label}: ${y.text}`),
  f.bestYears.length ? `세 해 가운데 둘이 함께 새 일을 벌이기 가장 편한 해: ${f.bestYears.map((y) => `${y}년`).join(', ')}` : '세 해의 차이가 크지 않다. 어느 해가 가장 좋다고 고르지 말 것',
  ...(f.me.unknownTime || f.you.unknownTime
    ? ['', `※ ${[f.me.unknownTime && '고객', f.you.unknownTime && '상대'].filter(Boolean).join('과 ')}의 태어난 시간을 몰라 시간 자리를 뺀 판정. 시간을 알면 일부 별점이 달라질 수 있다고 한 번만 밝힐 것`] : []),
  '',
  '(8) 용어사전 재료(용어사전 섹션에서만 쓸 것)',
  ...terms(f).map((t) => `- ${t}`),
].join('\n');

/** 리포트 첫 섹션 머리 — 코드가 찍는 두 사람의 글자와 별점(모델이 쓰지 않는다). 유형 이름은 요약 줄에 찍는다. */
export const compatScoreBlock = (f: CompatFacts): string => [
  `나: ${pillarLine(f.me)}\n상대: ${pillarLine(f.you)}`,
  COMPAT_AREAS.map((a) => `${starText(f.stars[a])} ${COMPAT_AREA_LABEL[a]}`).join('\n'),
  '별점은 두 사람의 타고난 글자를 정해진 기준으로 견주어 계산했습니다. 별이 적은 곳은 나쁜 곳이 아니라 서로 맞춰야 할 곳입니다.',
].join('\n\n');

const SCORE_MARK = /\[\s*COMPAT_SCORE\s*\]/;

/** 모델이 남긴 [COMPAT_SCORE] 자리에 계산값을 찍는다. 자리가 없으면 chart 본문 맨 앞에 넣는다. */
export const applyCompatFacts = (text: string, f: CompatFacts): string => {
  const raw = text.replace(/(\[SECTION\]\s*chart\b[^\n]*?\[SUMMARY\])[\s\S]*?(\[CONTENT\])/, (_m, a: string, b: string) => `${a} ${f.type} ${b}`);
  const block = compatScoreBlock(f);
  if (raw.includes(block)) return raw;
  if (SCORE_MARK.test(raw)) return raw.replace(SCORE_MARK, () => block);
  return raw.replace(/(\[SECTION\]\s*chart\b[\s\S]*?\[CONTENT\])/, (m) => `${m}\n${block}\n`);
};

/** 글이 계산과 어긋난 곳. heavy는 하나만으로 다시 쓰게 한다. */
export const checkCompatText = (text: string, f: CompatFacts): Array<{ message: string; heavy: boolean }> => {
  const out: Array<{ message: string; heavy: boolean }> = [];
  for (const a of COMPAT_AREAS) {
    const re = new RegExp(`${COMPAT_AREA_LABEL[a]}[^\\n.★☆]{0,12}별(?:이|은|점|점은|점이)?\\s*([1-5])\\s*개`, 'g');
    for (const m of text.matchAll(re)) {
      if (Number(m[1]) !== f.stars[a]) out.push({ message: `별점 불일치: ${COMPAT_AREA_LABEL[a]}은(는) ${f.stars[a]}개인데 ${m[1]}개로 씀`, heavy: true });
    }
  }
  const allowed = f.years.map((y) => y.year);
  const wrong = [...new Set((text.match(/20\d\d(?=\s*년)/g) ?? []).map(Number))].filter((y) => y > Math.max(...allowed));
  if (wrong.length) out.push({ message: `판정에 없는 연도: ${wrong.map((y) => `${y}년`).join(', ')} → [궁합 판정] (7)의 세 해만 쓸 것`, heavy: true });
  if (/(?:헤어지|갈라서|이별하)(?:게 됩니다|게 될 것|십시오|세요|는 (?:것이|편이) (?:좋|낫|맞))|(?:만나|결혼하)지 (?:마세요|마십시오|않는 (?:것이|편이) (?:좋|낫))/.test(text)) {
    out.push({ message: '헤어짐을 단정하거나 권하는 문장 → 맞춰 갈 방법으로 고칠 것', heavy: true });
  }
  if (/(?:결혼|예식|혼인신고)[^.\n]{0,20}(?:미루|늦추)(?!지)|(?:결혼식|예식|혼인신고)[^.\n]{0,25}(?:이|그) 해(?:에|\s*안에)[^.\n]{0,12}(?:잡|맞추|하는 것이|하시)/.test(text)) {
    out.push({ message: '결혼 날짜를 정해 주거나 미루라고 하는 문장 → 이미 정한 계획은 그대로 두고, 그 해를 편하게 보내는 방법으로 고칠 것', heavy: true });
  }
  if (/나와 있는 만큼|(?:라|다)고 (?:되어|나와) 있|판정(?:에|에서|대로)|블록에/.test(text)) {
    out.push({ message: '"~라고 되어 있습니다", "판정에 따르면"처럼 자료를 들먹이는 표현 → 결과만 바로 말할 것', heavy: false });
  }
  if ((text.match(/결론부터 말씀드리면,/g) ?? []).length > 2) out.push({ message: '"결론부터 말씀드리면," 되풀이 → answer 섹션에서 한 번만 쓰고 나머지는 결론을 바로 쓸 것', heavy: false });
  if (/바람(?:을 피|기가)|외도|불륜/.test(text)) out.push({ message: '상대의 외도를 추측하는 문장 → 삭제할 것', heavy: true });
  return out;
};
