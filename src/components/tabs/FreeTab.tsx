import { motion } from 'motion/react';
import { TAB_TRANSITION } from '../../constants/styles';
import { PaperBackground } from '../welcome/PaperBackground';
import { HeroSajuTeaser, type HeroSajuTeaserProps } from '../welcome/HeroSajuTeaser';
import { IljinCalendarPromo } from '../welcome/IljinCalendarPromo';

interface FreeTabProps extends HeroSajuTeaserProps {
  onGetReport: () => void;
  onGoLookup: () => void;
}

/** 무료 페이지(/free) — 간단 무료사주 + 일진 캘린더 안내. 랜딩에는 이 페이지로 오는 링크만 둔다(OWNER 2026-12-25). */
export default function FreeTab({ onGetReport, onGoLookup, ...teaser }: FreeTabProps) {
  return (
    <motion.div
      key="free"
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
      <div className="relative">
        <section className="px-4 pt-10 md:pt-14 flex flex-col items-center gap-6">
          <h2 className="font-serif text-[28px] md:text-[36px] font-bold text-ink-900 leading-tight text-center">간단 무료사주</h2>
          <HeroSajuTeaser {...teaser} />
        </section>
        <IljinCalendarPromo onGetReport={onGetReport} onGoLookup={onGoLookup} />
      </div>
    </motion.div>
  );
}
