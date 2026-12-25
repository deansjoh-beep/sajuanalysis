import { describe, expect, it } from 'vitest';
import { buildMyeongsikFromBirth } from '../buildMyeongsik';
import { getDaeunData, getSajuData } from '../../utils/saju';
import { assertNoPersonalKeys } from '../../../db/schema';
import {
  buildChatSaju,
  buildConsultProfile,
  currentDaeunIndex,
  myeongsikToSajuData,
  profileToPromptText,
  sanitizeMyeongsik,
} from './profile';

const birth = { dateStr: '1988-11-03', timeStr: '14:30', isLunar: false, isLeap: false, gender: 'F' as const, unknownTime: false };
const m = buildMyeongsikFromBirth(birth);

describe('상담 기본정보', () => {
  it('명식만으로 만든 원국·대운이 생년월일로 계산한 만세력과 같다', () => {
    const direct = getSajuData('1988-11-03', '14:30', false, false, false);
    const pick = (rows: any[]) => rows.map((p) => [p.title, p.stem.hanja, p.stem.deity, p.branch.hanja, p.branch.deity, p.branch.hidden]);
    expect(pick(myeongsikToSajuData(m))).toEqual(pick(direct));
    const daeun = getDaeunData('1988-11-03', '14:30', false, false, 'F', false);
    expect(buildChatSaju(m).daeunResult.map((d) => [d.startAge, d.startYear, d.stem, d.branch])).toEqual(
      daeun.map((d) => [d.startAge, d.startYear, d.stem, d.branch]),
    );
  });

  it('세운은 3년 전~+5년, 월운은 전년~내년 36개월', () => {
    const p = buildConsultProfile(m, 2026);
    expect(p.seun.map((s) => s.year)).toEqual([2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030, 2031]);
    expect(p.seun[3].ganzhi).toBe('丙午');
    expect(p.seun[4].ganzhi).toBe('丁未');
    expect(p.wolun).toHaveLength(36);
    expect(p.yongshin.primary).not.toBe('');
    expect(p.yongshin.gisin).not.toBe('');
  });

  it('시기 판정은 용신·기신 계산을 따른다 — 구신 달은 불리, 용신 달은 유리 쪽', () => {
    // 임술 일간 신약: 용신 금, 희신 토, 기신 화, 구신 목. 원국에 토가 5개라 토는 과다로 본다.
    const p = buildConsultProfile(buildMyeongsikFromBirth({ ...birth, timeStr: '14:00' }), 2026);
    const month = (from: string) => p.wolun.find((w) => w.from.startsWith(from))!;
    expect(p.yongshin).toMatchObject({ primary: '금', huisin: '토', gisin: '화', gusin: '목' });
    expect(month('2027-03')).toMatchObject({ ganzhi: '癸卯', verdict: '대체로 불리', verdictBasis: ['목 구신'] });
    expect(month('2027-08')).toMatchObject({ ganzhi: '戊申', verdict: '대체로 유리', verdictBasis: ['토 희신이나 과다', '금 용신'] });
    expect(p.seun.find((s) => s.year === 2026)).toMatchObject({ ganzhi: '丙午', verdict: '불리' });
    const text = profileToPromptText(p, '2026-12-25');
    expect(text).toContain('판정: 불리(화 기신)');
    expect(text).toMatch(/유리한 때: .*2027년 8월 8일부터 2027년 12월 7일 전까지/);
    expect(text).toMatch(/조심할 때: 2027년 2월 4일부터 2027년 8월 8일 전까지/);
  });

  it('저장 내용에 이름·생년월일 같은 식별 키나 날짜 원문이 없다', () => {
    const p = buildConsultProfile(m, 2026);
    expect(() => assertNoPersonalKeys(p as unknown as Record<string, unknown>)).not.toThrow();
    expect(JSON.stringify(p)).not.toContain('1988-11-03');
  });

  it('프롬프트: 지금 달부터 13개월, 현재 대운 표시', () => {
    const p = buildConsultProfile(m, 2026);
    const text = profileToPromptText(p, '2026-12-25');
    expect(text).toContain('연 나이 38세');
    expect(text.match(/← 지금/g)).toHaveLength(1);
    expect(text.match(/← 현재/g)).toHaveLength(1);
    const months = text.split('[월운')[1].split('[앞으로')[0].trim().split('\n').slice(1);
    expect(months).toHaveLength(13);
    expect(months[0]).toMatch(/^2026-12-0\d~2027-01-0\d/);
    expect(months[0]).toContain('庚子');
  });

  it('1월 초(입춘 전)에도 월운은 실제 절기 달로 시작한다', () => {
    const text = profileToPromptText(buildConsultProfile(m, 2027), '2027-01-10');
    expect(text.split('[월운')[1].split('\n')[1]).toContain('辛丑');
  });

  it('첫 대운 전이면 현재 대운이 없다', () => {
    const p = { ...buildConsultProfile(m, 2026), birthYear: 2026 };
    expect(currentDaeunIndex(p, 2026)).toBe(-1);
  });

  it('태어난 시간을 모르면 시주를 빼고 계산한다', () => {
    const p = buildConsultProfile(buildMyeongsikFromBirth({ ...birth, unknownTime: true }), 2026);
    expect(p.pillars.map((x) => x.position)).toEqual(['년주', '월주', '일주']);
    expect(Object.values(p.ohaeng).reduce((a, b) => a + b, 0)).toBe(6);
    expect(profileToPromptText(p, '2026-12-25')).toContain('태어난 시간 모름');
  });
});

describe('sanitizeMyeongsik', () => {
  it('허용된 필드만 남긴다', () => {
    expect(sanitizeMyeongsik({ ...m, name: '홍길동', memo: 'x' })).toEqual(m);
  });
  it.each([
    ['없는 간지', { ...m, pillars: { ...m.pillars, day: '甲丑' } }],
    ['긴 문자열', { ...m, pillars: { ...m.pillars, year: '甲子지시문' } }],
    ['성별', { ...m, gender: 'x' }],
    ['출생 연도', { ...m, birthYear: '1988' }],
    ['대운수', { ...m, daeunsu: 99 }],
    ['빈 값', null],
  ])('%s은 거절한다', (_label, raw) => {
    expect(sanitizeMyeongsik(raw)).toBeNull();
  });
});
