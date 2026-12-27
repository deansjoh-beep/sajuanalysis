/**
 * 문답형 첫 화면의 핵심 대답 — 대표 질문 8개와 기타 질문 5개. AI를 부르지 않고, 유료 리포트가 쓰는 계산과 문구에서 고른다.
 * 리포트와 어긋나지 않게 판정은 새로 만들지 않는다: 성향 driveProfile, 궁합 compat, 2027년 yearlyFacts, 3년 흐름 flowYears.
 * 문체는 유료 리포트와 같다(전문 용어와 비유 없이, 단정하지 않기).
 */
import { COMPAT_AREAS, COMPAT_AREA_LABEL, ROLE, buildCompatFacts, type CompatArea, type StemLink } from '../analysis/compat';
import {
  COMFORT, GYEOK_GROUP, LOVE_COMFORT, LOVE_DRAW, MOTIVE, WEAK, WORK_ASK, WORK_STAY,
  buildDriveProfile, type DriveGroup, type DriveProfile, type Season,
} from '../analysis/driveProfile';
import { loveYears, moveYears, type FlowYears } from '../analysis/flowYears';
import { PRODUCED_BY, STEM_ELEMENT, branchMainStem } from '../analysis/rules/tables';
import { buildSajuAnalysis, type SajuAnalysis } from '../analysis/schema';
import { answer2027, type Birth } from './answer2027';
import type { TopicId } from './topics';

export type { Birth } from './answer2027';
export type Level = '좋음' | '보통' | '천천히' | '조심';
export interface Answer {
  head: string;
  /** 편지처럼 이어지는 글(OWNER 2026-12-27: 선비가 한지에 쓰는 느낌). 한 칸이 한 문단이다 */
  letter: string[];
  /** 달이나 해를 한눈에 보는 표. 글에서 이미 말한 것이라 접어 둔다 */
  strip?: { title: string; items: Array<{ label: string; level: Level }>; note: string };
  people: Array<{ who: string; pillars: Array<string | null> }>;
  basis: string;
}

const EL = { wood: '나무', fire: '불', earth: '흙', metal: '쇠', water: '물' } as const;
const first = (s: string) => s.split('. ')[0];
/** 받침이 있으면 앞, 없으면 뒤 */
const josa = (s: string, a: string, b: string) => s + ((s.charCodeAt(s.length - 1) - 44032) % 28 ? a : b);
const years = (ys: number[]) => (ys.length === 2 ? `${ys[0]}년과 ${ys[1]}년` : ys.map((y) => `${y}년`).join(', '));

export const analyse = (b: Birth): SajuAnalysis =>
  buildSajuAnalysis({ dateStr: b.date, timeStr: b.time ?? '12:00', isLunar: b.cal !== 'solar', isLeap: b.cal === 'leap', gender: b.gender, unknownTime: !b.time });
const pillarsOf = (a: SajuAnalysis) => a.myeongsik.map((p) => (p.stem && p.branch ? p.stem.hangul + p.branch.hangul : null));

/** driveProfile의 시기 판정과 같은 기준: 필요한 기운과 그것을 돕는 기운이 들어오는지 */
const seasonOf = (a: SajuAnalysis, gz: string): Season => {
  const y = a.rules!.yongshin.element;
  const n = [STEM_ELEMENT[gz[0]], STEM_ELEMENT[branchMainStem(gz[1])]].filter((e) => e === y || e === PRODUCED_BY[y]).length;
  return n === 2 ? 'open' : n === 1 ? 'mixed' : 'low';
};

/** 권하지 않는 해를 한 문장씩 말한다 */
const others = (flow: FlowYears, some: (ys: string) => string, few: (ys: string) => string) => {
  const pick = (l: Level) => flow.years.filter((f) => f.level === l).map((f) => f.year);
  const [mid, low] = [pick('보통'), pick('천천히')];
  return [mid.length ? some(years(mid)) : '', low.length ? few(years(low)) : ''].filter(Boolean).join(' ');
};

interface Ctx { a: SajuAnalysis; p: DriveProfile; b: Birth }

