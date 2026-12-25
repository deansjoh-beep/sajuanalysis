/**
 * 모델 토큰 단가표 + 생성 원가(₩) 추정.
 *
 * 프리미엄 리포트 생성 파이프(generatePremiumReport)와 벤치 하네스(scripts/report-bench.ts)가
 * 공유하는 단일 소스. reports.generation_cost_krw(관리자 원가 통계)에 저장되는 값의 근거다.
 *
 * ⚠️ 단가 변경 시 여기 한 곳만 고치면 된다. 값은 USD / 1M tokens.
 */

export interface CallUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
  /** inputTokens 가운데 캐시에서 읽은 몫 / 캐시에 쓴 몫 (없으면 0) */
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
}

export const PRICING_USD_PER_M: Record<string, { input: number; output: number; cacheRead?: number }> = {
  // Anthropic 단가 확인 2026-12-26. Sonnet 5 는 출시가($2/$10)가 그대로 정가가 됐다.
  'claude-opus-5-6': { input: 4.0, output: 20.0, cacheRead: 0.2 },
  'claude-opus-5-5': { input: 4.0, output: 20.0, cacheRead: 0.2 },
  'claude-sonnet-5-6': { input: 2.0, output: 10.0, cacheRead: 0.1 },
  'claude-sonnet-5-5': { input: 2.0, output: 10.0, cacheRead: 0.1 },
  'claude-sonnet-5': { input: 2.0, output: 10.0, cacheRead: 0.2 },
  'claude-sonnet-4-6': { input: 3.0, output: 15.0, cacheRead: 0.3 },
  'claude-haiku-4-5-20251001': { input: 1.0, output: 5.0, cacheRead: 0.1 },
  'gemini-2.5-pro': { input: 1.25, output: 10.0 },
  'gemini-2.5-flash': { input: 0.3, output: 2.5 },
  'gemini-2.0-flash': { input: 0.1, output: 0.4 },
  'gemini-1.5-flash': { input: 0.075, output: 0.3 },
};

/** 단가 미등록 모델에 적용할 보수적(비싼 쪽) 폴백 단가 키. */
const FALLBACK_PRICING_KEY = 'gemini-2.5-pro';

export const DEFAULT_USD_KRW = 1400;

/** 호출 한 번의 비용(USD). 캐시 쓰기는 입력 단가의 1.25배(5분 캐시). */
export function usageCostUsd(u: CallUsage): number {
  const p = PRICING_USD_PER_M[u.model] ?? PRICING_USD_PER_M[FALLBACK_PRICING_KEY];
  const read = u.cacheReadTokens ?? 0;
  const write = u.cacheWriteTokens ?? 0;
  const plain = u.inputTokens - read - write;
  return (plain * p.input + read * (p.cacheRead ?? p.input) + write * p.input * 1.25 + u.outputTokens * p.output) / 1_000_000;
}

/**
 * 호출 사용량 합계 → 원화 추정 원가. 실패했지만 과금된 시도(빈 응답 등)도
 * usages에 포함해 부르면 실제 청구액에 가까워진다.
 */
export function estimateCostKrw(usages: CallUsage[], usdKrw: number = DEFAULT_USD_KRW): number {
  return usages.reduce((sum, u) => sum + usageCostUsd(u) * usdKrw, 0);
}
