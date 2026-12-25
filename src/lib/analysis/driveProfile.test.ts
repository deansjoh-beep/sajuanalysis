/** 동기·행복 판정 스펙 — 결정론, 규칙 엔진과의 정합, 서술 원칙 v3 준수, 프롬프트 주입 */
import { describe, test, expect, vi } from 'vitest';
import { buildSajuAnalysis } from './schema';
import { buildCareerDriveContext, buildDriveContext, buildDriveProfile, buildLoveDriveContext, buildYearlyDriveContext, CO_LEAD_GAP, driveCheckOf } from './driveProfile';
import { assemblePremiumReportPrompt, evaluatePremiumReportQuality, measureJargonDensity } from '../premiumReportCore';
import type { ReportInputData } from '../premiumOrderStore';

const asOfDate = new Date('2026-12-26T03:00:00Z');
const at = (dateStr: string, timeStr = '13:06', unknownTime = false) =>
  buildSajuAnalysis({ dateStr, timeStr, isLunar: false, isLeap: false, gender: 'M', unknownTime, asOfDate });

// 1950~2009년에서 고르게 뽑은 표본 120건(4건 중 1건은 시간 미상)
const samples = Array.from({ length: 120 }, (_, i) => {
  const d = new Date(Date.UTC(1950, 0, 5) + i * 182 * 86400000);
  return at(d.toISOString().slice(0, 10), `${String((i * 5) % 24).padStart(2, '0')}:20`, i % 4 === 3);
});

// 다른 작업과 함께 돌면 5초를 넘긴다(표본 120건)
vi.setConfig({ testTimeout: 30_000 });

describe('buildDriveProfile', () => {
  test('세력 비율 합은 100이고 내림차순', () => {
    for (const a of samples) {
      const p = buildDriveProfile(a)!;
      expect(p.ranking.reduce((s, m) => s + m.share, 0)).toBeCloseTo(100, 5);
      p.ranking.slice(1).forEach((m, i) => expect(m.share).toBeLessThanOrEqual(p.ranking[i].share + 1e-6));
      expect(p.coLead !== null).toBe(p.ranking[0].share - p.ranking[1].share < CO_LEAD_GAP);
    }
  });

  test('행복 조건은 규칙 엔진 용신에서만 나온다 — 용신이 일간을 생하면 인성', () => {
    const NEEDS: Record<string, string> = { wood: '수', fire: '목', earth: '화', metal: '토', water: '금' };
    for (const a of samples) {
      const isInseong = a.rules!.yongshin.primary === NEEDS[a.dayMaster.element];
      expect(buildDriveProfile(a)!.comfort === '인성').toBe(isInseong);
    }
  });

  test('일치·어긋남·별개 세 판정이 모두 실제로 나온다', () => {
    expect(new Set(samples.map((a) => buildDriveProfile(a)!.alignment)).size).toBe(3);
  });

  test('편안한 해는 기준 연도 다음 해부터 10년 안', () => {
    for (const a of samples) {
      for (const y of buildDriveProfile(a)!.goodYears) {
        expect(y).toBeGreaterThanOrEqual(2027);
        expect(y).toBeLessThanOrEqual(2036);
      }
    }
  });

  test('시간 미상은 시주 없이 판정하고 그 사실을 알린다', () => {
    const unknown = at('1986-11-23', '13:06', true);
    expect(buildDriveProfile(unknown)!.unknownTime).toBe(true);
    expect(buildDriveContext(unknown)).toContain('태어난 시간을 몰라');
    expect(buildDriveContext(at('1986-11-23'))).not.toContain('태어난 시간을 몰라');
  });

  test('규칙 엔진 판정이 없으면 null + 지어내기 방지 문구', () => {
    const a = { ...at('1986-11-23'), rules: null };
    expect(buildDriveProfile(a)).toBeNull();
    expect(buildDriveContext(a)).toContain('판정 불가');
  });
});