// ── 회사를 옮겨도 될까요? ──
function move({ a, p }: Ctx): Omit<Answer, 'people' | 'basis'> {
  const flow = moveYears(a)!;
  const open = flow.best;
  const mixed = flow.years.filter((f) => f.level === '보통').map((f) => f.year);
  const head = open.length === 3 ? '앞으로 3년은 옮기기 편한 때입니다'
    : open.length ? `옮긴다면 ${years(open)}이 좋습니다`
      : mixed.length ? '옮길 수는 있지만 조건을 꼭 따져야 합니다' : '지금은 옮기기보다 준비할 때입니다';
  const rest = others(flow, (ys) => `${ys}에는 좋은 일과 부담이 함께 오니, 조건이 맞을 때만 움직이시는 편이 낫습니다.`, (ys) => `${ys}에는 새 자리에 적응하는 데 힘이 많이 드니, 지금 자리에서 준비하시는 편이 낫습니다.`);
  const why = open.length === 3 ? '새 자리에서 힘을 얻기 쉬운 때입니다. 서두르지 말고 조건이 맞는 곳을 고르세요.'
    : open.length ? `새 자리에서 힘을 얻기 쉬운 때입니다. ${rest}`
      : mixed.length ? rest
        : '앞으로 3년은 새 자리에 적응하는 데 힘이 많이 듭니다. 옮겨야 한다면 쉴 시간을 먼저 확보하세요.';
  return {
    head,
    strip: { title: '자리를 옮기기에는', items: flow.years.map((f) => ({ label: `${f.year}년`, level: f.level })), note: '내 사주에 필요한 기운이 들어오는지로 본 결과입니다.' },
    letter: [
      why,
      `${WORK_STAY[p.comfort]}에서는 오래 일하실 수 있습니다. 반대로 ${josa(COMFORT[p.comfort].drains, '이', '가')} 이어지면 금방 지치십니다. 지금 회사가 그렇다면 옮기고 싶은 마음이 드는 것이 당연합니다.`,
      `옮기기 전에 이것만은 꼭 확인하세요. ${WORK_ASK[p.lead.group]} 물어보시면 됩니다. 이 조건이 맞아야 의욕이 이어집니다.`,
    ],
  };
}

// ── 돈이 왜 안 모일까요? ──
const MONEY: Record<DriveGroup, { head: string; why: string; leak: string; fix: string }> = {
  비겁: { head: '사람에게 쓰는 돈이 많기 때문입니다', why: '함께하는 사람에게 아끼지 않는 성격입니다. 벌이보다 나누는 데서 차이가 납니다.', leak: '모임, 경조사, 빌려준 돈, 분위기에 끌려 낸 밥값입니다.', fix: '사람에게 쓸 돈을 한 달에 얼마로 정하고 다른 통장에 따로 넣으세요. 빌려 달라는 부탁에는 하루 뒤에 답하세요.' },
  식상: { head: '하고 싶은 일에 먼저 쓰기 때문입니다', why: '벌 재주는 있는데, 좋아하는 것이 생기면 돈보다 마음이 앞섭니다.', leak: '취미, 배움, 새로 시작한 일의 준비물입니다.', fix: '돈이 들어온 날 저축부터 빼고 남은 돈으로 쓰세요. 새로 시작하는 일은 한 번에 하나만 고르세요.' },
  재성: { head: '들어오는 만큼 나갈 일도 만들기 때문입니다', why: '돈의 흐름에는 밝습니다. 다만 기회가 보이면 바로 움직여서, 모이기 전에 다시 나갑니다.', leak: '좋은 기회라는 말에 넣은 돈, 싸게 나왔다는 말에 산 물건입니다.', fix: '큰돈이 들어가는 결정은 사흘 뒤에 하세요. 손대지 않는 통장을 하나 정해 두면 지키기 쉽습니다.' },
  관성: { head: '책임질 일에 먼저 쓰기 때문입니다', why: '맡은 도리와 남의 눈을 중요하게 여겨, 내 몫을 맨 뒤로 미룹니다.', leak: '가족을 위한 지출, 체면 때문에 낸 돈, 거절하지 못한 부탁입니다.', fix: '내 몫의 저축을 고정비처럼 가장 먼저 떼어 두세요. 책임질 금액의 한도도 미리 정하세요.' },
  인성: { head: '고민하는 사이 때를 놓치기 때문입니다', why: '충분히 알아야 움직이는 성격입니다. 잃는 일은 적지만 늘릴 기회도 지나갑니다.', leak: '비교만 하다 미룬 적금, 배우는 데 쓴 돈, 정리하지 않은 고정비입니다.', fix: '완벽한 방법을 찾기 전에 작은 금액으로 자동 저축부터 시작하세요. 알아보는 기한은 일주일로 정하세요.' },
};
function money({ a, p }: Ctx): Omit<Answer, 'people' | 'basis'> {
  const m = MONEY[p.lead.group];
  const share = p.ranking.find((r) => r.group === '재성')!.share;
  const weak = a.rules!.strength.ratio < 50;
  const state = p.weak.includes('재성')
    ? '돈 자체에는 마음이 크게 움직이지 않습니다. 금액보다 "무엇을 위해 모으는지"를 정해야 오래갑니다.'
    : share >= 25 && weak ? '돈을 벌 기회는 많은 편입니다. 다만 혼자 다 챙기려 하면 지치니, 버는 일보다 지키는 방법을 먼저 정하세요.'
      : share >= 25 ? '돈을 다루는 힘이 있는 편입니다. 모으는 규칙만 정하면 차이가 빨리 납니다.'
        : '돈에 대한 관심은 보통입니다. 크게 벌리기보다 꾸준히 떼어 두는 방법이 맞습니다.';
  return { head: m.head, letter: [`${m.why} 돈이 새는 곳은 주로 ${m.leak}`, state, `이번 달부터는 이렇게 해 보세요. ${m.fix}`] };
}

