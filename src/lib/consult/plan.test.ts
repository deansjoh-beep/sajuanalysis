import { describe, expect, it } from 'vitest';
import { consultAccess, includedQuestions } from './plan';

describe('상담 이용 기준', () => {
  it('판매를 시작한 뒤에 산 리포트에는 상담 질문이 없고, 그 전 구매는 지킨다', () => {
    const start = '2027-01-10T00:00:00+09:00';
    expect(includedQuestions('premium', '2027-01-09T14:59:59Z', start)).toBe(3);
    expect(includedQuestions('premium', '2027-01-09T15:00:00Z', start)).toBe(0);
    expect(includedQuestions('premium', new Date(), null)).toBe(3);
    expect(includedQuestions('consult', new Date(), null)).toBe(0);
  });

  it('환불한 이용권으로는 상담할 수 없다', () => {
    const o = { orderId: 'a', product: 'consult', status: 'refunded', createdAt: new Date(), followupRemaining: 0, consultStartedAt: null };
    expect(consultAccess([o], new Date())).toEqual({ kind: 'none', ended: false });
    expect(consultAccess([{ ...o, status: 'paid' }], new Date())).toEqual({ kind: 'pass', endsAt: null });
  });
});
