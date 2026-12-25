import { describe, expect, it } from 'vitest';
import type { PremiumReportQuality } from '../../src/lib/premiumReportCore.ts';
import { writeYearlyReport, yearlyReportHtml } from './yearlyReport.ts';

const birth = { dateStr: '1988-03-14', timeStr: '07:30', isLunar: false, gender: 'F' as const, unknownTime: false };

describe('신년운세 리포트(배치)', () => {
  it('글이 깨져 오면 한 번만 다시 쓰고, 그래도 깨지면 문제로 남긴다', async () => {
    const systems: string[] = [];
    const q = await writeYearlyReport(birth, async (system) => { systems.push(system); return '섹션 없는 글'; });
    expect(systems).toHaveLength(2);
    expect(systems[1]).toContain('[품질 보정 모드');
    expect(q.issues.join()).toContain('파싱 실패');
  });

  it('PDF HTML — 로컬 글꼴 자리, 사주 코드, 90일 안내', () => {
    const q = { score: 100, issues: [], normalizedText: '', sections: [{ id: 'answer', title: '답', summary: '', content: '본문' }] } as unknown as PremiumReportQuality;
    const html = yearlyReportHtml(q, birth, 'AB-CDEFGH');
    expect(html).toContain('<head><meta charset="utf-8">'); // htmlToPdf 가 글꼴을 넣는 자리
    expect(html).toContain("'Noto Serif CJK KR'");
    expect(html).not.toContain('fonts.googleapis.com');
    expect(html).toContain('AB-CDEFGH');
    expect(html).toContain('90일');
  });
});