// ── 언제 좋은 사람을 만날까요? ──
function love({ a, p }: Ctx): Omit<Answer, 'people' | 'basis'> {
  const flow = loveYears(a)!;
  const { best } = flow;
  // 만나기 쉬운 해에 배우자 자리도 부딪히면 리포트에서 처음 듣고 놀라지 않게 미리 말한다
  const rough = flow.years.filter((f) => f.clash && best.includes(f.year)).map((f) => f.year);
  const head = !best.length ? '기다리기보다 먼저 만나러 나갈 때입니다' : best.length === 3 ? '앞으로 3년, 기회가 고르게 있습니다' : flow.strong ? `${years(best)}에 인연이 가까워집니다` : `${years(best)}에 만날 기회가 늘어납니다`;
  const why = !best.length ? '앞으로 3년 가운데 유난히 인연이 몰리는 해는 없습니다. 그만큼 내가 만드는 자리가 중요합니다.'
    : '새로운 사람을 만나거나 아는 사람이 다르게 보이기 쉬운 때입니다. 만남의 자리를 이때 늘려 보세요.' + (rough.length ? ` 다만 ${years(rough)}에는 마음도 흔들리기 쉬우니 천천히 알아 가세요.` : '');
  const c = LOVE_COMFORT[p.comfort];
  return {
    head,
    strip: { title: '새로운 만남은', items: flow.years.map((f) => ({ label: `${f.year}년`, level: f.level })), note: '만날 기회가 얼마나 생기기 쉬운지를 본 결과입니다. 그해에만 만난다는 뜻은 아닙니다.' },
    letter: [
      why,
      ...(best.length && best.length < 3 ? [`${others(flow, (ys) => `${ys}에도 만날 기회는 조금 있습니다.`, (ys) => `${ys}에는 새로운 만남이 적은 편이니, 먼저 만나러 나가 보세요.`)} 물론 좋은 해에만 만난다는 뜻은 아닙니다.`] : []),
      `마음이 먼저 끌리는 사람은 ${first(LOVE_DRAW[p.lead.group])}입니다.`,
      `${p.alignment === 'same' ? '그리고' : '다만'} 오래 편안한 사람은 ${josa(c.with, '을', '를')} 만들 수 있는 사람입니다. ${c.scene}에 마음이 놓이실 것입니다.`,
    ],
  };
}

// ── 나는 어떤 일을 잘할까요? ──
const WORK: Record<string, [string, string]> = {
  정관격: ['기준을 세우고 지키는 일을 잘합니다', '공공기관, 큰 조직의 관리와 운영'],
  편관격: ['급하고 어려운 문제를 푸는 일을 잘합니다', '의료, 안전, 체육, 현장을 책임지는 일'],
  식신격: ['꾸준히 만들고 가르치는 일을 잘합니다', '교육, 연구, 음식, 창작'],
  상관격: ['말과 아이디어로 새것을 만드는 일을 잘합니다', '방송과 글, 예술, 기술, 영업, 자유직'],
  정재격: ['돈과 숫자를 정확히 다루는 일을 잘합니다', '금융, 회계, 경영 관리'],
  편재격: ['사람과 기회를 이어 일을 키우는 데 강합니다', '사업, 무역, 부동산, 유통'],
  정인격: ['배우고 가르치는 일을 잘합니다', '교육, 학문, 자격이 필요한 일'],
  편인격: ['한 분야를 깊이 파고드는 일을 잘합니다', '예술, 의약, 특수 기술, 연구'],
  건록격: ['내 이름을 걸고 하는 일을 잘합니다', '독립해서 하는 일, 동료와 함께 꾸리는 일'],
  양인격: ['승부가 분명한 일을 잘합니다', '독립해서 하는 일, 성과로 평가받는 일'],
};
function work({ a, p }: Ctx): Omit<Answer, 'people' | 'basis'> {
  const [head, field] = WORK[a.rules!.gyeok.name], m = MOTIVE[p.lead.deity];
  return {
    head,
    letter: [
      `${m.moves} 힘이 납니다. ${m.scene}.`,
      `어울리는 분야는 ${field}입니다. 지금 하는 일이 다르더라도, 그 안에서 비슷한 역할을 맡으면 잘 풀립니다.`,
      `오래 하실 수 있는 자리는 ${WORK_STAY[p.comfort]}입니다. ${p.alignment === 'conflict' ? '의욕이 나는 일만 좇으면 지치기 쉬우니, 이 조건을 먼저 확인하세요.' : p.alignment === 'same' ? '의욕이 나는 일과 같은 쪽이라, 끌리는 자리를 고르셔도 됩니다.' : '의욕이 나는 일과는 다른 조건이니, 둘을 따로 확인하세요.'}`,
    ],
  };
}