describe('buildDriveContext — 서술 원칙 v3', () => {
  test('전문 용어·한자·빈 값이 한 번도 나오지 않는다', () => {
    for (const a of samples) {
      const text = [buildDriveContext(a), buildCareerDriveContext(a), buildLoveDriveContext(a), buildYearlyDriveContext(a)].join('\n');
      expect(measureJargonDensity([], text).hits, text).toBe(0);
      expect(text).not.toMatch(/[一-鿿]|undefined|NaN|비겁|식상|재성|관성|인성|마치/);
    }
  });
});

describe('잘 통하지 않는 말', () => {
  test('돈이 안 통하는 사람에게만 돈이 안 통한다고 알린다', () => {
    const seen = new Set<boolean>();
    for (const a of samples) {
      const text = buildCareerDriveContext(a);
      const moneyWeak = text.includes('이만큼 더 벌 수 있다');
      expect(text.includes('돈·연봉 이야기: 남들만큼은')).toBe(!moneyWeak);
      seen.add(moneyWeak);
    }
    expect(seen.size).toBe(2);
  });
});

describe('인생가이드북 프롬프트 주입', () => {
  const input: ReportInputData = {
    name: '테스트', gender: 'M', birthDate: '1986-11-23', birthTime: '13:06', isLunar: false, isLeap: false,
    unknownTime: false, concern: '', interest: '', reportLevel: 'basic', lifeEvents: [], adminNotes: '',
  };

  test('섹션 지침은 profile과 daeun 사이, 판정 블록은 user에 들어간다', () => {
    const { system, user } = assemblePremiumReportPrompt(input);
    const pos = ['profile', 'drive', 'daeun'].map((id) => system.indexOf(`[SECTION] ${id} [TITLE]`));
    expect(pos[0]).toBeGreaterThan(-1);
    expect(pos[1]).toBeGreaterThan(pos[0]);
    expect(pos[2]).toBeGreaterThan(pos[1]);
    expect(user).toContain('[동기·행복 판정]\n(1) 나를 움직이는 것');
  });

  test('상품마다 자기 몫만 들어간다', () => {
    const labels = { yearly2027: '의욕이 나는 때:', jobCareer: '[일할 때의 동기 판정]\n가장 큰 동기', loveMarriage: '[끌림과 편안함 판정]\n마음이 먼저' };
    for (const productType of ['yearly2027', 'jobCareer', 'loveMarriage', 'yearly2026'] as const) {
      const { user } = assemblePremiumReportPrompt({ ...input, productType });
      expect(user).not.toContain('[동기·행복 판정]');
      for (const [k, v] of Object.entries(labels)) expect(user.includes(v), `${productType}/${k}`).toBe(k === productType);
      expect(user).not.toContain('내년부터 10년 중'); // 시기 판정은 인생가이드북만
    }
  });

  test('판정에 없는 연도를 쓰면 다시 쓰게 한다', () => {
    const { driveCheck } = assemblePremiumReportPrompt(input);
    expect(driveCheck).toEqual(driveCheckOf(at('1986-11-23')));
    const ask = (body: string, coLead: boolean) => evaluatePremiumReportQuality(undefined, `[SECTION] drive [TITLE] a [SUMMARY] b [CONTENT] ${body} [END]`, [], 10, { driveCheck: { ...driveCheck!, coLead } }).issues.join();
    const q = (y: number) => ask(`${y}년에 편안해집니다.`, false);
    expect(ask('거의 같은 크기의 동기입니다.', false)).toContain('비등하다고');
    expect(ask('거의 같은 크기의 동기입니다.', true)).not.toContain('비등하다고');
    expect(q(2099)).toContain('판정에 없는 연도: 2099년');
    expect(q(driveCheck!.years[0])).not.toContain('판정에 없는 연도');
  });

  test('drive 섹션이 빠지면 품질 이슈로 잡는다', () => {
    const q = evaluatePremiumReportQuality(undefined, '[SECTION] profile [TITLE] a [SUMMARY] b [CONTENT] c [END]', [], 10);
    expect(q.issues).toContain('필수 섹션 누락: drive');
  });
});
