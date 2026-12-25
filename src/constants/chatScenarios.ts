/**
 * 챗봇 시나리오 정의.
 *
 * 각 주제는 "어떤 엔진 카드를 먼저 보여줄지(cardKind) + LLM에 줄 해석 초점(promptFocus)
 * + 다음 후속 선택지(followups/related)"를 한 세트로 묶는다. 주제 추가 = 이 배열에
 * 항목 하나 추가로 끝나도록 설계한다.
 *
 * 카드 없는 자유 질문은 별도 시나리오가 아니라 하단 입력창이 담당한다(10번째 경로).
 */
export type ScenarioCardKind =
  | 'yearly'
  | 'nextYear'
  | 'monthly'
  | 'daily'
  | 'wealth'
  | 'career'
  | 'love'
  | 'health'
  | 'relations'
  | 'daeun';

export interface ChatScenario {
  /** 안정적 식별자(메시지 payload·분석 이벤트 키). */
  id: string;
  /** 버튼에 표시되는 라벨. */
  label: string;
  /** 봇이 해석 전에 먼저 렌더할 결정론적 카드 종류. */
  cardKind: ScenarioCardKind;
  /** LLM에 보낼 사용자 질문(사용자 말풍선으로도 표시). */
  seedQuestion: string;
  /** 시나리오별 해석 초점 — 시스템 지침에 주입된다. */
  promptFocus: string;
  /** 답변 뒤 제시할 후속 자유질문 선택지. */
  followups: string[];
  /** 답변 뒤 함께 제시할 연관 주제(시나리오 id, 2개 내외). */
  related: string[];
}

export const CHAT_SCENARIOS: ChatScenario[] = [
  {
    id: 'yearly',
    label: '올해 운세',
    cardKind: 'yearly',
    seedQuestion: '올해 전체적인 운의 흐름이 어떤가요?',
    promptFocus:
      '올해의 흐름에서 가장 큰 변화 한두 가지와, 남은 달 가운데 움직이기 좋은 때·조심할 때를 월운으로 짚는다. 연말이면 올해를 정리하고 내년으로 이어지는 점을 말한다.',
    followups: ['올해 재물운은 어떤가요?', '올해 조심해야 할 부분이 있을까요?'],
    related: ['monthly', 'wealth'],
  },
  {
    id: 'nextYear',
    label: '내년 운세',
    cardKind: 'nextYear',
    seedQuestion: '내년 운의 흐름은 어떤가요?',
    promptFocus:
      '내년이 올해와 무엇이 달라지는지 먼저 말하고, 일·돈·사람 가운데 변화가 가장 큰 쪽을 짚는다. 내년 월운에서 움직이기 좋은 때와 조심할 때를 고르고, 지금부터 준비할 것을 말한다.',
    followups: ['내년에 이직이나 새 일을 시작해도 될까요?', '내년에 돈 관리는 어떻게 하면 좋을까요?'],
    related: ['yearly', 'daeun'],
  },
  {
    id: 'monthly',
    label: '이달 운세',
    cardKind: 'monthly',
    seedQuestion: '이번 달 운의 흐름은 어떤가요?',
    promptFocus:
      '이번 달에 힘을 쓸 일과 미룰 일을 하나씩 짚는다. 날짜별로 예측하지 않는다.',
    followups: ['이번 달 어떤 일에 집중하면 좋을까요?', '이번 달 인간관계는 어떤가요?'],
    related: ['yearly', 'daily'],
  },
  {
    id: 'daily',
    label: '오늘 운세',
    cardKind: 'daily',
    seedQuestion: '오늘의 운은 어떤가요?',
    promptFocus:
      '오늘 하면 좋은 일과 조심할 일을 한 가지씩 가볍게 말한다. 단정하지 않는다.',
    followups: ['오늘 무엇을 하면 좋을까요?', '오늘 조심할 점이 있나요?'],
    related: ['monthly', 'yearly'],
  },
  {
    id: 'wealth',
    label: '재물·사업',
    cardKind: 'wealth',
    seedQuestion: '제 사주에서 재물운은 어떤가요?',
    promptFocus:
      '돈이 들어오는 방식(월급·사업·기술·부업)과 새는 이유를 이 사주에 맞춰 말하고, 앞으로 2~3년 가운데 벌이를 키울 때와 지킬 때를 세운으로 짚는다.',
    followups: ['저는 사업이 맞나요, 직장이 맞나요?', '돈이 모이는 시기는 언제인가요?'],
    related: ['career', 'yearly'],
  },
  {
    id: 'career',
    label: '직업·이직',
    cardKind: 'career',
    seedQuestion: '제게 맞는 직업이나 진로는 어떤가요?',
    promptFocus:
      '맞는 일의 방식(조직·전문직·독립)과 구체적인 직업 예를 들고, 이직·승진·독립을 생각하기 좋은 때를 세운과 월운으로 짚는다.',
    followups: ['조직 생활이 맞을까요, 프리랜서가 맞을까요?', '이직을 고민 중인데 어떤가요?'],
    related: ['wealth', 'relations'],
  },
  {
    id: 'love',
    label: '연애·결혼',
    cardKind: 'love',
    seedQuestion: '제 연애운과 결혼운은 어떤가요?',
    promptFocus:
      '연애와 결혼에서 되풀이되기 쉬운 모습과 맞는 상대의 특징을 말하고, 인연이 움직이기 쉬운 때를 세운으로 짚는다. 결혼 날짜를 단정하지 않는다.',
    followups: ['어떤 사람과 잘 맞을까요?', '결혼 시기는 대략 언제쯤일까요?'],
    related: ['relations', 'yearly'],
  },
  {
    id: 'health',
    label: '건강',
    cardKind: 'health',
    seedQuestion: '제 사주로 본 건강은 어떤가요?',
    promptFocus:
      '지치기 쉬운 부분과 생활 습관을 말하고, 무리하지 말아야 할 때를 짚는다. 병을 진단하거나 치료법을 말하지 않는다.',
    followups: ['어떤 생활 습관이 도움이 될까요?', '계절이나 시기별로 조심할 점이 있나요?'],
    related: ['yearly', 'daeun'],
  },
  {
    id: 'relations',
    label: '대인관계',
    cardKind: 'relations',
    seedQuestion: '제 대인관계 성향은 어떤가요?',
    promptFocus:
      '사람을 대하는 습관, 부딪히기 쉬운 상황, 도움이 되는 사람의 특징을 말하고 이번 달에 해 볼 행동 한 가지를 준다.',
    followups: ['직장에서 사람 관계는 어떤가요?', '저와 잘 맞는 유형은 어떤 사람인가요?'],
    related: ['career', 'love'],
  },
  {
    id: 'daeun',
    label: '대운 흐름',
    cardKind: 'daeun',
    seedQuestion: '제 대운의 큰 흐름을 짚어주세요.',
    promptFocus:
      '지금의 10년이 어떤 때인지 먼저 말하고, 바로 앞 10년과 다음 10년에 무엇이 달라지는지, 지금 준비할 것을 말한다.',
    followups: ['지금 대운은 저에게 어떤 시기인가요?', '제 인생의 전성기는 언제인가요?'],
    related: ['yearly', 'health'],
  },
];

export const getScenarioById = (id: string): ChatScenario | undefined =>
  CHAT_SCENARIOS.find((s) => s.id === id);
