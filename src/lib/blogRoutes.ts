/**
 * 블로그 주소·검색 메타의 단일 소스. 브라우저와 서버(api/_lib/blog.ts)가 함께 쓴다.
 * 기본 제목·설명은 index.html 과 같아야 한다(blog.test.ts 가 검사).
 */
export const SITE_ORIGIN = 'https://sajuanalysis.vercel.app';
export const SITE_TITLE = '만세력은 AI가 읽고 풀이는 정통 명리로 씁니다 | 유아이 사주상담';
export const SITE_DESCRIPTION =
  '정밀한 만세력 데이타를 바탕으로 정통 명리학의 원리에 따라 당신의 인생에 네비게이션이 되어 드립니다.';
export const SITE_OG_IMAGE = `${SITE_ORIGIN}/og-image.jpg`;
export const BLOG_TITLE = '유아이 사주 블로그';
export const BLOG_DESCRIPTION =
  '사주 명리학의 기초부터 생활 속 이야기까지, 천천히 읽어 볼 만한 글을 모았습니다.';

const POST_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export const isBlogPostId = (id: unknown): id is string => typeof id === 'string' && POST_ID_PATTERN.test(id);

export const blogPostPath = (postId: string) => `/blog/${encodeURIComponent(postId)}`;

export const parseBlogPath = (pathname: string): { isBlog: boolean; postId: string | null } => {
  const match = /^\/blog(?:\/([^/]*))?\/?$/.exec(pathname);
  if (!match) return { isBlog: false, postId: null };
  return { isBlog: true, postId: isBlogPostId(match[1]) ? match[1] : null };
};

/**
 * 화면에 그릴 본문. 제목을 되풀이하는 첫 줄(# 제목)과 "### ### 1." 처럼 겹쳐 쓴 소제목 표시를 정리한다.
 * 굵은 글씨는 직접 <strong> 으로 바꾼다 — 마크다운 규칙상 **'정관격'**이라는 처럼
 * 따옴표·괄호로 끝나고 조사가 바로 붙으면 별표가 그대로 보인다.
 */
export const blogPostBody = (content: string): string =>
  (content.startsWith('# ') ? content.split('\n').slice(1).join('\n').trim() : content)
    .replace(/^(#{1,6})[ \t]+(?:#{1,6}[ \t]+)+/gm, '$1 ')
    .replace(/\*\*([^\s*](?:[^*\n]*[^\s*])?)\*\*/g, '<strong>$1</strong>');

export interface PageMeta {
  title: string;
  /** og:title·twitter:title — 사이트 이름을 뺀 제목 */
  shareTitle: string;
  description: string;
  image: string;
  url: string;
}

export const SITE_META: PageMeta = {
  title: SITE_TITLE,
  shareTitle: SITE_TITLE,
  description: SITE_DESCRIPTION,
  image: SITE_OG_IMAGE,
  url: `${SITE_ORIGIN}/`,
};

export const BLOG_LIST_META: PageMeta = {
  title: `${BLOG_TITLE} | 유아이 사주상담`,
  shareTitle: BLOG_TITLE,
  description: BLOG_DESCRIPTION,
  image: SITE_OG_IMAGE,
  url: `${SITE_ORIGIN}/blog`,
};

export const REVIEWS_META: PageMeta = {
  title: '전체 후기 | 유아이 사주상담',
  shareTitle: '유아이 사주상담 전체 후기',
  description: '유아이 사주상담을 이용하신 분들이 남겨 주신 후기를 모두 모았습니다.',
  image: SITE_OG_IMAGE,
  url: `${SITE_ORIGIN}/reviews`,
};

export interface BlogMetaSource {
  id: string;
  title: string;
  content: string;
  excerpt?: string;
  seoTitle?: string;
  seoDescription?: string;
  ogImageUrl?: string;
  imageUrl?: string;
}

export const blogPostMeta = (post: BlogMetaSource, stripRichText: (content: string) => string): PageMeta => {
  const shareTitle = post.seoTitle?.trim() || post.title;
  return {
    title: `${shareTitle} | ${BLOG_TITLE}`,
    shareTitle,
    description: post.seoDescription?.trim() || post.excerpt?.trim() || stripRichText(post.content).slice(0, 155),
    image: post.ogImageUrl?.trim() || post.imageUrl?.trim() || SITE_OG_IMAGE,
    url: `${SITE_ORIGIN}${blogPostPath(post.id)}`,
  };
};
