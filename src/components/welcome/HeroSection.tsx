import type { RefObject } from 'react';
import { motion } from 'motion/react';
import { ChevronDown } from 'lucide-react';
import { BrushText } from './BrushText';
import { InkRevealText } from './InkRevealText';
import { HeroMenu } from './HeroMenu';
import { HeroSajuTeaser } from './HeroSajuTeaser';
import type { TeaserInput } from '../../lib/landingTeaser';
import type { UserData } from '../../types/app';

interface HeroSectionProps {
  onScrollClick: () => void;
  currentSeoulYear: number;
  initialBirth: UserData;
  onSubmitted: (input: TeaserInput) => void;
  onOpenManse: (input: TeaserInput) => void;
  onOpenCheckout: (input: TeaserInput) => void;
  onOpenPrivacy: () => void;
  onWriteReview: () => void;
  /** 무료사주 입력 폼 위치 — 바로가기·하단 CTA가 여기로 스크롤한다 */
  teaserRef: RefObject<HTMLDivElement | null>;
  onStartFree: () => void;
  /** 2027 신년운세 → 체크아웃(상품 선택 상태로) */
  onOpenYearly2027: () => void;
  onOpenDiary: () => void;
  onOpenCalendar: () => void;
}

export function HeroSection({
  onScrollClick,
  currentSeoulYear,
  initialBirth,
  onSubmitted,
  onOpenManse,
  onOpenCheckout,
  onOpenPrivacy,
  onWriteReview,
  teaserRef,
  onStartFree,
  onOpenYearly2027,
  onOpenDiary,
  onOpenCalendar,
}: HeroSectionProps) {
  return (
    <section className="relative flex flex-col items-center px-4 pt-8 pb-16 md:pt-12 md:pb-24">
      {/* 메인 헤드라인 — 붓글씨 stroke 애니메이션 (바로가기 4종이 첫 화면에 들어오도록 크기를 줄임) */}
      <div className="w-full max-w-5xl mx-auto text-center">
        <div className="flex flex-col items-center gap-1 md:gap-2">
          <div className="w-full max-w-[520px]">
            <BrushText fontSize={72} delay={0.2} duration={1.2} fillColor="#1a1a1a" strokeColor="#1a1a1a">
              만세력은 AI가 읽고,
            </BrushText>
          </div>
          <div className="w-full max-w-[520px]">
            <BrushText fontSize={72} delay={1.0} duration={1.3} fillColor="#3a3530" strokeColor="#1a1a1a">
              풀이는 정통 명리로 씁니다.
            </BrushText>
          </div>
        </div>

        {/* 서브카피 — 글자 단위 잉크 번짐 */}
        <div className="pt-3 md:pt-4">
          <InkRevealText
            as="p"
            className="text-[13px] md:text-[14px] text-ink-700 leading-relaxed font-medium"
            delay={2.0}
            staggerDelay={0.02}
            triggerOnView={false}
          >
            천년을 내려온 명리학과 AI가 만나, 당신만의 인생 지도를 만듭니다.
          </InkRevealText>
        </div>

        {/* 바로가기 4종 — 애니메이션을 기다리지 않고 바로 보이게 한다 */}
        <div className="pt-6 md:pt-8">
          <HeroMenu
            onStartFree={onStartFree}
            onOpenYearly2027={onOpenYearly2027}
            onOpenDiary={onOpenDiary}
            onOpenCalendar={onOpenCalendar}
          />
        </div>

        {/* 무료 사주 요약 티저 — '간단 무료사주 보기'가 여기로 내려온다 */}
        <div ref={teaserRef} className="pt-6 md:pt-8 flex flex-col items-center gap-4">
          <HeroSajuTeaser
            currentSeoulYear={currentSeoulYear}
            initialBirth={initialBirth}
            onSubmitted={onSubmitted}
            onOpenManse={onOpenManse}
            onOpenCheckout={onOpenCheckout}
            onOpenPrivacy={onOpenPrivacy}
            onWriteReview={onWriteReview}
          />

          <button
            onClick={onScrollClick}
            className="inline-flex flex-col items-center gap-1 text-ink-500 hover:text-ink-700 text-[12px] tracking-widest mt-2 transition-colors"
          >
            <span>먼저 알아보기</span>
            <motion.span
              animate={{ y: [0, 4, 0] }}
              transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
            >
              <ChevronDown className="w-4 h-4" />
            </motion.span>
          </button>
        </div>
      </div>
    </section>
  );
}
