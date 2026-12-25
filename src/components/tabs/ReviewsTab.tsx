import { motion } from 'motion/react';
import { useCallback, useEffect, useState } from 'react';
import { TAB_TRANSITION } from '../../constants/styles';
import { averageRating, fetchAllReviews, type ReviewDoc } from '../../lib/reviews';
import { ReviewCard, StarRow } from '../reviews/ReviewCard';
import { PaperBackground } from '../welcome/PaperBackground';

const PAGE_SIZE = 12;

interface ReviewsTabProps {
  onWriteReview: () => void;
  onGoHome: () => void;
  refreshKey?: number;
}

/** 전체 후기 페이지(/reviews) — 게시된 후기를 최신순으로 모두 보여준다. */
export default function ReviewsTab({ onWriteReview, onGoHome, refreshKey = 0 }: ReviewsTabProps) {
  const [reviews, setReviews] = useState<ReviewDoc[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [visible, setVisible] = useState(PAGE_SIZE);

  const load = useCallback(async () => {
    try {
      setReviews(await fetchAllReviews());
      setStatus('ready');
    } catch (error) {
      console.warn('[ReviewsTab] 후기 조회 실패:', error);
      setStatus('error');
    }
  }, []);

  useEffect(() => { void load(); }, [load, refreshKey]);

  const average = averageRating(reviews);

  return (
    <motion.div
      key="reviews"
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      transition={TAB_TRANSITION}
      className="absolute inset-0 overflow-y-auto hide-scrollbar bg-paper-50"
      data-theme="light"
    >
      <div className="sticky top-0 left-0 w-full h-screen pointer-events-none -mb-[100vh]">
        <PaperBackground />
      </div>

      <div className="relative max-w-6xl mx-auto px-4 py-10 md:py-14 space-y-8">
        <button onClick={onGoHome} className="min-h-[44px] text-[14px] text-ink-500 hover:text-ink-900 underline underline-offset-4">
          홈으로
        </button>

        <header className="flex flex-col items-center text-center gap-4">
          <h2 className="font-serif text-[28px] md:text-[36px] font-bold text-ink-900 leading-tight">전체 후기</h2>
          {average && (
            <div className="flex items-center gap-2 text-[14px] text-ink-700">
              <StarRow rating={Math.round(Number(average))} />
              <span>평균 <b>{average}</b>점, 후기 <b>{reviews.length}</b>건</span>
            </div>
          )}
          <button
            onClick={onWriteReview}
            className="min-h-[48px] px-7 rounded-full bg-ink-900 text-paper-50 text-[14px] font-bold hover:bg-ink-700 transition-colors"
          >
            후기 남기기
          </button>
        </header>

        {status === 'loading' && <p className="py-16 text-center text-[14px] text-ink-500">후기를 불러오는 중입니다.</p>}
        {status === 'error' && (
          <div className="py-16 text-center text-[14px] text-ink-500 space-y-4">
            <p>지금은 후기를 불러오지 못했습니다.</p>
            <button
              onClick={() => { setStatus('loading'); void load(); }}
              className="min-h-[44px] px-6 rounded-full border border-ink-300/60 text-ink-700 font-bold"
            >
              다시 불러오기
            </button>
          </div>
        )}
        {status === 'ready' && reviews.length === 0 && (
          <p className="py-16 text-center text-[14px] text-ink-500">아직 후기가 없습니다. 첫 후기를 남겨 주세요.</p>
        )}

        {reviews.length > 0 && (
          <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {reviews.slice(0, visible).map((review) => (
              <li key={review.id}><ReviewCard review={review} /></li>
            ))}
          </ul>
        )}

        {visible < reviews.length && (
          <div className="text-center">
            <button
              onClick={() => setVisible((count) => count + PAGE_SIZE)}
              className="min-h-[48px] px-7 rounded-full border border-ink-300/60 text-ink-700 text-[14px] font-bold hover:bg-paper-100 transition-colors"
            >
              후기 더 보기 ({reviews.length - visible}건 남음)
            </button>
          </div>
        )}
      </div>
    </motion.div>
  );
}
