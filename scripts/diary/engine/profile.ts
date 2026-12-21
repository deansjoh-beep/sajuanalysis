/**
 * 용신 판단 → 다이어리 profile (HANDOFF spec/profile_mapping.md, 3단계).
 *
 * 용신은 사이트 규칙 엔진(analyzeByRules — 자평 표준 v1.5)이 정한다. 이 파일은 그 결과를
 * sajucal.rateYear 가 쓰는 가중치로 옮기는 규칙만 가진다. 모든 값은 결정론(같은 명식 → 같은 profile).
 *
 * 역할 → 가중치(spec 1절): 용신 +2 · 조후(용신과 다를 때) +1 · 희신 +1 · 한신 0 · 구신 -1.5 · 기신 -2.
 * 역할 배정:
 *   - 억부(부조, 신약): 인성 용신 · 비겁 희신 · 관성 한신 · 재성 구신 · 식상 기신
 *     (spec 예시 — 辛金 신약: 희신 金, 기신 水, 구신 木 — 와 같은 억부 배정. 사이트의 생극 기계 배정과 다르다)
 *   - 억부(억제, 신강): 사이트 용신(관·식·재 중 원국 최강) · 그 용신으로 흐르는 쪽 희신 · 나머지 한신 ·
 *     용신을 직접 막는 쪽(비겁 또는 인성) 기신 · 다른 하나 구신
 *   - 조후(극단)·격국(중화): 사이트의 희신·기신·구신·한신을 그대로
 * 관계(spec 3절에 더해, 원본 손 profile 에서 읽은 원칙): 합거 — 일진 천간이 원국 천간을 합으로 묶어 가면
 *   그 천간 가중치 × -0.5. 삼합 — 가중치 × 1.5(±2). 이 둘을 넣어야 원본 profile 과 등급 분포가 맞는다.
 * 조후(spec 1·2절의 "한랭/조열")는 다이어리용 온도로 본다: 월지 ±2 · 일지 ±1 · 시지 ±1, -2 이하 한랭, +2 이상 조열.
 * 사이트 조후 판정(월지+시지)은 일지를 보지 않아 亥월 亥일 巳시 같은 명식을 '평온'으로 본다.
 */
import { analyzeByRulesFromGanzhi } from '../../../src/lib/analysis/rules/index.ts';
import { ratingDistribution, rateYear, type DayResult, type DiaryProfile, type Element } from '../../../src/lib/diary/sajucal.ts';

const EL: Record<string, Element> = { wood: '木', fire: '火', earth: '土', metal: '金', water: '水' };
const KO_EL: Record<string, Element> = { 목: '木', 화: '火', 토: '土', 금: '金', 수: '水' };
const STEM_EL: Record<string, Element> = Object.fromEntries([...'甲乙丙丁戊己庚辛壬癸'].map((c, i) => [c, '木木火火土土金金水水'[i] as Element]));
const GEN: Record<Element, Element> = { 木: '火', 火: '土', 土: '金', 金: '水', 水: '木' };
const CTRL: Record<Element, Element> = { 木: '土', 土: '水', 水: '火', 火: '金', 金: '木' };
const GEN_BY = Object.fromEntries(Object.entries(GEN).map(([a, b]) => [b, a])) as Record<Element, Element>;
const CTRL_BY = Object.fromEntries(Object.entries(CTRL).map(([a, b]) => [b, a])) as Record<Element, Element>;

const COLD = ['亥', '子', '丑'];
const HOT = ['巳', '午', '未'];
const CHUNG: Record<string, [string, string]> = {
  子: ['午', '자오충'], 午: ['子', '자오충'], 丑: ['未', '축미충'], 未: ['丑', '축미충'], 寅: ['申', '인신충'], 申: ['寅', '인신충'],
  卯: ['酉', '묘유충'], 酉: ['卯', '묘유충'], 辰: ['戌', '진술충'], 戌: ['辰', '진술충'], 巳: ['亥', '사해충'], 亥: ['巳', '사해충'],
};
/** 일간 → 합하는 천간, 합 이름(sajucal 과 같은 이름) */
const DM_HAP: Record<string, [string, string]> = {
  甲: ['己', '갑기합'], 己: ['甲', '갑기합'], 乙: ['庚', '을경합'], 庚: ['乙', '을경합'], 丙: ['辛', '병신합'], 辛: ['丙', '병신합'],
  丁: ['壬', '정임합'], 壬: ['丁', '정임합'], 戊: ['癸', '무계합'], 癸: ['戊', '무계합'],
};
const HAP_RESULT: Record<string, Element> = { 갑기합: '土', 을경합: '金', 병신합: '水', 정임합: '木', 무계합: '火' };
const SAMHAP: Array<[string, Element]> = [['신자진 수국', '水'], ['해묘미 목국', '木'], ['인오술 화국', '火'], ['사유축 금국', '金']];
/** 합거: 일진 천간이 원국 천간을 묶어 가면 그 천간의 희기를 거꾸로 받는다(반가운 글자를 잃으면 -, 꺼리는 글자를 없애면 +) */
const HAPGEO = 0.5;
/** 삼합은 육합(0.5×)보다 센 결합 — sajucal 기본 0.8× 대신 1.5×, ±2 안에서 */
const SAMHAP_MULT = 1.5;

