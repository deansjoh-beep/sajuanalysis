/**
 * 동기·행복 판정 — "나는 무엇에 움직이는가 / 나는 언제 가장 행복한가" (결정론, LLM 미사용)
 *
 * 원본 방법론: saju-tools 사주간명 종합툴의 '동기 분석'·'행복 분석' 탭.
 * 명세: saju-tools HAPPINESS_MOTIVATION_MODULE.md
 *
 * 두 질문은 서로 다른 재료로 답한다(같은 재료를 쓰면 두 답이 늘 같아진다):
 *   - 동기 = 원국에서 가장 센 기운(저절로 끌리는 것)
 *   - 행복 = 용신·조후·일지·격국(채워질 때 편안해지는 것)
 * 그다음 둘의 관계(alignment)를 판정한다 — 원하는 것을 좇을수록 편안해지는가, 지치는가.
 *
 * 세력·강약·조후·격국·용신은 전부 규칙 엔진(`./rules`) 값을 그대로 쓴다. 별도 휴리스틱을 두면
 * 같은 리포트의 yongshin 섹션과 어긋난다(lifeIndex.ts와 같은 원칙).
 */
import { calculateDeity } from '../../utils/saju.js';
import { getYearPillarsForRange } from '../seoulDateGanji.js';
import type { SajuAnalysis } from './schema.js';
import { detectChungEffect } from './rules/hapchung-effect.js';
import { scoreStrength } from './rules/strength-score.js';
import {
  STEM_ELEMENT, PRODUCES, PRODUCED_BY, CONTROLS, CONTROLLED_BY, branchMainStem,
  type Ohaeng, type RulePillar, type RulesInput,
} from './rules/tables.js';

export type DriveGroup = '비겁' | '식상' | '재성' | '관성' | '인성';
export type Alignment = 'same' | 'conflict' | 'neutral';
export type Season = 'open' | 'mixed' | 'low';

const DEITY_GROUP: Record<string, DriveGroup> = {
  비견: '비겁', 겁재: '비겁', 식신: '식상', 상관: '식상', 편재: '재성',
  정재: '재성', 편관: '관성', 정관: '관성', 편인: '인성', 정인: '인성',
};
export const GYEOK_GROUP: Record<string, DriveGroup> = {
  건록격: '비겁', 양인격: '비겁', 식신격: '식상', 상관격: '식상', 편재격: '재성',
  정재격: '재성', 편관격: '관성', 정관격: '관성', 편인격: '인성', 정인격: '인성',
};
const GROUPS: DriveGroup[] = ['비겁', '식상', '재성', '관성', '인성'];

/** 1·2위 차이가 이보다 작으면 두 동기를 함께 쓴다(%p). 원본 툴 기준. */
export const CO_LEAD_GAP = 4;
/** 이보다 작으면 "눌러도 반응 없는" 동기(%). 원본 툴 기준. */
export const WEAK_SHARE = 7;

// ── 문구표 — 서술 원칙 v3(용어·비유 금지, 실생활 장면)에 맞춰 다시 쓴 것 ──

