/**
 * 상담 답변 — 이용 자격 확인, 질문 횟수 차감, Claude 호출을 서버에서 한다. server.ts와 api/code.ts가 공유.
 *
 * - 이용권(첫 답변부터 7일, 횟수 제한 없음)이나 리포트에 포함된 질문이 있는 코드만 상담할 수 있다(src/lib/consult/plan.ts).
 * - 포함된 질문은 먼저 1회를 잡아 두고, 답을 주지 않았으면 돌려준다(동시에 여러 번 보내도 넘치지 않게).
 * - 대화 내용은 저장하지도 로그에 남기지도 않는다.
 */
import Anthropic from '@anthropic-ai/sdk';
import type { Db } from './client.js';
import { consumeFollowup, releaseFollowup, startConsultPass } from './code.js';
import { CONSULT_CLOSED, loadConsult, type ConsultResponse } from './consult.js';
import { getScenarioById } from '../src/constants/chatScenarios.js';
import { PERSON_TOOL, calculateSajuForPerson } from '../src/lib/consult/personTool.js';
import { activePass, CONSULT_OPEN, FREE_CLARIFY_LIMIT, isActiveOrder } from '../src/lib/consult/plan.js';
import { buildConsultPrompt } from '../src/lib/consult/prompt.js';
import { parseConsultReply, type ConsultReply } from '../src/lib/consult/reply.js';
import { buildGanjiCorrection, buildYearGanjiMap, findYearGanjiMismatches } from '../src/lib/ganjiValidation.js';
import { getSeoulTodayParts, getYearPillarsForRange } from '../src/lib/seoulDateGanji.js';

/** 상담 모델 — 새 Claude 모델이 나오면 여기만 바꾼다. */
export const CONSULT_MODEL = 'claude-opus-5-6';
const EFFORT = 'medium' as const;
/** 생각하는 분량도 이 안에 들어간다 */
const MAX_TOKENS = 8000;
const MAX_TOOL_ROUNDS = 3;
/** 이 시간이 지났으면 간지 정정 재작성을 하지 않는다(함수 제한 시간 안에 끝내기 위해) */
const REWRITE_DEADLINE_MS = 45_000;

const QUESTION_LIMIT = 2000;
const HISTORY_TURNS = 40;
const HISTORY_CHARS = 30_000;
const PEOPLE_LIMIT = 5;
const NOTE_CHARS = 3000;

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}
export interface GenerateInput {
  stable: string;
  turn: string;
  messages: ChatTurn[];
}
/** people은 답하면서 계산한 다른 사람의 도구 입력 */
export interface Generated {
  text: string;
  people?: unknown[];
}
/** 안전 기준에 걸려 답하지 못하면 null */
export type Generate = (input: GenerateInput) => Promise<Generated | null>;

/** 화면이 보낸 앞 대화를 정리한다 — 최근 것부터 한도까지, 고객 말로 시작하고 역할이 번갈아 오게. */
export function sanitizeHistory(raw: unknown): ChatTurn[] {
  if (!Array.isArray(raw)) return [];
  const kept: ChatTurn[] = [];
  let chars = 0;
  for (const t of raw.slice(-HISTORY_TURNS).reverse()) {
    const content = typeof t?.text === 'string' ? t.text.trim() : '';
    if (!content) continue;
    chars += content.length;
    if (chars > HISTORY_CHARS) break;
    kept.unshift({ role: t.role === 'user' ? 'user' : 'assistant', content });
  }
  while (kept[0]?.role === 'assistant') kept.shift();
  return kept.reduce<ChatTurn[]>((out, t) => {
    const last = out[out.length - 1];
    if (last?.role === t.role) last.content += `\n\n${t.content}`;
    else out.push({ ...t });
    return out;
  }, []);
}

const addUserTurn = (history: ChatTurn[], question: string): ChatTurn[] => {
  const last = history[history.length - 1];
  return last?.role === 'user'
    ? [...history.slice(0, -1), { role: 'user', content: `${last.content}\n\n${question}` }]
    : [...history, { role: 'user', content: question }];
};

