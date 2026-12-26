/**
 * 상담 기본정보(ConsultProfile) — 고객 한 명의 만세력·사주팔자·대운·세운·월운을 상담 전에 한 번 계산해 둔 것.
 *
 * - 입력은 저장용 명식(MyeongsikParams)뿐이다. 생년월일시 원문이 없어도 전부 유도되므로,
 *   사주 코드만 있는 고객도 재입력 없이 같은 정보로 상담할 수 있다.
 * - 계산은 결정론적이다(LLM 미사용). 서버가 만들어 consult_profiles에 코드별로 저장하고(db/consult.ts),
 *   상담 AI는 여기 적힌 값만 근거로 쓴다.
 * - 용신·강약·격국은 유료 리포트와 같은 규칙 엔진(analysis/rules)을 쓴다 — 리포트와 상담의 말이 어긋나지 않게.
 *
 * ⚠️ api/code.ts에서 닿는 파일이라 상대 import에 .js 확장자가 필요하다(Vercel Node ESM).
 */
import {
  calculateDeity,
  calculateGyeok,
  calculateYongshin,
  elementMap,
  getGongmangSummary,
  getHapChungSummary,
  getOriginalSipseungSummary,
  getShinsalSummary,
  getSipseung,
  hanjaToHangul,
  hiddenStems,
  isChung,
  getYukhap,
} from '../../utils/saju.js';
import { analyzeByRulesFromGanzhi, type RulesAnalysis } from '../analysis/rules/index.js';
import { branchMainStem, ELEMENT_KO, STEM_ELEMENT, type Ohaeng } from '../analysis/rules/tables.js';
import { activeBand, buildDaeunBands } from '../analysis/lifeIndex.js';
import { getSeunGanzhi, getWolunData } from '../manseryeok/wolun.js';
import type { MyeongsikParams } from '../buildMyeongsik.js';
import { contactText, deityText, incomingText, readingsText } from './readings.js';

/** 계산 내용이 바뀌면 올린다 — 저장된 옛 버전은 다음 조회 때 다시 만들어진다. */
export const CONSULT_PROFILE_VERSION = 3;

/** 세운 범위: 기준 연도 −3 ~ +5. 지난 해는 고객이 실제로 겪은 일과 맞춰 보는 데 쓴다. */
const SEUN_BEFORE = 3;
const SEUN_AFTER = 5;

/** 같은 오행이 이만큼 쌓이면 용신·희신이어도 유리하게 보지 않는다 — 일진 캘린더(iljinCalendar.ts)와 같은 확정값. */
const ELEMENT_EXCESS_THRESHOLD = 7;

export type RunVerdict = '유리' | '대체로 유리' | '엇갈림' | '보통' | '대체로 불리' | '불리';

export interface ProfilePillar {
  position: '년주' | '월주' | '일주' | '시주';
  ganzhi: string;
  hangul: string;
  stemDeity: string;
  branchDeity: string;
  hiddenStems: string;
  unseong: string;
}

export interface ProfileRun {
  ganzhi: string;
  hangul: string;
  stemDeity: string;
  branchDeity: string;
  unseong: string;
  /** 원국 지지와의 합·충 (없으면 빈 배열) */
  contacts: string[];
  /** 용신·희신·기신·구신에 비춘 판정 — 상담 AI가 시기의 유불리를 지어내지 않게 계산해 둔다 */
  verdict: RunVerdict;
  /** 판정 근거 (예: '금 용신', '토 희신이나 과다') */
  verdictBasis: string[];
}

export interface ProfileDaeun extends ProfileRun {
  startAge: number;
  startYear: number;
}

export interface ProfileSeun extends ProfileRun {
  year: number;
}

export interface ProfileWolun extends ProfileRun {
  /** 절입 시작일(KST, YYYY-MM-DD) */
  from: string;
  /** 다음 절입일(KST, 이 날 전까지) */
  to: string;
}

