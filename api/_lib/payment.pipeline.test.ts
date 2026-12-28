/**
 * 구매 파이프라인 점검 — 상품 9종을 실제 엔드포인트(api/payment)로 승인하고 대장·코드 조회·메일·밤 배치까지 태운다.
 * 가짜는 토스·구글 시트·Resend(fetch)·PDF 생성기뿐이다.
 */
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as schema from '../../db/schema.ts';

const h = vi.hoisted(() => ({ db: null as any, rows: [] as string[][], confirmed: [] as number[], mails: [] as any[] }));
vi.mock('../../db/client.js', () => ({ getDb: async () => h.db, isDbConfigured: () => true }));
vi.mock('./toss.js', async (orig) => ({
  ...(await orig<object>()),
  isTossConfigured: () => true,
  createTossClient: () => ({
    confirmPayment: async (i: any) => { h.confirmed.push(i.amount); return { ...i, status: 'DONE', totalAmount: i.amount }; },
    cancelPayment: async () => ({}),
  }),
}));
vi.mock('./rate-limit.js', async (orig) => ({ ...(await orig<object>()), checkVercelRateLimit: () => true }));
const tab = {
  readAll: async () => h.rows.map((r) => [...r]),
  append: async (r: string[]) => void h.rows.push([...r]),
  updateCells: async (n: number, c: Record<number, string>) => { for (const [i, v] of Object.entries(c)) h.rows[n - 1][Number(i)] = v; },
  overwrite: async () => {},
};
vi.mock('./diary/googleSheets.js', async (orig) => ({ ...(await orig<object>()), isDiarySheetConfigured: () => true, orderTab: async () => tab }));

import handler from '../payment.ts';
import { lookupCode } from '../../db/code.ts';
import { listCharacterCounts } from './characterSales.ts';
import { LEDGER_COLUMNS } from './diary/ledger.ts';
import { FILES_BY_KIND } from './diary/storage.ts';
import { sendDiaryMail } from './diary/email.ts';
import { runBatch } from '../../scripts/diary/batchCore.ts';
import { PRODUCT_CATALOG, catalogItem, type CatalogId } from '../../src/lib/productCatalog.ts';

const INFO = { name: '홍길동', gender: '여', birthDate: '1990-05-17', calendar: '양력', birthTime: '07:30', phone: '010-1234-5678', email: 'buyer@example.com' };
const myeongsik = { pillars: { year: '庚午', month: '辛巳', day: '甲子', hour: '戊辰' }, gender: 'female', daeunsu: 5, daeunDirection: 'backward', birthYear: 1990, timeUnknown: false };
const col = (r: string[], c: (typeof LEDGER_COLUMNS)[number]) => r[LEDGER_COLUMNS.indexOf(c)];
const pdf = (n: number) => Buffer.from('<< /Type /Page >>\n'.repeat(n));

async function call(action: string, body: object) {
  const out = { status: 0, body: {} as any };
  const res: any = { setHeader() {}, status(s: number) { out.status = s; return res; }, json(b: any) { out.body = b; return res; } };
  await handler({ method: 'POST', query: { action }, headers: { origin: 'https://site.test' }, body } as any, res);
  return out;
}
let seq = 0;
/** 화면(CheckoutTab·DiaryTab)이 보내는 것과 같은 요청 */
async function buy(id: CatalogId, over: Record<string, unknown> = {}) {
  const p = catalogItem(id)!;
  if (p.kind) {
    const intent = await call('diary-intent', { kind: p.kind });
    expect(intent.body.amount).toBe(p.price);
    return call('diary-confirm', { paymentKey: `pk${++seq}`, orderId: intent.body.orderId, amount: intent.body.amount, diary: INFO, myeongsik, ...over });
  }
  return call('confirm', {
    paymentKey: `pk${++seq}`, orderId: `${id === 'yearly2027Solo' ? 'ys-' : 'sj-'}${seq}`, amount: p.price, product: p.dbProduct, gift: false, myeongsik,
    email: INFO.email, ...(id === 'yearly2027' ? { calendarInfo: INFO } : {}), ...over,
  });
}

let client: PGlite;
beforeAll(async () => {
  Object.assign(process.env, { DIARY_INTENT_SECRET: 's', RESEND_API_KEY: 'k', FROM_EMAIL: 'a@site.test', APP_URL: 'https://site.test' });
  client = new PGlite();
  h.db = drizzle(client, { schema });
  await migrate(h.db, { migrationsFolder: './drizzle' });
  vi.stubGlobal('fetch', async (_u: string, init: any) => { h.mails.push(JSON.parse(init.body)); return new Response('{}', { status: 200 }); });
}, 60_000);
afterAll(async () => { vi.unstubAllGlobals(); await client.close(); });
beforeEach(() => { h.rows.splice(0, h.rows.length, [...LEDGER_COLUMNS]); h.confirmed = []; h.mails = []; });