/** 동기: 십성 10종. 같은 묶음이라도 음양에 따라 움직이는 이유가 다르다. */
export const MOTIVE: Record<string, { name: string; moves: string; scene: string }> = {
  비견: { name: '내 방식대로 하는 것', moves: '스스로 정하고 책임질 수 있을 때', scene: '방법까지 정해 준 일은 미루다가, "알아서 해 보세요"라는 말을 들으면 바로 시작합니다' },
  겁재: { name: '이기고 앞서는 것', moves: '비교할 상대나 순위가 보일 때', scene: '혼자 하는 운동은 며칠 만에 그만둬도, 같이 겨루는 사람이 생기면 끝까지 합니다' },
  식신: { name: '좋아하는 일을 꾸준히 하는 것', moves: '재미있고 내 손으로 만든 결과가 남을 때', scene: '보상이 작아도 재미있으면 몇 시간씩 붙잡고, 재미가 없으면 돈을 더 줘도 손이 안 갑니다' },
  상관: { name: '내 생각을 드러내고 인정받는 것', moves: '새 방법을 제안하고 반응을 얻을 때', scene: '회의에서 "더 나은 방법이 있다"는 생각이 들면 참기 어렵고, 의견이 채택된 날 가장 힘이 납니다' },
  편재: { name: '기회를 잡아 크게 벌이는 것', moves: '판이 커지고 새로운 사람과 돈이 오갈 때', scene: '정해진 월급보다 성과만큼 가져가는 조건에 눈이 가고, 새 제안이 오면 일단 만나 봅니다' },
  정재: { name: '확실한 내 몫을 쌓는 것', moves: '보상이 숫자로 분명하고 꾸준할 때', scene: '"나중에 잘해 줄게"라는 말에는 움직이지 않고, 금액과 날짜가 적힌 조건에 움직입니다' },
  편관: { name: '어려운 일을 맡아 해내는 것', moves: '책임이 무겁고 마감이 분명할 때', scene: '편한 자리에서는 오히려 늘어지고, 남들이 피하는 급한 일을 맡으면 집중력이 올라갑니다' },
  정관: { name: '믿을 만한 사람으로 인정받는 것', moves: '역할과 기준이 분명하고 평가가 공정할 때', scene: '돈을 조금 더 주는 곳보다 직함과 평판이 떳떳한 곳을 고릅니다' },
  편인: { name: '남들이 모르는 것을 깊이 아는 것', moves: '궁금한 주제를 혼자 파고들 수 있을 때', scene: '한 가지에 꽂히면 새벽까지 찾아보지만, 이유를 설명해 주지 않는 지시에는 움직이지 않습니다' },
  정인: { name: '제대로 배우고 확신을 얻는 것', moves: '충분히 이해했고 믿을 사람이 곁에 있을 때', scene: '새 일을 시작하기 전에 책이나 강의부터 찾고, 준비가 덜 됐다고 느끼면 시작을 미룹니다' },
};

/** 반응이 약한 동기 — 남들에게 통하지만 이 사람에게는 잘 안 통하는 말. */
export const WEAK: Record<DriveGroup, string> = {
  비겁: '"옆 사람은 벌써 했다"는 비교나 경쟁',
  식상: '"마음껏 표현해 보라"는 자유로운 과제',
  재성: '"이만큼 더 벌 수 있다"는 돈 이야기',
  관성: '승진·직함·남의 평가',
  인성: '"일단 배워 두면 좋다"는 공부 권유',
};

/** 행복: 채워지면 편안해지는 조건과 장면. */
export const COMFORT: Record<DriveGroup, { when: string; scenes: string[]; drains: string }> = {
  비겁: { when: '마음 맞는 사람과 나란히 있을 때', scenes: ['오래된 친구와 저녁을 먹는 날', '동료와 일을 나눠 맡아 끝낸 날', '모임에서 함께 운동한 날'], drains: '혼자 다 떠안는 일' },
  식상: { when: '머릿속에 있던 것을 밖으로 꺼냈을 때', scenes: ['직접 만든 음식을 나눠 먹는 날', '글·그림·영상을 하나 끝낸 날', '아는 것을 누군가에게 가르쳐 준 날'], drains: '말할 기회 없이 듣기만 하는 자리' },
  재성: { when: '한 일이 눈에 보이는 결과로 남았을 때', scenes: ['할 일 목록을 다 지운 저녁', '목표한 금액이 통장에 모인 날', '집이나 책상을 말끔히 정리한 날'], drains: '끝이 안 보이고 결과를 확인할 수 없는 일' },
  관성: { when: '내 자리와 할 일이 분명할 때', scenes: ['맡은 일을 약속한 날짜에 끝낸 날', '"덕분에 잘됐다"는 말을 들은 날', '정해진 시간에 자고 일어난 한 주'], drains: '기준 없이 그때그때 바뀌는 일' },
  인성: { when: '쉬고 배우면서 충전할 때', scenes: ['약속 없는 오전에 책을 읽는 날', '믿는 선배에게 고민을 털어놓은 날', '배우던 과정을 끝까지 들은 날'], drains: '쉴 틈 없이 계속 내보내기만 하는 일정' },
};

/** 행복의 장면을 가르는 두 번째 축 — 용신 오행. 묶음만 쓰면 절반이 같은 문장을 받는다(신약은 용신이 인성 고정). */
const COMFORT_SETTING: Record<Ohaeng, string> = {
  wood: '나무가 있는 길을 걷거나, 아침에 새 계획을 짜거나, 식물·아이·후배가 크는 것을 지켜보는 시간',
  fire: '햇볕 드는 오전, 사람들과 웃으며 이야기하는 자리, 발표나 공연처럼 반응이 바로 오는 순간',
  earth: '잘 정돈된 집, 늘 가는 단골 가게, 오래 알고 지낸 사람과 보내는 변함없는 저녁',
  metal: '미뤄 둔 일을 끝낸 퇴근길, 안 쓰는 물건을 버리고 정리한 방, 혼자 집중해서 완성도를 높이는 시간',
  water: '물가나 조용한 카페에 혼자 있는 시간, 밤에 하는 독서와 글쓰기, 계획 없이 떠나는 짧은 여행',
};

