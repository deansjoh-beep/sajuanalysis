import { NOTE_CLOSE, NOTE_OPEN, STAGE_MARKERS, type ConsultStage } from '../../constants/guidelines/consulting-common.js';

export interface ConsultReply {
  /** 화면에 보일 글 */
  text: string;
  stage: ConsultStage;
  /** 이번까지 정리한 상담 노트. 쓰지 않았으면 null */
  note: string | null;
}

/** 답변 원문에서 상담 노트와 단계 표시를 떼어 낸다. */
export function parseConsultReply(raw: string): ConsultReply {
  let body = raw;
  let note: string | null = null;
  const open = body.indexOf(NOTE_OPEN);
  if (open >= 0) {
    const close = body.indexOf(NOTE_CLOSE, open);
    // 노트가 닫히지 않으면 어디까지가 고객에게 보일 글인지 알 수 없다
    if (close < 0) throw new Error('consult note not closed');
    note = body.slice(open + NOTE_OPEN.length, close).trim() || null;
    body = body.slice(0, open) + body.slice(close + NOTE_CLOSE.length);
  }
  const markers = Object.entries(STAGE_MARKERS) as Array<[ConsultStage, string]>;
  const stage = markers.find(([, m]) => body.trimStart().startsWith(m))?.[0] ?? 'answer';
  for (const [, m] of markers) body = body.split(m).join('');
  const text = body.replace(/\*\*/g, '').trim();
  if (!text) throw new Error('consult reply has no text');
  return { text, stage, note };
}

/** 상품·결제·환불처럼 서비스에 대한 질문인지 — 맞을 때만 서비스 안내 자료를 프롬프트에 넣는다. */
export const isServiceQuestion = (text: string): boolean =>
  /환불|취소|결제|구매|주문|가격|얼마|할인|코드|리포트|가이드북|다이어리|캘린더|재생성|만료|열람|다운로드|내려받|PDF|메일|문의|고객센터|개인정보|삭제|탈퇴|영수증|선물|질문.{0,8}(몇|횟수|남)|이용 ?(방법|기간|권)|사용법/i.test(text);