export interface ConsultProfile {
  version: number;
  /** 세운·월운 범위의 기준 연도(서울 기준 양력) */
  baseYear: number;
  gender: 'male' | 'female';
  birthYear: number;
  timeUnknown: boolean;
  pillars: ProfilePillar[];
  dayMaster: { hanja: string; hangul: string; element: string };
  ohaeng: Record<string, number>;
  strength: string;
  gyeok: string;
  yongshin: { primary: string; huisin: string; gisin: string; gusin: string; johoo: string; johooHuisin: string };
  relations: string;
  gongmang: string;
  shinsal: string;
  unseong: string;
  daeun: ProfileDaeun[];
  seun: ProfileSeun[];
  wolun: ProfileWolun[];
}

/** 화면 표기 — 기존 만세력 화면과 같은 '화(火)' 꼴 */
const ELEMENT_LABEL: Record<Ohaeng, string> = { wood: '목(木)', fire: '화(火)', earth: '토(土)', metal: '금(金)', water: '수(水)' };

const STEMS = '甲乙丙丁戊己庚辛壬癸';
const BRANCHES = '子丑寅卯辰巳午未申酉戌亥';

/** 60갑자에 있는 간지인지 (천간·지지의 음양이 맞아야 한다). */
export const isGanzhi = (v: unknown): v is string => {
  if (typeof v !== 'string' || v.length !== 2) return false;
  const s = STEMS.indexOf(v[0]);
  const b = BRANCHES.indexOf(v[1]);
  return s >= 0 && b >= 0 && s % 2 === b % 2;
};

/**
 * 외부에서 들어온 명식을 검증해 허용된 필드만 남긴다. 잘못된 값이면 null.
 * 코드 없이 온 방문자의 입력을 저장하는 경로라, 모르는 키는 옮기지 않는다.
 */
export function sanitizeMyeongsik(raw: unknown): MyeongsikParams | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, any>;
  const p = m.pillars;
  if (!p || !isGanzhi(p.year) || !isGanzhi(p.month) || !isGanzhi(p.day)) return null;
  const hour = p.hour == null || m.timeUnknown === true ? null : p.hour;
  if (hour !== null && !isGanzhi(hour)) return null;
  if (m.gender !== 'male' && m.gender !== 'female') return null;
  if (m.daeunDirection !== 'forward' && m.daeunDirection !== 'backward') return null;
  if (!Number.isInteger(m.daeunsu) || m.daeunsu < 0 || m.daeunsu > 12) return null;
  if (!Number.isInteger(m.birthYear) || m.birthYear < 1900 || m.birthYear > 2100) return null;
  return {
    pillars: { year: p.year, month: p.month, day: p.day, hour },
    gender: m.gender,
    daeunsu: m.daeunsu,
    daeunDirection: m.daeunDirection,
    birthYear: m.birthYear,
    timeUnknown: hour === null,
  };
}

const toHangul = (gz: string) => `${hanjaToHangul[gz[0]] ?? gz[0]}${hanjaToHangul[gz[1]] ?? gz[1]}`;

/** 저장된 명식 → 만세력 화면·카드가 쓰는 [시, 일, 월, 년] 배열. getSajuData 와 같은 모양(카드가 읽는 필드). */
export function myeongsikToSajuData(m: MyeongsikParams): any[] {
  const dayStem = m.pillars.day[0];
  const toPillar = (title: string, gz: string | null) => {
    if (!gz) {
      return {
        title,
        stem: { hanja: '?', hangul: '?', element: '', deity: '' },
        branch: { hanja: '?', hangul: '?', element: '', deity: '', hidden: '' },
      };
    }
    const [stem, branch] = [gz[0], gz[1]];
    return {
      title,
      stem: {
        hanja: stem,
        hangul: hanjaToHangul[stem],
        element: elementMap[stem],
        deity: title === '일주' ? '일간' : calculateDeity(dayStem, stem),
      },
      branch: {
        hanja: branch,
        hangul: hanjaToHangul[branch],
        element: elementMap[branch],
        deity: calculateDeity(dayStem, branch, true),
        hidden: (hiddenStems[branch] || []).join(', '),
      },
    };
  };
  const hour = m.timeUnknown ? null : m.pillars.hour;
  return [
    toPillar('시주', hour),
    toPillar('일주', m.pillars.day),
    toPillar('월주', m.pillars.month),
    toPillar('년주', m.pillars.year),
  ];
}

