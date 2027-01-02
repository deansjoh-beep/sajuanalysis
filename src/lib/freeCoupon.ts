/**
 * 무료 쿠폰 — 2027 신년운세 종합 묶음, 코드당 한 번 (OWNER 확정 2026-12-28).
 * 종류는 두 가지다: FREE(쓰레드 신년 퀴즈, 10장 — OWNER 확정 2026-12-30), OJH(직접 전달용, 10장 — OWNER 요청 2026-12-31).
 * 더 줄 때는 FREE_COUPON_LIMITS 를 올린다(전체 계획 100장).
 *
 * 코드는 관리자 화면에서 발행할 때 만들어 발행 대장(구글 시트 '무료쿠폰' 탭)에 적는다 — 저장소에는 두지 않는다.
 * 여기에는 형식·기간·문구만 있다. 쓸 수 있는지는 항상 서버(/api/payment/diary-free)가 정한다.
 * 첫 결제가 아니어도 쓸 수 있다. 구매자를 식별하지 않으므로 한 사람이 여러 장을 쓰는 것은 막지 못한다.
 */
export const FREE_COUPON_UNTIL = '2027-01-31T23:59:59+09:00';
/** 앞자리별 발행 한도. 앞자리 뒤에는 무작위 5자리가 붙는다. */
export const FREE_COUPON_LIMITS = { FREE: 10, OJH: 10 } as const;
export type FreeCouponPrefix = keyof typeof FREE_COUPON_LIMITS;
export const FREE_COUPON_PREFIXES = Object.keys(FREE_COUPON_LIMITS) as FreeCouponPrefix[];
export const freeCouponPrefix = (code: string): FreeCouponPrefix => (code.startsWith('OJH') ? 'OJH' : 'FREE');

export type FreeCouponStatus = 'issued' | 'used' | 'cancelled' | 'expired';
export interface FreeCouponRow {
  code: string;
  name: string;
  /** 한국 시각 */
  issuedAt: string;
  memo: string;
  /** UTC ISO — 주문이 접수된 때 */
  usedAt: string | null;
  status: FreeCouponStatus;
}

/** 받는 분에게 보내는 주소 — 코드는 서버 기록에 남지 않게 # 뒤에 둔다 */
export const freeCouponLink = (origin: string, code: string): string => `${origin}/diary#coupon=${code}`;

export const freeCouponMessage = (origin: string, code: string): string =>
  [
    ...(freeCouponPrefix(code) === 'FREE'
      ? ['축하해요! 유아이 신년 퀴즈 정답자 10명 안에 드셨어요 🎉', '선물로 2027 신년운세 종합 묶음 무료 쿠폰을 드려요.']
      : ['2027 신년운세 종합 묶음 무료 쿠폰을 선물로 드려요 🎁']),
    '신년운세 리포트, 운세다이어리 5권, 운세캘린더까지 PDF 7개예요.',
    '',
    `쿠폰 번호: ${code}`,
    `주문하기: ${freeCouponLink(origin, code)}`,
    '',
    '1. 위 주소를 열고 ‘주문하기’를 눌러 주세요.',
    '2. 이름, 생년월일시, 휴대폰, 이메일을 입력해 주세요.',
    '3. 쿠폰이 적용된 것을 확인하고 ‘무료로 주문하기’를 눌러 주세요.',
    '',
    '주문하시면 바로 만들기 시작해요. 보통 10분 안에 완성되고, 사주 코드로 사이트에서 바로 내려받으실 수 있어요.',
    '2027년 1월 31일까지, 한 번만 쓸 수 있어요.',
    '새해 복 많이 받으세요!',
    '- 유아이 사주상담 드림',
  ].join('\n');

export const FREE_COUPON_EXPIRED_MESSAGE = '사용 기간이 끝난 쿠폰입니다.';
export const FREE_COUPON_USED_MESSAGE = '이미 사용한 쿠폰입니다. 방금 주문하셨다면 접수 확인 메일을 확인해 주세요.';
export const FREE_ORDER_FAILED_MESSAGE = '주문을 접수하지 못했어요. 잠시 후 다시 시도해 주시고, 문제가 계속되면 문의해 주세요.';
export const FREE_COUPON_WRONG_PRODUCT_MESSAGE = '2027 신년운세 종합 묶음 주문 화면에서 쓸 수 있는 쿠폰입니다.';

export const normalizeFreeCoupon = (raw: string): string => raw.trim().toUpperCase();

/** 형식만 본다(FREE 또는 OJH + 5자리) — 실제로 있는 코드인지는 서버가 확인한다 */
export const looksLikeFreeCoupon = (raw: string): boolean => /^(FREE|OJH)[A-Z0-9]{5}$/.test(normalizeFreeCoupon(raw));

export const isFreeCouponExpired = (now: Date = new Date()): boolean => now.getTime() > Date.parse(FREE_COUPON_UNTIL);
