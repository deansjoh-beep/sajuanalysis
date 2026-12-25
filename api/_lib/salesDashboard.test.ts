import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '../../db/schema.ts';
import { buildSalesOrders, maskName, summarize, type DbOrder, type LedgerOrder } from '../../src/lib/salesDashboard.ts';
import type { SheetTab } from './diary/googleSheets.ts';
import { LEDGER_COLUMNS, type LedgerColumn } from './diary/ledger.ts';
import { getSalesDashboard } from './salesDashboard.ts';

const NOW = new Date('2026-12-25T10:00:00Z');
const db = (orderNo: string, extra: Partial<DbOrder> = {}): DbOrder => ({ orderNo, product: 'diary2027', status: 'paid', amount: 9900, createdAt: '2026-12-25T08:00:00Z', ...extra });
const row = (channelOrderNo: string, extra: Partial<LedgerOrder> = {}): LedgerOrder => ({
  orderId: `UI-${channelOrderNo}`, channel: 'site', channelOrderNo, paidAt: '2026-12-25T17:00:00+09:00', kind: 'PDF', amount: 9900,
  maskedName: '홍**', status: '접수', statusAt: '2026-12-25T17:00:00+09:00', invoiceNo: '', failures: 0, memo: '', ...extra,
});

describe('영업 현황 계산', () => {
  it('결제와 대장에 함께 있는 주문은 한 건으로 센다', () => {
    const orders = buildSalesOrders(
      [db('dy-1'), db('ss-900', { product: 'calendar2027', amount: 4900 })],
      [row('dy-1'), row('900', { channel: 'smartstore', kind: 'CAL', amount: 4900 })], NOW);
    expect(orders).toHaveLength(2);
    expect(summarize(orders)).toMatchObject({ all: { count: 2, revenue: 14800 }, site: { revenue: 9900 }, smartstore: { count: 1, revenue: 4900 } });
  });

  it('스마트스토어는 발송 처리까지 끝나야 전달 완료다', () => {
    const stage = (memo: string) => buildSalesOrders([], [row('9', { channel: 'smartstore', status: '전달 완료', memo })], NOW)[0].stage;
    expect(stage('발주확인 완료')).toBe('dispatch');
    expect(stage('발주확인 완료 / 발송처리 완료 2026-12-25')).toBe('done');
  });

  it('신년운세 묶음은 캘린더가 나가도 리포트가 없으면 끝나지 않는다', () => {
    const calendar = row('y-1', { kind: 'CAL', amount: 0, status: '전달 완료' });
    const one = (status: DbOrder['status']) => buildSalesOrders([db('y-1', { product: 'yearly2027', amount: 6900, status })], [calendar], NOW);
    expect(one('paid')[0]).toMatchObject({ stage: 'queued', amount: 6900, product: '2027 신년운세 + 캘린더' });
    expect(one('generated')[0].stage).toBe('done');
    expect(one('generated')).toHaveLength(1);
  });

  it('환불은 매출에서 빼고 알림도 띄우지 않는다', () => {
    const orders = buildSalesOrders([db('dy-1', { status: 'refunded' })], [row('dy-1', { status: '예외' })], NOW);
    expect(orders[0]).toMatchObject({ stage: 'refunded', alerts: [] });
    expect(summarize(orders).all).toEqual({ count: 0, revenue: 0, refunded: 1 });
  });

  it('예외·정보 대기·취소 요청·놓친 배치를 알린다', () => {
    const alerts = (extra: Partial<LedgerOrder>) => buildSalesOrders([db('dy-1')], [row('dy-1', extra)], NOW)[0].alerts;
    expect(alerts({})).toEqual([]);
    expect(alerts({ status: '예외' })).toHaveLength(1);
    expect(alerts({ status: '정보 대기' })).toHaveLength(1);
    expect(alerts({ memo: '취소 요청 2026-12-25' })).toEqual(['고객이 취소를 요청함']);
    expect(alerts({ statusAt: '2026-12-23T20:00:00+09:00' })).toEqual(['밤 배치를 한 번 이상 놓침']);
    expect(buildSalesOrders([db('dy-1')], [], NOW)[0].alerts).toContain('주문 대장에 없는 주문');
    expect(buildSalesOrders([db('dy-1')], null, NOW)[0].alerts).toEqual([]);
  });

  it('이름은 첫 글자만 남긴다', () => {
    expect(maskName('홍길동')).toBe('홍**');
    expect(maskName('')).toBe('');
  });
});

describe('getSalesDashboard', () => {
  const client = new PGlite();
  const pg = drizzle(client, { schema });
  beforeAll(async () => {
    await migrate(pg, { migrationsFolder: './drizzle' });
    const [code] = await pg.insert(schema.codes).values({ code: 'AB-CDEFGH' }).returning();
    await pg.insert(schema.orders).values([
      { orderNo: 'dy-1', paymentKey: 'k1', codeId: code.id, product: 'diary2027', status: 'paid', amount: 9900 },
      { orderNo: 'free-1', paymentKey: 'k2', codeId: code.id, product: 'premium', status: 'generated', amount: 0 },
    ]);
  });
  afterAll(() => client.close());

  const tab = (rows: string[][] | null): SheetTab => ({
    async readAll() { if (!rows) throw new Error('읽기 실패'); return rows; },
    async append() { throw new Error('쓰기 금지'); }, async updateCells() { throw new Error('쓰기 금지'); }, async overwrite() { throw new Error('쓰기 금지'); },
  });
  const values: Partial<Record<LedgerColumn, string>> = {
    주문ID: 'UI-1', 채널: '유아이', 채널주문번호: 'dy-1', 결제일시: '2026-12-25T17:00:00+09:00', 상품: 'PDF', 금액: '9900', 이름: '홍길동',
    생년월일: '1990-01-02', 연락처: '010-1234-5678', 이메일: 'secret@example.com', 사주코드: 'AB-CDEFGH', 상태: '접수', 상태변경일시: '2026-12-25T17:00:00+09:00', 메모: '전화 010-1234-5678',
  };
  const ledgerRows = [[...LEDGER_COLUMNS], LEDGER_COLUMNS.map((c) => values[c] ?? '')];

  it('0원 주문을 빼고, 개인정보와 사주 코드는 응답에 담지 않는다', async () => {
    const out = await getSalesDashboard(pg as never, { orders: tab(ledgerRows), summary: tab([['항목', '값'], ['스마트스토어 마지막 수집', '2026-12-25T18:50:00+09:00']]) });
    expect(out.orders).toHaveLength(1);
    expect(out).toMatchObject({ ledgerAvailable: true, lastSmartstoreSync: '2026-12-25T18:50:00+09:00', lastBatchRun: null });
    const json = JSON.stringify(out);
    for (const secret of ['홍길동', '1990-01-02', '010-1234-5678', 'secret@example.com', 'AB-CDEFGH']) expect(json).not.toContain(secret);
  });

  it('대장을 못 읽어도 결제 현황은 돌려준다', async () => {
    const out = await getSalesDashboard(pg as never, { orders: tab(null), summary: tab([]) });
    expect(out.ledgerAvailable).toBe(false);
    expect(out.orders).toHaveLength(1);
  });
});