const analyze = (m: MyeongsikParams): RulesAnalysis | null =>
  analyzeByRulesFromGanzhi({
    year: m.pillars.year,
    month: m.pillars.month,
    day: m.pillars.day,
    hour: m.timeUnknown ? null : m.pillars.hour,
  });

/** 상담 화면 카드용 묶음 — 용신·강약·격국은 규칙 엔진 값으로 덮어 상담 본문과 맞춘다. */
export function buildChatSaju(m: MyeongsikParams) {
  const sajuResult = myeongsikToSajuData(m);
  const rules = analyze(m);
  const legacyYongshin = calculateYongshin(sajuResult);
  const legacyGyeok = calculateGyeok(sajuResult);
  return {
    sajuResult,
    daeunResult: buildDaeunBands(m.pillars.month, m.daeunsu, m.daeunDirection).map((b) => ({
      startAge: b.startAge,
      startYear: m.birthYear + b.startAge,
      stem: b.gan,
      branch: b.ji,
    })),
    yongshinResult: rules
      ? { ...legacyYongshin, yongshin: ELEMENT_LABEL[rules.yongshin.element], strength: rules.strength.class }
      : legacyYongshin,
    gyeokResult: rules ? { ...legacyGyeok, gyeok: rules.gyeok.name } : legacyGyeok,
  };
}

