import type { AnchorHTMLAttributes, FC } from 'react';

interface SpaLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'onClick'> {
  href: string;
  onNavigate: () => void;
}

/**
 * 검색엔진이 따라올 수 있는 실제 링크. 보통 클릭은 새로고침 없이 화면만 바꾸고,
 * 새 탭 열기(Ctrl·Cmd·Shift·휠 클릭)는 브라우저에 맡긴다.
 */
export const SpaLink: FC<SpaLinkProps> = ({ onNavigate, ...props }) => (
  <a
    {...props}
    onClick={(e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      onNavigate();
    }}
  />
);