// ── 요즘 왜 이렇게 안 풀릴까요? ──
function stuck({ a, p }: Ctx): Omit<Answer, 'people' | 'basis'> {
  const now = a.seun.sajuYear, year = seasonOf(a, a.seun.ganzhi), ten = p.periods.find((d) => d.isCurrent);
  const c = COMFORT[p.comfort];
  const span = ten ? `${ten.startYear}년부터 ${ten.endYear}년까지` : '';
  const [head, why] = year === 'low' && ten?.season === 'low' ? ['지금은 쉽게 지치는 때입니다', `${now}년과 지금의 10년(${span})이 모두 힘을 많이 쓰게 합니다. 노력이 모자라서가 아닙니다.`]
    : year === 'low' ? [`${now}년이 유난히 힘에 부치는 해입니다`, '한 해의 흐름이 무거운 것이지, 긴 흐름까지 막힌 것은 아닙니다.']
      : ten?.season === 'low' ? ['긴 흐름이 천천히 가는 때입니다', `지금의 10년(${span})은 빨리 이루기보다 다지는 시기입니다. 그래서 애쓴 만큼 바로 보이지 않습니다.`]
        : p.alignment === 'conflict' ? ['때가 아니라 힘을 쓰는 곳이 문제입니다', '지금 흐름은 나쁘지 않습니다. 다만 원하는 일과 편안해지는 일이 서로 달라, 열심히 할수록 지치기 쉽습니다.']
          : p.alignment === 'neutral' ? ['쉬는 시간이 모자란 것일 수 있습니다', '지금 흐름은 나쁘지 않습니다. 원하는 일만 챙기고 편안해지는 일은 미뤄 둔 때에 이런 느낌이 듭니다.']
            : ['흐름은 괜찮습니다. 시작을 미루고 있을 뿐입니다', '지금 흐름은 나쁘지 않고, 원하는 일과 편안한 일도 같은 쪽입니다. 작게라도 시작하면 달라집니다.'];
  const next = p.goodYears[0], open = p.periods.find((d) => d.season === 'open' && d.startYear > (ten?.startYear ?? now));
  return {
    head,
    letter: [
      why,
      `${josa(c.drains, '이', '가')} 이어지면 누구보다 빨리 지치십니다. 최근에 그런 일이 늘지 않았는지 돌아보세요.`,
      `먼저 채우실 것이 있습니다. ${c.when} 마음이 편해지십니다. ${c.scenes[0]}을 이번 주에 하루 만들어 보세요.`,
      next ? `${year === 'low' || ten?.season === 'low' ? `${next}년에는 숨이 트입니다` : `${next}년에는 한결 편안해집니다`}. 앞으로 10년 가운데 가장 먼저 편안해지기 쉬운 해입니다.${open ? (open.startYear === next ? ' 10년마다 바뀌는 긴 흐름도 같은 해에 좋아집니다.' : ` 10년마다 바뀌는 긴 흐름은 ${open.startYear}년부터 좋아집니다.`) : ''}`
        : open ? `${open.startYear}년부터는 긴 흐름이 좋아집니다. 그때까지는 크게 벌이기보다 몸과 생활을 먼저 챙기는 편이 낫습니다.`
          : '유난히 좋은 해를 기다리기보다, 마음이 편해지는 때를 매주 만드는 편이 더 빨리 나아집니다.',
    ],
  };
}