export function buildConsultProfile(m: MyeongsikParams, baseYear: number): ConsultProfile {
  const saju = myeongsikToSajuData(m);
  const dayStem = m.pillars.day[0];
  const natal = [...saju].reverse().filter((p) => p.branch.hanja !== '?');

  const rules = analyze(m);
  const roles = new Map<string, { label: string; sign: 1 | -1 }>();
  if (rules) {
    // 뒤에 넣은 것이 앞의 것을 덮는다 — 용신이 가장 우선
    if (rules.yongshin.johooHuisin) roles.set(rules.yongshin.johooHuisin, { label: '조후 희신', sign: 1 });
    roles.set(rules.yongshin.gusin, { label: '구신', sign: -1 });
    roles.set(rules.yongshin.gisin, { label: '기신', sign: -1 });
    roles.set(rules.yongshin.huisin, { label: '희신', sign: 1 });
    roles.set(rules.yongshin.primary, { label: '용신', sign: 1 });
  }
  /** 간지의 오행 두 개 — 천간, 지지 본기 */
  const elementsOf = (gz: string) => [gz[0], branchMainStem(gz[1])].map((stem) => ELEMENT_KO[STEM_ELEMENT[stem]]);
  const natalElements = natal.flatMap((p) => elementsOf(`${p.stem.hanja}${p.branch.hanja}`));

  /** 천간·지지를 하나씩 용신 체계에 대 본다. around는 함께 작용하는 큰 운(대운·세운)의 간지. */
  const judge = (gz: string, around: string[]): Pick<ProfileRun, 'verdict' | 'verdictBasis'> => {
    const all = [...natalElements, ...around.flatMap(elementsOf), ...elementsOf(gz)];
    const signs: number[] = [];
    const basis: string[] = [];
    for (const el of elementsOf(gz)) {
      const role = roles.get(el);
      const excess = role?.sign === 1 && all.filter((x) => x === el).length >= ELEMENT_EXCESS_THRESHOLD;
      signs.push(!role || excess ? 0 : role.sign);
      if (role) basis.push(`${el} ${role.label}${excess ? '이나 과다' : ''}`);
    }
    const plus = signs.includes(1);
    const minus = signs.includes(-1);
    const both = signs[0] === signs[1];
    const verdict: RunVerdict =
      plus && minus ? '엇갈림' : plus ? (both ? '유리' : '대체로 유리') : minus ? (both ? '불리' : '대체로 불리') : '보통';
    return { verdict, verdictBasis: [...new Set(basis)] };
  };

  const run = (gz: string, around: string[] = []): ProfileRun => ({
    ...judge(gz, around),
    ganzhi: gz,
    hangul: toHangul(gz),
    stemDeity: calculateDeity(dayStem, gz[0]) || '',
    branchDeity: calculateDeity(dayStem, gz[1], true) || '',
    unseong: getSipseung(dayStem, gz[1]) || '',
    contacts: natal.flatMap((p) => {
      const out: string[] = [];
      if (isChung(p.branch.hanja, gz[1])) out.push(`${p.title} 지지와 충`);
      if (getYukhap(p.branch.hanja, gz[1])) out.push(`${p.title} 지지와 합`);
      return out;
    }),
  });

  const ohaeng: Record<string, number> = { 목: 0, 화: 0, 토: 0, 금: 0, 수: 0 };
  for (const p of natal) {
    ohaeng[ELEMENT_KO[p.stem.element as Ohaeng]] += 1;
    ohaeng[ELEMENT_KO[p.branch.element as Ohaeng]] += 1;
  }

  const chat = buildChatSaju(m);
  const bands = buildDaeunBands(m.pillars.month, m.daeunsu, m.daeunDirection);
  const daeunOf = (year: number): string[] => {
    const band = activeBand(bands, year - m.birthYear);
    return band ? [`${band.gan}${band.ji}`] : [];
  };

  const seun: ProfileSeun[] = [];
  for (let y = baseYear - SEUN_BEFORE; y <= baseYear + SEUN_AFTER; y++) {
    seun.push({ year: y, ...run(getSeunGanzhi(y).ganzhi, daeunOf(y)) });
  }
  // 1월·2월 초는 전년도 사주 연도에 속하므로 전년도부터 내년까지 담는다.
  const wolun: ProfileWolun[] = [baseYear - 1, baseYear, baseYear + 1].flatMap((y) =>
    getWolunData(y).map((w) => ({
      from: w.startKstISO.slice(0, 10),
      to: w.endKstISO.slice(0, 10),
      ...run(w.ganzhi, [...daeunOf(y), getSeunGanzhi(y).ganzhi]),
    })),
  );

  return {
    version: CONSULT_PROFILE_VERSION,
    baseYear,
    gender: m.gender,
    birthYear: m.birthYear,
    timeUnknown: m.timeUnknown,
    pillars: natal.map((p) => ({
      position: p.title,
      ganzhi: `${p.stem.hanja}${p.branch.hanja}`,
      hangul: `${p.stem.hangul}${p.branch.hangul}`,
      stemDeity: p.stem.deity,
      branchDeity: p.branch.deity,
      hiddenStems: p.branch.hidden,
      unseong: getSipseung(dayStem, p.branch.hanja) || '',
    })),
    dayMaster: { hanja: dayStem, hangul: hanjaToHangul[dayStem], element: ELEMENT_KO[STEM_ELEMENT[dayStem] as Ohaeng] },
    ohaeng,
    strength: String(chat.yongshinResult.strength ?? ''),
    gyeok: String(chat.gyeokResult.gyeok ?? ''),
    yongshin: {
      primary: rules?.yongshin.primary ?? '',
      huisin: rules?.yongshin.huisin ?? '',
      gisin: rules?.yongshin.gisin ?? '',
      gusin: rules?.yongshin.gusin ?? '',
      johoo: rules ? String(rules.johoo.status) : '',
      johooHuisin: rules?.yongshin.johooHuisin ?? '',
    },
    relations: getHapChungSummary(saju),
    gongmang: getGongmangSummary(dayStem, m.pillars.day[1], saju),
    shinsal: getShinsalSummary(saju),
    unseong: getOriginalSipseungSummary(dayStem, saju),
    daeun: chat.daeunResult.map((d) => ({ startAge: d.startAge, startYear: d.startYear, ...run(`${d.stem}${d.branch}`) })),
    seun,
    wolun,
  };
}

// ─── 상담 AI에 넣는 글 ──────────────────────────────────────────────────────

const runText = (p: ConsultProfile, r: ProfileRun) =>
  `${r.hangul}(${r.ganzhi}) 위 ${deityText(p, r.stemDeity)}·아래 ${deityText(p, r.branchDeity)}·${r.unseong}${r.contacts.length ? ` / ${r.contacts.map(contactText).join(', ')}` : ''} / 판정: ${r.verdict}${r.verdictBasis.length ? `(${r.verdictBasis.join(', ')})` : ''}`;

/** 연 나이(올해 − 출생 연도) — 대운 시작 나이·인생 100년 지수와 같은 기준. */
export const profileAge = (p: Pick<ConsultProfile, 'birthYear'>, year: number) => year - p.birthYear;

