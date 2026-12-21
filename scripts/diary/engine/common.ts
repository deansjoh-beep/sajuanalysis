/** 연간판·분기판 공통 조각 — 원본 quarter.py/annual.py 의 같은 이름 함수 이식. */
import KoreanLunarCalendar from 'korean-lunar-calendar';
import { dateNum, ganjiOfYear, numToIso, terms24, type DayResult, type Rating } from '../../../src/lib/diary/sajucal.ts';

export const WD = '월화수목금토일';
const HG: Record<string, string> = Object.fromEntries(
  [...'甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥'].map((c, i) => [c, '갑을병정무기경신임계자축인묘진사오미신유술해'[i]]),
);

/** 간지 한자 → 한글 (병술) */
export const hg = (gz: string): string => [...gz].map((c) => HG[c]).join('');

export const rcls = (rt: Rating): string =>
  ({ '◎◎': 'r-best', '◎': 'r-good', '○': 'r-ok', '△': 'r-mid', '▲': 'r-bad', '▲▲': 'r-worst' })[rt];

export const stars = (n: number): string =>
  `<span class="stars">${'★'.repeat(n)}<span class="soft">${'★'.repeat(5 - n)}</span></span>`;

export const LEGEND =
  '<div class="legend"><span class="r-best">◎◎ 이달 최고의 날</span><span class="r-good">◎ 아주 좋은 날</span>' +
  '<span class="r-ok">○ 좋은 날</span><span class="r-mid">△ 보통</span><span class="r-bad">▲ 조심</span>' +
  '<span class="r-worst">▲▲ 크게 조심</span></div>';

// ---------------- 날짜 ----------------
export interface Ymd { y: number; m: number; d: number; iso: string }

export function ymd(iso: string): Ymd {
  return { y: Number(iso.slice(0, 4)), m: Number(iso.slice(5, 7)), d: Number(iso.slice(8, 10)), iso };
}
export const isoOf = (y: number, m: number, d: number): string =>
  `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
export const addDays = (iso: string, n: number): string => numToIso(dateNum(iso) + n);
/** 파이썬 weekday — 월=0 … 일=6 */
export const weekday = (iso: string): number => (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7;
export const wdName = (iso: string): string => WD[weekday(iso)];
export const daysInMonth = (y: number, m: number): number => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** 그달 달력의 줄들(월요일 시작, 7칸) — 원본 while 루프와 같은 범위 */
export function monthRows(y: number, m: number): string[][] {
  const first = isoOf(y, m, 1);
  let d = addDays(first, -weekday(first));
  const rows: string[][] = [];
  while (ymd(d).m === m || d < first) {
    rows.push(Array.from({ length: 7 }, (_, i) => addDays(d, i)));
    d = addDays(d, 7);
  }
  return rows;
}

/** 음력 표기 "음 11.24" (윤달은 "음 윤5.3") — 한국 음력(원본과 같은 korean-lunar-calendar). lunar-javascript 는 중국 기준이라 2027 설날이 하루 다르다. */
export function lunarLabel(iso: string): string {
  const { y, m, d } = ymd(iso);
  const c = new KoreanLunarCalendar();
  if (!c.setSolarDate(y, m, d)) throw new Error(`음력 변환 실패: ${iso}`);
  const l = c.getLunarCalendar();
  return `음 ${l.intercalation ? '윤' : ''}${l.month}.${l.day}`;
}

/** 'YYYY-MM-DD' → '소한 05:55' (원본 TERMS) */
export function termMap(y0: number, m0: number, y1: number, m1: number): Record<string, string> {
  const out: Record<string, string> = {};
  for (const { time, name } of terms24(y0, m0, y1, m1)) out[time.date] = `${name} ${time.iso.slice(11, 16)}`;
  return out;
}

// ---------------- 공휴일 ----------------
/**
 * 연도별 공휴일 표. 새 연도 판매 전에 공공데이터포털 특일정보로 채운다.
 * ⚠️ 표에 없는 연도는 다이어리를 만들 수 없다(holidaysFor 가 오류) — 빈 표로 조용히 만들지 않는다.
 */
const HOLIDAYS: Record<number, Record<string, string>> = {
  2027: {
    '2027-01-01': '신정', '2027-02-06': '설 연휴', '2027-02-07': '설날', '2027-02-08': '설 연휴', '2027-02-09': '대체공휴일',
    '2027-03-01': '삼일절', '2027-05-05': '어린이날', '2027-05-13': '부처님오신날', '2027-06-06': '현충일',
    '2027-08-15': '광복절', '2027-08-16': '대체공휴일', '2027-09-14': '추석 연휴', '2027-09-15': '추석',
    '2027-09-16': '추석 연휴', '2027-10-03': '개천절', '2027-10-04': '대체공휴일', '2027-10-09': '한글날',
    '2027-10-11': '대체공휴일', '2027-12-25': '성탄절', '2027-12-27': '대체공휴일',
  },
};

export function holidaysFor(year: number): Record<string, string> {
  const h = HOLIDAYS[year];
  if (!h) throw new Error(`${year}년 공휴일 표가 없습니다(scripts/diary/engine/common.ts HOLIDAYS)`);
  return h;
}

/** 분기판용 — 그해 + 다음 해 1월 1일 신정 */
export function holidaysWithNextNewYear(year: number): Record<string, string> {
  return { ...holidaysFor(year), [isoOf(year + 1, 1, 1)]: '신정' };
}

// ---------------- 표지·사주 ----------------
export const yearHanja = (year: number): string => ganjiOfYear(year);

export interface Natal { year: string; month: string; day: string; hour?: string | null }

/** 뒤표지 "기유년 · 을해월 · 신해일 · 계사시" (시 모름이면 시 빼고) */
export function natalLine(n: Natal): string {
  const parts = [`${hg(n.year)}년`, `${hg(n.month)}월`, `${hg(n.day)}일`];
  if (n.hour) parts.push(`${hg(n.hour)}시`);
  return parts.join(' · ');
}

export function coverName(p: { name: string; hanja?: string; display_ilju: string }): string {
  return `${p.name}${p.hanja ? ` ${p.hanja}` : ''} · ${p.display_ilju}`;
}

export type DayMap = Record<string, DayResult>;

export function dayOf(D: DayMap, iso: string): DayResult {
  const r = D[iso];
  if (!r) throw new Error(`날짜 점수 없음: ${iso}`);
  return r;
}

/** 원본 html 틀 */
export function wrapHtml(css: string, pages: string[]): string {
  return `<html><head><meta charset="utf-8"><style>${css}</style></head><body>${pages.join('')}</body></html>`;
}