const EXPECT: Record<CatalogId, { price: number; ledger: string | null; files: string[] }> = {
  diary2027: { price: 9900, ledger: 'PDF', files: ['yearly', 'annual', 'q1', 'q2', 'q3', 'q4', 'calendar'] },
  yearly2027: { price: 6900, ledger: 'CAL', files: ['calendar'] }, // 신년운세 본문은 결제 직후 화면에서 생성
  yearly2027Solo: { price: 4900, ledger: null, files: [] },
  diary2027Solo: { price: 4900, ledger: 'DRY', files: ['annual', 'q1', 'q2', 'q3', 'q4'] },
  calendar2027: { price: 4900, ledger: 'CAL', files: ['calendar'] },
  premium: { price: 9900, ledger: null, files: [] },
  jobCareer: { price: 4900, ledger: null, files: [] },
  loveMarriage: { price: 4900, ledger: null, files: [] },
  compat: { price: 4900, ledger: null, files: [] },
};

describe('구매 파이프라인', () => {
  beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-10T12:00:00+09:00') }); });
  afterAll(() => { vi.useRealTimers(); });

  it.each(PRODUCT_CATALOG.map((p) => p.id))('%s — 승인 금액·대장·코드 조회·메일·배치 파일', async (id) => {
    const want = EXPECT[id];
    const item = catalogItem(id)!;
    const out = await buy(id);
    expect(out.status).toBe(200);
    expect(h.confirmed).toEqual([want.price]);
    expect(h.mails).toHaveLength(1);
    const found = await lookupCode(h.db, out.body.code);
    expect(found.orders.map((o) => [o.product, o.sku, o.amount, o.status])).toEqual([[item.dbProduct, id, want.price, 'paid']]);
    expect(h.rows.slice(1).map((r) => [col(r, '상품'), col(r, '상태'), col(r, '사주코드')])).toEqual(want.ledger ? [[want.ledger, '접수', out.body.code]] : []);

    const uploaded: string[] = [];
    await runBatch({
      tab,
      generate: async (_j, kinds) => Object.fromEntries(kinds.map((k) => [k, { files: Object.fromEntries(FILES_BY_KIND[k].map((f) => [f, pdf(f === 'calendar' ? 14 : f === 'yearly' ? 10 : 32)])), issues: [] }])),
      upload: async (_k, code, orderId, files) => { uploaded.push(...Object.keys(files)); return `gs://b/diary/${code}/${orderId}/`; },
      sendMail: sendDiaryMail,
      siteUrl: 'https://site.test',
      log: () => {},
    });
    expect(uploaded).toEqual(want.files);
    expect(h.mails).toHaveLength(want.ledger ? 2 : 1);
    if (want.ledger) expect(col(h.rows[1], '상태')).toBe('전달 완료');
  });

  it.each(PRODUCT_CATALOG.map((p) => p.id))('%s — 캐릭터 사이트에서 온 결제만 상품별로 한 번 센다', async (id) => {
    const paid = async () => (await listCharacterCounts(h.db))!.filter((c) => c.sku === id && c.step === 'paid').reduce((n, c) => n + c.count, 0);
    expect((await buy(id)).status).toBe(200);
    expect(await paid()).toBe(0);
    const orderId = catalogItem(id)!.kind ? {} : { orderId: `${id === 'yearly2027Solo' ? 'ys-' : 'sj-'}ch-${id}` };
    expect((await buy(id, { ...orderId, source: 'character-site' })).status).toBe(200);
    expect(await paid()).toBe(1);
    // 새로고침으로 같은 주문을 다시 승인해도 늘지 않는다
    if (!catalogItem(id)!.kind) {
      expect((await buy(id, { ...orderId, source: 'character-site' })).body.alreadyProcessed).toBe(true);
      expect(await paid()).toBe(1);
    }
  });

  it('결제가 거부되면 완료로 세지 않는다', async () => {
    const before = await listCharacterCounts(h.db);
    expect((await buy('premium', { amount: 1, source: 'character-site' })).status).toBe(400);
    expect(await listCharacterCounts(h.db)).toEqual(before);
  });

  it('track — 방문과 시도만 받고, 완료·모르는 상품·다른 출처는 거부한다', async () => {
    const track = (body: object) => call('track', { source: 'character-site', ...body });
    expect((await track({ step: 'visit', sku: 'premium' })).status).toBe(200);
    expect((await track({ step: 'pay', sku: 'premium' })).status).toBe(200);
    for (const bad of [{ step: 'paid', sku: 'premium' }, { step: 'pay', sku: 'x' }, { step: 'pay', sku: 'toString' }, { step: 'pay', sku: 'premium', source: 'etc' }, {}]) {
      expect((await track(bad)).status).toBe(400);
    }
    const mine = (await listCharacterCounts(h.db))!.filter((c) => c.sku === 'premium' && c.step !== 'paid');
    expect(mine.map((c) => [c.step, c.count]).sort()).toEqual([['pay', 1], ['visit', 1]]);
  });

  it('관리자 토큰 없이는 집계를 볼 수 없다', async () => {
    const out = { status: 0, body: {} as any };
    const res: any = { setHeader() {}, status(s: number) { out.status = s; return res; }, json(b: any) { out.body = b; return res; } };
    process.env.ADMIN_ACCESS_TOKEN = 'admin-test';
    const get = (headers: object) => handler({ method: 'GET', query: { action: 'sales' }, headers } as any, res);
    await get({});
    expect(out.status).toBe(401);
    expect(JSON.stringify(out.body)).not.toContain('character');
    await get({ 'x-admin-token': 'admin-test' });
    expect(out.status).toBe(200);
    expect(out.body.character.length).toBeGreaterThan(0);
    delete process.env.ADMIN_ACCESS_TOKEN;
  });

  it('신년운세 — 단품 값으로 묶음을 받거나 묶음 값을 단품에 낼 수 없다', async () => {
    expect((await buy('yearly2027', { amount: 4900 })).body.error).toBe('AMOUNT_MISMATCH');
    expect((await buy('yearly2027Solo', { amount: 6900 })).body.error).toBe('AMOUNT_MISMATCH');
    expect((await buy('yearly2027', { calendarInfo: undefined })).body.error).toBe('CALENDAR_INFO_REQUIRED');
    // 단품 접두어를 다른 상품에 붙여도 값이 내려가지 않는다
    expect((await buy('premium', { orderId: 'ys-premium', amount: 4900 })).body.error).toBe('AMOUNT_MISMATCH');
    expect(h.confirmed).toEqual([]);
    expect(h.rows).toHaveLength(1);
  });

  describe('제휴 쿠폰 MANGO20', () => {
    const COUPON_PRICE: Record<number, number> = { 9900: 7920, 6900: 5520, 4900: 3920 };

    it.each(PRODUCT_CATALOG.map((p) => p.id))('%s — 20% 할인된 금액으로 승인하고 주문에 남긴다', async (id) => {
      const item = catalogItem(id)!;
      const want = COUPON_PRICE[EXPECT[id].price];
      let out;
      if (item.kind) {
        const intent = await call('diary-intent', { kind: item.kind, coupon: ' mango20 ' });
        expect(intent.body.amount).toBe(want);
        out = await buy(id, { orderId: intent.body.orderId, amount: want });
      } else out = await buy(id, { amount: want, discountCode: 'mango20' });
      expect(out.status).toBe(200);
      expect(h.confirmed).toEqual([want]);
      expect((await lookupCode(h.db, out.body.code)).orders[0].amount).toBe(want);
      if (EXPECT[id].ledger) expect(h.rows).toHaveLength(2);
    });

    it.each(['premium', 'diary2027'] as const)('%s — 쿠폰으로 산 사람도 다음 리포트에서 재구매 30%%를 받는다', async (id) => {
      const kind = catalogItem(id)!.kind;
      const intent = kind ? await call('diary-intent', { kind, coupon: 'MANGO20' }) : null;
      const first = await buy(id, { amount: 7920, ...(intent ? { orderId: intent.body.orderId } : { discountCode: 'MANGO20' }) });
      expect((await buy('compat', { amount: 3430, discountCode: first.body.code })).status).toBe(200);
      expect(h.confirmed).toEqual([7920, 3430]);
    });

    it('쿠폰 없이 할인 금액을 보내거나 모르는 쿠폰이면 거부한다', async () => {
      expect((await buy('premium', { amount: 7920 })).body.error).toBe('AMOUNT_MISMATCH');
      expect((await buy('premium', { amount: 7920, discountCode: 'MANGO30' })).body.error).toBe('AMOUNT_MISMATCH');
      expect((await call('diary-intent', { kind: 'PDF', coupon: 'MANGO30' })).body.error).toBe('COUPON_INVALID');
      expect(h.confirmed).toEqual([]);
    });

    it('4월 1일부터는 거부하되, 자정 전에 연 결제는 승인한다', async () => {
      const before = Date.now();
      const intent = await call('diary-intent', { kind: 'CAL', coupon: 'MANGO20' });
      expect(intent.status).toBe(200);
      try {
        vi.setSystemTime(new Date('2027-04-01T01:00:00+09:00'));
        expect((await call('diary-intent', { kind: 'CAL', coupon: 'MANGO20' })).body.error).toBe('COUPON_INVALID');
        expect((await buy('premium', { amount: 7920, discountCode: 'MANGO20' })).status).toBe(200);
        vi.setSystemTime(new Date('2027-04-01T04:00:00+09:00'));
        expect((await buy('premium', { amount: 7920, discountCode: 'MANGO20' })).body.error).toBe('AMOUNT_MISMATCH');
      } finally {
        vi.setSystemTime(before);
      }
    });
  });

  it('다이어리 단품 주문번호를 묶음으로 바꾸면 거부', async () => {
    const intent = await call('diary-intent', { kind: 'DRY' });
    const out = await call('diary-confirm', { paymentKey: 'pk', orderId: intent.body.orderId.replace(/^do-/, 'dy-'), amount: 4900, diary: INFO, myeongsik });
    expect(out.body.error).toBe('INTENT_INVALID');
    expect(h.confirmed).toEqual([]);
  });
});
