import type { VercelRequest, VercelResponse } from '@vercel/node';
import { checkVercelRateLimit, generalLimiter, paymentLimiter } from './_lib/rate-limit.js';
import { createTossClient, isTossConfigured, TossApiError } from './_lib/toss.js';
import { safeEqual } from './_lib/safe-compare.js';
import { getDb, isDbConfigured } from '../db/client.js';
import {
  confirmPaymentAndPersist,
  isPaidProduct,
  issueFreeOrder,
  PaymentValidationError,
  refundOrder,
  RefundNotAllowedError,
} from '../db/payment.js';
import { FREE_OPEN, isClosedProduct, isOpenProduct } from '../db/productAccess.js';

/**
 * 예상 못 한 내부 오류의 고객용 문구. DB 쿼리 원문·파라미터·스택이 화면에 노출되던 사고(2026-10-14,
 * enum 누락으로 주문 insert 실패) 재발 방지 — 상세는 console.error(Vercel 런타임 로그)에만 남긴다.
 * server.ts handlePaymentError와 동일 문구 유지.
 */
const INTERNAL_ERROR_MESSAGE =
  '결제 처리 중 서버 오류가 발생했습니다. 승인된 결제는 자동으로 취소되며, 문제가 계속되면 문의해 주세요.';
import { assertNoPersonalKeys, PersonalDataError, type MyeongsikParams } from '../db/schema.js';
import { getAdminStats } from '../db/admin.js';
import { getFeedbackStats } from '../db/feedback.js';
import { getSalesDashboard } from './_lib/salesDashboard.js';
import { handleCharacterTrack, ledgerProductOf, recordCharacterPaid } from './_lib/characterSales.js';
import { isAdminRequest } from './code.js';
import { resolveSiteUrl, sendCodeEmail } from './_lib/code-email.js';
import { isLedgerDbProduct, handleDiaryConfirm, handleDiaryIntent, prepareIncludedCalendar } from './_lib/diary/handlers.js';
import { FREE_ORDER_FAILED_MESSAGE } from '../src/lib/freeCoupon.js';
import { handleFreeCouponAdmin } from './_lib/diary/freeCouponLedger.js';
import { handleFreeCoupon } from './_lib/diary/freeCoupon.js';
import { skuOf, YEARLY_SOLO_PRICE, YEARLY_SOLO_SKU } from '../src/lib/diary/products.js';