export const GOOD_DEFAULT = 2.5;
export const BAD_DEFAULT = -2.0;
/** spec 5절 권장 분포 */
export const CIRCLE_RANGE: [number, number] = [15, 45];
export const TRIANGLE_MAX = 120;

export interface Natal { year: string; month: string; day: string; hour: string | null }

export interface ProfileInput {
  natal: Natal;
  /** [[시작일, 간지], ...] — daeunTimeline() */
  daeun: Array<[string, string]>;
  /** 등급을 맞출 해 */
  year: number;
}

export interface ProfileResult {
  profile: DiaryProfile;
  /** 사람이 읽는 판단 근거 — 배치 로그·검수용(개인정보 없음) */
  memo: string;
  days: DayResult[];
}

/** 다이어리 온도: 월지 ±2 · 일지 ±1 · 시지 ±1 */
export function diaryTemperature(n: Natal): number {
  const t = (b: string | undefined, w: number) => (b && COLD.includes(b) ? -w : b && HOT.includes(b) ? w : 0);
  return t(n.month[1], 2) + t(n.day[1], 1) + t(n.hour?.[1], 1);
}

function weightsFor(n: Natal): { weights: Record<Element, number>; memo: string[] } {
  const r = analyzeByRulesFromGanzhi(n);
  if (!r) throw new Error('명식 간지 오류');
  const dm = STEM_EL[n.day[0]];
  const bi = dm, in_ = GEN_BY[dm], sik = GEN[dm], jae = CTRL[dm], gwan = CTRL_BY[dm];
  const w = {} as Record<Element, number>;
  const y = r.yongshin;
  const memo = [`${r.strength.class}(${Math.round(r.strength.ratio)})`, `용신 ${y.method}`];

  if (y.method === '억부(부조)') {
    Object.assign(w, { [in_]: 2, [bi]: 1, [gwan]: 0, [jae]: -1.5, [sik]: -2 });
  } else if (y.method === '억부(억제)') {
    const yong = EL[y.element];
    const others = [gwan, sik, jae].filter((e) => e !== yong);
    // 희신: 용신으로 흐르는 쪽(식상→재성→관성), 용신이 식상이면 식상이 흘러가는 재성
    const hui = others.find((e) => GEN[e] === yong) ?? others.find((e) => GEN[yong] === e)!;
    const han = others.find((e) => e !== hui)!;
    // 기신: 용신을 극하는 쪽이 비겁·인성 중에 있으면 그것, 아니면 비겁(넘치는 쪽)
    const gi = [bi, in_].find((e) => CTRL[e] === yong) ?? bi;
    const gu = gi === bi ? in_ : bi;
    Object.assign(w, { [yong]: 2, [hui]: 1, [han]: 0, [gu]: -1.5, [gi]: -2 });
  } else {
    Object.assign(w, {
      [EL[y.element]]: 2, [KO_EL[y.huisin[0]]]: 1, [KO_EL[y.hansin[0]]]: 0, [KO_EL[y.gusin[0]]]: -1.5, [KO_EL[y.gisin[0]]]: -2,
    });
  }

  const t = diaryTemperature(n);
  if (y.method !== '조후' && Math.abs(t) >= 2) {
    const johoo: Element = t < 0 ? '火' : '水';
    memo.push(`${t < 0 ? '한랭' : '조열'}(온도 ${t}) → 조후 ${johoo}`);
    if (w[johoo] < 1) w[johoo] = 1;
  }
  return { weights: w, memo };
}

