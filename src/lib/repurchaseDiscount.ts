/**
 * 재구매 할인 — 할인율의 단일 소스 (OWNER 확정 2026-12-25: 30%로 일원화).
 *
 * 사주 코드가 있는 고객이 리포트를 다시 살 때 적용한다. 대상은 리포트 결제 경로(/api/payment/confirm)의 상품이고,
 * 밤에 만드는 다이어리·캘린더 주문(diary-confirm)은 금액을 주문번호에 서명해 고정하므로 대상이 아니다.
 * 서버(db/payment.ts)가 코드의 구매 이력을 다시 확인하고 금액을 검증한다. 화면 계산은 표시용이다.
 */
export const REPURCHASE_DISCOUNT_PERCENT = 30;

export const discountedPrice = (price: number, percent: number): number => Math.round((price * (100 - percent)) / 100);

export const repurchasePrice = (price: number): number => discountedPrice(price, REPURCHASE_DISCOUNT_PERCENT);