// ── 나는 어떤 사람일까요? ──
const SELF: Record<string, [string, string]> = {
  甲: ['곧게 밀고 나가는 사람입니다', '한번 정하면 잘 굽히지 않고, 앞장서는 자리가 편합니다.'],
  乙: ['유연하면서 실속을 챙기는 사람입니다', '상대에게 맞춰 주는 것 같아도, 필요한 것은 놓치지 않습니다.'],
  丙: ['밝고 넓게 드러내는 사람입니다', '있는 자리의 분위기를 바꾸고, 감정을 오래 숨기지 못합니다.'],
  丁: ['한곳에 깊이 집중하는 사람입니다', '조용해 보여도 마음을 준 일과 사람은 끝까지 챙깁니다.'],
  戊: ['묵직하게 중심을 잡는 사람입니다', '쉽게 흔들리지 않아 주변에서 믿고 기댑니다.'],
  己: ['꼼꼼히 가꾸고 돌보는 사람입니다', '눈에 띄지 않는 일까지 챙겨서 곁에 있는 사람이 편해집니다.'],
  庚: ['원칙이 분명하고 결단이 빠른 사람입니다', '맺고 끊음이 확실하고, 돌려 말하는 것을 답답해합니다.'],
  辛: ['섬세하고 끝까지 완성도를 따지는 사람입니다', '작은 차이를 먼저 알아보고, 대충 넘어가지 못합니다.'],
  壬: ['생각이 넓고 일을 키우는 사람입니다', '새로운 것을 잘 받아들이고, 한자리에 묶이면 답답해합니다.'],
  癸: ['조용히 살피고 깊이 헤아리는 사람입니다', '남이 말하지 않은 마음까지 잘 읽습니다.'],
};
function self({ a, p }: Ctx): Omit<Answer, 'people' | 'basis'> {
  const [head, why] = SELF[a.dayMaster.hanja], m = MOTIVE[p.lead.deity], c = COMFORT[p.comfort];
  const weak = p.weak[0] ?? p.ranking[4].group;
  return {
    head,
    letter: [
      why,
      `마음을 가장 크게 움직이는 것은 ${m.name}입니다. ${m.scene}. 반대로 ${WEAK[weak]}에는 마음이 잘 움직이지 않습니다.`,
      `${c.when} 마음이 편해지십니다. ${c.scenes[0]}, ${c.scenes[1]}이 그런 때입니다. ${p.alignment === 'conflict' ? '원하는 일과 편안한 일이 서로 달라, 쉬는 것도 일부러 챙기셔야 합니다.' : p.alignment === 'same' ? '원하는 일을 하실수록 편안해지는 분입니다.' : '원하는 일과 편안한 일을 따로 챙기셔야 합니다.'}`,
    ],
  };
}

// ── 기타 질문 ──
const monthStrip = (y: ReturnType<typeof answer2027>): Answer['strip'] => ({
  title: '2027년 열두 달 흐름', items: y.months.map((m) => ({ label: `${m.month}월`, level: m.level as Level })),
  note: '내 열두 달끼리 비교한 결과입니다. 다른 사람과 비교한 값이 아닙니다.',
});

const BIZ: Record<DriveGroup, string> = {
  비겁: '스스로 정하고 움직이는 일이 잘 맞습니다. 다만 동업을 하신다면 몫과 역할을 처음부터 글로 정해 두세요.',
  식상: '만들고 알리는 재주가 밑천이 됩니다. 다만 하고 싶은 일을 자꾸 늘리기 쉬우니, 한 가지로 먼저 반응을 확인하세요.',
  재성: '기회를 보고 움직이는 힘이 있습니다. 다만 크게 벌이기 쉬우니, 잃어도 괜찮은 금액을 먼저 정해 두세요.',
  관성: '맡은 일을 끝까지 책임지는 힘이 있습니다. 다만 모든 것을 혼자 정하는 일은 부담이 될 수 있으니, 계약처럼 틀이 있는 일부터 시작하세요.',
  인성: '충분히 알고 시작하는 성격이라 크게 틀리는 일은 적습니다. 다만 준비가 길어지기 쉬우니, 시작할 날짜를 먼저 정해 두세요.',
};
function biz({ a, p }: Ctx): Omit<Answer, 'people' | 'basis'> {
  const flow = moveYears(a)!, open = flow.best, mixed = flow.years.some((f) => f.level === '보통');
  const rest = others(flow, (ys) => `${ys}에는 좋은 일과 부담이 함께 오니, 작게 시험해 보시는 정도가 알맞습니다.`, (ys) => `${ys}에는 새 일에 힘이 많이 드니, 벌이기보다 준비하시는 편이 낫습니다.`);
  return {
    head: open.length === 3 ? '앞으로 3년은 시작하기 편한 때입니다' : open.length ? `시작한다면 ${years(open)}이 좋습니다` : mixed ? '작게 시험해 보는 것부터가 맞습니다' : '지금은 벌이기보다 준비할 때입니다',
    strip: { title: '새로 시작하기에는', items: flow.years.map((f) => ({ label: `${f.year}년`, level: f.level })), note: '내 사주에 필요한 기운이 들어오는지로 본 결과입니다. 사업의 성패를 뜻하지는 않습니다.' },
    letter: [
      open.length ? `새로 벌인 일에서 힘을 얻기 쉬운 때입니다. ${open.length === 3 ? '서두르지 말고 준비가 된 때를 고르세요.' : rest}` : rest,
      BIZ[p.lead.group],
      `${josa(COMFORT[p.comfort].drains, '은', '는')} 오래 하시면 지치기 쉽습니다. 시작하기 전에 그 부분을 나누어 맡을 사람이나 방법을 찾아 두세요. 회사에 다니신다면 그만두기 전에 작게 먼저 해 보시기를 권합니다.`,
    ],
  };
}