/** 보람: 격국(사회에서 쓰이는 방식). */
const MEANING: Record<DriveGroup, string> = {
  비겁: '내 이름을 걸고 한 일이 주변 사람에게도 도움이 됐을 때',
  식상: '내 재주로 누군가의 문제를 풀어 줬을 때',
  재성: '내가 만든 성과로 가족이나 팀의 살림이 나아졌을 때',
  관성: '맡은 책임을 끝까지 지켜 믿음을 얻었을 때',
  인성: '내가 아는 것이 다른 사람의 성장에 쓰였을 때',
};

const TEMPERATURE: Record<string, string | null> = {
  극한랭: '따뜻하고 밝은 환경이 특히 중요함(오전 햇볕, 따뜻한 음식, 몸을 데우는 운동). 춥고 어두운 곳에 오래 있으면 처지기 쉬움',
  한랭: '따뜻하고 밝은 환경에서 기분이 살아남(오전 햇볕, 몸을 데우는 운동)',
  평온: null,
  조열: '시원하고 조용한 환경에서 마음이 가라앉음(저녁 산책, 물가, 충분한 물)',
  극조열: '시원하고 조용한 환경이 특히 중요함(물가, 서늘한 방, 저녁 시간). 덥고 시끄러운 곳에 오래 있으면 예민해지기 쉬움',
};

const ALIGNMENT_NOTE: Record<Alignment, string> = {
  same: '일치 — 원하는 것을 좇을수록 편안해진다. 참기보다 그 일을 생활의 중심에 두는 쪽이 맞다',
  conflict: '어긋남 — 원하는 것만 좇으면 지치기 쉽다. 그만둘 일은 아니고, 편안해지는 조건을 먼저 채운 뒤 좇는 순서가 맞다',
  neutral: '별개 — 원하는 것과 편안해지는 것이 서로 다르다. 한 가지로 둘을 다 채우려 하지 말고 따로 챙기는 쪽이 맞다',
};

// ── 판정 ──

export type DriveMotive = {
  group: DriveGroup;
  /** 묶음 안에서 더 센 십성 */
  deity: string;
  share: number;
  /** 연·월·시 천간에 드러남 = 남들도 아는 욕구 */
  visible: boolean;
  /** 일지 본기 = 몸에 밴 습관 */
  habitual: boolean;
};

export type DriveProfile = {
  /** 세력 순 5묶음 */
  ranking: DriveMotive[];
  lead: DriveMotive;
  /** 1위와 4%p 미만 차이인 2위(없으면 null) */
  coLead: DriveMotive | null;
  /** 세력 7% 미만 묶음(약한 순) */
  weak: DriveGroup[];
  comfort: DriveGroup;
  /** 용신 오행 — 행복 장면의 장소·시간대를 가른다 */
  comfortElement: Ohaeng;
  comfortSupport: DriveGroup;
  daily: DriveGroup;
  meaning: DriveGroup;
  temperature: string | null;
  alignment: Alignment;
  periods: Array<{ startAge: number; startYear: number; endYear: number; season: Season; isCurrent: boolean }>;
  goodYears: number[];
  unknownTime: boolean;
};

const elementGroup = (dayEl: Ohaeng, el: Ohaeng): DriveGroup => {
  if (el === dayEl) return '비겁';
  if (el === PRODUCES[dayEl]) return '식상';
  if (el === CONTROLS[dayEl]) return '재성';
  if (el === CONTROLLED_BY[dayEl]) return '관성';
  return '인성';
};

const toRulesInput = (analysis: SajuAnalysis): RulesInput | null => {
  const [year, month, day, hour] = analysis.myeongsik.map((p): RulePillar | null =>
    p.stem && p.branch ? { stem: p.stem.hanja, branch: p.branch.hanja } : null);
  if (!year || !month || !day) return null;
  return { year, month, day, hour: analysis.meta.input.unknownTime ? null : hour };
};