export function currentDaeunIndex(p: ConsultProfile, year: number): number {
  const age = profileAge(p, year);
  let idx = -1;
  p.daeun.forEach((d, i) => {
    if (age >= d.startAge) idx = i;
  });
  return idx;
}

const shortDate = (ymd: string) => `${ymd.slice(0, 4)}년 ${Number(ymd.slice(5, 7))}월 ${Number(ymd.slice(8, 10))}일`;

/** 이어지는 달을 묶어 '언제부터 언제 전까지'로 — AI가 여러 줄을 직접 훑다가 기간을 틀리지 않게 한다. */
function periodSummary(p: ConsultProfile, months: ProfileWolun[], verdicts: RunVerdict[]): string {
  const spans: Array<{ from: string; to: string; why: string[] }> = [];
  for (const w of months) {
    if (!verdicts.includes(w.verdict)) continue;
    const last = spans[spans.length - 1];
    const why = `${Number(w.from.slice(5, 7))}월 ${incomingText(p, w)}`;
    if (last?.to === w.from) {
      last.to = w.to;
      last.why.push(why);
    } else spans.push({ from: w.from, to: w.to, why: [why] });
  }
  return spans.map((x) => `${shortDate(x.from)}부터 ${shortDate(x.to)} 전까지 — 들어오는 힘: ${x.why.join(', ')}`).join(' / ') || '뚜렷한 기간 없음';
}

/** 저장된 기본정보 → 상담 프롬프트의 근거 블록. todayYmd는 서울 기준 YYYY-MM-DD. */
export function profileToPromptText(p: ConsultProfile, todayYmd: string): string {
  const year = Number(todayYmd.slice(0, 4));
  const daeunIdx = currentDaeunIndex(p, year);
  // 이번 달을 포함해 앞으로 13개월
  const start = Math.max(0, p.wolun.findIndex((w) => todayYmd < w.to));
  const months = p.wolun.slice(start, start + 13);
  return [
    `성별 ${p.gender === 'male' ? '남' : '여'} / ${p.birthYear}년생 / 올해 연 나이 ${profileAge(p, year)}세${p.timeUnknown ? ' / 태어난 시간 모름(시주 제외하고 판단)' : ''}`,
    '[사주팔자]',
    ...p.pillars.map(
      (x) => `${x.position} ${x.hangul}(${x.ganzhi}) 위 ${x.stemDeity}·아래 ${x.branchDeity}·지장간 ${x.hiddenStems}·${x.unseong}`,
    ),
    `일간 ${p.dayMaster.hangul}(${p.dayMaster.hanja}) ${p.dayMaster.element} / 강약 ${p.strength} / 격국 ${p.gyeok}`,
    `용신 ${p.yongshin.primary} / 희신 ${p.yongshin.huisin} / 기신 ${p.yongshin.gisin} / 구신 ${p.yongshin.gusin} / 조후 ${p.yongshin.johoo}`,
    `오행 개수 ${Object.entries(p.ohaeng).map(([k, v]) => `${k}${v}`).join(' ')}`,
    p.relations && `원국 합충: ${p.relations}`,
    p.gongmang && `공망: ${p.gongmang}`,
    p.shinsal && `신살: ${p.shinsal}`,
    readingsText(p),
    '[대운 — 10년 단위, 연 나이 기준]',
    ...p.daeun.map((d, i) => `${d.startAge}세(${d.startYear}년)부터 ${runText(p, d)}${i === daeunIdx ? ' ← 현재' : ''}`),
    '[세운 — 연도별]',
    ...p.seun.map((s) => `${s.year}년 ${runText(p, s)}${s.year === year ? ' ← 올해' : s.year < year ? ' ← 지난 해' : ''}`),
    '[월운 — 절기 기준 기간]',
    ...months.map((w, i) => `${w.from}~${w.to} 전까지 ${runText(p, w)}${i === 0 ? ' ← 지금' : ''}`),
    '[앞으로 1년 시기 요약 — 시기를 말할 때는 이 기간을 쓴다]',
    `유리한 때: ${periodSummary(p, months, ['유리', '대체로 유리'])}`,
    `조심할 때: ${periodSummary(p, months, ['불리', '대체로 불리'])}`,
  ]
    .filter(Boolean)
    .join('\n');
}
