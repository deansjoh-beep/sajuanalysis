import { ExternalLink } from 'lucide-react';
import { blogPostPath } from '../../lib/blogRoutes';
import { SpaLink } from '../SpaLink';
import { SUPPORT_EMAIL, SUPPORT_REPLY_TIME } from '../../constants/support';

interface BlogPostLite {
  id: string;
  title: string;
  excerpt?: string;
  imageUrl?: string;
  content?: string;
}

interface WelcomeFooterProps {
  recommendedPosts: BlogPostLite[];
  onPostClick: (post: BlogPostLite) => void;
  onOpenBlog: () => void;
  /** 없으면 상담 카드를 숨긴다 */
  onOpenChat?: () => void;
  onOpenFree: () => void;
  /** 약관·정책 링크 → 가이드 서브페이지로 이동 */
  onOpenPolicy: (page: 'terms' | 'privacy' | 'refund') => void;
}

/** 회사 정보 라벨·값 한 줄 */
function CompanyInfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-3">
      <dt className="text-[12px] text-ink-500 shrink-0 w-24">{label}</dt>
      <dd className="text-[14px] text-ink-700 leading-relaxed">{value}</dd>
    </div>
  );
}

/**
 * 랜딩 푸터 — 블로그 추천 / 다른 방식 진입(1:1·무료 사주) / 외부 도구 링크.
 * 본문은 메시지에 집중시키고, 부수 진입은 모두 여기로 모음.
 */
