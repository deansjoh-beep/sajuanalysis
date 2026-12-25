import type { VercelRequest, VercelResponse } from '@vercel/node';
import { checkVercelRateLimit, claudeLimiter } from '../_lib/rate-limit.js';
import { guardClaudeRequest } from '../_lib/claude-guard.js';
import { safeEqual } from '../_lib/safe-compare.js';
import { claudeStreamAggregate } from '../_lib/claude-stream.js';
import { getDb } from '../../db/client.js';
import { canGenerateReport } from '../../db/code.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!checkVercelRateLimit(req, res, claudeLimiter)) return;

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'Anthropic API key not configured' });
  }

  const { model, system, messages, max_tokens = 8192, temperature, thinking, stream } = req.body || {};
  if (!model || !messages) {
    return res.status(400).json({ error: 'model and messages fields required' });
  }

  try {
    const adminToken = (process.env.ADMIN_ACCESS_TOKEN || '').trim();
    const guard = await guardClaudeRequest(req.body, {
      isAdmin: Boolean(adminToken) && safeEqual(String(req.headers['x-admin-token'] || ''), adminToken),
      canGenerate: async (code, orderId) => canGenerateReport(await getDb(), code, orderId),
    });
    if (guard.ok === false) return res.status(guard.status).json({ error: { message: guard.message, code: guard.status } });

    // temperature는 명시된 경우에만 전달 — Sonnet 5·Opus 4.7+ 계열은 비기본 값을 400으로 거부.
    const claudeBody = {
      model,
      system,
      messages,
      max_tokens,
      ...(typeof temperature === 'number' ? { temperature } : {}),
      ...(thinking && typeof thinking === 'object' ? { thinking } : {}),
    };

    // 장문 생성(stream: true)은 SSE 수신 → 서버측 조립으로 헤더 타임아웃 회피.
    if (stream === true) {
      const { status, data } = await claudeStreamAggregate(apiKey, claudeBody as any);
      return res.status(status).json(data);
    }

    const claudeRes = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify(claudeBody),
    });

    const data = await claudeRes.json();
    return res.status(claudeRes.status).json(data);
  } catch (err: any) {
    return res.status(502).json({ error: { message: `Proxy fetch failed: ${err?.message || 'unknown'}`, code: 502 } });
  }
}
