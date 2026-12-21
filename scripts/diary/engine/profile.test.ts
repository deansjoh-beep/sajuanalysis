/**
 * 용신 → profile (3단계). 가짜 명식만 쓴다. 원본 손 profile 과의 분포 비교는 비공개 픽스처가 있을 때만.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ratingDistribution, rateYear } from '../../../src/lib/diary/sajucal.ts';
import { planDiary, solarBirthDate } from './plan.ts';
import { buildProfile, CIRCLE_RANGE, daeunTimeline, diaryTemperature, TRIANGLE_MAX } from './profile.ts';

const DAEUN: Array<[string, string]> = [['2020-03-01', '丁卯'], ['2030-03-01', '戊辰']];

describe('profile — 역할 → 가중치', () => {
  it('신약(부조): 인성 +2 · 비겁 +1 · 재성 -1.5 · 식상 -2, 한랭이면 관성(火)에 조후 +1', () => {
    // 辛金 일간, 亥월 子일 — 금수가 많은 차가운 신약
    const { profile, memo } = buildProfile({ natal: { year: '癸亥', month: '癸亥', day: '辛亥', hour: '戊戌' }, daeun: DAEUN, year: 2027 });
    expect(memo).toContain('억부(부조)');
    expect(profile.weights).toEqual({ 土: 2, 金: 1, 火: 1, 木: -1.5, 水: -2 });
    expect(profile.branch_bonus).toMatchObject({ 戌: 0.5, 未: 0.5, 丑: -0.5 });
    expect(profile.branch_bonus!['巳']).toBe(-0.5); // 원국 亥와 충
    expect(profile.rel!['병신합']).toBe(1.5); // 일간 합 상대 丙(관성)이 반가움
    expect(profile.stem_bonus).toEqual({ 丙: 0.5 });
  });

  it('신강(억제): 비겁·인성이 기신·구신', () => {
    const { profile, memo } = buildProfile({ natal: { year: '甲寅', month: '甲寅', day: '甲寅', hour: '甲子' }, daeun: DAEUN, year: 2027 });
    expect(memo).toContain('억부(억제)');
    const w = profile.weights;
    expect([w['木'], w['水']].sort((a, b) => a - b)).toEqual([-2, -1.5]);
    expect(Math.max(w['金'], w['火'], w['土'])).toBe(2);
  });

  it('다이어리 온도는 일지까지 본다(월 ±2 · 일 ±1 · 시 ±1)', () => {
    expect(diaryTemperature({ year: '甲子', month: '乙亥', day: '辛亥', hour: '癸巳' })).toBe(-2);
    expect(diaryTemperature({ year: '甲子', month: '甲午', day: '丙午', hour: null })).toBe(3);
  });

  it('연지와 충은 -2, 원국 천간을 합으로 묶어 가면 그 천간 희기를 거꾸로(합거)', () => {
    const { profile } = buildProfile({ natal: { year: '癸亥', month: '癸亥', day: '辛亥', hour: '戊戌' }, daeun: DAEUN, year: 2027 });
    expect(profile.rel!['사해충']).toBe(-2);
    expect(profile.rel!['무계합']).toBe(1); // 癸(기신 -2)를 묶어 감 → +
  });
});

describe('profile — 등급 분포', () => {
  it('여러 명식에서 권장 분포(○ 15~45, ▲ 120 이하) 안', () => {
    const stems = '甲乙丙丁戊己庚辛壬癸';
    const branches = '子丑寅卯辰巳午未申酉戌亥';
    let seed = 11;
    const rnd = (k: number) => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed % k; };
    const gz = () => { const i = rnd(60); return stems[i % 10] + branches[i % 12]; };
    for (let i = 0; i < 25; i++) {
      const natal = { year: gz(), month: gz(), day: gz(), hour: rnd(5) === 0 ? null : gz() };
      const { days, profile } = buildProfile({ natal, daeun: DAEUN, year: 2027 });
      const d = ratingDistribution(days);
      expect(d['○'], JSON.stringify(natal)).toBeGreaterThanOrEqual(CIRCLE_RANGE[0]);
      expect(d['○'], JSON.stringify(natal)).toBeLessThanOrEqual(CIRCLE_RANGE[1]);
      expect(d['▲'], JSON.stringify(natal)).toBeLessThanOrEqual(TRIANGLE_MAX);
      expect(profile.good! > profile.bad!).toBe(true);
    }
  });

  it('그해 대운 교체일은 ◎◎', () => {
    const { days } = buildProfile({ natal: { year: '甲子', month: '丙寅', day: '庚午', hour: '壬午' }, daeun: [['2017-05-10', '丁卯'], ['2027-05-10', '戊辰']], year: 2027 });
    expect(days.find((r) => r.date === '2027-05-10')!.rating).toBe('◎◎');
  });
});

describe('대운 교체일 · 계획', () => {
  it('대운 시작 연도의 양력 생일 다음 날 — 연말·2/29 생', () => {
    expect(daeunTimeline('1984-02-29', [{ startYear: 1991, ganzhi: '丁卯' }, { startYear: 2000, ganzhi: '戊辰' }]))
      .toEqual([['1991-03-01', '丁卯'], ['2000-03-01', '戊辰']]);
    expect(daeunTimeline('1980-12-31', [{ startYear: 1987, ganzhi: '丁卯' }])).toEqual([['1988-01-01', '丁卯']]);
    expect(daeunTimeline('1980-12-02', [{ startYear: 2027, ganzhi: '丁卯' }])).toEqual([['2027-12-03', '丁卯']]);
  });

  it('음력 생일은 한국 음력으로 양력 변환', () => {
    expect(solarBirthDate({ birthDate: '1990-01-01', calendar: '음력' })).toBe('1990-01-27');
  });

  it('planDiary — 대상 해 앞뒤까지 날짜 등급, 시각 모름이면 시주 없음', () => {
    const p = planDiary({ birthDate: '1988-07-15', calendar: '양력', birthTime: '모름', gender: '여' }, 2027);
    expect(p.natal.hour).toBeNull();
    expect(p.birth.hourBranch).toBeNull();
    expect(p.days['2026-12-28']).toBeDefined();
    expect(p.days['2028-01-07']).toBeDefined();
    expect(p.daeun.current.start <= '2027-01-01').toBe(true);
    if (p.daeunChange) expect(p.days[p.daeunChange.date].rating).toBe('◎◎');
  });
});

const DIR = 'fixtures-private/diary';
const hasGolden = existsSync(path.join(DIR, 'profile_golden.json'));

describe.skipIf(!hasGolden)('원본 손 profile 과 등급 분포(3단계 완료 기준 ±5일)', () => {
  it('같은 명식·대운으로 만든 profile 의 2027 분포가 등급마다 ±5일 안', () => {
    const g = JSON.parse(readFileSync(path.join(DIR, 'profile_golden.json'), 'utf8'));
    const want = ratingDistribution(rateYear(g, 2027));
    const got = ratingDistribution(buildProfile({ natal: g.natal, daeun: g.daeun, year: 2027 }).days);
    for (const k of Object.keys(want) as Array<keyof typeof want>) expect(Math.abs(got[k] - want[k]), k).toBeLessThanOrEqual(5);
  });
});