export function WelcomeFooter({
  recommendedPosts,
  onPostClick,
  onOpenBlog,
  onOpenChat,
  onOpenFree,
  onOpenPolicy,
}: WelcomeFooterProps) {
  return (
    <footer className="relative px-4 py-16 md:py-20 border-t border-ink-300/30 bg-paper-100/30">
      <div className="max-w-6xl mx-auto space-y-14 md:space-y-16">
        {/* 다른 방식으로 살펴보기 */}
        <div className="space-y-6">
          <div className="flex items-baseline justify-between">
            <h3 className="font-serif font-bold text-[16px] md:text-[18px] text-ink-900">
              다른 방식으로 살펴보기
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {onOpenChat && (
              <button
                onClick={onOpenChat}
                className="group text-left rounded-2xl border border-ink-300/25 bg-paper-50/60 p-5 md:p-6 hover:bg-paper-50/80 hover:-translate-y-0.5 transition-all"
              >
                <p className="text-[10px] tracking-widest uppercase text-brush-gold font-bold mb-1">
                  Conversation
                </p>
                <p className="font-serif font-bold text-[15px] md:text-[16px] text-ink-900 mb-1">
                  1:1 상담으로 물어보기
                </p>
                <p className="text-[12px] text-ink-500 leading-relaxed">
                  구체적인 고민을 글로 풀어 답을 받습니다.
                </p>
              </button>
            )}
            <button
              onClick={onOpenFree}
              className="group text-left rounded-2xl border border-ink-300/25 bg-paper-50/60 p-5 md:p-6 hover:bg-paper-50/80 hover:-translate-y-0.5 transition-all"
            >
              <p className="text-[10px] tracking-widest uppercase text-brush-gold font-bold mb-1">
                Free
              </p>
              <p className="font-serif font-bold text-[15px] md:text-[16px] text-ink-900 mb-1">
                간단 무료 사주 보기
              </p>
              <p className="text-[12px] text-ink-500 leading-relaxed">
                생년월일시만 넣으면 사주 요약이 바로 나옵니다.
              </p>
            </button>
          </div>
        </div>

        {/* 함께 읽기 (블로그) */}
        {recommendedPosts.length > 0 && (
          <div className="space-y-6">
            <div className="flex items-baseline justify-between">
              <h3 className="font-serif font-bold text-[16px] md:text-[18px] text-ink-900">
                함께 읽기
              </h3>
              <SpaLink
                href="/blog"
                onNavigate={onOpenBlog}
                className="text-[12px] text-ink-500 hover:text-ink-900 underline underline-offset-4 decoration-ink-300/40"
              >
                전체 글 보기
              </SpaLink>
            </div>
            <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-3">
              {recommendedPosts.slice(0, 4).map((post, idx) => (
                <li key={`${post.id}-${idx}`}>
                  <SpaLink
                    href={blogPostPath(post.id)}
                    onNavigate={() => onPostClick(post)}
                    className="w-full text-left flex items-baseline gap-3 py-2 group hover:text-ink-900 transition-colors"
                  >
                    <span className="text-[10px] tabular-nums text-ink-500 shrink-0 mt-1">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="text-[13px] md:text-[14px] text-ink-700 group-hover:text-ink-900 line-clamp-1 group-hover:underline underline-offset-4 decoration-ink-300/50">
                      {post.title}
                    </span>
                  </SpaLink>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* 외부 도구 */}
        <div className="space-y-6">
          <h3 className="font-serif font-bold text-[16px] md:text-[18px] text-ink-900">
            특별 도구
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <a
              href="https://k-manseryeok.vercel.app/"
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-center justify-between rounded-2xl border border-ink-300/25 bg-paper-50/40 px-5 py-4 hover:bg-paper-50/70 transition-all"
            >
              <div>
                <p className="font-serif font-bold text-[14px] md:text-[15px] text-ink-900">
                  만세력 달력
                </p>
                <p className="text-[12px] text-ink-500 mt-0.5">
                  일진과 절기를 일정처럼
                </p>
              </div>
              <ExternalLink className="w-4 h-4 text-ink-500 group-hover:text-ink-900 group-hover:translate-x-0.5 transition-all" />
            </a>
            <a
              href="https://lucky-number-generator-deansjoh.replit.app/"
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-center justify-between rounded-2xl border border-ink-300/25 bg-paper-50/40 px-5 py-4 hover:bg-paper-50/70 transition-all"
            >
              <div>
                <p className="font-serif font-bold text-[14px] md:text-[15px] text-ink-900">
                  사주별 행운 번호
                </p>
                <p className="text-[12px] text-ink-500 mt-0.5">
                  오늘 운세와 오행 조합
                </p>
              </div>
              <ExternalLink className="w-4 h-4 text-ink-500 group-hover:text-ink-900 group-hover:translate-x-0.5 transition-all" />
            </a>
          </div>
        </div>

        {/* 회사 정보 (전자상거래법 표기) */}
        <div className="space-y-6 border-t border-ink-300/30 pt-14 md:pt-16">
          <h3 className="font-serif font-bold text-[16px] md:text-[18px] text-ink-900">회사 정보</h3>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-10 gap-y-3">
            <CompanyInfoRow label="상호" value="유아이트레이딩" />
            <CompanyInfoRow label="대표자" value="오세진" />
            <CompanyInfoRow label="사업자등록번호" value="446-09-01872" />
            <CompanyInfoRow label="통신판매업신고" value="제2026-서울마포-2702호" />
            <CompanyInfoRow label="고객센터" value={`${SUPPORT_EMAIL} (${SUPPORT_REPLY_TIME})`} />
            <CompanyInfoRow label="전화번호" value="010-2037-5296" />
            <div className="sm:col-span-2">
              <CompanyInfoRow
                label="업태 / 종목"
                value="전문, 과학 및 기술서비스업 · 도매 및 소매업 · 정보통신업 / 경영 컨설팅업 · 전자상거래 소매업 · 포털 및 기타 인터넷 정보 매개 서비스업"
              />
            </div>
            <div className="sm:col-span-2">
              <CompanyInfoRow
                label="주소"
                value="서울특별시 마포구 마포대로 195, 108동 1403호 (아현동, 마포래미안푸르지오아파트)"
              />
            </div>
          </dl>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            <button
              onClick={() => onOpenPolicy('terms')}
              className="text-[12px] text-ink-500 hover:text-ink-900 underline underline-offset-4 decoration-ink-300/40"
            >
              이용약관
            </button>
            <button
              onClick={() => onOpenPolicy('privacy')}
              className="text-[12px] text-ink-500 hover:text-ink-900 underline underline-offset-4 decoration-ink-300/40"
            >
              개인정보 처리방침
            </button>
            <button
              onClick={() => onOpenPolicy('refund')}
              className="text-[12px] text-ink-500 hover:text-ink-900 underline underline-offset-4 decoration-ink-300/40"
            >
              취소·환불 정책
            </button>
          </div>
          <p className="text-[12px] text-ink-500">© 2026 유아이트레이딩. All rights reserved.</p>
        </div>
      </div>
    </footer>
  );
}
