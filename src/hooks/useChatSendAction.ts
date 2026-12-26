import { useRef } from 'react';
import { getTodayDayPillarKST, getCurrentMonthPillarKST, getSeoulTodayParts, getYearPillarsForRange } from '../lib/seoulDateGanji';
import { buildYearlyCard, buildPeriodCard, buildWealthCard, buildDaeunCard, buildCareerCard, buildLoveCard, buildHealthCard, buildRelationsCard, summarizeCard } from '../lib/chatDataSelectors';
import type { SajuCardPayload } from '../lib/chatDataSelectors';
import { CHAT_SCENARIOS } from '../constants/chatScenarios';
import type { ChatScenario } from '../constants/chatScenarios';
import { ChatMessage, ChatOption, GatePayload, isTextMessage } from './useChatTabState';
import { canAsk, requestConsultReply } from '../lib/chatCodeClient';
import type { ChatCodeInfo } from '../lib/chatCodeClient';
import { profileAge } from '../lib/consult/profile';
import { NO_ACCESS } from '../lib/consult/plan';
import type { ConsultSession } from '../lib/consult/session';

interface UseChatSendActionParams {
  input: string;
  loading: boolean;
  sajuResult: any[];
  daeunResult: any[];
  yongshinResult: any | null;
  gyeokResult: any | null;
  /** 상담 중인 고객 — 없으면 상담을 시작하지 않은 상태 */
  consult: ConsultSession | null;
  messages: ChatMessage[];
  basicSelectedCategory: string;
  setInput: React.Dispatch<React.SetStateAction<string>>;
  setRefreshKey: React.Dispatch<React.SetStateAction<number>>;
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  setLoading: React.Dispatch<React.SetStateAction<boolean>>;
  setBasicAskedByCategory: React.Dispatch<React.SetStateAction<Record<string, string[]>>>;
  activeChatRequestIdRef: React.MutableRefObject<number>;
  consultationModeRef: React.MutableRefObject<'basic' | 'advanced'>;
  preservedChatContextRef: React.MutableRefObject<ChatMessage[]>;
  activeCode: ChatCodeInfo | null;
  setActiveCode: React.Dispatch<React.SetStateAction<ChatCodeInfo | null>>;
}

/** 핵심 확인에 바로 답하는 버튼. 다르면 고객이 직접 적는다. */
const CONFIRM_YES: ChatOption = { label: '네, 맞아요', query: '네, 맞아요.' };

const GATE_BY_ERROR: Record<string, GatePayload['variant'] | undefined> = {
  PREMIUM_REQUIRED: 'premium_required',
  PASS_ENDED: 'pass_ended',
  QUESTIONS_EXHAUSTED: 'questions_exhausted',
};

/**
 * 상담 전송 — 화면은 질문과 앞 대화만 보낸다.
 * 이용 자격, 질문 횟수, 지침, 모델 호출은 서버(db/consultReply.ts)가 맡는다.
 */
