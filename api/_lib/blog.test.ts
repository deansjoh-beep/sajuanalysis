import fs from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleBlogPage, handleBlogView, handleSitemap, renderPostBody, toPlainParagraphs } from './blog';
import { BLOG_LIST_META, SITE_DESCRIPTION, SITE_OG_IMAGE, SITE_TITLE, blogPostBody, parseBlogPath } from '../../src/lib/blogRoutes';

const template = fs.readFileSync('index.html', 'utf-8');
const loadTemplate = async () => template;

const firestoreDoc = (id: string, fields: Record<string, string>) => ({
  name: `projects/p/databases/d/documents/blogPosts/${id}`,
  fields: Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, { stringValue: value }])),
});
const mockFetch = (body: unknown, status = 200) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));

afterEach(() => vi.unstubAllGlobals());

describe('블로그 주소', () => {
  it('목록·글·그 밖의 주소를 구분한다', () => {
    expect(parseBlogPath('/blog')).toEqual({ isBlog: true, postId: null });
    expect(parseBlogPath('/blog/naver-1')).toEqual({ isBlog: true, postId: 'naver-1' });
    expect(parseBlogPath('/blog/%3Cx%3E')).toEqual({ isBlog: true, postId: null });
    expect(parseBlogPath('/blogger')).toEqual({ isBlog: false, postId: null });
  });

  it('기본 메타가 index.html 과 같다', () => {
    expect(template).toContain(`<title>${SITE_TITLE}</title>`);
    expect(template).toContain(`<meta name="description" content="${SITE_DESCRIPTION}" />`);
    expect(template).toContain(`<meta property="og:image" content="${SITE_OG_IMAGE}" />`);
  });
});

