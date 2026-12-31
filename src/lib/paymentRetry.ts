/**
 * 결제 승인 실패 뒤 고객에게 줄 다음 행동.
 * - confirm: 돈이 나갔는지 확실하지 않다. 같은 주문번호로 승인만 다시 확인한다(서버가 주문번호로 중복을 막는다).
 * - pay: 승인되지 않은 것이 분명하다. 결제 화면으로 돌아가 다시 결제한다.
 * 확실하지 않은 경우를 pay 로 보내면 두 번 결제될 수 있으므로, 애매하면 confirm 이다.
 */
export type PaymentRetry = 'confirm' | 'pay';

export function retryAfterConfirmFailure(httpStatus: number | null, errorCode?: string): PaymentRetry {
  if (httpStatus === null || httpStatus >= 500 || httpStatus === 429 || httpStatus === 408) return 'confirm';
  if (/ALREADY_PROCESS|INTERNAL|UNKNOWN|PROVIDER_ERROR|TOSS_ERROR/i.test(errorCode ?? '')) return 'confirm';
  return 'pay';
}

/** 승인 API 실패 — 응답 상태와 오류 코드를 함께 들고 다닌다. */
export class ConfirmError extends Error {
  constructor(message: string, readonly retry: PaymentRetry) {
    super(message);
    this.name = 'ConfirmError';
  }
}
