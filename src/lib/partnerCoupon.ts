import { discountedPrice } from './repurchaseDiscount.js';

/**
 * 제휴 쿠폰 — 코드·할인율·기간의 단일 소스 (OWNER 확정 2026-12-28, 검은망고 제휴).
 *
 * 전 상품에 적용한다. 리포트는 /api/payment/confirm 이, 다이어리·캘린더·종합 묶음은 주문 생성(diary-intent)이 금액을 정한다.
 * "첫 결제만"은 안내 조건이다 — 구매자를 식별하는 정보를 저장하지 않아 서버가 막을 수 없다.
 * 코드 칸이 하나라서 재구매 할인과 겹쳐 쓸 수 없다.
 * 사용 건수는 결제 금액으로 센다(20% 금액은 정가·재구매 30% 금액과 겹치지 않는다).
 */
export const PARTNER_COUPON = { code: 'MANGO20', percent: 20, until: '2027-03-31T23:59:59+09:00' } as const;

/** 기간 안에 결제창을 연 손님이 자정을 넘겨 승인해도 거부하지 않는다 */
const CONFIRM_GRACE_MS = 3 * 3600_000;

export const COUPON_EXPIRED_MESSAGE = '사용 기간이 끝난 쿠폰입니다.';
export const COUPON_INVALID_MESSAGE = '사용할 수 없는 쿠폰입니다. 코드를 확인해 주세요.';

export const isPartnerCoupon = (raw: string): boolean => raw.trim().toUpperCase() === PARTNER_COUPON.code;

/** 쓸 수 있으면 할인율, 아니면 null */
export function couponPercent(raw: string, now: Date = new Date()): number | null {
  return isPartnerCoupon(raw) && now.getTime() <= Date.parse(PARTNER_COUPON.until) ? PARTNER_COUPON.percent : null;
}

/** 결제 승인 때 쓰는 판정 — 유예 시간을 더한다 */
export const couponPercentAtConfirm = (raw: string, now: Date = new Date()): number | null =>
  couponPercent(raw, new Date(now.getTime() - CONFIRM_GRACE_MS));

export const couponPrice = (price: number): number => discountedPrice(price, PARTNER_COUPON.percent);