/** 같은 오행 안의 글자 차이(spec 2절)와 관계 덮어쓰기(3절) */
function bonusesFor(n: Natal, weights: Record<Element, number>) {
  const branch: Record<string, number> = {};
  const stem: Record<string, number> = {};
  const rel: Record<string, number> = {};
  const t = diaryTemperature(n);
  // 조토·습토 — 辰은 물 창고, 戌은 불 창고라 반대쪽 계절에서 한 단계 더
  if (t <= -2) Object.assign(branch, { 戌: 0.5, 未: 0.5, 丑: -0.5, 辰: -1.0 });
  else if (t >= 2) Object.assign(branch, { 丑: 0.5, 辰: 0.5, 未: -0.5, 戌: -1.0 });
  // 원국(월·일·시지)과 충하는 글자 -0.5 (같은 글자는 한 번만)
  const hit = new Set<string>();
  for (const b of [n.month[1], n.day[1], n.hour?.[1]]) {
    if (!b || hit.has(CHUNG[b][0])) continue;
    hit.add(CHUNG[b][0]);
    branch[CHUNG[b][0]] = (branch[CHUNG[b][0]] ?? 0) - 0.5;
  }
  // 연지와의 충(뿌리 충) -2.0
  rel[CHUNG[n.year[1]][1]] = -2.0;
  // 일간 합: 합 상대(관성·재성)가 반가우면 관계 +1.5, 상대 천간 +0.5. 합 결과 오행이 반가워도 상대 천간 +0.5
  const [partner, hapName] = DM_HAP[n.day[0]];
  if (weights[STEM_EL[partner]] > 0) rel[hapName] = 1.5;
  if (weights[STEM_EL[partner]] > 0 || weights[HAP_RESULT[hapName]] > 0) stem[partner] = 0.5;
  for (const s of [n.year[0], n.month[0], n.hour?.[0]]) {
    if (!s) continue;
    const name = DM_HAP[s][1];
    if (!(name in rel)) rel[name] = Math.round(-HAPGEO * weights[STEM_EL[s]] * 10) / 10;
  }
  for (const [name, e] of SAMHAP) rel[name] = Math.max(-2, Math.min(2, SAMHAP_MULT * weights[e]));
  return { branch, stem, rel };
}

/**
 * spec 5절 임계값 조정 — ▲ 120개 초과면 bad -0.5, ○ 15개 미만이면 good -0.5, 45개 초과면 good +0.5.
 * spec 은 한 번에 하나씩 최대 4회지만, 그러면 300개 표본 명식의 30%가 권장 범위 밖에 남아서
 * 한 번에 둘 다 고치고 최대 ADJUST_ROUNDS 회까지 돈다.
 */
export const ADJUST_ROUNDS = 8;
export function buildProfile(input: ProfileInput): ProfileResult {
  const { weights, memo } = weightsFor(input.natal);
  const { branch, stem, rel } = bonusesFor(input.natal, weights);
  const force: Record<string, '◎◎'> = {};
  for (const [d] of input.daeun.slice(1)) if (d.startsWith(`${input.year}-`)) force[d] = '◎◎';
  const profile: DiaryProfile = {
    natal: input.natal,
    daeun: input.daeun,
    weights,
    stem_bonus: stem,
    branch_bonus: branch,
    rel,
    good: GOOD_DEFAULT,
    bad: BAD_DEFAULT,
    force_rating: force,
  };
  let days = rateYear(profile, input.year);
  for (let i = 0; i < ADJUST_ROUNDS; i++) {
    const d = ratingDistribution(days);
    let moved = false;
    if (d['▲'] > TRIANGLE_MAX) { profile.bad = profile.bad! - 0.5; moved = true; }
    if (d['○'] < CIRCLE_RANGE[0]) { profile.good = profile.good! - 0.5; moved = true; }
    else if (d['○'] > CIRCLE_RANGE[1]) { profile.good = profile.good! + 0.5; moved = true; }
    if (!moved) break;
    days = rateYear(profile, input.year);
  }
  memo.push(`가중치 ${Object.entries(weights).map(([k, v]) => `${k}${v}`).join(' ')}`, `good ${profile.good} bad ${profile.bad}`);
  profile.memo = memo.join(' · ');
  return { profile, memo: profile.memo as string, days };
}

/**
 * 대운 목록 → [[교체일, 간지], ...]. 교체일은 "대운수와 생일 기준"(spec 6절) — 사이트 대운의 시작 연도
 * (출생연도 + 대운수, 만 나이)의 양력 생일 **다음 날**(원본 다이어리와 같게, OWNER 결정 2026-12-21).
 * 2/29 생은 평년엔 2/28 을 생일로 보아 3/1, 윤년에도 3/1.
 */
export function daeunTimeline(solarBirth: string, entries: Array<{ startYear: number; ganzhi: string }>): Array<[string, string]> {
  const [, m, d] = solarBirth.split('-').map(Number);
  return entries.map((e) => {
    const last = new Date(Date.UTC(e.startYear, m, 0)).getUTCDate(); // 그해 그 달 말일
    const next = new Date(Date.UTC(e.startYear, m - 1, Math.min(d, last) + 1));
    return [next.toISOString().slice(0, 10), e.ganzhi];
  });
}
