/**
 * 상담 이용 기준 — 서버와 화면이 함께 쓰는 단일 소스 (OWNER 2026-12-26).
 *
 * - "프리미엄 사주상담"(DB 상품값 consult)을 산 코드: 첫 답변부터 7일, 질문 횟수 제한 없음.
 * - 리포트에 딸리던 질문 3회: 상담 상품 판매를 시작하면 새 구매에는 넣지 않는다. 그 전에 산 주문은 그대로 지킨다.
 */
export const CONSULT_PRODUCT = 'consult';
export const CONSULT_NAME = '프리미엄 사주상담';
export const CONSULT_DAYS = 7;

/**
 * 상담 상품 판매 시작 시각(ISO). 가격이 정해지지 않아 아직 null이다.
 * 값을 넣으면 그 뒤의 리포트 구매에는 상담 질문이 포함되지 않는다. 가격·구매 화면을 연결할 때 함께 바꾼다.
 */
export const CONSULT_SALE_START: string | null = null;

/**
 * 상담창을 여는지 여부 (OWNER 2026-12-26: 판매 전에는 리포트 구매자에게도 열지 않는다).
 * 닫혀 있으면 메뉴·링크를 숨기고 서버도 상담 요청을 받지 않는다. 남은 질문 횟수는 건드리지 않는다.
 */
export const CONSULT_OPEN: boolean = CONSULT_SALE_START !== null;

/** 판매 시작 전 리포트 주문 하나에 포함된 질문 횟수 */
export const QUESTIONS_PER_ORDER = 3;

/** 답을 주지 않은 답변(상황 파악·핵심 확인)을 횟수에서 빼 주는 연속 횟수 */
export const FREE_CLARIFY_LIMIT = 6;

export const isActiveOrder = (o: { status: string }): boolean => o.status !== 'refunded';

/** 이 주문에 포함된 상담 질문 횟수 */
export function includedQuestions(product: string, createdAt: Date | string, saleStart: string | null = CONSULT_SALE_START): number {
  if (product === CONSULT_PRODUCT) return 0;
  return saleStart !== null && new Date(createdAt).getTime() >= new Date(saleStart).getTime() ? 0 : QUESTIONS_PER_ORDER;
}

export type ConsultAccess =
  /** 이용권. endsAt이 null이면 아직 첫 답변 전 */
  | { kind: 'pass'; endsAt: string | null }
  /** 리포트에 포함된 질문 */
  | { kind: 'questions'; remaining: number }
  /** ended — 이용권 기간이 끝난 경우 */
  | { kind: 'none'; ended: boolean };

export const NO_ACCESS: ConsultAccess = { kind: 'none', ended: false };

export interface AccessOrder {
  orderId: string;
  product: string;
  status: string;
  createdAt: Date;
  followupRemaining: number;
  consultStartedAt: Date | null;
}

export const passEndsAt = (startedAt: Date): Date => new Date(startedAt.getTime() + CONSULT_DAYS * 86_400_000);

/** 지금 쓸 이용권 — 쓰던 것을 먼저 쓰고, 끝났으면 아직 시작하지 않은 것을 쓴다. */
export function activePass<T extends AccessOrder>(orders: T[], now: Date): T | null {
  const passes = orders.filter((o) => isActiveOrder(o) && o.product === CONSULT_PRODUCT);
  return (
    passes.find((o) => o.consultStartedAt && passEndsAt(o.consultStartedAt) > now) ?? passes.find((o) => !o.consultStartedAt) ?? null
  );
}

export function consultAccess(orders: AccessOrder[], now: Date): ConsultAccess {
  const pass = activePass(orders, now);
  if (pass) return { kind: 'pass', endsAt: pass.consultStartedAt ? passEndsAt(pass.consultStartedAt).toISOString() : null };
  const included = orders.filter((o) => isActiveOrder(o) && includedQuestions(o.product, o.createdAt) > 0);
  if (included.length > 0) return { kind: 'questions', remaining: included.reduce((n, o) => n + o.followupRemaining, 0) };
  return { kind: 'none', ended: orders.some((o) => isActiveOrder(o) && o.product === CONSULT_PRODUCT) };
}
