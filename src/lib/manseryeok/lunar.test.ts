import { describe, expect, it } from 'vitest';
import KoreanLunarCalendar from 'korean-lunar-calendar';
import { toSolarBirthDate } from './lunar';
import { getDaeunData, getSajuData } from '../../utils/saju';
import { buildSajuAnalysis } from '../analysis/schema';
import { buildMyeongsikFromBirth } from '../buildMyeongsik';

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const TIMES = ['00:10', '00:40', '12:00', '23:50'];

interface Day { lunar: string; solar: string; isLeap: boolean }

/** 양력 하루하루를 한국 음력으로 옮겨, 두 표기가 가리키는 날이 같은 짝을 만든다. */
function daysBetween(from: string, to: string, pick: (lunarDay: number) => boolean): Day[] {
  const out: Day[] = [];
  const calendar = new KoreanLunarCalendar();
  for (let t = Date.parse(from); t <= Date.parse(to); t += 86400000) {
    const solar = new Date(t).toISOString().slice(0, 10);
    const [y, m, d] = solar.split('-').map(Number);
    if (!calendar.setSolarDate(y, m, d)) throw new Error(solar);
    const l = calendar.getLunarCalendar();
    if (pick(l.day)) out.push({ lunar: iso(l.year, l.month, l.day), solar, isLeap: !!l.intercalation });
  }
  return out;
}

const result = (date: string, time: string, isLunar: boolean, isLeap: boolean, unknownTime = false) => {
  const saju = getSajuData(date, time, isLunar, isLeap, unknownTime);
  return {
    saju,
    near: [saju.nearJieqiBoundary, saju.minHoursToJieqi],
    daeun: (['M', 'F'] as const).map((g) => getDaeunData(date, time, isLunar, isLeap, g, unknownTime)),
  };
};

/** 어긋난 짝만 모은다(정상은 빈 배열). */
const mismatches = (days: Day[], times = TIMES) =>
  days.flatMap((d) => [...times.map((t) => [t, false] as const), ['', true] as const].flatMap(([time, unknown]) =>
    JSON.stringify(result(d.lunar, time, true, d.isLeap, unknown)) === JSON.stringify(result(d.solar, time, false, false, unknown))
      ? []
      : [`${d.isLeap ? '윤' : ''}${d.lunar} ${time || '모름'}`]));

describe('음력 생일은 같은 날 양력 생일과 사주·대운이 같다', () => {
  const edges = daysBetween('1940-01-01', '2026-12-31', (d) => d === 1 || d >= 29);
  const leap = edges.filter((d) => d.isLeap);

  it('검사 대상에 1일·30일·윤달·양력에 없는 2월 30일이 들어 있다', () => {
    expect(leap.length).toBeGreaterThan(50);
    expect(edges.some((d) => d.lunar === '1990-02-30')).toBe(true);
    expect(edges.filter((d) => d.lunar.endsWith('-30')).length).toBeGreaterThan(400);
  });

  it('1940~2026년 모든 날의 음력 → 양력 변환', () => {
    const wrong = daysBetween('1940-01-01', '2026-12-31', () => true).filter((d) => {
      const s = toSolarBirthDate(d.lunar, true, d.isLeap);
      return iso(s.year, s.month, s.day) !== d.solar;
    });
    expect(wrong).toEqual([]);
  });

  it('매달 1일·30일의 0시대와 23시대 (대표 연도)', () => {
    const years = /^(1948|1955|1960|1979|1988|1990|1997|2012)-/;
    const days = edges.filter((d) => years.test(d.solar) && !d.isLeap && !d.lunar.endsWith('-29'));
    expect(days.length).toBeGreaterThan(120);
    expect(mismatches(days)).toEqual([]);
  }, 60000);

  it('윤달', () => expect(mismatches(leap)).toEqual([]), 60000);

  it('서머타임·표준시 변경 기간의 시작과 끝', () => {
    const ranges = [
      ['1954-03-15', '1954-03-27'], ['1961-08-03', '1961-08-15'], ['1956-05-14', '1956-05-26'], ['1956-09-24', '1956-10-06'],
      ['1987-05-04', '1987-05-16'], ['1987-10-05', '1987-10-17'], ['1988-05-02', '1988-05-14'], ['1988-10-03', '1988-10-15'],
    ];
    expect(ranges.flatMap(([a, b]) => mismatches(daysBetween(a, b, () => true)))).toEqual([]);
  }, 60000);

  it('신고된 사례: 음력 1990-03-01 00:10 은 경인일', () => {
    const a = buildSajuAnalysis({ dateStr: '1990-03-01', timeStr: '00:10', isLunar: true, isLeap: false, gender: 'M' });
    expect(a.myeongsik[2].ganzhi).toBe('庚寅');
  });

  it('저장 명식의 출생연도도 양력 기준 (음력 12월생)', () => {
    const base = { timeStr: '10:00', gender: 'M' as const, unknownTime: false };
    const lunar = buildMyeongsikFromBirth({ ...base, dateStr: '1989-12-20', isLunar: true });
    expect(lunar.birthYear).toBe(1990);
    expect(lunar).toEqual(buildMyeongsikFromBirth({ ...base, dateStr: '1990-01-16', isLunar: false }));
  });
});

describe('toSolarBirthDate — 한국 음력', () => {
  it('양력 입력은 그대로', () => expect(toSolarBirthDate('1990-02-28', false, false)).toEqual({ year: 1990, month: 2, day: 28 }));

  it('한국과 중국이 다른 해는 한국을 따른다', () => {
    expect(toSolarBirthDate('1997-01-01', true, false)).toEqual({ year: 1997, month: 2, day: 8 }); // 설날(중국 2/7)
    expect(toSolarBirthDate('2012-03-01', true, true)).toEqual({ year: 2012, month: 4, day: 21 }); // 윤3월(중국 윤4월)
  });

  it('없는 음력 날짜는 오류', () => {
    expect(() => toSolarBirthDate('1990-01-30', true, false)).toThrow('없는 음력 날짜');
    expect(() => toSolarBirthDate('1990-03-01', true, true)).toThrow('없는 음력 날짜');
  });
});
