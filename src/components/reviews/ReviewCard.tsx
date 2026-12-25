import { useEffect, useState } from 'react';
import { MessageCircle, Star, X } from 'lucide-react';
import type { ReviewDoc } from '../../lib/reviews';

export function StarRow({ rating, size = 'w-4 h-4' }: { rating: number; size?: string }) {
  return (
    <div className="flex items-center gap-0.5" role="img" aria-label={`별점 5점 만점에 ${rating}점`}>
      {[1, 2, 3, 4, 5].map((s) => (
        <Star key={s} className={`${size} ${s <= rating ? 'text-brush-gold fill-brush-gold' : 'text-ink-300/50'}`} />
      ))}
    </div>
  );
}

interface ReviewCardProps {
  review: ReviewDoc;
  /** 랜딩 카드는 본문을 네 줄로 줄이고 답글을 생략한다 */
  compact?: boolean;
}

export function ReviewCard({ review, compact = false }: ReviewCardProps) {
  const [openImage, setOpenImage] = useState<string | null>(null);
  const date = review.createdAt?.toDate?.().toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' });

  useEffect(() => {
    if (!openImage) return;
    const onKeyDown = (event: KeyboardEvent) => event.key === 'Escape' && setOpenImage(null);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openImage]);

  return (
    <article className="h-full flex flex-col gap-3 rounded-2xl border border-ink-300/25 bg-paper-50/80 p-5 md:p-6">
      <StarRow rating={review.rating} />
      <p className={`flex-1 text-[14px] text-ink-700 leading-relaxed break-words ${compact ? 'line-clamp-4' : 'whitespace-pre-line'}`}>
        {review.content}
      </p>

      {!compact && !!review.imageUrls?.length && (
        <div className="flex gap-2">
          {review.imageUrls.map((url, idx) => (
            <button
              key={url}
              onClick={() => setOpenImage(url)}
              className="w-16 h-16 rounded-xl overflow-hidden border border-ink-300/25"
              aria-label={`후기 사진 ${idx + 1} 크게 보기`}
            >
              <img src={url} alt="" loading="lazy" className="w-full h-full object-cover" />
            </button>
          ))}
        </div>
      )}

      {!compact && review.adminReply && (
        <div className="rounded-xl bg-paper-100 px-4 py-3 space-y-1">
          <p className="flex items-center gap-1.5 text-[12px] font-bold text-ink-900">
            <MessageCircle className="w-3.5 h-3.5" /> 유아이 답글
          </p>
          <p className="text-[13px] text-ink-700 leading-relaxed whitespace-pre-line break-words">{review.adminReply}</p>
        </div>
      )}

      <div className="flex items-center justify-between gap-3 pt-3 border-t border-ink-300/25 text-[12px] text-ink-500">
        <span className="font-bold truncate">{review.authorName}</span>
        {date && <span className="shrink-0">{date}</span>}
      </div>

      {openImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="후기 사진"
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setOpenImage(null)}
        >
          <img src={openImage} alt="후기 사진" className="max-w-full max-h-[85vh] rounded-2xl object-contain" />
          <button className="absolute top-4 right-4 w-11 h-11 rounded-full bg-white/20 flex items-center justify-center" aria-label="닫기">
            <X className="w-5 h-5 text-white" />
          </button>
        </div>
      )}
    </article>
  );
}
