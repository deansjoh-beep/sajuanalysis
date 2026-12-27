import React from 'react';
import { ArrowRight } from 'lucide-react';
import { BlogPost } from '../../constants/blog';
import { BLOG_ALL_POSTS, BlogHomeSections } from '../../lib/blogHome';
import { blogPostPath } from '../../lib/blogRoutes';
import { SpaLink } from '../SpaLink';

interface BlogHomeProps {
  sections: BlogHomeSections;
  totalCount: number;
  renderPosts: (posts: BlogPost[], editable: boolean) => React.ReactNode;
  onPostClick: (post: BlogPost) => void;
  onCategoryChange: (category: string) => void;
}

const MoreButton: React.FC<{ label: string; onClick: () => void }> = ({ label, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="inline-flex items-center gap-1 min-h-[44px] text-[13px] font-bold text-ink-500 hover:text-ink-900 transition-colors shrink-0"
  >
    {label}
    <ArrowRight className="w-4 h-4" />
  </button>
);

const SectionHead: React.FC<{ title: string; children?: React.ReactNode }> = ({ title, children }) => (
  <div className="flex items-center justify-between gap-4 min-h-[44px]">
    <h3 className="font-serif text-[20px] md:text-[24px] font-bold text-ink-900">{title}</h3>
    {children}
  </div>
);

/** 블로그 첫 화면 — 먼저 읽을 글(또는 인기글), 새 글, 주제별 글 */
export const BlogHome: React.FC<BlogHomeProps> = ({ sections, totalCount, renderPosts, onPostClick, onCategoryChange }) => (
  <div className="space-y-12 md:space-y-16">
    {sections.top.posts.length > 0 && (
      <section className="space-y-4">
        <SectionHead title={sections.top.title} />
        {renderPosts(sections.top.posts, false)}
      </section>
    )}

    <section className="space-y-4">
      <SectionHead title="새 글">
        <MoreButton label={`전체 글 보기 (${totalCount})`} onClick={() => onCategoryChange(BLOG_ALL_POSTS)} />
      </SectionHead>
      {renderPosts(sections.latest, true)}
    </section>

    <section className="space-y-4">
      <SectionHead title="주제별 글" />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6">
        {sections.topics.map((topic) => (
          <div key={topic.category} className="rounded-3xl border border-ink-300/30 bg-paper-50/70 px-5 py-4 md:px-7 md:py-5">
            <div className="flex items-center justify-between gap-4 border-b border-ink-300/30">
              <h4 className="text-[15px] font-bold text-ink-900">
                {topic.category} <span className="font-normal text-ink-500">{topic.total}편</span>
              </h4>
              <MoreButton label="전체 보기" onClick={() => onCategoryChange(topic.category)} />
            </div>
            <ul className="divide-y divide-ink-300/20">
              {topic.posts.map((post) => (
                <li key={post.id}>
                  <SpaLink
                    href={blogPostPath(post.id)}
                    onNavigate={() => onPostClick(post)}
                    className="block py-3 text-[14px] leading-[1.7] text-ink-700 line-clamp-2 hover:text-ink-900 hover:underline underline-offset-4 decoration-ink-300/60"
                  >
                    {post.title}
                  </SpaLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  </div>
);
