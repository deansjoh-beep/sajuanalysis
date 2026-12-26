import { CONSULT_OPEN } from '../../lib/consult/plan';
import { motion } from 'motion/react';
import { useRef } from 'react';
import { TAB_TRANSITION } from '../../constants/styles';
import { PaperBackground } from '../welcome/PaperBackground';
import { HeroSection } from '../welcome/HeroSection';
import { PhilosophySection } from '../welcome/PhilosophySection';
import { DifferentiationTable } from '../welcome/DifferentiationTable';
import { FinalCTASection } from '../welcome/FinalCTASection';
import { WelcomeFooter } from '../welcome/WelcomeFooter';
import { ReviewsSection } from '../ReviewsSection';
import type { CatalogId, CatalogItem } from '../../lib/productCatalog';
import type { ReviewSource } from '../ReviewModal';

type ActiveTab =
  | 'welcome'
  | 'dashboard'
  | 'taekil'
  | 'chat'
  | 'report'
  | 'guide'
  | 'blog'
  | 'daily'
  | 'lookup'
  | 'checkout'
  | 'diary'
  | 'diaryOnly'
  | 'calendar'
  | 'free'
  | 'reviews';

interface BlogPostLite {
  id: string;
  title: string;
  excerpt?: string;
  imageUrl?: string;
  content?: string;
}

interface WelcomeTabProps {
  setActiveTab: (t: ActiveTab) => void;
  setOrderProductType: (t: CatalogId) => void;
  /** 후기 작성 모달 열기 — 진입점을 sourcePage로 남겨 동선별 유입을 집계한다 */
  openReviewModal: (source: ReviewSource) => void;
  /** 후기 작성 완료 후 ReviewsSection 재로드용 카운터 */
  reviewsRefreshKey?: number;
  recommendedPosts: BlogPostLite[];
  onPostClick: (post: BlogPostLite) => void;
  onOpenBlog: () => void;
  /** 푸터 약관·정책 링크 → 가이드 서브페이지로 이동 */
  onOpenPolicy: (page: 'terms' | 'privacy' | 'refund') => void;
}

const TAB_BY_KIND = { PDF: 'diary', DRY: 'diaryOnly', CAL: 'calendar' } as const;

export default function WelcomeTab({
  setActiveTab,
  setOrderProductType,
  openReviewModal,
  reviewsRefreshKey,
  recommendedPosts,
  onPostClick,
  onOpenBlog,
  onOpenPolicy,
}: WelcomeTabProps) {
  // 첫 섹션 다음으로 스크롤할 때 사용
  const philosophyRef = useRef<HTMLDivElement>(null);

  const handleScrollDown = () => {
    philosophyRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // 상품 카드 → 다이어리·캘린더는 전용 주문 페이지, 리포트는 상품을 고른 상태로 체크아웃.
  const openProduct = (item: CatalogItem) => {
    if (item.kind) {
      setActiveTab(TAB_BY_KIND[item.kind]);
      return;
    }
    setOrderProductType(item.id);
    setActiveTab('checkout');
  };

  return (
    <motion.div
      key="welcome"
      initial={{ opacity: 0, x: -20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 20 }}
      transition={TAB_TRANSITION}
      className="absolute inset-0 flex flex-col overflow-hidden"
      data-theme="light"
    >
      <div
        className="flex-1 overflow-y-auto hide-scrollbar relative bg-paper-50"
      >
        {/* 화선지 배경 — sticky로 뷰포트 고정처럼 동작 (스크롤해도 항상 보임) */}
        <div className="sticky top-0 left-0 w-full h-screen pointer-events-none -mb-[100vh]">
          <PaperBackground />
        </div>

        <div className="relative">
            <HeroSection onScrollClick={handleScrollDown} onOpenFree={() => setActiveTab('free')} onOpenProduct={openProduct} />

            <div ref={philosophyRef}>
              <PhilosophySection />
            </div>

            <DifferentiationTable />

            {/* 후기 — 화선지 톤에 맞춰 컨테이너만 살짝 조정 */}
            <section className="relative px-4 py-16 md:py-20 bg-paper-100/30">
              <div className="max-w-6xl mx-auto">
                <ReviewsSection
                  onWriteReview={() => openReviewModal('welcome-reviews')}
                  onOpenAll={() => setActiveTab('reviews')}
                  refreshKey={reviewsRefreshKey}
                />
              </div>
            </section>

            <FinalCTASection
              onStartFree={() => setActiveTab('free')}
              onStartPremium={() => setActiveTab('checkout')}
            />

            <WelcomeFooter
              recommendedPosts={recommendedPosts}
              onPostClick={onPostClick}
              onOpenBlog={onOpenBlog}
              onOpenChat={CONSULT_OPEN ? () => setActiveTab('chat') : undefined}
              onOpenFree={() => setActiveTab('free')}
              onOpenPolicy={onOpenPolicy}
            />
          </div>
      </div>
    </motion.div>
  );
}