/** 규칙 엔진 판정이 없는 명식(입력 불충분)은 null — 호출부는 섹션을 생략하지 말고 기본 서술로 처리한다. */
export const buildDriveProfile = (analysis: SajuAnalysis): DriveProfile | null => {
  const input = toRulesInput(analysis);
  const rules = analysis.rules;
  if (!input || !rules) return null;

  const dayStem = input.day.stem;
  const dayEl = STEM_ELEMENT[dayStem];
  const deityOf = (stem: string) => calculateDeity(dayStem, stem);

  // 1) 동기 — 강약 판정과 같은 세력 기여도(일간 제외)를 십성으로 다시 묶는다.
  const byDeity: Record<string, number> = {};
  let total = 0;
  for (const c of scoreStrength(input, detectChungEffect(input)).contributions) {
    const d = deityOf(c.stem);
    byDeity[d] = (byDeity[d] ?? 0) + c.amount;
    total += c.amount;
  }
  const visibleGroups = new Set(
    [input.year, input.month, input.hour].flatMap((p) => (p ? [DEITY_GROUP[deityOf(p.stem)]] : [])));
  const daily = DEITY_GROUP[deityOf(branchMainStem(input.day.branch))];
  const monthGroup = DEITY_GROUP[deityOf(branchMainStem(input.month.branch))];

  const ranking = GROUPS.map((group): DriveMotive => {
    const [deity] = Object.keys(DEITY_GROUP).filter((d) => DEITY_GROUP[d] === group)
      .sort((a, b) => (byDeity[b] ?? 0) - (byDeity[a] ?? 0));
    const sum = Object.keys(byDeity).filter((d) => DEITY_GROUP[d] === group).reduce((s, d) => s + byDeity[d], 0);
    return {
      group, deity, share: total > 0 ? (sum / total) * 100 : 0,
      visible: visibleGroups.has(group), habitual: group === daily,
    };
  });
  // 동점이면 태어난 달 > 일지 순으로 앞세운다(항상 같은 결과가 나오도록).
  const tie = (g: DriveGroup) => (g === monthGroup ? 2 : 0) + (g === daily ? 1 : 0);
  ranking.sort((a, b) => (Math.abs(b.share - a.share) > 1e-6 ? b.share - a.share : tie(b.group) - tie(a.group)));
  const [lead, second] = ranking;

  // 2) 행복 — 용신(채워질 때 편안)·희신(그것을 돕는 것)
  const yong = rules.yongshin.element;
  const hui = PRODUCED_BY[yong];
  const gi = CONTROLLED_BY[yong];
  const gu = PRODUCED_BY[gi];
  const comfort = elementGroup(dayEl, yong);
  const comfortSupport = elementGroup(dayEl, hui);

  // 3) 동기 × 행복
  const harmful = [elementGroup(dayEl, gi), elementGroup(dayEl, gu)];
  const alignment: Alignment = lead.group === comfort || lead.group === comfortSupport ? 'same'
    : harmful.includes(lead.group) ? 'conflict' : 'neutral';

  // 4) 시기 — 천간·지지 본기가 용신·희신 오행인지(lifeIndex.ts의 favElements와 같은 기준)
  const favorable = new Set<Ohaeng>([yong, hui]);
  const seasonOf = (stem: string, branch: string): Season => {
    const n = [STEM_ELEMENT[stem], STEM_ELEMENT[branchMainStem(branch)]].filter((el) => favorable.has(el)).length;
    return n === 2 ? 'open' : n === 1 ? 'mixed' : 'low';
  };
  const periods = analysis.daeun.map((d) => ({
    startAge: d.startAge, startYear: d.startYear, endYear: d.startYear + 9,
    season: seasonOf(d.stem, d.branch), isCurrent: d.isCurrent,
  }));
  const thisYear = analysis.seun.sajuYear;
  const goodYears = getYearPillarsForRange(thisYear + 1, thisYear + 10)
    .filter((y) => seasonOf(y.yearPillarHanja[0], y.yearPillarHanja[1]) === 'open')
    .map((y) => y.year);

  return {
    ranking, lead,
    coLead: lead.share - second.share < CO_LEAD_GAP ? second : null,
    weak: ranking.filter((m) => m.share < WEAK_SHARE).reverse().map((m) => m.group),
    comfort, comfortElement: yong, comfortSupport, daily,
    meaning: GYEOK_GROUP[rules.gyeok.name],
    temperature: TEMPERATURE[rules.johoo.status] ?? null,
    alignment, periods, goodYears,
    unknownTime: analysis.meta.input.unknownTime,
  };
};

