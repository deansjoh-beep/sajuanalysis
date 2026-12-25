import { describe, expect, it } from 'vitest';
import { buildMyeongsikFromBirth } from '../buildMyeongsik';
import { buildConsultProfile, profileToPromptText } from './profile';
import { contactText, deityText, groupPositions, interactionLines, readingsText, sideOfGroup } from './readings';

const birth = { dateStr: '1988-11-03', timeStr: '14:00', isLunar: false, isLeap: false, gender: 'F' as const, unknownTime: false };
const profile = (over = {}) => buildConsultProfile(buildMyeongsikFromBirth({ ...birth, ...over }), 2026);

describe('풀이 재료', () => {
  // 임술 일간 신약: 용신 금(인성), 희신 토(관성), 기신 화(재성), 구신 목(식상)
  it('도움·부담은 용신 체계와 같다', () => {
    const p = profile();
    expect(sideOfGroup(p, '인성')).toBe('도움');
    expect(sideOfGroup(p, '관성')).toBe('도움');
    expect(sideOfGroup(p, '재성')).toBe('부담');
    expect(sideOfGroup(p, '식상')).toBe('부담');
    expect(sideOfGroup(p, '비겁')).toBe('중립');
    expect(deityText(p, '편재')).toBe('편재(재성·부담)');
  });

  it('일간을 뺀 일곱 글자를 모두 센다. 태어난 시간을 모르면 다섯 글자', () => {
    const count = (p: ReturnType<typeof profile>) => Object.values(groupPositions(p)).flat().length;
    expect(count(profile())).toBe(7);
    expect(count(profile({ unknownTime: true }))).toBe(5);
    expect(readingsText(profile({ unknownTime: true }))).toContain('태어난 시간을 몰라 볼 수 없음');
  });

  it('배우자를 뜻하는 힘은 성별에 따라 다르다', () => {
    expect(readingsText(profile())).toContain('배우자를 뜻하는 관성');
    expect(readingsText(profile({ gender: 'M' }))).toContain('배우자를 뜻하는 재성');
  });

  it('힘끼리의 작용은 실제로 있는 힘에만 적는다', () => {
    const p = profile();
    const pos = groupPositions(p);
    const text = interactionLines(p).join('\n');
    if (pos.관성.length) expect(text).not.toContain('관성 없음');
    if (!pos.식상.length) expect(text).not.toMatch(/식상(은|은 있고| 많음)/);
    expect(interactionLines(p).length).toBeGreaterThan(0);
  });

  it('시기 요약에는 그때 들어오는 힘이 붙는다', () => {
    expect(profileToPromptText(profile(), '2026-12-25')).toMatch(/유리한 때: .*들어오는 힘: \d+월 (비겁|식상|재성|관성|인성)\(/);
  });

  it('상담 프롬프트의 시기에도 자리와 도움·부담이 붙는다', () => {
    expect(contactText('월주 지지와 충')).toBe('월주(일터·부모형제) 지지와 충');
    const text = profileToPromptText(profile(), '2026-12-25');
    expect(text).toContain('[풀이 재료');
    expect(text).toMatch(/2026년 병오\(丙午\) 위 편재\(재성·부담\)·아래 정재\(재성·부담\)/);
    expect(text).toMatch(/2024년 .*지난 해/);
  });
});
