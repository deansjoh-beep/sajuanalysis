import { describe, expect, it, vi } from 'vitest';

vi.mock('../firebase', () => ({ db: {} }));

import { averageRating, isReviewsPath, toPublicReviews, type ReviewDoc } from './reviews';

const at = (ms: number) => ({ toMillis: () => ms }) as ReviewDoc['createdAt'];
const review = (id: string, ms: number, extra: Partial<ReviewDoc> = {}): ReviewDoc => ({
  id, authorName: '익명', content: '열 글자가 넘는 후기입니다.', rating: 5, createdAt: at(ms), approvedAt: at(ms), ...extra,
});

describe('reviews', () => {
  it('최신순으로 정렬하고 시험 글은 뺀다', () => {
    const items = toPublicReviews([review('old', 1), review('test', 9, { sourcePage: 'test' }), review('new', 5)]);
    expect(items.map((r) => r.id)).toEqual(['new', 'old']);
  });

  it('게시 시각이 없으면 작성 시각으로 정렬한다', () => {
    const items = toPublicReviews([review('a', 3), review('b', 7, { approvedAt: null })]);
    expect(items.map((r) => r.id)).toEqual(['b', 'a']);
  });

  it('평균 별점은 후기가 없으면 만들지 않는다', () => {
    expect(averageRating([])).toBeNull();
    expect(averageRating([review('a', 1), review('b', 2, { rating: 4 })])).toBe('4.5');
  });

  it('/reviews 주소만 후기 페이지로 본다', () => {
    expect(isReviewsPath('/reviews')).toBe(true);
    expect(isReviewsPath('/reviews/')).toBe(true);
    expect(isReviewsPath('/reviews-old')).toBe(false);
  });
});
