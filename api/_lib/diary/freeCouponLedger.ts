import { randomInt } from 'node:crypto';
import { inArray } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import { CODE_CHARSET } from '../../../db/code.js';
import { orders } from '../../../db/schema.js';
import {
  FREE_COUPON_LIMITS,
  FREE_COUPON_PREFIXES,
  freeCouponPrefix,
  isFreeCouponExpired,
  normalizeFreeCoupon,
  type FreeCouponRow,
  type FreeCouponStatus,
} from '../../../src/lib/freeCoupon.js';
import { couponTab, isDiarySheetConfigured, type SheetTab } from './googleSheets.js';
import type { HandlerResult } from './handlers.js';
import { kstNowIso } from './ledger.js';

/**
 * 무료 쿠폰 발행 대장 — 주문 대장과 같은 구글 시트의 '무료쿠폰' 탭.
 * 발행할 때 코드를 새로 만들어 적으므로, 대장에 없는 코드는 쓸 수 없다. 사용 여부는 주문 기록(DB)이 기준이고
 * 시트의 상태·사용일시는 시트만 열어 볼 때를 위한 사본이다.
 */
export const FREE_COUPON_COLUMNS = ['쿠폰코드', '받는 분', '발행일시', '상태', '사용일시', '메모'] as const;
const COL = { code: 0, name: 1, issuedAt: 2, status: 3, usedAt: 4, memo: 5 } as const;
const CANCELLED = '취소';

/** 쿠폰 코드가 주문번호에 들어간다 — orders.order_no 의 중복 금지가 "코드당 한 번"을 보장한다 */
export const freeCouponOrderNo = (code: string) => `dy-free-${code}`;

interface CouponRow { rowNumber: number; cells: string[] }
async function readRows(tab: SheetTab): Promise<CouponRow[]> {
  const rows = await tab.readAll();
  if (!rows.length) await tab.append([...FREE_COUPON_COLUMNS]);
  return rows.map((cells, i) => ({ rowNumber: i + 1, cells })).slice(1).filter((r) => r.cells[COL.code]);
}

/** 발행했고 취소하지 않은 코드인가 */
export async function isIssuedCoupon(code: string, tab?: SheetTab): Promise<boolean> {
  if (!tab && !isDiarySheetConfigured()) return false;
  const rows = await readRows(tab ?? (await couponTab()));
  return rows.some((r) => r.cells[COL.code] === code && r.cells[COL.status] !== CANCELLED);
}

/** 시트에도 사용 표시를 남긴다. 실패해도 주문에는 영향이 없다. */
export async function markCouponUsed(code: string, tab?: SheetTab): Promise<void> {
  try {
    const sheet = tab ?? (await couponTab());
    const row = (await readRows(sheet)).find((r) => r.cells[COL.code] === code);
    if (row) await sheet.updateCells(row.rowNumber, { [COL.status]: '사용', [COL.usedAt]: kstNowIso(new Date()) });
  } catch (error) {
    console.error('[free-coupon] 시트 사용 표시 실패:', error instanceof Error ? error.message : 'unknown');
  }
}

async function listCoupons(db: Db, tab: SheetTab): Promise<Array<FreeCouponRow & { rowNumber: number }>> {
  const rows = await readRows(tab);
  if (!rows.length) return [];
  const used = await db
    .select({ orderNo: orders.orderNo, createdAt: orders.createdAt })
    .from(orders)
    .where(inArray(orders.orderNo, rows.map((r) => freeCouponOrderNo(r.cells[COL.code]))));
  const usedAt = new Map(used.map((o) => [o.orderNo, o.createdAt.toISOString()]));
  return rows.map(({ rowNumber, cells }) => {
    const at = usedAt.get(freeCouponOrderNo(cells[COL.code])) ?? null;
    const status: FreeCouponStatus = at ? 'used' : cells[COL.status] === CANCELLED ? 'cancelled' : isFreeCouponExpired() ? 'expired' : 'issued';
    return { rowNumber, code: cells[COL.code], name: cells[COL.name] ?? '', issuedAt: cells[COL.issuedAt] ?? '', memo: cells[COL.memo] ?? '', usedAt: at, status };
  });
}

const reject = (status: number, error: string, message: string): HandlerResult => ({ status, body: { error, message } });
const view = (rows: Array<FreeCouponRow & { rowNumber: number }>) => rows.map(({ rowNumber: _n, ...r }) => r);
const text = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/**
 * [관리자] /api/payment/free-coupons — 호출하는 쪽이 관리자 토큰을 먼저 확인한다.
 * GET 목록 / POST { op: 'issue', name, memo, prefix? } / POST { op: 'cancel', code }
 */
export async function handleFreeCouponAdmin(method: string, rawBody: unknown, deps: { db: Db; tab?: SheetTab }): Promise<HandlerResult> {
  if (!deps.tab && !isDiarySheetConfigured()) return reject(503, 'LEDGER_NOT_CONFIGURED', '발행 대장(구글 시트)이 연결되지 않았습니다.');
  const tab = deps.tab ?? (await couponTab());
  const rows = await listCoupons(deps.db, tab);
  if (method === 'GET') return { status: 200, body: { ok: true, coupons: view(rows) } };

  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, unknown>;
  if (body.op === 'issue') {
    const name = text(body.name, 30);
    if (!name) return reject(400, 'NAME_REQUIRED', '받는 분을 적어 주세요. 별명도 괜찮습니다.');
    if (isFreeCouponExpired()) return reject(400, 'COUPON_EXPIRED', '쿠폰 사용 기간이 끝나 더 발행할 수 없습니다.');
    const prefix = FREE_COUPON_PREFIXES.find((p) => p === (body.prefix ?? 'FREE'));
    if (!prefix) return reject(400, 'UNKNOWN_PREFIX', '쿠폰 종류를 확인해 주세요.');
    const limit = FREE_COUPON_LIMITS[prefix];
    if (rows.filter((r) => r.status !== 'cancelled' && freeCouponPrefix(r.code) === prefix).length >= limit) {
      return reject(409, 'LIMIT_REACHED', `${prefix} 쿠폰 ${limit}장을 모두 발행했습니다.`);
    }
    const taken = new Set(rows.map((r) => r.code));
    let code: string;
    do code = `${prefix}${Array.from({ length: 5 }, () => CODE_CHARSET[randomInt(CODE_CHARSET.length)]).join('')}`;
    while (taken.has(code));
    const coupon: FreeCouponRow = { code, name, issuedAt: kstNowIso(new Date()), memo: text(body.memo, 100), usedAt: null, status: 'issued' };
    await tab.append([code, name, coupon.issuedAt, '발행', '', coupon.memo]);
    return { status: 200, body: { ok: true, coupon, coupons: [...view(rows), coupon] } };
  }
  if (body.op === 'cancel') {
    const row = rows.find((r) => r.code === normalizeFreeCoupon(String(body.code ?? '')));
    if (!row) return reject(404, 'NOT_FOUND', '대장에 없는 쿠폰입니다.');
    if (row.status === 'used') return reject(409, 'COUPON_USED', '이미 사용한 쿠폰은 취소할 수 없습니다.');
    await tab.updateCells(row.rowNumber, { [COL.status]: CANCELLED });
    row.status = 'cancelled';
    return { status: 200, body: { ok: true, coupons: view(rows) } };
  }
  return reject(400, 'UNKNOWN_OP', '알 수 없는 요청입니다.');
}
