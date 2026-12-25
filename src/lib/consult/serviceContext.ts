import { DEFAULT_GUIDE_REFUND } from '../../constants/guideDefaults.js';
import { REPURCHASE_DISCOUNT_PERCENT } from '../repurchaseDiscount.js';
import { CONSULT_DAYS, CONSULT_NAME, CONSULT_SALE_START, QUESTIONS_PER_ORDER } from './plan.js';
import { CATALOG_GROUPS, visibleCatalog } from '../productCatalog.js';

/** 상품·코드·환불 안내 자료 — 판매 목록과 환불 정책 원본에서 바로 만든다(따로 적어 두면 어긋난다). */
export function buildServiceContext(): string {
  const products = CATALOG_GROUPS.flatMap((g) =>
    visibleCatalog(g.id).map((p) => `- [${g.title}] ${p.label} ${p.price.toLocaleString('ko-KR')}원: ${p.desc}`),
  );
  return [
    '판매 상품과 현재 가격:',
    ...products,
    '',
    '사주 코드: 리포트를 구매하거나 상담 화면에서 생년월일을 입력하면 발급된다. 메뉴의 리포트 조회 화면에 코드를 넣으면 구매한 리포트를 다시 볼 수 있고, 상담 화면에 넣으면 생년월일을 다시 입력하지 않고 상담할 수 있다. 유료 구매 이력이 있으면 기한이 없고, 없으면 발급 후 1년 동안 쓸 수 있다.',
    '리포트 본문은 만든 뒤 72시간 동안 볼 수 있고, 그 뒤에는 같은 상품을 추가 비용 없이 다시 만들 수 있다. 기간 안에 PDF로 저장해 두면 계속 볼 수 있다.',
    `재구매 할인: 구매 이력이 있는 코드를 결제 화면에 넣으면 ${REPURCHASE_DISCOUNT_PERCENT}% 할인된다.`,
    `${CONSULT_NAME}: 첫 상담부터 ${CONSULT_DAYS}일 동안 질문 횟수 제한 없이 상담하는 상품. ${CONSULT_SALE_START ? '' : '아직 판매 전이고 가격과 판매 날짜는 정해지지 않았다.'}`,
    `리포트에 포함된 상담: ${CONSULT_SALE_START ? `${CONSULT_NAME} 판매를 시작하기 전에 산 ` : ''}리포트 상품마다 질문 ${QUESTIONS_PER_ORDER}회를 쓸 수 있다. 주제 버튼, 이용 안내, 상황이나 핵심을 확인하는 물음은 횟수에 들어가지 않는다.`,
    '',
    DEFAULT_GUIDE_REFUND,
  ].join('\n');
}
