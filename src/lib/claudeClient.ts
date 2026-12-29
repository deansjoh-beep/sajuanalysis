export const getClaudeApiKey = (): string | null => {
  // 프록시(/api/claude/generate)를 사용하므로 키 자체는 불필요하지만
  // 프록시 가용 여부 확인용으로 true를 반환해 폴백 흐름을 유지
  return 'proxy';
};

export const DEFAULT_CLAUDE_MODELS = [
  'claude-sonnet-4-6',
  'claude-haiku-4-5-20251001',
] as const;

export interface ClaudeGenerateParams {
  model: string;
  systemInstruction: string;
  userMessage: string;
  maxTokens?: number;
  /**
   * ⚠️ Sonnet 5·Opus 4.7+ 계열은 비기본 temperature를 400으로 거부한다.
   * 해당 모델 호출 시 생략할 것(생략하면 요청 본문에 포함하지 않음).
   */
  temperature?: number;
  /** thinking 설정(예: { type: 'disabled' }). 생략 시 모델 기본값(Sonnet 5는 adaptive). */
  thinking?: { type: string };
  /**
   * true면 프록시가 Anthropic SSE를 수신해 서버측 조립 후 완성본을 반환한다.
   * 1만+ 토큰 장문 생성 시 필수 — 비스트리밍은 응답 헤더가 수 분 뒤에 도착해
   * 서버측(undici) 헤더 타임아웃(300s)에 걸린다.
   */
  stream?: boolean;
  signal?: AbortSignal;
  /** 유료 리포트 모델에 필요한 주문 — 서버가 아직 만들 수 있는 주문인지 확인한다. */
  order?: ClaudeOrder;
}

export interface ClaudeOrder {
  code: string;
  orderId: string;
}

/** 관리자 화면(매출·검수)에서 넣은 토큰 — 주문 없이 만드는 관리자 리포트용 */
export const storedAdminToken = (): string => {
  try {
    return sessionStorage.getItem('adminApiToken') || '';
  } catch {
    return '';
  }
};

export interface ClaudeUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
}

/**
 * Anthropic Messages API 호출.
 * 반환 형태는 Gemini generateContent의 { text } 서브셋과 동일하게 맞춤.
 * usage는 원가 집계용(generation_cost_krw) — 프록시가 usage를 안 주면 undefined.
 */
export const claudeGenerateContent = async ({
  model,
  systemInstruction,
  userMessage,
  maxTokens = 8192,
  temperature,
  thinking,
  stream,
  signal,
  order,
}: ClaudeGenerateParams): Promise<{ text: string; usage?: ClaudeUsage }> => {
  const adminToken = order ? '' : storedAdminToken();
  const response = await fetch('/api/claude/generate', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(adminToken ? { 'x-admin-token': adminToken } : {}) },
    signal,
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      ...(typeof temperature === 'number' ? { temperature } : {}),
      ...(thinking ? { thinking } : {}),
      ...(stream === true ? { stream: true } : {}),
      system: systemInstruction,
      messages: [{ role: 'user', content: userMessage }],
      ...(order ? { order } : {}),
    }),
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    const err = Object.assign(
      new Error(errorBody?.error?.message || `Claude API error ${response.status}`),
      {
        error: errorBody?.error,
        code: response.status,
        status: String(errorBody?.error?.type || '').toUpperCase(),
      },
    );
    throw err;
  }

  const data = await response.json();
  // Sonnet 5 등 adaptive thinking 모델은 text 앞에 thinking 블록이 올 수 있다 —
  // 첫 블록 고정 접근 대신 text 타입 블록을 찾는다.
  const textBlock = Array.isArray(data.content)
    ? data.content.find((b: any) => b?.type === 'text')
    : null;
  const usage = data?.usage
    ? {
        // 단가표 키와 일치하도록 요청 모델명을 사용한다 (응답 model은 버전 접미사가 붙을 수 있음).
        model,
        inputTokens: Number(data.usage.input_tokens ?? 0),
        outputTokens: Number(data.usage.output_tokens ?? 0),
      }
    : undefined;
  return { text: textBlock ? String(textBlock.text) : '', usage };
};