// ── 프롬프트 블록 ──

const NOT_JUDGED = '판정 불가(입력 불충분) — [사주 원국]과 [용신 분석] 블록 안에서만 서술할 것';

const motiveText = (label: string, m: DriveMotive): string => {
  const t = MOTIVE[m.deity];
  const how = [
    m.visible ? '남들도 알아보는 편' : '겉으로 티를 내지 않는 편',
    ...(m.habitual ? ['평소 습관에도 배어 있음'] : []),
  ].join(', ');
  return `${label}: ${t.name} — ${t.moves} 움직인다 (${how})\n  장면: ${t.scene}`;
};

/** '잘 통하지 않는 말'로 보여 줄 묶음 */
const weakShown = (p: DriveProfile): DriveGroup[] => (p.weak.length ? p.weak.slice(0, 2) : [p.ranking[4].group]);

const motiveLines = (p: DriveProfile): string[] => [
  motiveText('가장 큰 동기', p.lead),
  ...(p.coLead ? [motiveText('거의 같은 힘의 동기(둘을 함께 채우는 일이 맞음)', p.coLead)] : [motiveText('두 번째 동기(첫째보다 약함)', p.ranking[1])]),
  p.weak.length
    ? `잘 통하지 않는 말: ${weakShown(p).map((g) => WEAK[g]).join(' / ')}`
    : `상대적으로 덜 통하는 말: ${WEAK[weakShown(p)[0]]} (아예 무관심한 것은 아님)`,
  // 모델이 "승진"에 "연봉"을 습관처럼 붙인다 — 돈이 통하는 사람에게는 틀린 조언이 된다
  ...(weakShown(p).includes('재성') ? [] : ['돈·연봉 이야기: 남들만큼은 움직인다']),
];

const UNKNOWN_TIME_NOTE = '※ 태어난 시간을 몰라 시간 자리를 뺀 판정';

/** 직업·재물운 — 동기로 고를 자리, 행복 조건으로 오래 있을 자리를 가른다. */
export const WORK_ASK: Record<DriveGroup, string> = {
  비겁: '일하는 방법을 어디까지 스스로 정할 수 있는지',
  식상: '새로 낸 제안이 실제로 반영된 예가 있는지',
  재성: '성과급과 인상 기준이 문서로 정해져 있는지',
  관성: '맡게 될 책임과 권한, 직함이 무엇인지',
  인성: '배우는 기간과 인수인계가 얼마나 되는지',
};
export const WORK_STAY: Record<DriveGroup, string> = {
  비겁: '일을 나눠 맡을 동료가 있는 자리',
  식상: '의견을 낼 수 있고 내가 만든 결과물이 남는 자리',
  재성: '한 일의 결과가 숫자나 완성품으로 확인되는 자리',
  관성: '맡은 범위와 평가 기준이 분명한 자리',
  인성: '물어볼 선배가 있고 배우고 쉴 시간이 있는 자리',
};
const WORK_ALIGNMENT: Record<Alignment, string> = {
  same: '의욕이 나는 일과 오래 할 수 있는 일이 같은 쪽이다. 끌리는 자리를 고르면 된다',
  conflict: '의욕이 나는 일과 오래 할 수 있는 일이 다르다. 끌리는 일을 고르되, 오래 있을 수 있는 조건이 갖춰졌는지 먼저 확인하는 순서가 맞다',
  neutral: '의욕이 나는 일과 오래 할 수 있는 일은 서로 다른 조건이다. 자리를 고를 때 두 가지를 따로 확인하는 쪽이 맞다',
};

