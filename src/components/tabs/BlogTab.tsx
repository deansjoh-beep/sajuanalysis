import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import { Search } from 'lucide-react';
import { BlogPost } from '../../constants/blog';
import { BlogTabController } from '../../hooks/useBlogTabState';
import { BlogAdminPanel } from '../blog/BlogAdminPanel';
import { BlogHome } from '../blog/BlogHome';
import { BlogDetailView } from '../blog/BlogDetailView';
import { BlogPostsGrid } from '../blog/BlogPostsGrid';
import { BlogCategoryBar } from '../blog/BlogCategoryBar';
import { BLOG_ALL_POSTS, BLOG_HOME, pickHomeSections, postTime, visibleTopics } from '../../lib/blogHome';
import { PaperBackground } from '../welcome/PaperBackground';

const formatDraftSavedTime = (iso: string | null) => {
  if (!iso) return '임시저장 대기 중';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '임시저장 대기 중';
  return `임시저장: ${date.toLocaleString('ko-KR', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })}`;
};

interface BlogTabProps {
  tabTransition: any;
  blog: BlogTabController;
  isAdmin: boolean;
  allowedAdminEmails: string[];
  user: FirebaseUser | null;
  isLoggingIn: boolean;
  stripRichText: (content: string) => string;
  onLogin: () => void;
  onLogout: () => void;
}

