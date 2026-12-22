/** 노트북(수집기·밤 배치) 전용 관리자 작업 — api/code.ts 와 server.ts 가 함께 쓴다. 토큰 검사는 부르는 쪽에서 먼저 한다. */
import { FORTUNE_DB_PRODUCTS, issueSmartstoreCode, markFortuneGenerated, type FortuneDbProduct } from '../../../db/smartstore.js';
import { CODE_PATTERN, normalizeCode } from '../../../db/purge.js';
import type { MyeongsikParams } from '../../../db/schema.js';

export const FORTUNE_ADMIN_ACTIONS = ['ss-issue', 'mark-generated'] as const;
export type FortuneAdminAction = (typeof FORTUNE_ADMIN_ACTIONS)[number];

export function isFortuneAdminAction(v: string): v is FortuneAdminAction {
  return (FORTUNE_ADMIN_ACTIONS as readonly string[]).includes(v);
}

export async function handleFortuneAdmin(
  action: FortuneAdminAction,
  body: Record<string, unknown>,
  db: Parameters<typeof issueSmartstoreCode>[0],
): Promise<{ status: number; body: Record<string, unknown> }> {
  const bad = (message: string) => ({ status: 400, body: { error: 'INVALID_REQUEST', message } });
  const product = String(body.product || '') as FortuneDbProduct;
  if (!FORTUNE_DB_PRODUCTS.includes(product)) return bad('알 수 없는 상품입니다.');

  if (action === 'mark-generated') {
    const code = normalizeCode(String(body.code || ''));
    if (!CODE_PATTERN.test(code)) return bad('코드 형식이 올바르지 않습니다.');
    await markFortuneGenerated(db, code, product);
    return { status: 200, body: { ok: true } };
  }

  const productOrderId = String(body.productOrderId || '').trim();
  const amount = Number(body.amount);
  const myeongsik = body.myeongsik ?? null;
  if (!/^[0-9A-Za-z-]{4,40}$/.test(productOrderId)) return bad('상품주문번호가 올바르지 않습니다.');
  if (!Number.isInteger(amount) || amount < 0 || amount > 10_000_000) return bad('금액이 올바르지 않습니다.');
  if (myeongsik !== null && (typeof myeongsik !== 'object' || Array.isArray(myeongsik))) return bad('명식이 올바르지 않습니다.');
  const out = await issueSmartstoreCode(db, { productOrderId, product, amount, myeongsik: myeongsik as MyeongsikParams | null });
  return { status: 200, body: { ok: true, ...out } };
}
