import { describe, expect, it } from 'vitest';
import { retryAfterConfirmFailure } from './paymentRetry';

describe('retryAfterConfirmFailure', () => {
  it('승인 여부가 불확실하면 다시 결제하게 하지 않는다', () => {
    expect(retryAfterConfirmFailure(null)).toBe('confirm'); // 응답을 못 받음
    expect(retryAfterConfirmFailure(500, 'PAYMENT_FAILED')).toBe('confirm');
    expect(retryAfterConfirmFailure(429)).toBe('confirm');
    expect(retryAfterConfirmFailure(402, 'ALREADY_PROCESSED_PAYMENT')).toBe('confirm');
    expect(retryAfterConfirmFailure(402, 'FAILED_PAYMENT_INTERNAL_SYSTEM_PROCESSING')).toBe('confirm');
  });

  it('승인이 거절된 것이 분명하면 결제 화면으로 돌려보낸다', () => {
    expect(retryAfterConfirmFailure(402, 'REJECT_CARD_PAYMENT')).toBe('pay');
    expect(retryAfterConfirmFailure(402, 'NOT_FOUND_PAYMENT_SESSION')).toBe('pay');
    expect(retryAfterConfirmFailure(400, 'AMOUNT_MISMATCH')).toBe('pay');
  });
});