/** 연애·결혼운 — 끌리는 상대(동기)와 편안한 상대(행복 조건). */
export const LOVE_DRAW: Record<DriveGroup, string> = {
  비겁: '내 방식을 존중하면서도 할 말은 하는, 대등한 사람. 하자는 대로만 따라오면 금방 심심해진다',
  식상: '내 이야기에 바로 웃고 반응해 주는 사람. 답장이 짧고 표정이 없으면 마음이 식는다',
  재성: '말한 것을 실제로 해 주고 자기 생활을 잘 꾸리는 사람. "언젠가"라는 말만 하면 마음이 식는다',
  관성: '맡은 일을 책임지고 주변에서 믿음을 얻는 사람. 약속을 가볍게 여기면 마음이 식는다',
  인성: '내 말을 끝까지 듣고, 배울 점이 있는 사람. 겉도는 이야기만 오가면 마음이 식는다',
};
export const LOVE_COMFORT: Record<DriveGroup, { with: string; scene: string; drains: string }> = {
  비겁: { with: '친구처럼 나란히 움직이는 관계', scene: '장보기나 운동을 같이 하고 집안일을 반씩 나눠 끝낸 저녁', drains: '모든 결정을 혼자 떠안는 관계' },
  식상: { with: '하고 싶은 말을 참지 않아도 되는 관계', scene: '오늘 있었던 일을 한참 떠들어도 상대가 휴대폰을 내려놓고 듣는 저녁', drains: '말을 꺼낼 때마다 지적이 돌아오는 관계' },
  재성: { with: '함께 세운 계획이 하나씩 이뤄지는 관계', scene: '같이 모은 돈으로 예약한 여행을 떠나는 날', drains: '말만 있고 몇 달째 달라지는 것이 없는 관계' },
  관성: { with: '연락과 약속의 기준이 분명한 관계', scene: '늦으면 늦는다고 먼저 연락이 오고, 다음 만날 날이 정해져 있는 한 주', drains: '약속이 자주 바뀌고 어떤 사이인지 말해 주지 않는 관계' },
  인성: { with: '챙김을 받고 말없이 쉬어도 눈치 보이지 않는 관계', scene: '지친 날 아무 말 없이 밥을 차려 주고 먼저 자라고 말해 주는 저녁', drains: '쉬지 못하고 계속 챙겨 주기만 하는 관계' },
};
const LOVE_ALIGNMENT: Record<Alignment, string> = {
  same: '끌리는 사람과 편안한 사람이 같은 쪽이다. 첫 느낌을 믿어도 되는 편이다',
  conflict: '끌리는 사람과 편안한 사람이 다르다. 끌림을 버릴 일은 아니고, 만난 뒤 편안한 관계의 조건이 있는지 확인하는 순서가 맞다',
  neutral: '끌림과 편안함은 서로 다른 조건이다. 만날 때 두 가지를 따로 살피는 쪽이 맞다',
};

/** 직업·재물운 foundation 섹션의 [일할 의욕이 나는 조건] 재료. 시기는 이 상품의 세운 판정이 맡으므로 넣지 않는다. */
export const buildCareerDriveContext = (analysis: SajuAnalysis): string => {
  const p = buildDriveProfile(analysis);
  if (!p) return NOT_JUDGED;
  return [
    ...motiveLines(p),
    `일에서 보람을 느끼는 때: ${MEANING[p.meaning]}`,
    `오래 있을 수 있는 자리: ${WORK_STAY[p.comfort]}`,
    `일하면서 지치는 상황: ${COMFORT[p.comfort].drains}`,
    `자리를 고를 때 물어볼 것: ${WORK_ASK[p.lead.group]}`,
    `의욕과 지속의 관계: ${WORK_ALIGNMENT[p.alignment]}`,
    ...(p.unknownTime ? [UNKNOWN_TIME_NOTE] : []),
  ].join('\n');
};

/** 연애·결혼운 partner 섹션의 [끌리는 사람과 편안한 사람] 재료. */
export const buildLoveDriveContext = (analysis: SajuAnalysis): string => {
  const p = buildDriveProfile(analysis);
  if (!p) return NOT_JUDGED;
  const c = LOVE_COMFORT[p.comfort];
  return [
    `마음이 먼저 끌리는 사람: ${LOVE_DRAW[p.lead.group]}`,
    ...(p.coLead ? [`거의 같은 힘으로 끌리는 사람: ${LOVE_DRAW[p.coLead.group]}`] : []),
    `함께 있을 때 편안한 관계: ${c.with}`,
    `  장면: ${c.scene}`,
    `지치게 하는 관계: ${c.drains}`,
    `둘이 보내기 좋은 시간: ${COMFORT_SETTING[p.comfortElement]}`,
    `끌림과 편안함의 관계: ${LOVE_ALIGNMENT[p.alignment]}`,
    ...(p.unknownTime ? [UNKNOWN_TIME_NOTE] : []),
  ].join('\n');
};

