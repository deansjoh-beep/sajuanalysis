/** 고객 문의 창구 — 단일 소스 (OWNER 확정 2026-12-25: 이메일 하나로 일원화, 24시간 안에 답변) */
export const SUPPORT_EMAIL = 'dean.sj.oh@gmail.com';
export const SUPPORT_REPLY_TIME = '24시간 이내 답변';
/** 코드 조회·등록 API 내부 오류 때 고객에게 보일 문장 — 원인은 서버 로그에만 남긴다. */
export const CODE_ERROR_MESSAGE = `일시적인 오류로 처리하지 못했습니다. 잠시 후 다시 시도해 주세요. 계속되면 ${SUPPORT_EMAIL} 로 알려 주세요.`;
/** 고객 메일 끝에 붙이는 문의 안내 — 메일에 바로 답장해도 같은 곳으로 온다(reply_to). */
export const MAIL_SUPPORT_LINE = `문제가 있거나 궁금한 점이 있으면 이 메일에 답장하시거나 ${SUPPORT_EMAIL} 로 알려 주세요. ${SUPPORT_REPLY_TIME.replace(' 답변', '에 답변해 드립니다.')}`;
