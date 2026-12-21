import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  type DayResult,
  type DiaryProfile,
  SajuYear,
  dayGanji,
  noteDays,
  rateYear,
  ratingDistribution,
  round2,
  terms24,
} from './sajucal';

// 가상의 명식(실존 인물 아님) — 공개 저장소에 커밋되는 기본 테스트용
const SAMPLE: DiaryProfile = {
  natal: { year: '庚午', month: '戊寅', day: '甲子', hour: '丙寅' },
  daeun: [['2020-03-01', '庚辰'], ['2030-03-01', '辛巳']],
  weights: { 木: -1.5, 火: 1.0, 土: 2.0, 金: 1.0, 水: -2.0 },
  force_rating: { '2027-06-15': '◎◎' },
};

describe('diary sajucal — 기본 계산', () => {
  it('일진 간지 기준점', () => {
    expect(dayGanji('2000-01-01')).toBe('戊午');
    expect(dayGanji('2027-01-01')).toBe('庚辰');
  });

  it('2027 절입: 입춘은 2/4, 월주 경계가 절입을 따른다', () => {
    const Y = new SajuYear(2027);
    expect(Y.ipchun).toBe('2027-02-04');
    expect(Y.yearPillar('2027-02-03')).toBe('丙午');
    expect(Y.yearPillar('2027-02-04')).toBe('丁未');
    expect(Y.monthPillar('2027-01-01')).toBe('庚子');
    expect(Y.monthPillar('2027-02-04')).toBe('壬寅');
  });

  it('24절기는 한 해에 24개', () => {
    expect(terms24(2027, 1, 2028, 1)).toHaveLength(24);
  });

  it('round2 는 파이썬 round 와 같다(반올림-짝수, 이진 표현 기준)', () => {
    expect(round2(2.675)).toBe(2.67); // 2.67499999…
    expect(round2(0.125)).toBe(0.12);
    expect(round2(0.375)).toBe(0.38);
    expect(round2(-1.005)).toBe(-1);
  });

  it('월마다 ◎◎ 1개·◎ 2개·▲▲ 3개 이상, force_rating 반영', () => {
    const R = rateYear(SAMPLE, 2027);
    expect(R).toHaveLength(365);
    for (let m = 1; m <= 12; m++) {
      const rs = R.filter((r) => Number(r.date.slice(5, 7)) === m);
      const c = ratingDistribution(rs);
      expect(c['◎◎']).toBeGreaterThanOrEqual(1);
      expect(c['▲▲']).toBeGreaterThanOrEqual(3);
    }
    expect(R.find((r) => r.date === '2027-06-15')!.rating).toBe('◎◎');
    expect(noteDays(R).every((r) => ['◎◎', '◎', '▲▲'].includes(r.rating))).toBe(true);
  });
});

// 골든 테스트 — 파이썬 원본 덤프(fixtures-private, gitignore)가 있을 때만 실행
const FIX = resolve(__dirname, '../../../fixtures-private/diary');
const hasGolden = existsSync(resolve(FIX, 'profile_sejin_2027.json'));

describe.skipIf(!hasGolden)('diary sajucal — 파이썬 원본 골든 비교', () => {
  const profile = hasGolden
    ? (JSON.parse(readFileSync(resolve(FIX, 'profile_sejin_2027.json'), 'utf-8')) as DiaryProfile)
    : SAMPLE;

  for (const year of [2026, 2027, 2028]) {
    it(`${year}년 365일 전 항목 일치`, () => {
      const golden = JSON.parse(readFileSync(resolve(FIX, `d${year}.json`), 'utf-8')) as DayResult[];
      const R = rateYear(profile, year);
      expect(R.length).toBe(golden.length);
      const diffs: string[] = [];
      R.forEach((r, i) => {
        const g = golden[i];
        const same =
          r.date === g.date && r.ganji === g.ganji && r.sipsin === g.sipsin && Math.abs(r.score - g.score) < 1e-9 &&
          r.tags.join('|') === g.tags.join('|') && r.month_p === g.month_p && r.year_p === g.year_p &&
          r.daeun === g.daeun && r.rating === g.rating;
        if (!same) diffs.push(`${g.date}: got ${JSON.stringify(r)} want ${JSON.stringify(g)}`);
      });
      expect(diffs.slice(0, 5)).toEqual([]);
    });
  }
});
