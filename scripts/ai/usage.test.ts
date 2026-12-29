import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'ai-usage-'));
  vi.stubEnv('AI_USAGE_FILE', join(dir, 'usage.jsonl'));
  vi.stubEnv('AI_TEST_DAILY_USD', '');
  vi.resetModules();
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});
const big = { model: 'claude-sonnet-5', inputTokens: 0, outputTokens: 500_000 }; // $5

describe('AI 사용량 장부', () => {
  it('한도에 닿으면 시험 호출을 막고, 다음 날(한국 시간)에는 다시 연다', async () => {
    const m = await import('./usage.ts');
    const now = new Date('2026-12-26T14:00:00Z'); // 한국 23시
    expect(() => m.assertTestBudget(now)).not.toThrow();
    m.recordUsage('시험', big, now);
    expect(() => m.assertTestBudget(now)).toThrow(/하루 한도/);
    expect(() => m.assertTestBudget(new Date('2026-12-26T15:30:00Z'))).not.toThrow();
  });

  it('밤 배치(고객 주문)는 기록하되 막지 않고, 시험 한도에도 넣지 않는다', async () => {
    const m = await import('./usage.ts');
    const now = new Date();
    m.recordUsage('시험', big, now);
    m.markBatchRun();
    expect(() => m.assertTestBudget(now)).not.toThrow();
    m.recordUsage('신년운세', big, now);
    expect(m.readUsage().map((r) => r.kind)).toEqual(['test', 'batch']);
  });
});