export const generateWithClaude: Generate = async ({ stable, turn, messages }) => {
  const client = new Anthropic({ apiKey: (process.env.ANTHROPIC_API_KEY || '').trim(), timeout: 90_000, maxRetries: 1 });
  const thread: Anthropic.Beta.BetaMessageParam[] = [...messages];
  const people: unknown[] = [];

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const res = await client.beta.messages.create({
      model: CONSULT_MODEL,
      max_tokens: MAX_TOKENS,
      output_config: { effort: EFFORT },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: [
        { type: 'text', text: stable, cache_control: { type: 'ephemeral' } },
        ...(turn ? [{ type: 'text' as const, text: turn }] : []),
      ],
      tools: [PERSON_TOOL],
      messages: thread,
    });
    const u = res.usage;
    console.log(
      `[consult] model=${res.model} stop=${res.stop_reason} in=${u.input_tokens} cacheRead=${u.cache_read_input_tokens ?? 0} cacheWrite=${u.cache_creation_input_tokens ?? 0} out=${u.output_tokens}`,
    );
    if (res.stop_reason === 'refusal') return null;
    if (res.stop_reason !== 'tool_use') {
      const text = res.content.map((b) => (b.type === 'text' ? b.text : '')).join('').trim();
      if (!text) throw new Error(`empty consult reply (${res.stop_reason})`);
      return { text, people };
    }
    // 생각 블록까지 받은 그대로 돌려보내야 한다
    thread.push({ role: 'assistant', content: res.content as Anthropic.Beta.BetaContentBlockParam[] });
    thread.push({
      role: 'user',
      content: res.content.flatMap((b) => {
        if (b.type !== 'tool_use') return [];
        const out = calculateSajuForPerson(b.input);
        if (out.ok) people.push(b.input);
        return [{ type: 'tool_result' as const, tool_use_id: b.id, content: out.text, is_error: !out.ok }];
      }),
    });
  }
  throw new Error('too many tool rounds');
};

const REFUSED_TEXT = '이 질문에는 상담으로 답해 드리기 어렵습니다. 다른 고민이나 상황을 적어 주세요.';
const REFUSED: ConsultReply = { text: REFUSED_TEXT, stage: 'answer', note: null };

/**
 * POST /api/code/consult-reply
 * body: { code, question } 또는 { code, topicId, cardSummary } + { name, mode, history, clarifyStreak, people, note }
 */
