import type { BlogPost } from '../constants/blog';

/** 분류 메뉴의 첫 항목 — 블로그 첫 화면(먼저 읽을 글·새 글·주제별 글)을 보여 준다. */
export const BLOG_HOME = '전체';
/** 모든 글을 한 목록으로 보는 상태. 메뉴에는 없고 '전체 글 보기'로 들어간다. */
export const BLOG_ALL_POSTS = '모든 글';
export const BLOG_TOPICS = ['사주기초', '사주이야기', '사주책리뷰'];

/** 처음 온 분께 권하는 글. 조회수가 쌓이기 전까지 인기글 자리에 이 순서로 보여 준다. */
export const FEATURED_POST_IDS = ['jKtdhT097vG6U1HuB2cM', 'UrMZflce2jdlK2tD55Md', 'naver-224463205313'];
export const POPULAR_MIN_VIEWS = 10;
const TOP_COUNT = 3;
const LATEST_COUNT = 6;
const TOPIC_COUNT = 4;

export const postTime = (post: BlogPost): number =>
  post.createdAt?.toDate?.()?.getTime() || new Date(post.date).getTime();

export interface BlogHomeSections {
  top: { title: string; posts: BlogPost[] };
  latest: BlogPost[];
  topics: { category: string; total: number; posts: BlogPost[] }[];
}

/** 글이 하나도 없는 분류는 고객에게 보이지 않는다. */
export const visibleTopics = (posts: BlogPost[], isAdmin: boolean): string[] =>
  BLOG_TOPICS.filter((category) => isAdmin || posts.some((post) => post.category === category));

/** 첫 화면에 놓을 글을 고른다. 같은 글이 두 구역에 겹쳐 나오지 않는다. */
export const pickHomeSections = (posts: BlogPost[]): BlogHomeSections => {
  const popular = posts
    .filter((post) => (post.views || 0) >= POPULAR_MIN_VIEWS)
    .sort((a, b) => (b.views || 0) - (a.views || 0))
    .slice(0, TOP_COUNT);
  const top =
    popular.length === TOP_COUNT
      ? { title: '인기글', posts: popular }
      : {
          title: '먼저 읽어 볼 글',
          posts: FEATURED_POST_IDS.flatMap((id) => posts.find((post) => post.id === id) ?? []),
        };

  const shown = new Set(top.posts.map((post) => post.id));
  const byDate = [...posts].sort((a, b) => postTime(b) - postTime(a));
  const latest = byDate.filter((post) => !shown.has(post.id)).slice(0, LATEST_COUNT);
  latest.forEach((post) => shown.add(post.id));

  const topics = visibleTopics(posts, false).map((category) => {
    const inCategory = byDate.filter((post) => post.category === category);
    return {
      category,
      total: inCategory.length,
      posts: inCategory.filter((post) => !shown.has(post.id)).slice(0, TOPIC_COUNT),
    };
  });
  return { top, latest, topics };
};
