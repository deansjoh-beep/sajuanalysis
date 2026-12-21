/**
 * 운세 다이어리 연간 일진 엔진 — reference/engine/sajucal.py 의 TS 이식.
 *
 * 절입(Meeus 저정밀 태양 황경 + 4분 보정), 연·월·일 기둥, 십성, 합충형·삼합·복음 태그,
 * 용신 가중치(profile) 기반 날짜 점수와 월별 상대 등급(◎◎ ◎ ○ △ ▲ ▲▲)을 계산한다.
 * 파이썬 원본과 결과가 같아야 한다(골든 테스트: sajucal.test.ts).
 * 날짜는 모두 KST 기준 'YYYY-MM-DD' 문자열/벽시계 시각으로 다룬다(타임존 독립).
 */

export const STEMS = '甲乙丙丁戊己庚辛壬癸';
export const BRANCHES = '子丑寅卯辰巳午未申酉戌亥';
const KO_SRC = '갑을병정무기경신임계자축인묘진사오미신유술해';
export const KO: Record<string, string> = Object.fromEntries(
  [...(STEMS + BRANCHES)].map((c, i) => [c, KO_SRC[i]]),
);

export type Element = '木' | '火' | '土' | '金' | '水';
const S_EL: Record<string, Element> = Object.fromEntries(
  [...STEMS].map((c, i) => [c, '木木火火土土金金水水'[i] as Element]),
);
const S_YY: Record<string, number> = Object.fromEntries([...STEMS].map((c, i) => [c, i % 2 === 0 ? 1 : 0]));
const B_EL: Record<string, Element> = Object.fromEntries(
  [...BRANCHES].map((c, i) => [c, '水土木木土火火土金金土水'[i] as Element]),
);
const B_MAIN: Record<string, string> = Object.fromEntries(
  [...BRANCHES].map((c, i) => [c, '癸己甲乙戊丙丁己庚辛戊壬'[i]]),
);
const GEN: Record<Element, Element> = { 木: '火', 火: '土', 土: '金', 金: '水', 水: '木' };
const CTRL: Record<Element, Element> = { 木: '土', 土: '水', 水: '火', 火: '金', 金: '木' };

