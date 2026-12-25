/**
 * Claude 프록시 잠금 — /api/claude/generate 는 브라우저가 직접 부르므로, 아무나 비싼 모델을
 * 마음대로 돌려 비용을 내게 하지 못하도록 요청을 검사한다(server.ts 와 api/claude/generate.ts 공용).
 *
 * - 유료 리포트 모델: 리포트를 아직 만들 수 있는 주문(코드 + 주문번호) 또는 관리자 토큰이 있어야 한다.
 * - 무료 화면(채팅·무료 리포트)의 예비 모델: 주문 없이 쓰되 길이를 제한한다.
 * - 그 밖의 모델: 거절.
 */
const ORDER_MODELS = new Set(['claude-sonnet-5']);
const OPEN_MODELS = new Set(['claude-sonnet-4-6', 'claude-haiku-4-5-20251001']);

export const ORDER_MAX_TOKENS = 32_000;
export const OPEN_MAX_TOKENS = 16_384;
/** 무료 화면 요청 본문(지침 + 대화) 글자 수 한도 */
export const OPEN_MAX_CHARS = 200_000;

export type ClaudeGuardResult = { ok: true } | { ok: false; status: number; message: string };

const deny = (status: number, message: string): ClaudeGuardResult => ({ ok: false, status, message });

export async function guardClaudeRequest(
  body: any,
  deps: { isAdmin: boolean; canGenerate: (code: string, orderId: string) => Promise<boolean> },
): Promise<ClaudeGuardResult> {
  const model = String(body?.model ?? '');
  const maxTokens = Number(body?.max_tokens ?? 8192);
  const needsOrder = ORDER_MODELS.has(model);
  if (!needsOrder && !OPEN_MODELS.has(model)) return deny(400, '허용되지 않은 모델입니다.');

  const limit = needsOrder ? ORDER_MAX_TOKENS : OPEN_MAX_TOKENS;
  if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > limit) return deny(400, '출력 길이 한도를 넘었습니다.');

  if (!needsOrder) {
    const chars = JSON.stringify([body?.system ?? '', body?.messages ?? []]).length;
    return chars > OPEN_MAX_CHARS ? deny(413, '요청이 너무 깁니다.') : { ok: true };
  }
  if (deps.isAdmin) return { ok: true };

  const code = String(body?.order?.code ?? '').trim();
  const orderId = String(body?.order?.orderId ?? '').trim();
  if (!code || !/^[0-9a-f-]{36}$/i.test(orderId)) return deny(401, '주문 확인이 필요합니다.');
  return (await deps.canGenerate(code, orderId)) ? { ok: true } : deny(403, '리포트를 만들 수 있는 주문이 아닙니다.');
}