const EXAM: Record<DriveGroup, [string, string]> = {
  비겁: ['함께 겨룰 사람이 있을 때 오래갑니다', '혼자 하면 느슨해지고, 같이 하는 사람이 보이면 다시 붙잡으십니다. 함께 공부할 사람을 구하거나 점수를 서로 견주어 보세요.'],
  식상: ['외우기보다 말하고 써 볼 때 남습니다', '읽기만 하면 금방 지루해지십니다. 배운 것을 남에게 설명하듯 말해 보거나, 문제를 직접 만들어 보세요.'],
  재성: ['끝이 눈에 보일 때 힘이 납니다', '막연히 오래 하는 공부는 힘이 빠집니다. 하루 분량을 숫자로 정하고, 끝낸 만큼 표시해 나가세요.'],
  관성: ['정해진 계획표가 있을 때 강합니다', '그때그때 하는 공부보다 시간과 범위가 정해진 공부가 맞습니다. 날짜가 정해진 모의시험을 자주 보세요.'],
  인성: ['뜻을 이해해야 앞으로 나아갑니다', '까닭을 모르고 외우는 공부는 잘 남지 않습니다. 다만 한곳에 오래 머물기 쉬우니, 과목마다 끝낼 날짜를 정해 두세요.'],
};
function exam({ p, b }: Ctx): Omit<Answer, 'people' | 'basis'> {
  const [head, how] = EXAM[p.lead.group], y = answer2027(b), c = COMFORT[p.comfort];
  return {
    head, strip: monthStrip(y),
    letter: [
      how,
      ...(y.good.when ? [`2027년에 공부에 힘을 모으기 좋은 때는 ${y.good.when}입니다. ${y.slow.when ? `${y.slow.when}에는 쉽게 지칠 수 있으니 분량을 조금 줄이세요. 시험이 이때 있다면 앞선 달에 미리 해 두시면 됩니다.` : ''}`.trim()] : []),
      `쉬는 날도 계획에 넣으세요. ${c.when} 마음이 편해지십니다.`,
      '붙고 떨어지는 일은 사주로 정해지지 않습니다. 나에게 맞는 방법으로 준비한 만큼 가까워집니다.',
    ],
  };
}

const BODY: Record<string, [string, string] | null> = {
  극한랭: ['몸을 따뜻하게 하는 것이 먼저입니다', '춥고 어두운 곳에 오래 계시면 기운이 처지기 쉽습니다. 오전에 햇볕을 쬐고, 따뜻한 음식을 챙겨 드세요.'],
  한랭: ['햇볕과 가벼운 운동이 힘이 됩니다', '따뜻하고 밝은 곳에서 기분이 살아나십니다. 오전에 20분만 걸어 보세요.'],
  평온: null,
  조열: ['시원하고 조용한 시간이 힘이 됩니다', '덥고 시끄러운 곳에서 쉽게 예민해지십니다. 저녁에 천천히 걷고, 물을 자주 드세요.'],
  극조열: ['열을 식히고 쉬는 것이 먼저입니다', '덥고 시끄러운 곳에 오래 계시면 마음까지 급해지기 쉽습니다. 잠자는 방을 서늘하게 하고, 저녁 약속을 줄여 보세요.'],
};
const REST: Record<DriveGroup, [string, string]> = {
  비겁: ['함께 움직이는 운동이 잘 맞습니다', '혼자 결심한 운동은 오래가기 어렵습니다. 같이 걷거나 운동할 사람을 한 명 정해 두세요.'],
  식상: ['쌓아 두지 않고 푸는 것이 먼저입니다', '하고 싶은 말을 참으면 몸까지 무거워지십니다. 노래든 글이든 밖으로 꺼내는 시간을 만드세요.'],
  재성: ['눈에 보이는 기록이 힘이 됩니다', '막연히 "건강해야지" 하는 결심은 오래가지 않습니다. 걸음 수나 잠든 시간을 적어 보세요.'],
  관성: ['규칙적인 생활이 가장 큰 힘이 됩니다', '하루의 순서가 흐트러지면 몸부터 지치십니다. 자고 일어나는 시간을 먼저 정해 두세요.'],
  인성: ['잘 쉬는 것이 먼저입니다', '아무 약속도 없는 반나절을 한 주에 한 번 비워 두세요. 푹 주무시거나 읽고 싶던 책을 펴 보셔도 좋습니다.'],
};
function health({ a, p, b }: Ctx): Omit<Answer, 'people' | 'basis'> {
  const [head, how] = BODY[a.rules!.johoo.status] ?? REST[p.comfort], y = answer2027(b);
  return {
    head, strip: monthStrip(y),
    letter: [
      how,
      `${josa(COMFORT[p.comfort].drains, '이', '가')} 이어질 때 가장 먼저 지치십니다. 그럴 때는 약속을 하나 줄이고 일찍 주무세요.`,
      ...(y.slow.when ? [`2027년에는 ${y.slow.when}에 무리하지 마세요. 큰일은 그 앞뒤로 나누어 두시면 한결 편합니다.`] : []),
      '병이 있고 없고는 사주로 알 수 없습니다. 불편한 곳이 있다면 병원에서 먼저 확인하세요.',
    ],
  };
}

