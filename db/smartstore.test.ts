/** 스마트스토어 코드 발급·전달 표시 — 인메모리 PGlite */
import { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as schema from './schema.js';
import { codes, orders } from './schema.js';
import { lookupCode } from './code.js';
import { handleFortuneAdmin, isFortuneAdminAction } from '../api/_lib/diary/adminActions.js';

describe('노트북용 관리자 작업', () => {
  let client: PGlite;
  let db: PgliteDatabase<typeof schema>;
  const req = { productOrderId: '2026122212345678', product: 'diary2027', amount: 9900, myeongsik: null };

  beforeAll(async () => {
    client = new PGlite();
    db = drizzle(client, { schema });
    await migrate(db, { migrationsFolder: './drizzle' });
  });
  afterAll(async () => { await client.close(); });
  beforeEach(async () => { await db.delete(orders); await db.delete(codes); });

  it('같은 상품주문번호는 같은 코드 — 주문·코드가 하나만 생긴다', async () => {
    const a = await handleFortuneAdmin('ss-issue', req, db);
    const b = await handleFortuneAdmin('ss-issue', req, db);
    expect(a.body).toMatchObject({ ok: true, created: true });
    expect(b.body).toEqual({ ok: true, created: false, code: a.body.code });
    expect(await db.select().from(codes)).toHaveLength(1);
    expect((await db.select().from(orders))[0]).toMatchObject({ orderNo: 'ss-2026122212345678', status: 'paid', amount: 9900, product: 'diary2027' });
  });

  it('동시에 들어와도 코드가 남아돌지 않는다', async () => {
    const [a, b] = await Promise.all([handleFortuneAdmin('ss-issue', req, db), handleFortuneAdmin('ss-issue', req, db)]);
    expect(a.body.code).toBe(b.body.code);
    expect(await db.select().from(codes)).toHaveLength(1);
  });

  it('틀린 상품·번호·금액은 거부', async () => {
    for (const bad of [{ product: 'yearly2027' }, { productOrderId: 'a b' }, { amount: -1 }, { amount: 'x' }, { myeongsik: 'x' }]) {
      expect((await handleFortuneAdmin('ss-issue', { ...req, ...bad }, db)).status).toBe(400);
    }
    expect(await db.select().from(codes)).toHaveLength(0);
    expect(isFortuneAdminAction('redeem')).toBe(false);
  });

  it('전달 완료된 다이어리·캘린더는 72시간 만료 안내(regenerable) 대상이 아니다', async () => {
    for (const [i, product] of ['diary2027', 'calendar2027'].entries()) {
      const { body } = await handleFortuneAdmin('ss-issue', { ...req, productOrderId: `TEST-${i}`, product }, db);
      await handleFortuneAdmin('mark-generated', { code: body.code, product }, db);
      const found = await lookupCode(db, String(body.code));
      expect(found.orders[0].status).toBe('generated');
      expect(found.regenerable).toEqual([]);
    }
  });

  it('전달 완료 — 그 상품 주문만 generated', async () => {
    const { body } = await handleFortuneAdmin('ss-issue', req, db);
    await handleFortuneAdmin('mark-generated', { code: body.code, product: 'calendar2027' }, db);
    expect((await db.select().from(orders))[0].status).toBe('paid');
    await handleFortuneAdmin('mark-generated', { code: body.code, product: 'diary2027' }, db);
    expect((await db.select().from(orders).where(eq(orders.orderNo, 'ss-2026122212345678')))[0].status).toBe('generated');
  });
});
