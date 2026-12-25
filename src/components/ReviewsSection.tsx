import { useEffect, useState, type MouseEvent } from 'react';
import { fetchRecentReviews, type ReviewDoc } from '../lib/reviews';
import { ReviewCard } from './reviews/ReviewCard';

interface ReviewsSectionProps {
  onWriteReview: () => void;
  onOpenAll: () => void;
  /** 후기 작성 완료 시 부모가 증가시키는 카운터 — 변경되면 후기 목록을 다시 불러옴 */
  refreshKey?: number;
}

/** 랜딩 후기 — 최근 3개만 보여주고 나머지는 전체 후기 페이지(/reviews)로 보낸다(OWNER 2026-12-25). */
export function ReviewsSection({ onWriteReview, onOpenAll, refreshKey = 0 }: ReviewsSectionProps) {
  const [reviews, setReviews] = useState<ReviewDoc[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    let cancelled = false;
    fetchRecentReviews()
      .then((items) => {
        if (cancelled) return;
        setReviews(items);
        setStatus('ready');
      })
      .catch((error) => {
        console.warn('[ReviewsSection] 후기 조회 실패:', error);
        if (!cancelled) setStatus('error');
      });
    return () => { cancelled = true; };
  }, [refreshKey]);

  const openAll = (event: MouseEvent<HTMLAnchorElement>) => {
    // 새 탭으로 열기(Ctrl·⌘·Shift 클릭)는 브라우저에 맡긴다.
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    onOpenAll();
  };

  return (
    <div className="space-y-8">
      <div className="text-center space-y-3">
        <h2 className="font-serif text-[26px] md:text-[36px] font-bold text-ink-900 leading-tight">고객 후기</h2>
        <p className="text-[14px] text-ink-500">최근에 남겨 주신 이야기입니다.</p>
      </div>

      {status === 'loading' && <p className="py-12 text-center text-[14px] text-ink-500">후기를 불러오는 중입니다.</p>}
      {status === 'error' && <p className="py-12 text-center text-[14px] text-ink-500">지금은 후기를 불러오지 못했습니다.</p>}
      {status === 'ready' && reviews.length === 0 && (
        <p className="py-12 text-center text-[14px] text-ink-500">아직 후기가 없습니다. 첫 후기를 남겨 주세요.</p>
      )}
      {reviews.length > 0 && (
        <ul className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {reviews.map((review) => (
            <li key={review.id}><ReviewCard review={review} compact /></li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-center gap-3">
        <a
          href="/reviews"
          onClick={openAll}
          className="inline-flex items-center justify-center min-h-[48px] px-7 rounded-full bg-ink-900 text-paper-50 text-[14px] font-bold hover:bg-ink-700 transition-colors"
        >
          전체 후기 보기
        </a>
        <button
          onClick={onWriteReview}
          className="min-h-[48px] px-7 rounded-full border border-ink-300/60 text-ink-700 text-[14px] font-bold hover:bg-paper-100 transition-colors"
        >
          후기 남기기
        </button>
      </div>
    </div>
  );
}