export async function handleConsultReply(
  body: Record<string, unknown>,
  db: Db,
  generate: Generate = generateWithClaude,
  now: Date = new Date(),
): Promise<ConsultResponse> {
  if (!CONSULT_OPEN) return CONSULT_CLOSED;
  const topic = body.topicId ? getScenarioById(String(body.topicId)) : undefined;
  const question = topic ? topic.seedQuestion : String(body.question || '').trim();
  if (!question || (body.topicId && !topic)) {
    return { status: 400, body: { error: 'QUESTION_REQUIRED', message: '질문을 입력해 주세요.' } };
  }
  if (question.length > QUESTION_LIMIT) {
    return { status: 400, body: { error: 'QUESTION_TOO_LONG', message: `질문은 ${QUESTION_LIMIT.toLocaleString('ko-KR')}자까지 보낼 수 있습니다.` } };
  }

  const loaded = await loadConsult(db, body.code, now);
  if (loaded.ok === false) return loaded.response;
  const { code, profile, report } = loaded;
  if (loaded.access.kind === 'none') {
    const { ended } = loaded.access;
    return {
      status: 402,
      body: ended
        ? { error: 'PASS_ENDED', message: '상담 이용 기간이 끝났습니다.' }
        : { error: 'PREMIUM_REQUIRED', message: '이 코드로는 상담을 이용할 수 없습니다.' },
    };
  }
  const pass = activePass(loaded.orders, now);

  // 이용권이 있거나 주제 버튼이면 횟수를 쓰지 않는다. 아니면 포함된 질문에서 1회를 잡아 둔다.
  let heldOrderId: string | null = null;
  if (!topic && !pass) {
    for (const o of loaded.orders.filter(isActiveOrder)) {
      if (o.followupRemaining > 0 && (await consumeFollowup(db, code, o.orderId)).ok) {
        heldOrderId = o.orderId;
        break;
      }
    }
    if (!heldOrderId) {
      return { status: 402, body: { error: 'QUESTIONS_EXHAUSTED', message: '리포트에 포함된 질문을 모두 사용했습니다.' } };
    }
  }
  const currentAccess = async () => {
    const after = await loadConsult(db, code, now);
    return after.ok ? after.access : loaded.access;
  };
  const release = async () => {
    if (heldOrderId) await releaseFollowup(db, heldOrderId);
    heldOrderId = null;
  };

  // 다른 사람의 생년월일은 저장하지 않으므로 화면이 기억했다가 다음 질문에 함께 보낸다
  const people = (Array.isArray(body.people) ? body.people : []).slice(-PEOPLE_LIMIT);

  try {
    const startedAt = Date.now();
    const prompt = buildConsultPrompt({
      name: String(body.name || '').trim().slice(0, 20),
      mode: body.mode === 'advanced' ? 'advanced' : 'basic',
      profile,
      reportContent: report?.content,
      question,
      topic,
      people: people.map(calculateSajuForPerson).filter((r) => r.ok).map((r) => r.text),
      cardSummary: String(body.cardSummary || '').slice(0, 1500),
    });
    // 노트는 화면이 들고 있다가 돌려주는 값이라 지침이 아니라 고객 말과 같은 자리에 둔다
    const note = topic ? '' : String(body.note || '').trim().slice(0, NOTE_CHARS);
    const messages = addUserTurn(sanitizeHistory(body.history), note ? `[지금까지의 상담 노트]\n${note}\n\n[고객의 말]\n${question}` : question);

    let made = await generate({ ...prompt, messages });
    if (made !== null) {
      // 답변에 적은 연도 간지가 만세력 값과 다르면 한 번만 다시 쓴다
      const { year } = getSeoulTodayParts();
      const ganji = buildYearGanjiMap(getYearPillarsForRange(year - 1, year + 5));
      const wrong = findYearGanjiMismatches(made.text, ganji);
      if (wrong.length > 0 && Date.now() - startedAt < REWRITE_DEADLINE_MS) {
        const fixed = await generate({ ...prompt, turn: prompt.turn + buildGanjiCorrection(wrong), messages }).catch(() => null);
        if (fixed && findYearGanjiMismatches(fixed.text, ganji).length <= wrong.length) made = fixed;
      }
    }

    const reply = made === null ? REFUSED : parseConsultReply(made.text);
    const clarifyStreak = Number(body.clarifyStreak) || 0;
    const asking = reply.stage === 'ask' || reply.stage === 'confirm';
    if (made === null || reply.stage === 'service' || (asking && clarifyStreak < FREE_CLARIFY_LIMIT)) await release();
    if (pass && made !== null && reply.stage !== 'service') await startConsultPass(db, pass.orderId, now);

    const charged = heldOrderId;
    return {
      status: 200,
      body: {
        ok: true,
        text: reply.text,
        stage: reply.stage,
        note: reply.note,
        people: [...new Map([...people, ...(made?.people ?? [])].map((p) => [JSON.stringify(p), p])).values()].slice(-PEOPLE_LIMIT),
        charged: charged !== null,
        access: await currentAccess(),
      },
    };
  } catch (error) {
    await release();
    console.error('[consult] generation failed:', error instanceof Error ? error.message : error);
    return {
      status: 502,
      body: { error: 'AI_UNAVAILABLE', message: '지금 답변을 만들지 못했습니다. 잠시 후 다시 보내 주세요.' },
    };
  }
}
