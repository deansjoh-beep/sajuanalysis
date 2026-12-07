import React from 'react';
import { ArrowLeft } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import { motion } from 'motion/react';
import { BlogPost } from '../../constants/blog';

interface BlogDetailViewProps {
  post: BlogPost;
  onBackToList: () => void;
}

const PAPER_CARD_SHADOW = '0 1px 0 rgba(168, 138, 74, 0.1), 0 12px 28px -12px rgba(58, 53, 48, 0.1)';

export const BlogDetailView: React.FC<BlogDetailViewProps> = ({ post, onBackToList }) => {
  const body = post.content.startsWith('# ') ? post.content.split('\n').slice(1).join('\n').trim() : post.content;

  return (
    <motion.div
      key="blog-detail"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className="space-y-6"
    >
      <button
        type="button"
        onClick={onBackToList}
        className="inline-flex items-center gap-2 text-[13px] font-bold text-ink-500 hover:text-ink-900 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        목록으로 돌아가기
      </button>

      <article
        className="rounded-3xl border border-ink-300/30 bg-paper-50/70 backdrop-blur-sm overflow-hidden"
        style={{ boxShadow: PAPER_CARD_SHADOW }}
      >
        <div className="h-px bg-gradient-to-r from-transparent via-brush-gold/40 to-transparent" />

        <header className="px-6 pt-8 md:px-14 md:pt-12 space-y-4">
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
          <h1 className="font-serif text-[26px] md:text-[36px] font-bold leading-[1.3] text-ink-900">{post.title}</h1>
        </header>

        {post.imageUrl && (
          <div className="px-6 pt-8 md:px-14">
            <div className="aspect-[16/9] overflow-hidden rounded-2xl border border-ink-300/20 bg-paper-100">
              <img src={post.imageUrl} alt={post.title} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
            </div>
          </div>
        )}

        <div className="px-6 py-8 md:px-14 md:py-12 space-y-10">
          <div className="markdown-body blog-markdown max-w-none text-[14px] leading-[1.9] text-ink-700">
            <ReactMarkdown rehypePlugins={[rehypeRaw]}>{body}</ReactMarkdown>
          </div>

          <footer className="pt-8 border-t border-ink-300/30 flex items-center justify-between gap-4 flex-wrap">
            <div>
              <p className="text-[14px] font-bold text-ink-900">유아이 디렉터</p>
              <p className="text-[12px] text-ink-500">전문 사주 분석가</p>
            </div>
            <button
              type="button"
              onClick={onBackToList}
              className="px-5 py-2.5 min-h-[44px] rounded-full border border-ink-300/40 bg-paper-50/70 text-[13px] font-bold text-ink-900 hover:bg-paper-100 transition-colors"
            >
              목록보기
            </button>
          </footer>
        </div>
      </article>
    </motion.div>
  );
};
