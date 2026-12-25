import { like } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { usageEvents } from '../../db/schema.js';
import { recordUsageEvent } from '../../db/usage.js';
import { CHARACTER_SOURCE, characterEvent, parseCharacterEvent, type CharacterCount } from '../../src/lib/characterSales.js';
import { skuOf } from '../../src/lib/diary/products.js';

/** POST /api/payment/track — 구매 화면 도착·결제 버튼 횟수. 결제 완료(paid)는 화면이 보내는 값을 믿지 않는다. */
export async function handleCharacterTrack(db: Db, body: unknown): Promise<{ status: number; body: object }> {
  const { source, step, sku } = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const event = source === CHARACTER_SOURCE && step !== 'paid' ? characterEvent(step, sku) : null;
  if (!event) return { status: 400, body: { error: 'INVALID_REQUEST' } };
  await recordUsageEvent(db, event);
  return { status: 200, body: { ok: true } };
}

/** 승인이 끝난 주문만 한 번 센다. 새로고침으로 다시 온 승인은 세지 않는다. 실패해도 결제 응답은 그대로다. */
export async function recordCharacterPaid(db: Db, source: unknown, dbProduct: string, orderNo: string, alreadyProcessed: boolean): Promise<void> {
  if (source !== CHARACTER_SOURCE || alreadyProcessed) return;
  const event = characterEvent('paid', skuOf(dbProduct, orderNo));
  if (event) await recordUsageEvent(db, event);
}

/** 다이어리·캘린더 주문번호의 접두어로 DB 상품값을 안다 */
export const ledgerProductOf = (orderNo: string): string => (orderNo.startsWith('dc-') ? 'calendar2027' : 'diary2027');

export async function listCharacterCounts(db: Db): Promise<CharacterCount[] | null> {
  try {
    const rows = await db.select().from(usageEvents).where(like(usageEvents.event, 'ch-%'));
    return rows.flatMap((r) => parseCharacterEvent(r.day, r.event, r.count) ?? []);
  } catch (error) {
    console.error('[sales] 캐릭터 사이트 집계 조회 실패:', error instanceof Error ? error.message : 'unknown');
    return null;
  }
}