const HOME: Record<DriveGroup, string> = {
  비겁: '가까운 사람이 편하게 들를 수 있는 집', 식상: '무언가 만들고 펼쳐 놓을 자리가 있는 집', 재성: '치우기 쉽고 손이 덜 가는 집',
  관성: '오가는 시간이 일정해 하루를 규칙적으로 보낼 수 있는 집', 인성: '조용히 혼자 쉴 방이 있는 집',
};
function house({ p, b }: Ctx): Omit<Answer, 'people' | 'basis'> {
  const y = answer2027(b);
  return {
    head: y.good.when ? `2027년은 ${josa(y.good.when, '이', '가')} 좋습니다` : '날짜보다 집의 조건이 먼저입니다',
    strip: monthStrip(y),
    letter: [
      `열두 달 가운데 흐름이 편한 때입니다. 집을 알아보고 계약하고 짐을 옮기는 일에 힘이 덜 듭니다.${y.good.more ? ` 그 밖에 ${y.good.more}도 좋습니다.` : ''}`,
      `${y.slow.when ? `${y.slow.when}에 옮기셔야 한다면 서류와 비용을 한 번 더 확인하고, 짐은 미리 나누어 정리하세요. ` : ''}이미 정한 날짜가 있다면 바꾸지 않으셔도 됩니다.`,
      `집을 고르실 때는 ${HOME[p.comfort]}을 먼저 보세요. 그런 곳에서 마음이 편해지십니다.`,
    ],
  };
}

const PEOPLE: Record<DriveGroup, [string, string, string]> = {
  비겁: ['내 방식을 존중받아야 편한 분입니다', '대등한 사이를 좋아하셔서, 시키는 대로 하라는 말을 들으면 마음이 닫힙니다.', '싫다고 하기 전에 "이렇게 해 봐도 될까요?" 하고 먼저 제안해 보세요.'],
  식상: ['반응이 없으면 서운해지는 분입니다', '말과 표현으로 가까워지는 성격입니다. 그래서 상대가 조용하면 멀어졌다고 느끼고, 솔직하게 한 말이 세게 들리기도 합니다.', '하고 싶은 말이 떠오르면, 상대가 한 말을 먼저 한 번 짚어 주고 이어 가세요.'],
  재성: ['말보다 행동을 보는 분입니다', '약속만 하고 움직이지 않는 사람에게 크게 실망하십니다. 답답한 마음에 재촉하는 말이 나오기도 합니다.', '부탁하실 때는 언제까지 무엇을 해 주면 되는지 하나만 말해 보세요.'],
  관성: ['거절을 어려워하는 분입니다', '예의와 책임을 중요하게 여겨 참는 일이 많습니다. 참은 마음이 쌓였다가 한꺼번에 서운해지십니다.', '부탁을 받으면 바로 답하지 말고 "내일 알려 드리겠습니다" 하고 하루를 두세요.'],
  인성: ['속마음을 늦게 말하는 분입니다', '혼자 오래 생각하시느라, 상대는 무엇이 서운했는지 모르고 지나갑니다.', '서운한 일은 사흘 안에 짧게 말해 보세요. 길게 설명하지 않으셔도 됩니다.'],
};
function people({ p }: Ctx): Omit<Answer, 'people' | 'basis'> {
  const [head, why, tip] = PEOPLE[p.lead.group], c = LOVE_COMFORT[p.comfort];
  return {
    head,
    letter: [
      why,
      `가장 편안한 사이는 ${c.with}입니다. 반대로 ${c.drains}에서는 누구보다 빨리 지치십니다. 지금 힘든 사이가 그렇다면 성격이 모자라서가 아닙니다.`,
      tip,
    ],
  };
}