export const BlogTab: React.FC<BlogTabProps> = ({
  tabTransition,
  blog,
  isAdmin,
  allowedAdminEmails,
  user,
  isLoggingIn,
  stripRichText,
  onLogin,
  onLogout
}) => {
  const PAGE_SIZE = 9;
  const LOAD_MORE_SIZE = 6;
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOption, setSortOption] = useState('latest');
  const [draftFilter, setDraftFilter] = useState('all');
  const [bulkCategory, setBulkCategory] = useState('사주기초');
  const [selectedPostIds, setSelectedPostIds] = useState<Set<string>>(new Set());
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // 글 열기·목록 복귀·분류 이동 시 스크롤을 맨 위로 — 목록 스크롤 위치가 상세 화면에 이어지지 않게
  useEffect(() => {
    scrollContainerRef.current?.scrollTo({ top: 0 });
  }, [blog.selectedBlogPost?.id, blog.blogCategory]);

  const allPosts = blog.blogPosts;

  const draftPostIds = useMemo(() => {
    if (typeof window === 'undefined') return new Set<string>();
    const ids = new Set<string>(blog.editDraftPostIds);
    allPosts.forEach((post) => {
      if (localStorage.getItem(`${blog.editDraftKeyPrefix}${post.id}`)) {
        ids.add(post.id);
      }
    });
    return ids;
  }, [allPosts, blog.editDraftKeyPrefix, blog.editDraftPostIds, blog.editPostDraftSavedAt]);

  const filteredPosts = useMemo(() => {
    const search = searchQuery.trim().toLowerCase();
    const categoryFiltered = allPosts.filter((post) => [BLOG_HOME, BLOG_ALL_POSTS].includes(blog.blogCategory) || post.category === blog.blogCategory);
    const searched = categoryFiltered.filter((post) => {
      if (!search) return true;
      const target = [post.title, post.excerpt, post.category, stripRichText(post.content)].join(' ').toLowerCase();
      return target.includes(search);
    });

    const draftFiltered = searched.filter((post) => {
      const hasDraft = draftPostIds.has(post.id);
      if (draftFilter === 'draft-only') return hasDraft;
      if (draftFilter === 'without-draft') return !hasDraft;
      return true;
    });

    return [...draftFiltered].sort((a, b) => {
      if (sortOption === 'popular') return (b.views || 0) - (a.views || 0);
      if (sortOption === 'title') return a.title.localeCompare(b.title, 'ko');
      if (sortOption === 'oldest') return postTime(a) - postTime(b);
      return postTime(b) - postTime(a);
    });
  }, [allPosts, blog.blogCategory, draftFilter, draftPostIds, searchQuery, sortOption, stripRichText]);

  // 검색·정렬·필터를 건드리면 첫 화면 대신 목록을 보여 준다
  const isHome = blog.blogCategory === BLOG_HOME && !searchQuery.trim() && sortOption === 'latest' && draftFilter === 'all';
  const homeSections = useMemo(() => pickHomeSections(allPosts), [allPosts]);
  // 첫 화면에서 관리자가 고르고 고칠 수 있는 글은 '새 글' 구역이다
  const paginatedPosts = useMemo(
    () => (isHome ? homeSections.latest : filteredPosts.slice(0, visibleCount)),
    [isHome, homeSections, filteredPosts, visibleCount],
  );
  const hasMorePosts = !isHome && paginatedPosts.length < filteredPosts.length;

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [blog.blogCategory, searchQuery, sortOption, draftFilter]);

  useEffect(() => {
    const availableIds = new Set(allPosts.map((post) => post.id));
    setSelectedPostIds((prev) => {
      const next = new Set([...prev].filter((id) => availableIds.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [allPosts]);

  const visiblePostIds = useMemo(() => paginatedPosts.map((post) => post.id), [paginatedPosts]);
  const hasAllVisibleSelected = visiblePostIds.length > 0 && visiblePostIds.every((id) => selectedPostIds.has(id));

  const handleToggleSelect = (postId: string) => {
    setSelectedPostIds((prev) => {
      const next = new Set(prev);
      if (next.has(postId)) {
        next.delete(postId);
      } else {
        next.add(postId);
      }
      return next;
    });
  };

  const handleSelectAllVisible = () => {
    setSelectedPostIds((prev) => {
      const next = new Set(prev);
      if (hasAllVisibleSelected) {
        visiblePostIds.forEach((id) => next.delete(id));
      } else {
        visiblePostIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const handleBulkDeleteSelected = async () => {
    const targets = [...selectedPostIds];
    if (targets.length === 0) return;
    await blog.handleBulkDeletePosts(targets);
    setSelectedPostIds(new Set());
  };

  const handleBulkCategoryApply = async () => {
    const targets = [...selectedPostIds];
    if (targets.length === 0) return;
    await blog.handleBulkUpdateCategory(targets, bulkCategory);
    setSelectedPostIds(new Set());
  };

  const renderPosts = (posts: BlogPost[], options: { editable: boolean; compact: boolean }) => (
    <BlogPostsGrid
      posts={posts}
      isAdmin={isAdmin && options.editable}
      compact={options.compact}
      selectedPostIds={selectedPostIds}
      stripRichText={stripRichText}
      onPostClick={(post) => { void blog.handlePostClick(post); }}
      onStartEditPost={blog.setIsEditingPost}
      onDeletePost={(postId) => { void blog.handleDeletePost(postId); }}
      onToggleSelect={handleToggleSelect}
    />
  );

  return (
    <motion.div
      key="blog"
      ref={scrollContainerRef}
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      transition={tabTransition}
      className="absolute inset-0 overflow-y-auto hide-scrollbar bg-paper-50"
      data-theme="light"
    >
      {/* 한지 배경 — sticky로 스크롤 영역 고정 */}
      <div className="sticky top-0 left-0 w-full h-screen pointer-events-none -mb-[100vh]">
        <PaperBackground />
      </div>

      <div className="relative px-4 py-12 md:py-20 md:px-10">
        <div className={`mx-auto pb-12 ${blog.selectedBlogPost ? 'max-w-3xl' : 'max-w-5xl'}`}>
          <AnimatePresence mode="wait">
            {blog.selectedBlogPost ? (
              <BlogDetailView
                post={blog.selectedBlogPost}
                onBackToList={() => blog.setSelectedBlogPost(null)}
              />
            ) : (
              <motion.div
                key="blog-list"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="space-y-10 md:space-y-12"
              >
                <header className="text-center space-y-4">
                  <h2 className="font-serif text-[28px] md:text-[40px] font-bold text-ink-900 leading-tight">
                    유아이 사주 블로그
                  </h2>
                  <p className="text-[14px] text-ink-500 leading-[1.85] max-w-2xl mx-auto">
                    사주 명리학의 기초부터 생활 속 이야기까지, 천천히 읽어 볼 만한 글을 모았습니다.
                  </p>
                </header>

                <div className="space-y-8">
                  <BlogCategoryBar
                    topics={visibleTopics(allPosts, isAdmin)}
                    blogCategory={blog.blogCategory}
                    isAdmin={isAdmin}
                    onBlogCategoryChange={blog.setBlogCategory}
                    onOpenAddPost={() => blog.setIsAddingPost(true)}
                  />

                  {!isAdmin && (
                    <label className="flex items-center gap-3 rounded-full border border-ink-300/30 bg-white/70 px-5 min-h-[48px]">
                      <Search className="w-4 h-4 text-ink-500 shrink-0" />
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="글 검색 (예: 재물, 일간)"
                        aria-label="블로그 글 검색"
                        className="w-full bg-transparent outline-none text-[16px] md:text-[14px] text-ink-900"
                      />
                    </label>
                  )}

                  <BlogAdminPanel
                    isAdmin={isAdmin}
                    showAdminGate={blog.showAdminGate}
                    allowedAdminEmails={allowedAdminEmails}
                    user={user}
                    isLoggingIn={isLoggingIn}
                    isAddingPost={blog.isAddingPost}
                    isEditingPost={blog.isEditingPost}
                    newPost={blog.newPost}
                    isUploading={blog.isUploading}
                    mediaLibrary={blog.mediaLibrary}
                    isMediaLibraryLoading={blog.isMediaLibraryLoading}
                    mediaLibraryError={blog.mediaLibraryError}
                    newPostDraftSavedLabel={formatDraftSavedTime(blog.newPostDraftSavedAt)}
                    editPostDraftSavedLabel={formatDraftSavedTime(blog.editPostDraftSavedAt)}
                    hasNewPostStoredDraft={blog.hasNewPostStoredDraft}
                    visiblePostCount={paginatedPosts.length}
                    totalPostCount={allPosts.length}
                    draftPostCount={draftPostIds.size}
                    searchQuery={searchQuery}
                    sortOption={sortOption}
                    draftFilter={draftFilter}
                    selectedCount={selectedPostIds.size}
                    hasAllVisibleSelected={hasAllVisibleSelected}
                    bulkCategory={bulkCategory}
                    onSearchChange={setSearchQuery}
                    onSortChange={setSortOption}
                    onDraftFilterChange={setDraftFilter}
                    onBulkCategoryChange={setBulkCategory}
                    onSelectAllVisible={handleSelectAllVisible}
                    onClearSelection={() => setSelectedPostIds(new Set())}
                    onBulkCategoryApply={() => { void handleBulkCategoryApply(); }}
                    onBulkDeleteSelected={() => { void handleBulkDeleteSelected(); }}
                    onOpenAddPost={() => blog.setIsAddingPost(true)}
                    onCloseAddPost={() => blog.setIsAddingPost(false)}
                    onNewPostChange={blog.setNewPost}
                    onImageUpload={blog.handleImageUpload}
                    onRefreshMedia={blog.loadMediaLibrary}
                    onSelectNewPostMedia={(asset) => blog.handleSelectMediaAsset(asset, false)}
                    onClearNewPostDraft={blog.clearNewPostDraft}
                    onAddPost={() => { void blog.handleAddPost(); }}
                    onCloseEditPost={() => blog.setIsEditingPost(null)}
                    onEditPostChange={(nextPost) => blog.setIsEditingPost(nextPost as BlogPost)}
                    onSelectEditPostMedia={(asset) => blog.handleSelectMediaAsset(asset, true)}
                    onClearEditPostDraft={blog.clearEditPostDraft}
                    onUpdatePost={() => { void blog.handleUpdatePost(); }}
                    onLogin={onLogin}
                    onLogout={onLogout}
                  />

                  {allPosts.length === 0 ? (
                    <p className="py-24 text-center text-[14px] text-ink-500">글을 불러오고 있습니다.</p>
                  ) : isHome ? (
                    <BlogHome
                      sections={homeSections}
                      totalCount={allPosts.length}
                      renderPosts={(posts, editable) => renderPosts(posts, { editable, compact: true })}
                      onPostClick={(post) => { void blog.handlePostClick(post); }}
                      onCategoryChange={blog.setBlogCategory}
                    />
                  ) : (
                    renderPosts(paginatedPosts, { editable: true, compact: false })
                  )}

                  {hasMorePosts && (
                    <div className="flex justify-center">
                      <button
                        type="button"
                        onClick={() => setVisibleCount((prev) => prev + LOAD_MORE_SIZE)}
                        className="px-6 py-3 min-h-[44px] rounded-full border border-ink-300/40 bg-paper-50/70 text-[13px] font-bold text-ink-900 hover:bg-paper-100 transition-colors"
                      >
                        더 보기 ({paginatedPosts.length}/{filteredPosts.length})
                      </button>
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </motion.div>
  );
};