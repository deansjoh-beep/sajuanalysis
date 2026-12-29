/**
 * 작가 모델 — Anthropic Messages API (공식 SDK). 키는 ANTHROPIC_API_KEY(배치 노트북 .env), 로그에 남기지 않는다.
 * 모델은 DIARY_WRITER_MODEL 로 바꿀 수 있다(기본 claude-opus-5-5).
 * - JSON 모양은 structured outputs(output_config.format)로 고정
 * - 안전 분류기가 거절하면 서버가 다른 모델로 다시 돌린다(server-side fallback, "default")
 * - 시스템 프롬프트는 14번 호출 내내 같아서 캐시한다
 */
import Anthropic from '@anthropic-ai/sdk';
import { assertTestBudget, recordUsage } from '../../ai/usage.ts';
import type { Llm } from './index.ts';

export const DEFAULT_WRITER_MODEL = 'claude-opus-5-5';

export function anthropicWriter(opts: { model?: string; effort?: 'low' | 'medium' | 'high' } = {}): Llm {
  const client = new Anthropic();
  const model = opts.model ?? process.env.DIARY_WRITER_MODEL ?? DEFAULT_WRITER_MODEL;
  return async ({ system, user, schema }) => {
    assertTestBudget();
    const res = await client.beta.messages.create({
      model,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: user }],
      output_config: { effort: opts.effort ?? 'medium', format: { type: 'json_schema', schema } },
    });
    const usage = {
      model: res.model,
      inputTokens: res.usage.input_tokens + (res.usage.cache_creation_input_tokens ?? 0) + (res.usage.cache_read_input_tokens ?? 0),
      outputTokens: res.usage.output_tokens,
      cacheReadTokens: res.usage.cache_read_input_tokens ?? 0,
      cacheWriteTokens: res.usage.cache_creation_input_tokens ?? 0,
    };
    recordUsage('다이어리·캘린더', usage);
    if (res.stop_reason === 'refusal') throw new Error(`작가 모델이 글쓰기를 거절했어요(${res.stop_details?.category ?? '분류 없음'})`);
    if (res.stop_reason === 'max_tokens') throw new Error('작가 응답이 길이 한도에서 잘렸어요');
    const text = res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
    return {
      json: JSON.parse(text),
      usage,
    };
  };
}