export const useChatSendAction = ({
  input,
  loading,
  sajuResult,
  daeunResult,
  yongshinResult,
  gyeokResult,
  consult,
  messages,
  basicSelectedCategory,
  setInput,
  setRefreshKey,
  setMessages,
  setLoading,
  setBasicAskedByCategory,
  activeChatRequestIdRef,
  consultationModeRef,
  preservedChatContextRef,
  activeCode,
  setActiveCode,
}: UseChatSendActionParams) => {
  /** 답을 주지 않고 상황·핵심을 물은 답변이 이어진 횟수 */
  const clarifyStreakRef = useRef(0);
  /** 이 상담에서 계산한 다른 사람(배우자 등)과 상담 노트. 서버에 저장하지 않으며, 상담 대상이 바뀌거나 상담을 닫으면 쓰지 않는다. */
  const memoRef = useRef<{ consult: ConsultSession | null; people: unknown[]; note: string | null }>({ consult: null, people: [], note: null });
  const access = activeCode?.access ?? NO_ACCESS;

  const makeGate = (variant: GatePayload['variant']): ChatMessage => ({
    role: 'model',
    kind: 'gate',
    gate: { variant, discountPercent: activeCode?.newYearDiscountPercent ?? null },
  });

  /** 서버에 답변을 받아 화면에 붙인다. 답을 받았으면 true. */
  const ask = async (payload: { question: string } | { topicId: string; cardSummary: string }): Promise<boolean> => {
    if (!consult || !activeCode) return false;
    const requestId = ++activeChatRequestIdRef.current;
    if (memoRef.current.consult !== consult) {
      memoRef.current = { consult, people: [], note: null };
      clarifyStreakRef.current = 0;
    }
    const memo = memoRef.current;
    setLoading(true);
    const res = await requestConsultReply({
      ...payload,
      code: activeCode.code,
      name: consult.name,
      mode: consultationModeRef.current,
      clarifyStreak: clarifyStreakRef.current,
      people: memo.people,
      note: memo.note,
      history: [...preservedChatContextRef.current, ...messages].filter(isTextMessage).map((m) => ({ role: m.role, text: m.text })),
    });
    // 상담을 닫았거나 다른 사람으로 바뀌었으면 버린다
    if (requestId !== activeChatRequestIdRef.current) return false;
    setLoading(false);

    if (res.ok === false) {
      const gate = GATE_BY_ERROR[res.error];
      setMessages((prev) => [...prev, gate ? makeGate(gate) : { role: 'model', text: res.message }]);
      return false;
    }
    const asking = res.stage === 'ask' || res.stage === 'confirm';
    if (!('topicId' in payload)) clarifyStreakRef.current = asking && !res.charged ? clarifyStreakRef.current + 1 : 0;
    memoRef.current = { consult, people: res.people, note: res.note ?? memo.note };
    setActiveCode((prev) => prev && { ...prev, access: res.access });
    setMessages((prev) => [
      ...prev,
      { role: 'model', text: res.text, stage: res.stage },
      ...(res.stage === 'confirm' ? [{ role: 'model' as const, kind: 'options' as const, options: [CONFIRM_YES] }] : []),
    ]);
    return true;
  };

  const handleSend = async (overrideInput?: string) => {
    const question = (overrideInput || input).trim();
    if (!question || loading || !consult) return;

    setInput('');
    setMessages((prev) => [...prev, { role: 'user', text: question }]);
    if (!canAsk(access)) {
      setMessages((prev) => [...prev, makeGate(access.kind === 'questions' ? 'questions_exhausted' : 'premium_required')]);
      return;
    }
    setRefreshKey((prev) => prev + 1);

    if ((await ask({ question })) && consultationModeRef.current === 'basic') {
      setBasicAskedByCategory((prev) => ({
        ...prev,
        [basicSelectedCategory]: [...(prev[basicSelectedCategory] || []), question],
      }));
    }
  };

  /** 주제별 카드 — AI를 거치지 않고 계산값을 그대로 보여 준다. */
  const buildScenarioCard = (scenario: ChatScenario, session: ConsultSession): SajuCardPayload => {
    const { year } = getSeoulTodayParts();
    const [thisYear, nextYear] = getYearPillarsForRange(year, year + 1);
    const dayMaster = session.profile.dayMaster.hanja;
    switch (scenario.cardKind) {
      case 'yearly':
        return buildYearlyCard(dayMaster, thisYear);
      case 'nextYear':
        return buildYearlyCard(dayMaster, nextYear);
      case 'monthly': {
        const m = getCurrentMonthPillarKST();
        return buildPeriodCard(dayMaster, m.monthPillarHanja, m.monthPillarHangul, `이달(${m.year}-${String(m.month).padStart(2, '0')}) 월운`);
      }
      case 'daily': {
        const d = getTodayDayPillarKST();
        return buildPeriodCard(dayMaster, d.dayPillarHanja, d.dayPillarHangul, `오늘(${d.dateText}) 일진`);
      }
      case 'wealth':
        return buildWealthCard(sajuResult, yongshinResult);
      case 'career':
        return buildCareerCard(sajuResult, gyeokResult);
      case 'love':
        return buildLoveCard(sajuResult, dayMaster);
      case 'health':
        return buildHealthCard(sajuResult, yongshinResult);
      case 'relations':
        return buildRelationsCard(sajuResult);
      case 'daeun':
        return buildDaeunCard(daeunResult, dayMaster, profileAge(session.profile, year));
    }
  };

  /** 주제 버튼: 고객 말풍선 → 카드 → 풀이 → 이어서 물을 것. 횟수를 쓰지 않는다. */
  const handleScenarioSelect = async (scenarioId: string) => {
    const scenario = CHAT_SCENARIOS.find((s) => s.id === scenarioId);
    if (loading || !scenario || !consult) return;
    if (access.kind === 'none') {
      setMessages((prev) => [...prev, makeGate('premium_required')]);
      return;
    }

    const card = buildScenarioCard(scenario, consult);
    setMessages((prev) => [
      ...prev,
      { role: 'user', text: scenario.seedQuestion },
      { role: 'model', kind: 'card', card },
    ]);
    if (!(await ask({ topicId: scenario.id, cardSummary: summarizeCard(card) }))) return;

    const hasQuestions = canAsk(access);
    const options: ChatOption[] = [
      ...(hasQuestions ? scenario.followups.map((q) => ({ label: q, query: q })) : []),
      ...scenario.related
        .map((id) => CHAT_SCENARIOS.find((s) => s.id === id))
        .filter((s): s is ChatScenario => Boolean(s))
        .map((s) => ({ label: `${s.label} 보기`, scenarioId: s.id })),
    ];
    setMessages((prev) => [
      ...prev,
      { role: 'model', kind: 'options', title: hasQuestions ? '이어서 물어볼까요?' : '다른 주제도 볼 수 있습니다.', options },
    ]);
  };

  return { handleSend, handleScenarioSelect };
};
