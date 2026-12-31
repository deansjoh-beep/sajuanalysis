import { beforeEach, describe, expect, it } from 'vitest';
import { clearPurchaseDraft, draftFields, markDraftResume, saveDraftFields, takeDraftResume } from './purchaseDraft';

describe('purchaseDraft', () => {
  beforeEach(() => clearPurchaseDraft());

  it('처리방침을 보고 오면 입력 내용과 단계가 그대로다', () => {
    saveDraftFields('checkout', { concern: '이직' });
    markDraftResume('checkout', 'pay', 'jobCareer');
    expect(draftFields<{ concern: string }>('checkout').concern).toBe('이직');
    expect(takeDraftResume('checkout')).toEqual({ step: 'pay', product: 'jobCareer' });
  });

  it('단계는 한 번만 이어 가고 입력 내용은 남는다', () => {
    saveDraftFields('checkout', { concern: '이직' });
    markDraftResume('checkout', 'birth', 'premium');
    takeDraftResume('checkout');
    expect(takeDraftResume('checkout')).toBeUndefined();
    expect(draftFields<{ concern: string }>('checkout').concern).toBe('이직');
  });

  it('데이터 삭제 시 모두 비운다', () => {
    saveDraftFields('checkout', { a: 1 });
    saveDraftFields('PDF', { b: 2 });
    clearPurchaseDraft();
    expect(draftFields('checkout')).toEqual({});
    expect(draftFields('PDF')).toEqual({});
  });
});
