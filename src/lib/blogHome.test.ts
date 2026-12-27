import { describe, expect, it } from 'vitest';
import type { BlogPost } from '../constants/blog';
import { FEATURED_POST_IDS, pickHomeSections, visibleTopics } from './blogHome';

const post = (id: string, day: number, extra: Partial<BlogPost> = {}): BlogPost => ({
  id, title: id, excerpt: '', content: '', category: '사주이야기', imageUrl: '', readTime: '',
  date: `2026-01-${String(day).padStart(2, '0')}`, ...extra,
});
const many = Array.from({ length: 12 }, (_, i) => post(`p${i + 1}`, i + 1));
const featured = FEATURED_POST_IDS.map((id, i) => post(id, 20 + i, { category: '사주기초' }));

describe('블로그 첫 화면', () => {
  it('조회수가 모자라면 고른 글을 정한 순서로 보여 준다', () => {
    const { top } = pickHomeSections([...many, ...featured].map((p, i) => ({ ...p, views: i < 2 ? 50 : 9 })));
    expect(top.title).toBe('먼저 읽어 볼 글');
    expect(top.posts.map((p) => p.id)).toEqual(FEATURED_POST_IDS);
  });

  it('조회수 10회 이상인 글이 3편이면 인기글로 바뀐다', () => {
    const views: Record<string, number> = { p1: 10, p2: 30, p3: 20 };
    const { top } = pickHomeSections([...many, ...featured].map((p) => ({ ...p, views: views[p.id] })));
    expect(top.title).toBe('인기글');
    expect(top.posts.map((p) => p.id)).toEqual(['p2', 'p3', 'p1']);
  });

  it('새 글은 최신순 6편이고 구역끼리 겹치지 않는다', () => {
    const { top, latest, topics } = pickHomeSections([...many, ...featured]);
    expect(latest.map((p) => p.id)).toEqual(['p12', 'p11', 'p10', 'p9', 'p8', 'p7']);
    const ids = [...top.posts, ...latest, ...topics.flatMap((t) => t.posts)].map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(topics.map((t) => [t.category, t.total])).toEqual([['사주기초', 3], ['사주이야기', 12]]);
  });

  it('고른 글이 지워졌으면 남은 글만 보여 준다', () => {
    expect(pickHomeSections([...many, featured[1]]).top.posts.map((p) => p.id)).toEqual([FEATURED_POST_IDS[1]]);
    expect(pickHomeSections([]).topics).toEqual([]);
  });

  it('빈 분류는 관리자에게만 보인다', () => {
    expect(visibleTopics(many, false)).toEqual(['사주이야기']);
    expect(visibleTopics(many, true)).toContain('사주책리뷰');
  });
});
