import { desc, gt } from 'drizzle-orm';
import type { Db } from './client.js';
import { orders } from './schema.js';
import type { DbOrder } from '../src/lib/salesDashboard.js';

/** 영업 현황용 유료 주문 — 무료 개방 때 발급한 0원 주문은 뺀다. 개인정보·사주 코드는 읽지 않는다. */
export async function listPaidOrders(db: Db, limit = 2000): Promise<DbOrder[]> {
  const rows = await db
    .select({ orderNo: orders.orderNo, product: orders.product, status: orders.status, amount: orders.amount, createdAt: orders.createdAt })
    .from(orders)
    .where(gt(orders.amount, 0))
    .orderBy(desc(orders.createdAt))
    .limit(limit);
  return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
}
