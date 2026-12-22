import { PRODUCT_ACCESS } from '@/db/productAccess';
import { currentCalPrice, currentPdfPrice } from '../../lib/diary/pricing';

interface HeroMenuProps {
  onStartFree: () => void;
  onOpenYearly2027: () => void;
  onOpenDiary: () => void;
  onOpenCalendar: () => void;
}

const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;

/**
 * 랜딩 첫 화면 바로가기 4종 (OWNER 지정 순서: 무료사주 → 신년운세 → 다이어리 → 운세캘린더).
 * 판매 중(PRODUCT_ACCESS 'open')이 아닌 상품은 자동으로 숨긴다.
 * ⚠️ 신년운세 가격은 db/payment.ts PRODUCT_PRICES·PremiumProductsSection과 동기화.
 *    다이어리·캘린더는 날짜별 가격표(lib/diary/pricing.ts)를 그대로 쓴다.
 */
export function HeroMenu({ onStartFree, onOpenYearly2027, onOpenDiary, onOpenCalendar }: HeroMenuProps) {
  const items = [
    { title: '간단 무료사주 보기', desc: '생년월일시만 넣으면 바로 나오는 사주 요약', price: '무료', onClick: onStartFree, show: true },
    { title: '2027 신년운세', desc: '열두 달 흐름 리포트와 일진 캘린더 PDF', price: won(6900), onClick: onOpenYearly2027, show: PRODUCT_ACCESS.yearly2027 === 'open' },
    { title: '2027 다이어리', desc: '날마다 내 운세가 적힌 A5 인쇄용 PDF 5권', price: won(currentPdfPrice()), onClick: onOpenDiary, show: PRODUCT_ACCESS.diary2027 === 'open' },
    { title: '2027 운세캘린더', desc: '한 해 총정리와 열두 달 달력, A4 PDF 14쪽', price: won(currentCalPrice()), onClick: onOpenCalendar, show: PRODUCT_ACCESS.calendar2027 === 'open' },
  ].filter((item) => item.show);

  return (
    <nav aria-label="주요 서비스" className="w-full max-w-5xl mx-auto grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
      {items.map((item) => (
        <button
          key={item.title}
          type="button"
          onClick={item.onClick}
          className="flex flex-col text-left rounded-2xl border border-ink-300/40 bg-paper-50/80 p-4 md:p-5 hover:border-ink-900 transition-colors"
        >
          <span className="font-serif text-[18px] md:text-[20px] font-bold text-ink-900 leading-snug break-keep">
            {item.title}
          </span>
          <span className="mt-2 flex-1 text-[13px] md:text-[14px] text-ink-700 leading-relaxed break-keep">
            {item.desc}
          </span>
          <span className="mt-3 text-[14px] font-bold text-ink-900">{item.price}</span>
        </button>
      ))}
    </nav>
  );
}