// ── 우리 둘, 잘 맞을까요? ──
const STEM_TALK: Record<StemLink, string> = {
  합: '서로 자연스럽게 끌어당깁니다. 의견이 달라도 결국 한쪽으로 모입니다.',
  '같은 기운': '생각하는 방식이 비슷해 길게 설명하지 않아도 통합니다. 고집을 부리는 지점도 같습니다.',
  '내가 돕는 쪽': '내가 먼저 챙기고 맞춰 주는 사이입니다. 해 준 만큼 돌아오지 않는다고 느끼는 날이 있습니다.',
  '상대가 돕는 쪽': '상대가 먼저 챙기고 맞춰 주는 사이입니다. 고맙다는 말을 자주 해 주세요.',
  '내가 누르는 쪽': '결정할 때 내가 이끌기 쉽습니다. 답답해서 한 말이 상대에게는 지적으로 들릴 수 있습니다.',
  '상대가 누르는 쪽': '결정할 때 상대가 이끌기 쉽습니다. 걱정해서 한 말이 나에게는 간섭으로 들릴 수 있습니다.',
};
const AREA: Record<CompatArea, [string, string]> = {
  attraction: ['함께 있으면 설레는 마음이 먼저 생깁니다.', '편안함이 앞서 설렘이 적을 수 있습니다. 새로운 곳에서 만나는 날을 일부러 만드세요.'],
  talk: ['긴 설명 없이도 뜻이 잘 통합니다.', '같은 말도 다르게 듣기 쉽습니다. 짐작하지 말고 한 번 더 물어보세요.'],
  home: ['자고 먹고 쉬는 방식이 자연스럽게 맞춰집니다.', '생활 습관이 다릅니다. 정리하는 방법과 쉬는 시간을 말로 정하면 편해집니다.'],
  support: ['곁에 있는 것만으로 서로 힘이 납니다.', '서로에게 기대기보다 각자 쉬는 방법을 갖고 있을 때 더 편합니다.'],
  recover: ['다투어도 금방 풀립니다.', '다툰 뒤가 오래갑니다. 먼저 말을 거는 방법을 미리 정해 두세요.'],
};
export function answerMatch(me: Birth, you: Birth): Answer | null {
  const [a, b] = [analyse(me), analyse(you)], f = buildCompatFacts(a, b);
  if (!f) return null;
  const sorted = [...COMPAT_AREAS].sort((x, y) => f.stars[y] - f.stars[x]), [top, low] = [sorted[0], sorted[4]];
  const parts = f.type.split(', ');
  return {
    head: `${parts[0]}입니다`,
    letter: [
      parts[1] ? `동시에 ${parts[1]}이기도 합니다. ${STEM_TALK[f.stem]}` : STEM_TALK[f.stem],
      `가장 잘 맞는 곳은 ${COMPAT_AREA_LABEL[top]}입니다. 별 다섯 개 가운데 ${f.stars[top]}개입니다. ${f.stars[top] >= 4 ? AREA[top][0] : '다섯 가지 가운데 가장 나은 곳이니, 여기서부터 가까워지면 좋습니다.'}`,
      ...(f.stars[top] === f.stars[low] ? [] : [`맞춰 갈 곳은 ${COMPAT_AREA_LABEL[low]}입니다. 별은 ${f.stars[low]}개입니다. ${f.stars[low] >= 4 ? '다른 곳보다 조금 덜할 뿐, 여기도 잘 맞는 편입니다.' : AREA[low][1]}`]),
      f.roleOfYou === f.roleOfMe ? `두 분은 서로에게 ${first(ROLE[f.roleOfYou])}입니다.` : `나에게 상대는 ${first(ROLE[f.roleOfYou])}이고, 상대에게 나는 ${first(ROLE[f.roleOfMe])}입니다.`,
    ],
    people: [{ who: '나', pillars: pillarsOf(a) }, { who: '상대', pillars: pillarsOf(b) }],
    basis: '별점은 두 사람의 타고난 글자를 정해진 기준으로 견주어 계산했습니다. 별이 적은 곳은 나쁜 곳이 아니라 서로 맞춰야 할 곳입니다.',
  };
}

const BUILD = { move, money, love, work, stuck, self, biz, exam, health, house, people };

/** 궁합을 뺀 나머지 질문. 판정할 수 없는 사주면 null */
export function answer(topic: Exclude<TopicId, 'match'>, b: Birth): Answer | null {
  if (topic === 'year') {
    const y = answer2027(b);
    return {
      head: y.head,
      strip: monthStrip(y),
      letter: [
        y.why,
        ...(y.good.when ? [`움직이기 좋은 때는 ${y.good.when}입니다. ${y.good.text}${y.good.more ? ` 그 밖에 ${y.good.more}도 좋습니다.` : ''}`] : []),
        ...(y.slow.when ? [`속도를 줄일 때는 ${y.slow.when}입니다. ${y.slow.text}`] : []),
        ...(y.decade ? [`${y.decade.title}. ${y.decade.text}`] : []),
      ],
      people: [{ who: '나', pillars: y.pillars.map((p) => p && p.join('')) }], basis: y.me,
    };
  }
  const a = analyse(b), p = buildDriveProfile(a);
  if (!p || !a.rules) return null;
  const y = a.rules.yongshin.element;
  return {
    ...BUILD[topic]({ a, p, b }),
    people: [{ who: '나', pillars: pillarsOf(a) }],
    basis: `나를 나타내는 글자는 ${a.dayMaster.hangul}(${a.dayMaster.hanja})입니다. 가장 필요한 기운은 ${EL[y]}이고, ${josa(EL[PRODUCED_BY[y]], '이', '가')} 그것을 돕습니다.`,
  };
}