/** 신년운세 — 성격 소개와 '몸과 마음'의 재료만(같은 장면을 두 번 쓰지 않게 나눠 준다). 시기 판정은 별점과 기준이 달라 넣지 않는다. */
export const buildYearlyDriveContext = (analysis: SajuAnalysis): string | null => {
  const p = buildDriveProfile(analysis);
  if (!p) return null;
  const c = COMFORT[p.comfort];
  return [
    '타고난 성격 재료(평생 그대로인 성격이다. 2027년에 생기는 일이 아니다)',
    `의욕이 나는 때: ${MOTIVE[p.lead.deity].moves} (장면 소재: ${MOTIVE[p.lead.deity].scene})`,
    `힘이 빠지는 상황: ${c.drains}`,
    `마음이 편해지는 때: ${c.scenes[0]}`,
    `쉬는 방법(몸과 마음 전용): ${c.scenes[1]}. 어울리는 곳과 시간은 ${COMFORT_SETTING[p.comfortElement]}`,
  ].join('\n');
};

/** 인생가이드북 drive 섹션 글 검사용 — 써도 되는 연도와, 두 동기가 비등한지. */
export type DriveCheck = { years: number[]; coLead: boolean };

export const driveCheckOf = (analysis: SajuAnalysis): DriveCheck | undefined => {
  const p = buildDriveProfile(analysis);
  if (!p) return undefined;
  const { current, nextOpen } = keyPeriods(p, analysis);
  const years = [...new Set([analysis.seun.sajuYear, ...p.goodYears, ...[current, nextOpen].flatMap((d) => (d ? [d.startYear, d.endYear] : []))])];
  return { years, coLead: p.coLead !== null };
};

const keyPeriods = (p: DriveProfile, analysis: SajuAnalysis) => {
  const current = p.periods.find((d) => d.isCurrent);
  const nextOpen = p.periods.find((d) => d.season === 'open' && d.startYear > (current?.startYear ?? analysis.seun.sajuYear));
  return { current, nextOpen };
};

const SEASON_LABEL: Record<Season, string> = {
  open: '편안함이 커지기 쉬운 때', mixed: '좋은 점과 부담이 함께 있는 때', low: '쉽게 지치는 때(욕심을 줄이고 건강·휴식 우선)',
};

/** [동기·행복 판정] 블록. 본문에 옮겨도 되도록 처음부터 생활 언어로만 쓴다(전문 용어 0). */
export const buildDriveContext = (analysis: SajuAnalysis): string => {
  const p = buildDriveProfile(analysis);
  if (!p) return NOT_JUDGED;

  const c = COMFORT[p.comfort];
  const { current, nextOpen } = keyPeriods(p, analysis);
  const range = (d: { startYear: number; endYear: number }) => `${d.startYear}~${d.endYear}년`;

  return [
    '(1) 나를 움직이는 것',
    ...motiveLines(p),
    '',
    '(2) 가장 행복한 때',
    `편안해지는 조건: ${c.when}`,
    `  장면: ${c.scenes.join(' / ')}`,
    `잘 맞는 장소와 시간: ${COMFORT_SETTING[p.comfortElement]}`,
    `그 조건을 돕는 것: ${COMFORT[p.comfortSupport].when}`,
    `하루를 마칠 때 편한 방식: ${COMFORT[p.daily].when}`,
    `보람을 느끼는 때: ${MEANING[p.meaning]}`,
    `행복을 깎는 상황: ${c.drains}`,
    ...(p.temperature ? [`몸이 편한 환경: ${p.temperature}`] : []),
    '',
    '(3) 원하는 것과 행복한 것의 관계',
    ALIGNMENT_NOTE[p.alignment],
    '',
    '(4) 시기',
    current ? `지금 10년(${range(current)}): ${SEASON_LABEL[current.season]}` : '지금 10년: 첫 대운 시작 전',
    ...(nextOpen ? [`다음으로 편안함이 커지는 10년: ${range(nextOpen)}`] : []),
    `내년부터 10년 중 편안함이 커지기 쉬운 해: ${p.goodYears.length ? p.goodYears.map((y) => `${y}년`).join(', ') : '뚜렷한 해 없음 — 연도를 지어내지 말고 생활 조건으로만 답할 것'}`,
    ...(p.unknownTime ? ['※ 태어난 시간을 몰라 시간 자리를 뺀 판정. 시간이 확인되면 순위가 바뀔 수 있다고 한 번만 밝힐 것'] : []),
  ].join('\n');
};