// ---------------- 날짜 유틸 (UTC 자정 = 그 날짜의 일련번호) ----------------
const DAY_MS = 86_400_000;
export function dateNum(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / DAY_MS;
}
export function numToIso(n: number): string {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

/** KST 벽시계 시각(naive). */
export interface KstTime {
  iso: string; // 'YYYY-MM-DDTHH:MM'
  date: string; // 'YYYY-MM-DD'
  hour: number;
}

// ---------------- 절입 ----------------
export const JEOL_DEF: Array<[number, string, string]> = [
  [285, '소한', '小寒'], [315, '입춘', '立春'], [345, '경칩', '驚蟄'], [15, '청명', '淸明'],
  [45, '입하', '立夏'], [75, '망종', '芒種'], [105, '소서', '小暑'], [135, '입추', '立秋'],
  [165, '백로', '白露'], [195, '한로', '寒露'], [225, '입동', '立冬'], [255, '대설', '大雪'],
];

const rad = (deg: number) => (deg * Math.PI) / 180;
const mod = (a: number, n: number) => ((a % n) + n) % n;

/** UTC epoch ms → 태양 겉보기 황경(도). JD(TT 근사: ΔT 69초 가산). */
export function sunLon(ms: number): number {
  const jd = ms / DAY_MS + 2440587.5 + 69 / 86400;
  const T = (jd - 2451545.0) / 36525;
  const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
  const M = rad(357.52911 + 35999.05029 * T - 0.0001537 * T * T);
  const C =
    (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(M) +
    (0.019993 - 0.000101 * T) * Math.sin(2 * M) +
    0.000289 * Math.sin(3 * M);
  const om = rad(125.04 - 1934.136 * T);
  return mod(L0 + C - 0.00569 - 0.00478 * Math.sin(om), 360);
}

/** UTC ms → KST 벽시계(+4분 계통 보정, 초 절사). */
function toKst(ms: number, correctMin = 4): KstTime {
  const t = new Date(ms + 9 * 3_600_000 + correctMin * 60_000);
  const iso = t.toISOString().slice(0, 16);
  return { iso, date: iso.slice(0, 10), hour: t.getUTCHours() };
}

function bisect(loMs: number, hiMs: number, target: number, iters: number): number {
  const f = (t: number) => mod(sunLon(t) - target + 180, 360) - 180;
  let lo = loMs;
  let hi = hiMs;
  for (let i = 0; i < iters; i++) {
    // 파이썬 timedelta 는 마이크로초 단위로 반올림 — 결과(분 단위)에는 영향 없음
    const mid = lo + (hi - lo) / 2;
    if (f(mid) < 0) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** i번째 절(0=소한 … 11=대설)의 절입 시각(KST). */
export function jeolTime(year: number, i: number): KstTime {
  const target = JEOL_DEF[i][0];
  const approx = Date.UTC(year, 0, 6) + 30.44 * i * DAY_MS;
  return toKst(bisect(approx - 8 * DAY_MS, approx + 8 * DAY_MS, target, 60));
}

export interface JeolEntry {
  time: KstTime;
  /** 새 월이 시작되는 날짜 — 정오 이전 절입이면 당일, 이후면 다음날 */
  start: string;
  name: string;
  hanja: string;
}

export function jeolTable(year: number, override?: Record<string, string>): JeolEntry[] {
  return JEOL_DEF.map(([, name, hanja], i) => {
    let time = jeolTime(year, i);
    if (override?.[name]) {
      const iso = override[name].slice(0, 16);
      time = { iso, date: iso.slice(0, 10), hour: Number(iso.slice(11, 13)) };
    }
    const start = time.hour < 12 ? time.date : numToIso(dateNum(time.date) + 1);
    return { time, start, name, hanja };
  });
}

const TERM_NAMES = ['춘분', '청명', '곡우', '입하', '소만', '망종', '하지', '소서', '대서', '입추', '처서', '백로',
  '추분', '한로', '상강', '입동', '소설', '대설', '동지', '소한', '대한', '입춘', '우수', '경칩'];

/** [y0-m0-01, y1-m1-01) 사이 24절기 시각(KST) — terms24.py 이식. */
export function terms24(y0: number, m0: number, y1: number, m1: number): Array<{ time: KstTime; name: string }> {
  const out: Array<{ time: KstTime; name: string }> = [];
  const end = Date.UTC(y1, m1 - 1, 1);
  const STEP = 6 * 3_600_000;
  for (let t = Date.UTC(y0, m0 - 1, 1); t < end; t += STEP) {
    const a = sunLon(t);
    const b = sunLon(t + STEP);
    if (Math.floor(a / 15) !== Math.floor(b / 15) || b < a) {
      const deg = ((Math.floor(a / 15) + 1) * 15) % 360;
      out.push({ time: toKst(bisect(t, t + STEP, deg, 50)), name: TERM_NAMES[deg / 15] });
    }
  }
  return out;
}

// ---------------- 기둥 ----------------
export function dayGanji(iso: string): string {
  const idx = mod(54 + dateNum(iso) - dateNum('2000-01-01'), 60); // 2000-01-01 = 戊午
  return STEMS[idx % 10] + BRANCHES[idx % 12];
}

export function ganjiOfYear(y: number): string {
  const i = mod(y - 4, 60);
  return STEMS[i % 10] + BRANCHES[i % 12];
}

const MONTH_FIRST_STEM: Record<string, string> = {
  甲: '丙', 己: '丙', 乙: '戊', 庚: '戊', 丙: '庚', 辛: '庚', 丁: '壬', 壬: '壬', 戊: '甲', 癸: '甲',
};

/** solarYear(입춘 기준 연)의 해당 월지 간지. */
export function monthGanji(solarYear: number, branch: string): string {
  const first = MONTH_FIRST_STEM[ganjiOfYear(solarYear)[0]];
  const off = mod(BRANCHES.indexOf(branch) - 2, 12);
  return STEMS[(STEMS.indexOf(first) + off) % 10] + branch;
}

export class SajuYear {
  readonly jeol: JeolEntry[];
  readonly ipchun: string;
  constructor(readonly year: number, override?: Record<string, string>) {
    this.jeol = jeolTable(year, override);
    this.ipchun = this.jeol[1].start;
  }
  yearPillar(d: string): string {
    return ganjiOfYear(d >= this.ipchun ? this.year : this.year - 1);
  }
  monthPillar(d: string): string {
    const seq = '丑寅卯辰巳午未申酉戌亥子';
    let cur: [string, number] = ['子', this.year - 1]; // 소한 이전 = 전년 子월
    this.jeol.forEach((j, i) => {
      if (d >= j.start) cur = [seq[i], i >= 1 ? this.year : this.year - 1];
    });
    return monthGanji(cur[1], cur[0]);
  }
}

export function tenGod(dm: string, s: string): string {
  const a = S_EL[dm];
  const b = S_EL[s];
  const same = S_YY[dm] === S_YY[s];
  if (a === b) return same ? '비견' : '겁재';
  if (GEN[a] === b) return same ? '식신' : '상관';
  if (CTRL[a] === b) return same ? '편재' : '정재';
  if (CTRL[b] === a) return same ? '편관' : '정관';
  return same ? '편인' : '정인';
}

export function sipsin(dm: string, gz: string): string {
  return `${tenGod(dm, gz[0])}/${tenGod(dm, B_MAIN[gz[1]])}`;
}

// ---------------- 관계 ----------------
const pairKey = (a: string, b: string) => [a, b].sort().join('');
const table = <V>(rows: Array<[string, V]>) =>
  Object.fromEntries(rows.map(([p, v]) => [pairKey(p[0], p[1]), v])) as Record<string, V>;

const CHUNG = table<string>([['子午', '자오충'], ['丑未', '축미충'], ['寅申', '인신충'], ['卯酉', '묘유충'], ['辰戌', '진술충'], ['巳亥', '사해충']]);
const HAP6 = table<[string, Element]>([['子丑', ['자축합', '土']], ['寅亥', ['인해합', '木']], ['卯戌', ['묘술합', '火']],
  ['辰酉', ['진유합', '金']], ['巳申', ['사신합', '水']], ['午未', ['오미합', '火']]]);
const SAMHAP: Array<[string, string, Element]> = [
  ['申子辰', '신자진 수국', '水'], ['亥卯未', '해묘미 목국', '木'], ['寅午戌', '인오술 화국', '火'], ['巳酉丑', '사유축 금국', '金'],
];
const HYEONG = table<string>([['寅巳', '인사형'], ['巳申', '사신형'], ['寅申', '인신형'], ['丑戌', '축술형'],
  ['戌未', '술미형'], ['丑未', '축미형'], ['子卯', '자묘형']]);
const SELF: Record<string, string> = { 辰: '진진자형', 午: '오오자형', 酉: '유유자형', 亥: '해해자형' };
const STEM_HAP = table<[string, Element]>([['甲己', ['갑기합', '土']], ['乙庚', ['을경합', '金']], ['丙辛', ['병신합', '水']],
  ['丁壬', ['정임합', '木']], ['戊癸', ['무계합', '火']]]);
const STEM_CHUNG = table<string>([['甲庚', '갑경충'], ['乙辛', '을신충'], ['丙壬', '병임충'], ['丁癸', '정계충']]);

export type Rating = '◎◎' | '◎' | '○' | '△' | '▲' | '▲▲';

/** profile.json — spec/profile_mapping.md 참고. 이름 등 식별 정보는 점수에 쓰지 않는다. */
export interface DiaryProfile {
  natal: { year: string; month: string; day: string; hour: string | null };
  /** [[시작일 YYYY-MM-DD, 간지], ...] */
  daeun: Array<[string, string]>;
  weights: Record<Element, number>;
  stem_bonus?: Record<string, number>;
  branch_bonus?: Record<string, number>;
  rel?: Record<string, number>;
  chung_hit?: Record<string, number>;
  good?: number;
  bad?: number;
  force_rating?: Record<string, Rating>;
  jeol_override?: Record<string, string>;
  [extra: string]: unknown;
}

export interface DayResult {
  date: string;
  ganji: string;
  sipsin: string;
  score: number;
  tags: string[];
  month_p: string;
  year_p: string;
  daeun: string;
  rating: Rating;
}

/** 파이썬 round(x, 2) 재현 — double 의 정확한 십진 전개에서 반올림-짝수. */
export function round2(x: number): number {
  const neg = x < 0;
  const exact = Math.abs(x).toFixed(80); // 이 범위 값은 80자리 안에서 정확히 끝난다
  const [ip, fp] = exact.split('.');
  const kept = BigInt(ip + fp.slice(0, 2));
  const rest = fp.slice(2);
  const half = '5'.padEnd(rest.length, '0');
  let q = kept;
  if (rest > half || (rest === half && kept % 2n === 1n)) q += 1n;
  const v = Number(q) / 100;
  return neg && v !== 0 ? -v : v;
}

class ScoreProfile {
  readonly dm: string;
  readonly good: number;
  readonly bad: number;
  private readonly daeunList: Array<[string, string]>;
  constructor(readonly p: DiaryProfile) {
    this.dm = p.natal.day[0];
    this.good = p.good ?? 2.5;
    this.bad = p.bad ?? -2.0;
    this.daeunList = [...p.daeun].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  }
  daeun(d: string): string {
    let cur = this.daeunList[0][1];
    for (const [s, g] of this.daeunList) if (d >= s) cur = g;
    return cur;
  }
  w(e: Element): number {
    return this.p.weights[e];
  }
  elStem(s: string): number {
    return this.p.weights[S_EL[s]] + (this.p.stem_bonus?.[s] ?? 0);
  }
  elBranch(b: string): number {
    return this.p.weights[B_EL[b]] * 1.0 + (this.p.branch_bonus?.[b] ?? 0);
  }
  r(name: string, dflt: number): number {
    return this.p.rel && name in this.p.rel ? this.p.rel[name] : dflt;
  }
}

function analyze(d: string, P: ScoreProfile, Y: SajuYear): Omit<DayResult, 'rating'> {
  const gz = dayGanji(d);
  const [s, b] = [gz[0], gz[1]];
  const mp = Y.monthPillar(d);
  const yp = Y.yearPillar(d);
  const dp = P.daeun(d);
  // 태어난 시각을 모르면 시주 없이 본다
  const nat = [P.p.natal.year, P.p.natal.month, P.p.natal.day, P.p.natal.hour].filter((x): x is string => !!x);
  const tags: Array<[number, string, number]> = [];
  const add = (pri: number, txt: string, delta: number) => tags.push([pri, txt, delta]);
  let score = P.elStem(s) + P.elBranch(b);

  for (const o of [...nat.map((x) => x[0]), mp[0], yp[0], dp[0]]) {
    if (o === s) continue;
    const k = pairKey(s, o);
    if (STEM_HAP[k]) {
      const [n, e] = STEM_HAP[k];
      add(3, n, P.r(n, 0.6 * P.w(e) + (o !== P.dm ? 0.0 : 0.3)));
    }
    if (STEM_CHUNG[k]) {
      const n = STEM_CHUNG[k];
      add(4, n, P.r(n, o === P.dm ? -1.5 : -0.7));
    }
  }

  const others = [...nat.map((x) => x[1]), dp[1], yp[1], mp[1]];
  const seen = new Set<string>();
  for (const o of others) {
    if (b === o) {
      if (SELF[b] && !seen.has(b)) {
        seen.add(b);
        add(4, SELF[b], P.r(SELF[b], -0.5));
      }
      continue;
    }
    const k = pairKey(b, o);
    if (CHUNG[k] && !seen.has(`${k}:c`)) {
      seen.add(`${k}:c`);
      const mult = others.filter((x) => x === o).length;
      const n = CHUNG[k];
      const hit = P.p.chung_hit?.[`${n}:${b}`];
      const base = hit !== undefined ? hit : P.r(n, -1.0);
      add(2, n + (mult >= 2 ? ' 이중' : ''), base * (1 + 0.4 * (mult - 1)));
    }
    if (HAP6[k] && !seen.has(`${k}:h`)) {
      seen.add(`${k}:h`);
      const [n, e] = HAP6[k];
      add(3, n, P.r(n, 0.5 * P.w(e)));
    }
    if (HYEONG[k] && !seen.has(`${k}:x`)) {
      seen.add(`${k}:x`);
      const n = HYEONG[k];
      add(4, n, P.r(n, -0.8));
    }
  }

  const allb = new Set(others);
  for (const [trio, n, e] of SAMHAP) {
    if (trio.includes(b) && [...trio].filter((c) => c !== b && allb.has(c)).length === 2) {
      add(1, n, P.r(n, 0.8 * P.w(e)));
    }
  }
  const pillars: Array<[keyof DiaryProfile['natal'], string, number]> = [
    ['year', '연주', 0.0], ['month', '월주', -1.0], ['day', '일주', -3.0], ['hour', '시주', -1.0],
  ];
  for (const [k, nm, dflt] of pillars) if (gz === P.p.natal[k]) add(0, `${nm}복음`, P.r(`${nm}복음`, dflt));
  if (gz === yp) add(0, '세운복음', P.r('세운복음', 0.5));
  if (gz === mp) add(0, '월건복음', 0);
  if (gz === dp) add(0, '대운복음', P.r('대운복음', 0));

  for (const t of tags) score += t[2];
  tags.sort((x, y) => x[0] - y[0]); // 안정 정렬(파이썬과 동일)
  const names: string[] = [];
  for (const [, txt] of tags) {
    const idx = names.indexOf(txt);
    if (idx >= 0) names[idx] = `${txt} 이중`;
    else if (!names.includes(`${txt} 이중`)) names.push(txt);
  }
  return { date: d, ganji: gz, sipsin: sipsin(P.dm, gz), score: round2(score), tags: names, month_p: mp, year_p: yp, daeun: dp };
}

/** 한 해(1/1~12/31) 날짜별 점수와 월별 상대 등급. */
export function rateYear(profile: DiaryProfile, year: number): DayResult[] {
  const P = new ScoreProfile(profile);
  const Y = new SajuYear(year, profile.jeol_override);
  const R: DayResult[] = [];
  for (let n = dateNum(`${year}-01-01`); numToIso(n).startsWith(`${year}-`); n++) {
    R.push({ ...analyze(numToIso(n), P, Y), rating: '△' });
  }
  for (let m = 1; m <= 12; m++) {
    const mm = String(m).padStart(2, '0');
    const rs = R.filter((r) => r.date.slice(5, 7) === mm);
    const srt = [...rs].sort((a, b) => b.score - a.score); // 안정 정렬: 동점은 날짜순
    for (const r of rs) r.rating = r.score >= P.good ? '○' : r.score <= P.bad ? '▲' : '△';
    srt[0].rating = '◎◎';
    for (const r of srt.slice(1, 3)) r.rating = '◎';
    for (const r of srt.slice(-3)) r.rating = '▲▲';
  }
  for (const r of R) if (r.tags.includes('일주복음')) r.rating = '▲▲';
  for (const [k, v] of Object.entries(profile.force_rating ?? {})) {
    for (const r of R) if (r.date === k) r.rating = v;
  }
  return R;
}

export function ratingDistribution(R: DayResult[]): Record<Rating, number> {
  const out: Record<Rating, number> = { '◎◎': 0, '◎': 0, '○': 0, '△': 0, '▲': 0, '▲▲': 0 };
  for (const r of R) out[r.rating]++;
  return out;
}

/** 해설(notes)이 필요한 날 — content.json notes 의 키. LLM 은 이 목록만 해설한다. */
export function noteDays(R: DayResult[]): DayResult[] {
  return R.filter((r) => r.rating === '◎◎' || r.rating === '◎' || r.rating === '▲▲');
}
