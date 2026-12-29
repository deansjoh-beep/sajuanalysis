/**
 * AI 사용량 장부 — 이 컴퓨터에서 도는 스크립트(밤 배치·시험 생성·벤치)의 Claude 호출을 한 줄씩 적는다.
 * 토큰 수와 금액만 적고 글 내용·고객 정보는 적지 않는다. 위치: ~/diary-batch/ai-usage.jsonl
 *
 *   npm run ai-cost            # 최근 14일 날짜별·용도별 합계
 *
 * 시험 생성은 하루 한도(기본 $5, AI_TEST_DAILY_USD)에 닿으면 다음 호출 전에 멈춘다.
 * 밤 배치(고객 주문)는 기록만 하고 막지 않는다.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { usageCostUsd, type CallUsage } from '../../src/lib/modelPricing.ts';

export interface UsageRow extends CallUsage { at: string; kind: 'batch' | 'test'; label: string; usd: number }

export const DEFAULT_TEST_DAILY_USD = 5;

let kind: UsageRow['kind'] = 'test';
/** 밤 배치가 시작할 때 한 번 부른다 — 이후 호출은 고객 주문으로 적고 한도로 막지 않는다. */
export function markBatchRun(): void { kind = 'batch'; }

const ledgerPath = () => process.env.AI_USAGE_FILE || join(homedir(), 'diary-batch', 'ai-usage.jsonl');
export const kstDay = (d: Date) => new Date(d.getTime() + 9 * 3_600_000).toISOString().slice(0, 10);

export function readUsage(): UsageRow[] {
  const file = ledgerPath();
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8').split('\n').flatMap((l) => {
    try { return l.trim() ? [JSON.parse(l) as UsageRow] : []; } catch { return []; }
  });
}

/** 장부 기록 실패가 고객 리포트를 막으면 안 되므로 경고만 남긴다. */
export function recordUsage(label: string, u: CallUsage, now: Date = new Date()): void {
  try {
    const file = ledgerPath();
    mkdirSync(dirname(file), { recursive: true });
    const row: UsageRow = { at: now.toISOString(), kind, label, ...u, usd: Number(usageCostUsd(u).toFixed(5)) };
    appendFileSync(file, `${JSON.stringify(row)}\n`, 'utf8');
  } catch (e) {
    console.warn('[ai-usage] 기록 실패:', e instanceof Error ? e.message : e);
  }
}

/** 시험 호출 직전에 부른다. 오늘 시험 비용이 한도에 닿았으면 던진다. */
export function assertTestBudget(now: Date = new Date()): void {
  if (kind === 'batch') return;
  const set = Number(process.env.AI_TEST_DAILY_USD);
  const limit = Number.isFinite(set) && set > 0 ? set : DEFAULT_TEST_DAILY_USD;
  const day = kstDay(now);
  const spent = readUsage().filter((r) => r.kind === 'test' && kstDay(new Date(r.at)) === day).reduce((s, r) => s + r.usd, 0);
  if (spent >= limit) {
    throw new Error(`오늘 시험 생성 비용이 $${spent.toFixed(2)}로 하루 한도 $${limit}에 닿아 멈췄어요. 더 돌리려면 AI_TEST_DAILY_USD 를 올려 주세요.`);
  }
}
