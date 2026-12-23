import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getAdminDb } from './_lib/admin.js';
import { handleBlogPage, handleBlogView, handleSitemap, type HttpResult } from './_lib/blog.js';
import { blogViewLimiter, checkVercelRateLimit } from './_lib/rate-limit.js';
import { SITE_ORIGIN } from '../src/lib/blogRoutes.js';

/**
 * 블로그 통합 엔드포인트 (vercel.json rewrite 로 연결).
 *
 * - GET  /blog, /blog/:id  → ?action=page — 글 제목·설명·본문이 들어간 HTML
 * - GET  /sitemap.xml      → ?action=sitemap
 * - POST /api/blog/view    → ?action=view — 조회수 +1
 */
const loadTemplate = async () => {
  // 배포마다 번들 파일 이름이 달라지므로, 이 함수와 같은 배포의 index.html 을 읽는다.
  const origins = [process.env.VERCEL_ENV === 'production' ? SITE_ORIGIN : null, process.env.VERCEL_URL && `https://${process.env.VERCEL_URL}`];
  for (const origin of origins) {
    if (!origin) continue;
    const response = await fetch(`${origin}/index.html`, { signal: AbortSignal.timeout(6000) });
    if (response.ok) return response.text();
  }
  throw new Error('index.html unavailable');
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const action = String(req.query.action || '');

  if (action === 'view') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
    if (!checkVercelRateLimit(req, res, blogViewLimiter)) return;
    const { FieldValue } = await import('firebase-admin/firestore');
    const result = await handleBlogView(req.body?.postId, await getAdminDb(), () => FieldValue.increment(1));
    return res.status(result.status).json(result.json);
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });

  let result: HttpResult;
  if (action === 'sitemap') {
    result = await handleSitemap();
  } else if (action === 'page') {
    try {
      result = await handleBlogPage(String(req.query.id || '') || undefined, loadTemplate);
    } catch (error) {
      // 화면 틀조차 못 읽으면 예전 블로그 주소로 보낸다(정적 파일이라 이 함수와 무관하게 열린다).
      console.error('[api/blog] template failed:', error);
      res.setHeader('Cache-Control', 'no-store');
      return res.redirect(302, '/?tab=blog');
    }
  } else {
    return res.status(404).json({ error: 'NOT_FOUND' });
  }

  for (const [key, value] of Object.entries(result.headers)) res.setHeader(key, value);
  return res.status(result.status).send(result.body);
}
