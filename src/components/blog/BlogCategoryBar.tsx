import React from 'react';
import { Plus } from 'lucide-react';

import { BLOG_ALL_POSTS, BLOG_HOME } from '../../lib/blogHome';

interface BlogCategoryBarProps {
  topics: string[];
  blogCategory: string;
  isAdmin: boolean;
  onBlogCategoryChange: (category: string) => void;
  onOpenAddPost: () => void;
}

/**
 * 블로그 카테고리 필터 — 페이지 단위 컨트롤이므로 헤더 바로 아래 한 줄에 모은다.
 * 한지·먹 톤: 밑줄 탭, 관리자 새 글 버튼은 같은 줄 우측.
 */
export const BlogCategoryBar: React.FC<BlogCategoryBarProps> = ({
  topics,
  blogCategory,
  isAdmin,
  onBlogCategoryChange,
  onOpenAddPost
}) => {
  return (
    <div className="flex items-end justify-between gap-4 border-b border-ink-300/30">
      <div className="flex gap-1 overflow-x-auto no-scrollbar -mb-px">
        {[BLOG_HOME, ...topics].map((category) => {
          const active = blogCategory === category || (category === BLOG_HOME && blogCategory === BLOG_ALL_POSTS);
          return (
            <button
              key={category}
              type="button"
              onClick={() => onBlogCategoryChange(category)}
              className={`whitespace-nowrap px-3 py-3 min-h-[44px] text-[14px] border-b-2 transition-colors ${
                active
                  ? 'font-bold text-ink-900 border-ink-900'
                  : 'text-ink-500 border-transparent hover:text-ink-900'
              }`}
            >
              {category}
            </button>
          );
        })}
      </div>
      {isAdmin && (
        <button
          type="button"
          onClick={onOpenAddPost}
          className="mb-2 inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-full bg-ink-900 text-paper-50 text-[13px] font-bold hover:bg-ink-700 transition-colors shrink-0"
          title="새 글 작성"
        >
          <Plus className="w-4 h-4" />
          새 글
        </button>
      )}
    </div>
  );
};