/**
 * 결제 통합 엔드포인트 (함수 12개 한도 대응 — vercel.json rewrite가
 * /api/payment/:action → /api/payment?action=:action 으로 매핑).
 *
 * - POST /api/payment/confirm — 결제창 성공 후 서버 최종 승인.
 *   금액은 서버 가격표로 검증, 승인 후 영속 실패 시 자동 취소.
 *   gift=true면 명식 없는 미사용 선물 코드를 발급한다.
 * - POST /api/payment/refund — 환불. x-admin-token 필요.
 *   생성 전 100% / 생성 후는 환불 불가 정책으로 차단(403, OWNER 확정 2026-07-17).
 *   하자·오류 예외(정책 3항)는 body.force=true로만 승인.
 * - GET  /api/payment/stats — [관리자] 일별 매출·생성 성공률·검증 실패율·평균 원가·환불 (x-admin-token).
 * - POST /api/payment/track — 캐릭터 사이트에서 온 구매 화면 도착·결제 버튼 횟수(일별 합계만, 개인정보 없음).
 * - GET  /api/payment/sales — [관리자] 사이트·스마트스토어 주문과 전달 현황 (x-admin-token).
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const action = String(req.query?.action || '');

  if (!isDbConfigured()) {
    return res.status(503).json({ error: 'DB_NOT_CONFIGURED', message: '데이터베이스가 아직 구성되지 않았습니다.' });
  }

  // [관리자] 매출·원가 대시보드 — 토스 키 없이도 동작해야 하므로 토스 검사보다 먼저
  if (req.method === 'GET' && action === 'stats') {
    try {
      if (!isAdminRequest(req.headers)) {
        return res.status(401).json({ error: 'UNAUTHORIZED', message: '관리자 토큰이 필요합니다.' });
      }
      const days = Math.min(90, Math.max(1, Number(req.query.days) || 14));
      const db = await getDb();
      const [stats, feedbackStats] = await Promise.all([getAdminStats(db, days), getFeedbackStats(db)]);
      return res.status(200).json({ ok: true, stats, feedbackStats });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'stats failed';
      console.error('[api/payment:stats] error:', error);
      return res.status(500).json({ error: 'STATS_FAILED', message });
    }
  }

  // [관리자] 영업 현황 — 주문·전달 상태
  if (req.method === 'GET' && action === 'sales') {
    if (!isAdminRequest(req.headers)) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: '관리자 토큰이 필요합니다.' });
    }
    try {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json({ ok: true, ...(await getSalesDashboard(await getDb())) });
    } catch (error: unknown) {
      console.error('[api/payment:sales] error:', error);
      return res.status(500).json({ error: 'SALES_FAILED', message: '영업 현황을 불러오지 못했습니다.' });
    }
  }

  // [관리자] 무료 쿠폰 발행 대장 — 목록(GET)·발행·취소(POST)
  if (action === 'free-coupons' && (req.method === 'GET' || req.method === 'POST')) {
    if (!isAdminRequest(req.headers)) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: '관리자 토큰이 필요합니다.' });
    }
    try {
      res.setHeader('Cache-Control', 'no-store');
      const out = await handleFreeCouponAdmin(req.method, req.body, { db: await getDb() });
      return res.status(out.status).json(out.body);
    } catch (error: unknown) {
      console.error('[api/payment:free-coupons] error:', error);
      return res.status(500).json({ error: 'FREE_COUPONS_FAILED', message: '발행 대장을 처리하지 못했습니다. 새로고침해 대장을 확인해 주세요.' });
    }
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
  }
  // 횟수 집계 — 결제 요청 한도(분당 10회)를 쓰지 않도록 먼저 처리한다
  if (action === 'track') {
    if (!checkVercelRateLimit(req, res, generalLimiter)) return;
    try {
      const out = await handleCharacterTrack(await getDb(), req.body);
      return res.status(out.status).json(out.body);
    } catch (error: unknown) {
      console.error('[api/payment:track] error:', error);
      return res.status(500).json({ error: 'TRACK_FAILED' });
    }
  }
  if (!checkVercelRateLimit(req, res, paymentLimiter)) return;

  // 무료 개방 발급 — 토스 없이 코드+주문(₩0) 기록. 토스 미설정 환경에서도 동작해야 하므로
  // isTossConfigured() 가드보다 먼저 처리한다(승인 전 주간 단계적 무료 오픈 워크플로).
  if (action === 'free') {
    if (!FREE_OPEN) {
      return res.status(403).json({
        error: 'FREE_ISSUE_CLOSED',
        message: '무료 개방이 종료되었습니다. 결제 후 이용해 주세요.',
      });
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const product = String(body.product || '');
    const myeongsik = body.myeongsik as MyeongsikParams | undefined;
    if (!isPaidProduct(product)) {
      return res.status(400).json({ error: 'INVALID_PRODUCT', message: `알 수 없는 상품: ${product}` });
    }
    if (!isOpenProduct(product)) {
      return res.status(403).json({ error: 'PRODUCT_NOT_OPEN', message: '아직 무료 개방되지 않은 상품입니다.' });
    }
    if (!myeongsik) {
      return res.status(400).json({ error: 'MYEONGSIK_REQUIRED', message: 'myeongsik(명식 파라미터)이 필요합니다.' });
    }
    try {
      assertNoPersonalKeys(myeongsik as unknown as Record<string, unknown>);
      const db = await getDb();
      const result = await issueFreeOrder(db, product, myeongsik);
      // 선택 입력 이메일로 코드 안내 — 주소는 저장·로그 없이 발송 후 폐기. 실패해도 발급은 성공.
      const emailSent = await sendCodeEmail({
        to: body.email,
        code: result.code,
        product,
        siteUrl: resolveSiteUrl(req.headers),
      });
      return res.status(200).json({ ok: true, code: result.code, orderId: result.orderId, emailSent });
    } catch (error: unknown) {
      if (error instanceof PersonalDataError) {
        return res.status(400).json({ error: 'FORBIDDEN_PERSONAL_DATA', message: error.message });
      }
      console.error('[api/payment:free] error:', error);
      return res.status(500).json({ error: 'FREE_ISSUE_FAILED', message: INTERNAL_ERROR_MESSAGE });
    }
  }

  // 무료 쿠폰(신년운세 종합 묶음) — 토스 없이 주문 대장에 넣는다
  if (action === 'diary-free') {
    try {
      const out = await handleFreeCoupon(req.body, { db: await getDb(), siteUrl: resolveSiteUrl(req.headers) });
      return res.status(out.status).json(out.body);
    } catch (error: unknown) {
      if (error instanceof PersonalDataError) {
        return res.status(400).json({ error: 'FORBIDDEN_PERSONAL_DATA', message: error.message });
      }
      console.error('[api/payment:diary-free] error:', error);
      return res.status(500).json({ error: 'FREE_ORDER_FAILED', message: FREE_ORDER_FAILED_MESSAGE });
    }
  }

  if (!isTossConfigured()) {
    return res.status(503).json({
      error: 'PAYMENT_NOT_CONFIGURED',
      message: '결제 모듈이 아직 활성화되지 않았습니다 (TOSS_SECRET_KEY 미설정 — 테스트 키로 선행 개발 가능).',
    });
  }
  // 운세 다이어리 주문 생성 — 지금 가격으로 금액을 고정한 orderId (승인 때 이 금액으로 검증)
  if (action === 'diary-intent') {
    const out = handleDiaryIntent((req.body || {}).kind, undefined, (req.body || {}).coupon);
    return res.status(out.status).json(out.body);
  }
  try {
    const db = await getDb();
    const toss = createTossClient();

    // 운세 다이어리 — 승인 + 주문 대장(구글 시트) 기록 + 접수 메일. 대장 실패 시 자동 취소.
    if (action === 'diary-confirm') {
      const out = await handleDiaryConfirm(req.body, { db, toss, siteUrl: resolveSiteUrl(req.headers) });
      if (out.status === 200) {
        const orderNo = String(req.body?.orderId || '');
        await recordCharacterPaid(db, req.body?.source, ledgerProductOf(orderNo), orderNo, Boolean((out.body as { alreadyProcessed?: boolean }).alreadyProcessed));
      }
      return res.status(out.status).json(out.body);
    }

    if (action === 'confirm') {
      const body = (req.body || {}) as Record<string, unknown>;
      // 다이어리는 주문 대장 기록이 필수 — 일반 승인 경로로 들어오면 거부(대장 없는 주문 방지).
      if (isLedgerDbProduct(String(body.product || ''))) {
        return res.status(400).json({ error: 'USE_DIARY_CONFIRM', message: '다이어리 주문은 전용 승인 경로를 사용해야 합니다.' });
      }
      const paymentKey = String(body.paymentKey || '').trim();
      const orderNo = String(body.orderId || '').trim();
      const amount = Number(body.amount);
      const product = String(body.product || '');
      const gift = Boolean(body.gift);
      const myeongsik = gift ? null : (body.myeongsik as MyeongsikParams | undefined);

      if (!paymentKey || !orderNo || !Number.isInteger(amount)) {
        return res.status(400).json({ error: 'INVALID_REQUEST', message: 'paymentKey, orderId, amount는 필수입니다.' });
      }
      if (!isPaidProduct(product)) {
        return res.status(400).json({ error: 'INVALID_PRODUCT', message: `알 수 없는 상품: ${product}` });
      }
      // 판매 종료 상품(예: 지난 해 신년운세)은 토스 승인 전에 거부 — 결제창을 우회한 직접 confirm 호출 방어.
      if (isClosedProduct(product)) {
        return res.status(410).json({ error: 'PRODUCT_CLOSED', message: '판매가 종료된 상품입니다.' });
      }
      if (!gift && !myeongsik) {
        return res.status(400).json({ error: 'MYEONGSIK_REQUIRED', message: '일반 상품 결제에는 myeongsik(명식 파라미터)이 필요합니다.' });
      }
      if (myeongsik) assertNoPersonalKeys(myeongsik as unknown as Record<string, unknown>);

      // 신년운세 묶음 — 운세 캘린더 주문을 함께 넣는다(정보 부족·대장 불가면 토스 승인 전에 거부). 단품(ys- 주문)은 4,900원·캘린더 없음
      const sku = skuOf(product, orderNo);
      const calendar = await prepareIncludedCalendar(sku, body.calendarInfo, orderNo);
      if (calendar.error) return res.status(calendar.error.status).json(calendar.error.body);

      const result = await confirmPaymentAndPersist(db, toss, {
        orderNo,
        paymentKey,
        amount,
        product,
        expectedAmount: sku === YEARLY_SOLO_SKU ? YEARLY_SOLO_PRICE : undefined,
        discountCode: String(body.discountCode || '').trim() || undefined,
        myeongsik: myeongsik ?? null,
        afterPersist: calendar.afterPersist,
      });
      await recordCharacterPaid(db, body.source, product, orderNo, result.alreadyProcessed);
      // 선택 입력 이메일로 코드 안내 — 주소는 저장·로그 없이 발송 후 폐기. 실패해도 결제는 성공.
      // 이미 처리된 주문(새로고침 재승인)은 중복 발송하지 않는다.
      const emailSent = result.alreadyProcessed
        ? false
        : await sendCodeEmail({ to: body.email, code: result.code, product: sku, siteUrl: resolveSiteUrl(req.headers) });
      return res.status(200).json({
        ok: true,
        alreadyProcessed: result.alreadyProcessed,
        code: result.code,
        orderId: result.orderId,
        emailSent,
      });
    }

    if (action === 'refund') {
      const adminToken = (process.env.ADMIN_ACCESS_TOKEN || '').trim();
      const provided = String(req.headers['x-admin-token'] || '');
      if (!adminToken || !safeEqual(provided, adminToken)) {
        return res.status(401).json({ error: 'UNAUTHORIZED', message: '환불은 관리자 토큰이 필요합니다.' });
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const orderNo = String(body.orderNo || '').trim();
      const reason = String(body.reason || '').trim();
      if (!orderNo || !reason) {
        return res.status(400).json({ error: 'INVALID_REQUEST', message: 'orderNo, reason은 필수입니다.' });
      }

      // force=true: 하자·오류 예외 환불(정책 3항) — 관리자가 명시적으로 승인한 경우에만.
      const outcome = await refundOrder(db, toss, orderNo, reason, { allowGenerated: body.force === true });
      if (!outcome.found) {
        return res.status(404).json({ error: 'ORDER_NOT_FOUND', message: '해당 주문을 찾을 수 없습니다.' });
      }
      if (outcome.alreadyRefunded) {
        return res.status(200).json({ ok: true, alreadyRefunded: true });
      }
      return res.status(200).json({ ok: true, refunded: true, amount: outcome.amount });
    }

    return res.status(400).json({ error: 'UNKNOWN_ACTION', message: `Unknown action: ${action || '(empty)'}` });
  } catch (error: unknown) {
    if (error instanceof PaymentValidationError) {
      return res.status(400).json({ error: 'AMOUNT_MISMATCH', message: error.message });
    }
    if (error instanceof PersonalDataError) {
      return res.status(400).json({ error: 'FORBIDDEN_PERSONAL_DATA', message: error.message });
    }
    if (error instanceof RefundNotAllowedError) {
      return res.status(403).json({ error: 'REFUND_NOT_ALLOWED', message: error.message });
    }
    if (error instanceof TossApiError) {
      console.error(`[api/payment:${action}] toss error ${error.code}:`, error.message);
      return res.status(402).json({ error: error.code, message: error.message });
    }
    // 내부 오류(DB 쿼리 원문·스택 등)는 고객 화면에 노출하지 않는다 — 상세는 서버 로그에만 남긴다.
    console.error(`[api/payment:${action}] error:`, error);
    return res.status(500).json({ error: 'PAYMENT_FAILED', message: INTERNAL_ERROR_MESSAGE });
  }
}
