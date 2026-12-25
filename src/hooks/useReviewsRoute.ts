import { useEffect, useRef } from 'react';
import { isReviewsPath } from '../lib/reviews';

/**
 * 주소(/reviews) ↔ 후기 화면 맞추기.
 * useBlogTabState 보다 먼저 불러야 한다 — 블로그에서 넘어올 때 주소가 '/' 를 한 번 거치지 않게.
 */
export function useReviewsRoute(activeTab: string, setActiveTab: (update: any) => void) {
  const lastOtherTabRef = useRef('welcome');

  useEffect(() => {
    const onReviewsPath = isReviewsPath(window.location.pathname);
    if (activeTab === 'reviews') {
      if (!onReviewsPath) window.history.pushState({}, '', '/reviews');
      return;
    }
    // 블로그 주소는 useBlogTabState 가 직접 넣는다.
    lastOtherTabRef.current = activeTab === 'blog' ? 'welcome' : activeTab;
    if (onReviewsPath && activeTab !== 'blog') window.history.pushState({}, '', '/');
  }, [activeTab]);

  useEffect(() => {
    const handlePopState = () => {
      if (isReviewsPath(window.location.pathname)) setActiveTab('reviews');
      else setActiveTab((current: string) => (current === 'reviews' ? lastOtherTabRef.current : current));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [setActiveTab]);
}
