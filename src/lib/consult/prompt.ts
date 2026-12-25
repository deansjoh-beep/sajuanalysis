/**
 * 상담 프롬프트 조립 — 서버 전용(db/consultReply.ts). 지침과 자료는 화면에서 받지 않는다.
 * stable은 한 상담 안에서 바뀌지 않아 프롬프트 캐시가 걸리고, 이번 질문에만 필요한 자료는 turn에 둔다.
 */
import { ADVANCED_CONSULTING_GUIDELINE } from '../../constants/guidelines/consulting-advanced.js';
import { BASIC_CONSULTING_GUIDELINE } from '../../constants/guidelines/consulting-basic.js';
import { CONSULTING_GUIDELINE } from '../../constants/guidelines/consulting-common.js';
import { CONSULTING_SCENARIO_GUIDELINE } from '../../constants/guidelines/consulting-scenario.js';
import type { ChatScenario } from '../../constants/chatScenarios.js';
import { buildConsultingSystemInstruction, consultServiceBlock } from '../promptBuilders.js';
import { getNearbyDayPillarsKST, getSeoulTodayYmd, getTodayDayPillarKST } from '../seoulDateGanji.js';
import { profileToPromptText, type ConsultProfile } from './profile.js';
import { isServiceQuestion } from './reply.js';
import { buildServiceContext } from './serviceContext.js';

export interface ConsultPromptInput {
  name: string;
  mode: 'basic' | 'advanced';
  profile: ConsultProfile;
  reportContent?: string;
  question: string;
  topic?: ChatScenario;
  /** 주제 버튼에서 고객에게 먼저 보여 준 카드 내용 */
  cardSummary?: string;
  /** 앞 대화에서 계산한 다른 사람의 만세력 */
  people?: string[];
}

export function buildConsultPrompt(p: ConsultPromptInput): { stable: string; turn: string } {
  const stable = buildConsultingSystemInstruction({
    userName: p.name,
    sajuContext: profileToPromptText(p.profile, getSeoulTodayYmd()),
    modeSpecificGuideline: [CONSULTING_GUIDELINE, p.mode === 'basic' ? BASIC_CONSULTING_GUIDELINE : ADVANCED_CONSULTING_GUIDELINE].join('\n\n'),
    todayDayPillar: getTodayDayPillarKST(),
    nearbyDayPillars: getNearbyDayPillarsKST(),
    reportContext: p.reportContent,
  });
  const turn = [
    p.people?.length && `[앞 대화에서 계산한 다른 사람]\n${p.people.join('\n\n')}`,
    p.topic && `${CONSULTING_SCENARIO_GUIDELINE}\n\n[이번 주제 초점]\n${p.topic.promptFocus}`,
    p.topic && p.cardSummary && `[고객에게 이미 보여 준 카드]\n${p.cardSummary}`,
    isServiceQuestion(p.question) && consultServiceBlock(buildServiceContext()),
  ]
    .filter(Boolean)
    .join('\n\n');
  return { stable, turn };
}
