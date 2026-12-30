import { eq } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import { isUniqueViolation, issueCode } from '../../../db/code.js';
import { isClosedProduct } from '../../../db/productAccess.js';
import { assertNoPersonalKeys, codes, orders, type MyeongsikParams } from '../../../db/schema.js';
import {
  FREE_COUPON_EXPIRED_MESSAGE,
  FREE_COUPON_USED_MESSAGE,
  isFreeCouponExpired,
  looksLikeFreeCoupon,
  normalizeFreeCoupon,
} from '../../../src/lib/freeCoupon.js';
import { COUPON_INVALID_MESSAGE } from '../../../src/lib/partnerCoupon.js';
import { sendDiaryMail } from './email.js';
import { isDiarySheetConfigured, orderTab, type SheetTab } from './googleSheets.js';
import { freeCouponOrderNo, isIssuedCoupon, markCouponUsed } from './freeCouponLedger.js';
import type { HandlerResult } from './handlers.js';
import { Ledger, normalizeDiaryInfo, publicStage, recordUiOrder, type RecordUiOrderResult } from './ledger.js';

const reject = (status: number, error: string, message: string): HandlerResult => ({ status, body: { error, message } });
const used = () => reject(409, 'COUPON_USED', FREE_COUPON_USED_MESSAGE);

/**
 * POST /api/payment/diary-free — 무료 쿠폰으로 신년운세 종합 묶음(PDF)을 결제 없이 주문한다.
 * body: { coupon, check: true } 는 쓸 수 있는지만 확인하고, { coupon, diary, myeongsik } 는 주문을 넣는다.
 */
export async function handleFreeCoupon(
  rawBody: unknown,
  deps: { db: Db; siteUrl: string | null; tab?: SheetTab; couponSheet?: SheetTab; now?: () => Date },
): Promise<HandlerResult> {
  const { db } = deps;
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, unknown>;
  const coupon = normalizeFreeCoupon(String(body.coupon || ''));
  if (!looksLikeFreeCoupon(coupon)) return reject(400, 'COUPON_INVALID', COUPON_INVALID_MESSAGE);
  if (isFreeCouponExpired(deps.now?.())) return reject(400, 'COUPON_INVALID', FREE_COUPON_EXPIRED_MESSAGE);
  if (isClosedProduct('diary2027')) return reject(410, 'PRODUCT_CLOSED', '판매가 종료된 상품입니다.');

  const orderNo = freeCouponOrderNo(coupon);
  const [existing] = await db.select({ id: orders.id }).from(orders).where(eq(orders.orderNo, orderNo));
  if (existing) return used();
  if (!(await isIssuedCoupon(coupon, deps.couponSheet))) return reject(400, 'COUPON_INVALID', COUPON_INVALID_MESSAGE);
  if (body.check === true) return { status: 200, body: { ok: true, coupon, amount: 0 } };

  const { info, missing } = normalizeDiaryInfo(body.diary);
  const myeongsik = body.myeongsik as MyeongsikParams | undefined;
  if (missing.length || !myeongsik) return reject(400, 'INFO_INCOMPLETE', `${missing.join(', ') || '사주 정보'}을(를) 확인해 주세요.`);
  assertNoPersonalKeys(myeongsik as unknown as Record<string, unknown>);
  if (!deps.tab && !isDiarySheetConfigured()) {
    return reject(503, 'DIARY_LEDGER_NOT_CONFIGURED', '주문 접수 준비가 아직 끝나지 않았어요. 잠시 후 다시 시도해 주세요.');
  }
  const tab = deps.tab ?? (await orderTab());

  const issued = await issueCode(db, myeongsik);
  // 코드를 지우면 주문도 함께 지워진다(cascade) — 쿠폰을 다시 쓸 수 있게 된다
  const release = () => db.delete(codes).where(eq(codes.id, issued.id));
  try {
    await db.insert(orders).values({ orderNo, paymentKey: 'free-coupon', codeId: issued.id, product: 'diary2027', status: 'paid', amount: 0 });
  } catch (error) {
    // 같은 쿠폰이 동시에 들어온 경우 — 먼저 기록된 한 건만 남긴다
    const [winner] = await db.select({ id: orders.id }).from(orders).where(eq(orders.orderNo, orderNo));
    await release();
    if (winner || isUniqueViolation(error)) return used();
    throw error;
  }

  let ledger: RecordUiOrderResult;
  try {
    ledger = await recordUiOrder(tab, { channelOrderNo: orderNo, amount: 0, product: 'PDF', code: issued.code, info, missing, memo: `무료쿠폰 ${coupon}` });
  } catch (error) {
    // 응답만 끊기고 행은 들어갔을 수 있다 — 대장을 다시 읽어 행이 없을 때만 쿠폰을 되돌린다.
    // 다시 읽기까지 실패하면 쿠폰은 쓴 상태로 남긴다(두 번 제작되는 것보다 안전).
    console.error(`[diary-free] 대장 기록 실패 (${orderNo}):`, error instanceof Error ? error.message : error);
    const row = (await Ledger.load(tab)).find((r) => r.get('채널주문번호') === orderNo);
    if (!row) {
      await release();
      throw error;
    }
    ledger = { orderId: row.get('주문ID'), status: row.get('상태') as RecordUiOrderResult['status'], created: true };
  }

  await markCouponUsed(coupon, deps.couponSheet);
  const emailSent = deps.siteUrl
    ? await sendDiaryMail('received', info.email, { name: info.name || '고객', code: issued.code, siteUrl: deps.siteUrl, product: 'PDF' })
    : false;
  return { status: 200, body: { ok: true, code: issued.code, diaryOrderId: ledger.orderId, stage: publicStage(ledger.status), kind: 'PDF', emailSent } };
}