describe('글 페이지', () => {
  it('글의 메타와 본문을 넣고 특수문자를 이스케이프한다', async () => {
    mockFetch(firestoreDoc('p1', {
      title: '운 "$&" <b>',
      content: '# 제목\n\n<p>첫 문단</p><script>alert(1)</script>\n\n**둘째** 문단',
      date: '2026-12-08',
      category: '사주이야기',
      imageUrl: 'https://img.example/a.jpg',
    }));
    const result = await handleBlogPage('p1', loadTemplate);
    expect(result.status).toBe(200);
    expect(result.body).toContain('<title>운 &quot;$&amp;&quot; &lt;b&gt; | 유아이 사주 블로그</title>');
    expect(result.body).toContain('<link rel="canonical" href="https://sajuanalysis.vercel.app/blog/p1" />');
    expect(result.body).toContain('<meta property="og:image" content="https://img.example/a.jpg" />');
    expect(result.body).toContain('<p>첫 문단</p>');
    expect(result.body).toContain('<p><strong>둘째</strong> 문단</p>');
    expect(result.body).toContain('<img src="https://img.example/a.jpg" alt="운 &quot;$&amp;&quot; &lt;b&gt;"');
    expect(result.body).not.toContain('alert(1)');
    expect(result.body).not.toContain('유아이(UI) 사주상담 서비스 소개');
    expect(result.body).toContain('src="/src/main.tsx"');
    expect(result.body.match(/<title>/g)).toHaveLength(1);
  });

  it('JSON-LD 안에서 script 를 닫을 수 없다', async () => {
    mockFetch(firestoreDoc('p1', { title: '</script><script>x', content: '본문' }));
    const { body } = await handleBlogPage('p1', loadTemplate);
    const json = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(body)![1];
    expect(JSON.parse(json).headline).toBe('</script><script>x');
  });

  it('없는 글은 404, 잘못된 ID 는 조회 없이 404', async () => {
    mockFetch({}, 404);
    expect((await handleBlogPage('nope', loadTemplate)).status).toBe(404);
    const calls = vi.mocked(fetch).mock.calls.length;
    expect((await handleBlogPage('../x', loadTemplate)).status).toBe(404);
    expect(vi.mocked(fetch).mock.calls.length).toBe(calls);
  });

  it('저장소 장애 때는 캐시하지 않는 503 으로 원래 화면을 보낸다', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockFetch({}, 500);
    const result = await handleBlogPage('p1', loadTemplate);
    expect(result.status).toBe(503);
    expect(result.headers['Cache-Control']).toContain('no-store');
    expect(result.body).toBe(template);
  });

  it('목록 페이지에 글 링크를 넣는다', async () => {
    mockFetch([{ document: firestoreDoc('p1', { title: '글 하나' }) }, { readTime: 'x' }]);
    const { body } = await handleBlogPage(undefined, loadTemplate);
    expect(body).toContain('<a href="/blog/p1">글 하나</a>');
    expect(body).toContain(`<link rel="canonical" href="${BLOG_LIST_META.url}" />`);
  });

  it('본문의 소제목·표·사진·링크를 그대로 담는다', () => {
    const html = renderPostBody(
      '# 글 제목\n\n### ### 1. 소제목\n\n* [안내](/blog/p2)\n\n<table><tbody><tr><td>칸<br>둘</td></tr></tbody></table>\n\n<img src="https://img.example/b.png" alt="그림">',
    );
    expect(html).toContain('<h3>1. 소제목</h3>');
    expect(html).toContain('<li><a href="/blog/p2">안내</a></li>');
    expect(html).toContain('<table><tbody><tr><td>칸<br/>둘</td></tr></tbody></table>');
    expect(html).toContain('<img src="https://img.example/b.png" alt="그림" loading="lazy"/>');
    expect(html).not.toContain('글 제목');
  });

  it('본문의 h1 은 h2 로 낮추고 실행될 수 있는 것은 뺀다', () => {
    const html = renderPostBody(
      '<h1>큰 제목</h1><p onclick="alert(1)">글</p><a href="javascript:alert(2)">링크</a><iframe src="https://x.example"></iframe><script>alert(3)</script>',
    );
    expect(html).toContain('<h2>큰 제목</h2>');
    expect(html).not.toMatch(/alert|iframe|onclick/i);
  });

  it('조사가 붙은 굵은 글씨도 별표 없이 굵게 나온다', () => {
    expect(renderPostBody("**'정관격(正官格)'**이라는 **격**")).toBe(
      '<p><strong>&#x27;정관격(正官格)&#x27;</strong>이라는 <strong>격</strong></p>',
    );
    expect(renderPostBody('* **갑(甲):** 나무')).toContain('<li><strong>갑(甲):</strong> 나무</li>');
  });

  it('소제목이 아닌 본문은 건드리지 않는다', () => {
    expect(blogPostBody('본문 ### ### 그대로\n## 정상 소제목')).toBe('본문 ### ### 그대로\n## 정상 소제목');
  });

  it('본문을 문단 텍스트로 바꾼다', () => {
    expect(toPlainParagraphs('## 소제목\n---\n* [링크](https://a.b) &amp; 글\n![그림](x.png)')).toEqual(['소제목', '링크 & 글']);
  });
});

it('사이트맵에 첫 화면·목록·글이 들어간다', async () => {
  mockFetch([
    { document: firestoreDoc('p1', { title: 'a', date: '2026-12-08' }) },
    { document: firestoreDoc('p2', { title: 'b', date: '이상한 값' }) },
  ]);
  const { body } = await handleSitemap();
  expect(body.match(/<loc>/g)).toHaveLength(4);
  expect(body).toContain('<loc>https://sajuanalysis.vercel.app/blog/p1</loc>\n    <lastmod>2026-12-08</lastmod>');
  expect(body).not.toContain('이상한 값');
});

describe('조회수', () => {
  const dbWith = (update: (data: unknown) => Promise<void>) => ({ collection: () => ({ doc: () => ({ update }) }) });
  it('views 만 올린다', async () => {
    const update = vi.fn(async () => {});
    expect((await handleBlogView('p1', dbWith(update), () => '+1')).status).toBe(200);
    expect(update).toHaveBeenCalledWith({ views: '+1' });
  });
  it('잘못된 ID·권한 없음·없는 글을 구분한다', async () => {
    expect((await handleBlogView('a/b', null, () => 1)).status).toBe(400);
    expect((await handleBlogView('p1', null, () => 1)).status).toBe(503);
    const missing = async () => { throw Object.assign(new Error('x'), { code: 5 }); };
    expect((await handleBlogView('p1', dbWith(missing), () => 1)).status).toBe(404);
  });
});
