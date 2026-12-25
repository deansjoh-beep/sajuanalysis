/**
 * 블로그 글별 주소(/blog, /blog/:id)·사이트맵·조회수. api/blog.ts(Vercel)와 server.ts(개발)가 함께 쓴다.
 *
 * 글 페이지는 index.html 에 글의 제목·설명·본문(소제목·표·사진·링크 포함)을 넣어 보내고, 이후 화면은 SPA 가 이어받는다.
 * 읽기는 Firestore 공개 REST 로 한다 — blogPosts 는 단건 조회와 createdAt 정렬 쿼리가 공개다.
 * 조회수만 관리자 권한(service account)이 필요하다: 보안 규칙상 방문자는 글 문서를 고칠 수 없다.
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown, { type Components } from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import { DEFAULT_FIRESTORE_DB } from './firebase-admin-utils.js';
import {
  BLOG_LIST_META,
  BLOG_TITLE,
  BLOG_DESCRIPTION,
  SITE_ORIGIN,
  blogPostBody,
  blogPostMeta,
  blogPostPath,
  isBlogPostId,
  type PageMeta,
} from '../../src/lib/blogRoutes.js';

const FIRESTORE_PROJECT = 'gen-lang-client-0938860351';
const DOCUMENTS_URL = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT}/databases/${DEFAULT_FIRESTORE_DB}/documents`;
const FETCH_TIMEOUT_MS = 6000;

export interface BlogDoc {
  id: string;
  title: string;
  content: string;
  excerpt?: string;
  seoTitle?: string;
  seoDescription?: string;
  ogImageUrl?: string;
  imageUrl?: string;
  category?: string;
  date?: string;
}

export interface HttpResult {
  status: number;
  headers: Record<string, string>;
  body: string;
}

const TEXT_FIELDS = [
  'title', 'content', 'excerpt', 'seoTitle', 'seoDescription', 'ogImageUrl', 'imageUrl', 'category', 'date',
] as const;

const toBlogDoc = (raw: any): BlogDoc => {
  const post: BlogDoc = { id: String(raw.name).split('/').pop() || '', title: '', content: '' };
  for (const key of TEXT_FIELDS) {
    const value = raw.fields?.[key]?.stringValue;
    if (typeof value === 'string') post[key] = value;
  }
  return post;
};

export async function fetchBlogPost(id: string): Promise<BlogDoc | null> {
  const response = await fetch(`${DOCUMENTS_URL}/blogPosts/${encodeURIComponent(id)}`, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Firestore get ${response.status}`);
  return toBlogDoc(await response.json());
}

export async function fetchBlogList(): Promise<BlogDoc[]> {
  const response = await fetch(`${DOCUMENTS_URL}:runQuery`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'blogPosts' }],
        select: { fields: ['title', 'date', 'category', 'excerpt'].map((fieldPath) => ({ fieldPath })) },
        orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }],
      },
    }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Firestore query ${response.status}`);
  const rows: any[] = await response.json();
  return rows.filter((row) => row.document).map((row) => toBlogDoc(row.document));
}

const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const decodeEntities = (value: string) =>
  value
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');

/** 마크다운·HTML 이 섞인 본문을 문단 텍스트로 바꾼다. */
export const toPlainParagraphs = (content: string): string[] =>
  decodeEntities(
    content
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/<br\s*\/?>|<\/(p|div|h[1-6]|li|blockquote|tr)>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .split('\n')
    .map((line) => line.replace(/^\s*(#{1,6}|>|[-*+])\s+/, '').replace(/\*\*|`/g, '').replace(/\s+/g, ' ').trim())
    .filter((line) => line && !/^[-*_]{3,}$/.test(line));

const BODY_COMPONENTS: Components = {
  // 페이지의 h1 은 글 제목 하나만 둔다.
  h1: 'h2',
  img: ({ node: _node, ...props }) => createElement('img', { ...props, loading: 'lazy' }),
};
const DROPPED_ELEMENTS = ['script', 'style', 'iframe', 'object', 'embed', 'form', 'link', 'meta', 'base'];

/** 본문을 화면(BlogDetailView)과 같은 방식으로 HTML 로 바꾼다. */
export const renderPostBody = (content: string): string =>
  renderToStaticMarkup(
    createElement(
      ReactMarkdown,
      { rehypePlugins: [rehypeRaw], disallowedElements: DROPPED_ELEMENTS, components: BODY_COMPONENTS },
      blogPostBody(content),
    ),
  );

/** index.html 의 메타 태그를 바꾸고 #root 안의 소개문을 이 페이지의 내용으로 바꾼다. */
export function renderBlogHtml(template: string, meta: PageMeta, bodyHtml: string, jsonLd?: object): string {
  const setMeta = (html: string, attr: 'name' | 'property', key: string, content: string) =>
    html.replace(
      new RegExp(`<meta ${attr}="${key}" content="[^"]*"\\s*/?>`),
      () => `<meta ${attr}="${key}" content="${escapeHtml(content)}" />`,
    );

  let html = template
    .replace(/<title>[\s\S]*?<\/title>/, () => `<title>${escapeHtml(meta.title)}</title>`)
    .replace(/<link rel="canonical" href="[^"]*"\s*\/?>/, () => `<link rel="canonical" href="${escapeHtml(meta.url)}" />`)
    // 글 사진은 크기가 제각각이라 기본 이미지의 크기 표기를 남기지 않는다.
    .replace(/\s*<meta property="og:image:(width|height)"[^>]*>/g, '');
  html = setMeta(html, 'name', 'description', meta.description);
  html = setMeta(html, 'property', 'og:type', jsonLd ? 'article' : 'website');
  html = setMeta(html, 'property', 'og:url', meta.url);
  html = setMeta(html, 'property', 'og:title', meta.shareTitle);
  html = setMeta(html, 'property', 'og:description', meta.description);
  html = setMeta(html, 'property', 'og:image', meta.image);
  html = setMeta(html, 'name', 'twitter:title', meta.shareTitle);
  html = setMeta(html, 'name', 'twitter:description', meta.description);
  html = setMeta(html, 'name', 'twitter:image', meta.image);
  if (jsonLd) {
    const json = JSON.stringify(jsonLd).replace(/</g, '\\u003c');
    html = html.replace('</head>', () => `<script type="application/ld+json">${json}</script>\n  </head>`);
  }
  return html.replace(
    /<div id="root">[\s\S]*?<\/div>\s*<\/div>/,
    () => `<div id="root"><main style="max-width:720px;margin:0 auto;padding:24px;line-height:1.9">${bodyHtml}</main></div>`,
  );
}

const HTML_HEADERS = { 'Content-Type': 'text/html; charset=utf-8' };
const CACHED = { 'Cache-Control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=600' };
const NOT_CACHED = { 'Cache-Control': 'no-store, max-age=0' };

/** /blog(목록)과 /blog/:id(글). 글을 못 읽어도 화면은 SPA 가 띄우도록 index.html 은 항상 보낸다. */
export async function handleBlogPage(postId: string | undefined, loadTemplate: () => Promise<string>): Promise<HttpResult> {
  const template = await loadTemplate();
  try {
    if (!postId) {
      const posts = await fetchBlogList();
      const items = posts
        .map((post) => `<li><a href="${blogPostPath(post.id)}">${escapeHtml(post.title)}</a></li>`)
        .join('');
      const body = `<h1>${BLOG_TITLE}</h1><p>${BLOG_DESCRIPTION}</p><ul>${items}</ul>`;
      return { status: 200, headers: { ...HTML_HEADERS, ...CACHED }, body: renderBlogHtml(template, BLOG_LIST_META, body) };
    }

    const post = isBlogPostId(postId) ? await fetchBlogPost(postId) : null;
    if (!post) {
      const body = '<h1>글을 찾을 수 없습니다</h1><p><a href="/blog">블로그 목록으로 가기</a></p>';
      return {
        status: 404,
        headers: { ...HTML_HEADERS, ...NOT_CACHED, 'X-Robots-Tag': 'noindex' },
        body: renderBlogHtml(template, BLOG_LIST_META, body),
      };
    }

    const meta = blogPostMeta(post, (content) => toPlainParagraphs(content).join(' '));
    const body = [
      '<article>',
      `<h1>${escapeHtml(post.title)}</h1>`,
      `<p>${escapeHtml([post.category, post.date].filter(Boolean).join(' · '))}</p>`,
      post.imageUrl ? `<img src="${escapeHtml(post.imageUrl)}" alt="${escapeHtml(post.title)}" style="width:100%" />` : '',
      `<div class="markdown-body blog-markdown">${renderPostBody(post.content)}</div>`,
      '</article>',
      '<p><a href="/blog">블로그 목록</a></p>',
    ].join('');
    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      headline: post.title,
      description: meta.description,
      image: meta.image,
      ...(post.date ? { datePublished: post.date } : {}),
      mainEntityOfPage: meta.url,
      author: { '@type': 'Organization', name: '유아이 명리연구회', url: `${SITE_ORIGIN}/` },
    };
    return { status: 200, headers: { ...HTML_HEADERS, ...CACHED }, body: renderBlogHtml(template, meta, body, jsonLd) };
  } catch (error) {
    console.error('[blog] page render failed:', error);
    return { status: 503, headers: { ...HTML_HEADERS, ...NOT_CACHED, 'Retry-After': '120' }, body: template };
  }
}

export async function handleSitemap(): Promise<HttpResult> {
  try {
    const posts = await fetchBlogList();
    const validDate = (date?: string) => (date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null);
    const newest = posts.map((post) => validDate(post.date)).filter(Boolean).sort().pop() || null;
    const entry = (loc: string, lastmod: string | null) =>
      `  <url>\n    <loc>${escapeHtml(loc)}</loc>\n${lastmod ? `    <lastmod>${lastmod}</lastmod>\n` : ''}  </url>`;
    const urls = [
      entry(`${SITE_ORIGIN}/`, null),
      entry(`${SITE_ORIGIN}/blog`, newest),
      ...posts.map((post) => entry(`${SITE_ORIGIN}${blogPostPath(post.id)}`, validDate(post.date))),
    ];
    return {
      status: 200,
      headers: { 'Content-Type': 'application/xml; charset=utf-8', ...CACHED },
      body: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`,
    };
  } catch (error) {
    console.error('[blog] sitemap failed:', error);
    return {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', ...NOT_CACHED, 'Retry-After': '120' },
      body: 'sitemap temporarily unavailable',
    };
  }
}

/** 조회수 +1. db 는 Admin Firestore, increment 는 FieldValue.increment(1). */
export async function handleBlogView(
  postId: unknown,
  db: any | null,
  increment: () => unknown,
): Promise<{ status: number; json: object }> {
  if (!isBlogPostId(postId)) return { status: 400, json: { error: 'INVALID_POST_ID' } };
  if (!db) return { status: 503, json: { error: 'ADMIN_SDK_UNAVAILABLE' } };
  try {
    await db.collection('blogPosts').doc(postId).update({ views: increment() });
    return { status: 200, json: { ok: true } };
  } catch (error: any) {
    // 5 = gRPC NOT_FOUND — update 는 없는 문서를 새로 만들지 않는다.
    if (error?.code === 5) return { status: 404, json: { error: 'POST_NOT_FOUND' } };
    console.error('[blog] view count failed:', error);
    return { status: 500, json: { error: 'VIEW_COUNT_FAILED' } };
  }
}
