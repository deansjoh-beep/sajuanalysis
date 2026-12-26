/** 상담 시작·기본정보 저장 테스트 (인메모리 PGlite). */
import { PGlite } from '@electric-sql/pglite';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleConsultStart, purgeExpiredConsultCodes } from './consult.ts';
import { purgeByCode } from './purge.ts';
import * as schema from './schema.ts';
import { codes, consultProfiles, orders, reports, usageEvents, type MyeongsikParams } from './schema.ts';

// 상담을 연 상태를 시험한다. 닫힌 상태는 consultClosed.test.ts
vi.mock('../src/lib/consult/plan.ts', async (original) => ({ ...(await original<object>()), CONSULT_OPEN: true }));

const myeongsik: MyeongsikParams = {
  pillars: { year: '戊辰', month: '壬戌', day: '己卯', hour: '辛未' },
  gender: 'female',
  daeunsu: 9,
  daeunDirection: 'backward',
  birthYear: 1988,
  timeUnknown: false,
};
const NOW = new Date('2026-12-25T03:00:00Z');
const DAY = 86_400_000;

describe('상담 시작', () => {
  let client: PGlite;
  let db: PgliteDatabase<typeof schema>;
  beforeAll(async () => {
    client = new PGlite();
    db = drizzle(client, { schema });
    await migrate(db, { migrationsFolder: './drizzle' });
  });
  afterAll(() => client.close());
  beforeEach(async () => {
    await db.delete(codes);
    await db.delete(usageEvents);
  });

  const order = (codeId: string, amount = 9900) =>
    db.insert(orders).values({ orderNo: `o-${codeId}`, paymentKey: 'pk', codeId, product: 'premium', status: 'generated', amount }).returning();

  it('코드가 없으면 새 코드를 만들고 기본정보를 코드에 묶어 저장한다', async () => {
    const out = await handleConsultStart({ myeongsik: { ...myeongsik, name: '홍길동' } }, db, NOW);
    expect(out.status).toBe(200);
    expect(out.body).toMatchObject({ issued: true, access: { kind: 'none' }, myeongsik });
    const [codeRow] = await db.select().from(codes).where(eq(codes.code, String(out.body.code)));
    expect(codeRow.myeongsik).toEqual(myeongsik);
    const [row] = await db.select().from(consultProfiles).where(eq(consultProfiles.codeId, codeRow.id));
    expect(row.baseYear).toBe(2026);
    expect(row.profile).toEqual(out.body.profile);
  });

  it('같은 코드로 다시 오면 저장분을 쓰고, 해가 바뀌면 갱신한다', async () => {
    const first = await handleConsultStart({ myeongsik }, db, NOW);
    const code = first.body.code;
    await db.update(consultProfiles).set({ updatedAt: new Date(0) });
    const again = await handleConsultStart({ code }, db, NOW);
    expect(again.body).toMatchObject({ issued: false, code, profile: first.body.profile });
    expect((await db.select().from(consultProfiles))[0].updatedAt.getTime()).toBe(0);

    await handleConsultStart({ code }, db, new Date('2026-12-31T15:30:00Z')); // 서울은 2027년 1월 1일
    const rows = await db.select().from(consultProfiles);
    expect(rows).toHaveLength(1);
    expect(rows[0].baseYear).toBe(2027);
  });

  it('리포트를 산 코드는 추가 질문·리포트 본문까지 넘기고 열람 수는 늘리지 않는다', async () => {
    const [c] = await db.insert(codes).values({ code: 'AB-CDEFGH', myeongsik }).returning();
    const [o] = await order(c.id);
    await db.insert(reports).values({ codeId: c.id, orderId: o.id, product: 'premium', content: '본문', expiresAt: new Date(NOW.getTime() + DAY) });
    const out = await handleConsultStart({ code: 'ab-cdefgh' }, db, NOW);
    expect(out.body).toMatchObject({ report: { product: 'premium', content: '본문' }, access: { kind: 'questions', remaining: 3 } });
    expect(await db.select().from(usageEvents)).toHaveLength(0);
  });

  it.each([
    [{ myeongsik: { ...myeongsik, gender: '?' } }, 400],
    [{ code: '잘못' }, 400],
    [{ code: 'ZZ-ZZZZZZ' }, 404],
    [{ code: 'GF-GGGGGG' }, 409],
    [{ code: 'EX-EEEEEE' }, 410],
  ])('%j → %i', async (body, status) => {
    await db.insert(codes).values([
      { code: 'GF-GGGGGG', myeongsik: null },
      { code: 'EX-EEEEEE', myeongsik, createdAt: new Date(NOW.getTime() - 400 * DAY) },
    ]);
    expect((await handleConsultStart(body, db, NOW)).status).toBe(status);
    expect(await db.select().from(codes)).toHaveLength(2);
  });

  it('1년 지난 상담 전용 코드만 지운다 — 주문이 있거나 상담 기록이 없는 코드는 남긴다', async () => {
    const old = new Date(NOW.getTime() - 400 * DAY);
    const make = async (code: string, createdAt: Date, withProfile: boolean) => {
      const [c] = await db.insert(codes).values({ code, myeongsik, createdAt }).returning();
      if (withProfile) await db.insert(consultProfiles).values({ codeId: c.id, version: 1, baseYear: 2025, profile: {} as any });
      return c.id;
    };
    await make('OL-AAAAAA', old, true);
    await make('NE-AAAAAA', NOW, true);
    await make('GI-AAAAAA', old, false);
    await order(await make('FR-AAAAAA', old, true), 0);
    expect(await purgeExpiredConsultCodes(db, NOW)).toBe(1);
    expect((await db.select().from(codes)).map((c) => c.code).sort()).toEqual(['FR-AAAAAA', 'GI-AAAAAA', 'NE-AAAAAA']);
  });

  it('코드 즉시 파기 때 기본정보도 함께 지워진다', async () => {
    const out = await handleConsultStart({ myeongsik }, db, NOW);
    await purgeByCode(db, String(out.body.code));
    expect(await db.select().from(consultProfiles)).toHaveLength(0);
  });
});
