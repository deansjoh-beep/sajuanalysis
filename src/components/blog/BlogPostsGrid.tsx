import React from 'react';
import { Edit2, Trash2 } from 'lucide-react';
import { motion } from 'motion/react';
import { BlogPost } from '../../constants/blog';
import { blogPostPath } from '../../lib/blogRoutes';

interface BlogPostsGridProps {
  posts: BlogPost[];
  isAdmin: boolean;
  /** 첫 화면용 — PC 는 세 칸, 휴대폰은 작은 사진이 왼쪽에 붙는 한 줄 */
  compact?: boolean;
  selectedPostIds: Set<string>;
  stripRichText: (content: string) => string;
  onPostClick: (post: BlogPost) => void;
  onStartEditPost: (post: BlogPost) => void;
  onDeletePost: (postId: string) => void;
  onToggleSelect: (postId: string) => void;
}

const PAPER_CARD_SHADOW = '0 1px 0 rgba(168, 138, 74, 0.1), 0 12px 28px -14px rgba(58, 53, 48, 0.14)';

export const BlogPostsGrid: React.FC<BlogPostsGridProps> = ({ posts, isAdmin, compact = false, selectedPostIds, stripRichText, onPostClick, onStartEditPost, onDeletePost, onToggleSelect }) => {
  if (posts.length === 0) {
    return (
      <div className="text-center py-24 space-y-2">
        <p className="text-[14px] text-ink-700">조건에 맞는 글이 없습니다.</p>
        <p className="text-[12px] text-ink-500">카테고리나 검색어를 다시 확인해 보세요.</p>
      </div>
    );
  }

  return (
    <div className={compact ? 'grid grid-cols-1 md:grid-cols-3 gap-3 md:gap-6' : 'grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8'}>
      {posts.map((post, index) => {
        const excerpt = post.excerpt?.trim() || stripRichText(post.content).slice(0, 140);
        const selected = selectedPostIds.has(post.id);
        return (
          <motion.article
            key={post.id}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: Math.min(index, 5) * 0.05, ease: [0.22, 1, 0.36, 1] }}
            onClick={() => onPostClick(post)}
            className={`group relative flex ${compact ? 'md:flex-col rounded-2xl md:rounded-3xl' : 'flex-col rounded-3xl'} overflow-hidden border bg-paper-50/70 backdrop-blur-sm cursor-pointer transition-colors hover:bg-paper-50/90 ${
              selected ? 'border-ink-900/60' : 'border-ink-300/30'
            }`}
            style={{ boxShadow: PAPER_CARD_SHADOW }}
          >
            <div className={`relative overflow-hidden bg-paper-100 ${compact ? 'w-28 min-h-28 shrink-0 md:w-auto md:min-h-0 md:aspect-[16/10]' : 'aspect-[16/10]'}`}>
              <img src={post.imageUrl} alt={post.title} className={`w-full h-full object-cover ${compact ? 'absolute inset-0 object-[85%_50%] md:object-center' : ''}`} referrerPolicy="no-referrer" loading="lazy" />

              {isAdmin && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleSelect(post.id);
                  }}
                  className={`absolute bottom-3 left-3 w-7 h-7 rounded-full border flex items-center justify-center text-[12px] font-bold transition-colors ${
                    selected
                      ? 'bg-ink-900 border-ink-900 text-paper-50'
                      : 'bg-paper-50/95 border-ink-300/50 text-ink-500 hover:border-ink-900'
                  }`}
                  aria-label={`게시물 선택 ${post.title}`}
                  aria-pressed={selected}
                >
                  {selected ? '✓' : ''}
                </button>
              )}

              {isAdmin && (
                <div className="absolute top-3 right-3 flex gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onStartEditPost(post);
                    }}
                    className="p-2 rounded-full bg-paper-50/95 border border-ink-300/40 text-ink-700 hover:bg-ink-900 hover:text-paper-50 transition-colors"
                    aria-label="글 수정"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeletePost(post.id);
                    }}
                    className="p-2 rounded-full bg-paper-50/95 border border-ink-300/40 text-seal hover:bg-seal hover:text-paper-50 transition-colors"
                    aria-label="글 삭제"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            <div className={compact ? 'min-w-0 p-4 md:p-5 space-y-1.5 md:space-y-2.5 flex-1' : 'p-6 md:p-7 space-y-3 flex-1 flex flex-col'}>
              <div className="flex items-center gap-2 text-[12px]">
                <span className="font-bold text-brush-gold">{post.category}</span>
                <span className="text-ink-300">·</span>
                <span className="text-ink-500">{post.date}</span>
                {post.readTime && (
                  <>
                    <span className="text-ink-300">·</span>
                    <span className="text-ink-500">{post.readTime}</span>
                  </>
                )}
              </div>
              <h3 className={`font-serif ${compact ? 'text-[15px] md:text-[17px]' : 'text-[18px]'} font-bold leading-snug text-ink-900 line-clamp-2 group-hover:underline underline-offset-4 decoration-ink-300/60`}>
                <a
                  href={blogPostPath(post.id)}
                  onClick={(e) => {
                    // 새 탭 열기(Ctrl·Shift·휠 클릭)는 브라우저에 맡기고, 보통 클릭은 카드의 onClick 이 처리한다
                    if (e.ctrlKey || e.metaKey || e.shiftKey) e.stopPropagation();
                    else e.preventDefault();
                  }}
                >
                  {post.title}
                </a>
              </h3>
              <p className={compact ? 'hidden md:line-clamp-2 text-[13px] text-ink-700 leading-[1.8]' : 'text-[14px] text-ink-700 leading-[1.85] line-clamp-3'}>{excerpt}</p>
            </div>
          </motion.article>
        );
      })}
    </div>
  );
};
