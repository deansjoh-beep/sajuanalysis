import type { MouseEvent } from 'react';
import { PRODUCT_ACCESS } from '@/db/productAccess';
import { CATALOG_GROUPS, visibleCatalog, type CatalogItem } from '../../lib/productCatalog';
import { getPromoMonthKst } from '../../lib/iljinCalendar';
import { TossTestModeNotice } from '../TossTestModeNotice';

interface HeroMenuProps {
  onOpenFree: () => void;
  onOpenProduct: (item: CatalogItem) => void;
}

const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;
const CARD =
  'flex flex-col text-left rounded-2xl border border-ink-300/40 bg-paper-50/80 p-4 md:p-5 hover:border-ink-900 transition-colors';

/** 새 탭·주소 복사는 실제 링크로, 그냥 누르면 화면 안에서 이동한다. */
const inApp = (go: () => void) => (e: MouseEvent) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  go();
};

/**
 * 랜딩 상품 안내 — 무료 페이지 링크 + 묶음·단품·리포트. 이름·구성·가격은 lib/productCatalog.ts 한 곳에서 온다.
 */
export function HeroMenu({ onOpenFree, onOpenProduct }: HeroMenuProps) {
  const { month } = getPromoMonthKst();
  return (
    <nav aria-label="주요 서비스" className="w-full max-w-5xl mx-auto space-y-8 md:space-y-10 text-left">
      <a href="/free" onClick={inApp(onOpenFree)} className={`${CARD} md:flex-row md:items-center md:justify-between md:gap-6`}>
        <span>
          <span className="block font-serif text-[18px] md:text-[20px] font-bold text-ink-900 leading-snug break-keep">
            간단 무료사주와 {month}월 일진 캘린더
          </span>
          <span className="block mt-2 text-[13px] md:text-[14px] text-ink-700 leading-relaxed break-keep">
            생년월일시만 넣으면 사주 요약이 바로 나와요. 리포트를 받으신 분께 드리는 {month}월 일진 캘린더도 미리 볼 수 있어요.
          </span>
        </span>
        <span className="mt-3 md:mt-0 shrink-0 text-[14px] font-bold text-ink-900">무료로 보기 →</span>
      </a>

      <TossTestModeNotice className="text-left" />

      {CATALOG_GROUPS.map((g) => {
        const items = visibleCatalog(g.id).filter((p) => PRODUCT_ACCESS[p.dbProduct] === 'open');
        if (!items.length) return null;
        return (
          <section key={g.id} aria-label={g.title}>
            <h2 className="mb-3 font-serif text-[18px] md:text-[20px] font-bold text-ink-900">{g.title}</h2>
            <div className={`grid grid-cols-1 gap-3 md:gap-4 ${g.id === 'bundle' ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}>
              {items.map((item) => (
                <a key={item.id} href={item.href} onClick={inApp(() => onOpenProduct(item))} className={CARD}>
                  <span className="font-serif text-[18px] md:text-[20px] font-bold text-ink-900 leading-snug break-keep">{item.label}</span>
                  <span className="mt-2 flex-1 text-[13px] md:text-[14px] text-ink-700 leading-relaxed break-keep">{item.desc}</span>
                  <span className="mt-3 text-[14px] font-bold text-ink-900">{won(item.price)}</span>
                </a>
              ))}
            </div>
          </section>
        );
      })}
    </nav>
  );
}
