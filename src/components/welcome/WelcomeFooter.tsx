import { SUPPORT_EMAIL, SUPPORT_REPLY_TIME } from '../../constants/support';
import { SpaLink } from '../SpaLink';

interface WelcomeFooterProps {
  onOpenProducts: () => void;
  onOpenFree: () => void;
  onOpenBlog: () => void;
  /** 약관·정책 링크 → 가이드 서브페이지로 이동 */
  onOpenPolicy: (page: 'terms' | 'privacy' | 'refund') => void;
}

// 전자상거래법에 따라 첫 화면에 두어야 하는 정보 — 지우지 말 것
const COMPANY: Array<[string, string]> = [
  ['상호', '유아이트레이딩'],
  ['대표자', '오세진'],
  ['사업자등록번호', '446-09-01872'],
  ['통신판매업신고', '제2026-서울마포-2702호'],
  ['고객센터', `${SUPPORT_EMAIL} (${SUPPORT_REPLY_TIME})`],
  ['전화번호', '010-2037-5296'],
  ['업태 / 종목', '전문, 과학 및 기술서비스업 · 도매 및 소매업 · 정보통신업 / 경영 컨설팅업 · 전자상거래 소매업 · 포털 및 기타 인터넷 정보 매개 서비스업'],
  ['주소', '서울특별시 마포구 마포대로 195, 108동 1403호 (아현동, 마포래미안푸르지오아파트)'],
];

/** 첫 화면 맨 아래 — 전체 상품으로 가는 길과 회사 정보만 둔다(스타일은 qna.css) */
export function WelcomeFooter({ onOpenProducts, onOpenFree, onOpenBlog, onOpenPolicy }: WelcomeFooterProps) {
  return (
    <footer>
      <div>
        <div className="links">
          <button type="button" onClick={onOpenProducts}>전체 상품과 가격</button>
          <SpaLink href="/free" onNavigate={onOpenFree}>간단 무료사주</SpaLink>
          <SpaLink href="/blog" onNavigate={onOpenBlog}>블로그</SpaLink>
        </div>
        <dl>
          {COMPANY.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
        <div className="links !mt-3 !mb-0">
          <button type="button" onClick={() => onOpenPolicy('terms')}>이용약관</button>
          <button type="button" onClick={() => onOpenPolicy('privacy')}>개인정보 처리방침</button>
          <button type="button" onClick={() => onOpenPolicy('refund')}>취소·환불 정책</button>
        </div>
        <p className="small">© {new Date().getFullYear()} 유아이트레이딩. All rights reserved.</p>
      </div>
    </footer>
  );
}
