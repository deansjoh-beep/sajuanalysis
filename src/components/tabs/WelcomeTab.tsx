import { motion } from 'motion/react';
import { TAB_TRANSITION } from '../../constants/styles';
import type { CatalogId } from '../../lib/productCatalog';
import type { UserData } from '../../types/app';
import { QnaHome, type CheckoutAsk } from '../welcome/QnaHome';
import { WelcomeFooter } from '../welcome/WelcomeFooter';

interface WelcomeTabProps {
  userData: UserData;
  setUserData: (u: UserData) => void;
  currentSeoulYear: number;
  /** 핵심 대답 → 리포트 구매. 질문과 상대 정보를 함께 넘긴다 */
  onBuy: (id: CatalogId, ask: CheckoutAsk) => void;
  onOpenProducts: () => void;
  onOpenFree: () => void;
  onOpenBlog: () => void;
  /** 푸터 약관·정책 링크 → 가이드 서브페이지로 이동 */
  onOpenPolicy: (page: 'terms' | 'privacy' | 'refund') => void;
}

/** 첫 화면 — 문답형(OWNER 2026-12-27). 후기는 HELP에 있다. */
export default function WelcomeTab({ userData, setUserData, currentSeoulYear, onBuy, ...links }: WelcomeTabProps) {
  return (
    <motion.div
      key="welcome"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={TAB_TRANSITION}
      className="absolute inset-0"
      data-theme="light"
    >
      <QnaHome
        userData={userData}
        setUserData={setUserData}
        currentSeoulYear={currentSeoulYear}
        onBuy={onBuy}
        footer={<WelcomeFooter {...links} />}
      />
    </motion.div>
  );
}
