import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { loadTossPayments, ANONYMOUS } from '@tosspayments/tosspayments-sdk';
import { TAB_TRANSITION } from '../../constants/styles';
import type { ReportSection } from '../../lib/premiumOrderStore';
import type { BirthFormInput, ReportAskInput } from '../../lib/runReportGeneration';
import { buildMyeongsikFromBirth } from '../../lib/buildMyeongsik';
import { addSavedCode } from '../../lib/memberStore';
import { BirthInputFields, userDataToBirthForm } from '../BirthInputFields';
import { AgeConfirm } from '../AgeConfirm';
import { BirthConfirm } from '../BirthConfirm';
import { PaymentErrorCard } from '../PaymentErrorCard';
import type { CheckoutAsk } from '../welcome/QnaHome';
import { CompatInputFields, type CompatPartnerForm } from '../CompatInputFields';
import { EMPTY_PARTNER, birthSummary, partnerProblem, partnerToAsk } from '../../lib/compatForm';
import { birthInputError } from '../../utils/birthDate';
import { ConfirmError, retryAfterConfirmFailure, type PaymentRetry } from '../../lib/paymentRetry';
import { clearPurchaseDraft, draftFields, markDraftResume, saveDraftFields, takeDraftResume } from '../../lib/purchaseDraft';
import type { UserData } from '../../types/app';
import { PRODUCT_ACCESS, FREE_OPEN } from '@/db/productAccess';
import { priceDisplay } from '../../lib/diary/pricing';
import { FORTUNE_PRODUCTS, includesFortuneCalendar, YEARLY_SOLO_ORDER_PREFIX, YEARLY_SOLO_SKU, type FortuneKind } from '../../lib/diary/products';
import { CATALOG_GROUPS, catalogItem as findCatalogItem, visibleCatalog, type CatalogId, type CatalogItem } from '../../lib/productCatalog';
import { lookupCodeClient } from '../../lib/chatCodeClient';
import { COUPON_EXPIRED_MESSAGE, couponPercent, couponPrice, isPartnerCoupon, PARTNER_COUPON } from '../../lib/partnerCoupon';
import { FREE_COUPON_WRONG_PRODUCT_MESSAGE, looksLikeFreeCoupon } from '../../lib/freeCoupon';
import { REPURCHASE_DISCOUNT_PERCENT, repurchasePrice } from '../../lib/repurchaseDiscount';
import { trackCharacter, visitSource } from '../../lib/characterVisit';
import { PHONE_RE, toDiaryFields, type DiaryFormFields } from '../../lib/diary/orderFields';

const LazyReportGenerationProgress = lazy(() => import('../report/ReportGenerationProgress'));

// 첫 화면(qna.css)과 같은 종이색과 글꼴
const PAPER_CARD = 'rounded-3xl bg-[#fffaf0] shadow-sm';
const TITLE = "font-['Song_Myung','Nanum_Myeongjo',serif] text-[#5b3a21]";

// 무료 개방 여부(FREE_OPEN)와 상품별 개방 여부(PRODUCT_ACCESS)는 모두 db/productAccess.ts가 단일
// 소스다. FREE_OPEN을 false로 바꾸면 아래 토스 결제 경로가 활성화되고, 서버의 무료 발급 API도
// 함께 닫힌다(프론트만 바꾸면 무료 발급 구멍이 남는다).

// 상품 이름·구성·가격은 lib/productCatalog.ts (랜딩과 공용).

const SESSION_KEY = 'sj_checkout_pending';
const DRAFT_KEY = 'checkout';

/** 결제창에 다녀오거나 처리방침을 보고 와도 유지하는 입력 내용 */
interface CheckoutDraft {
  interest: string;
  concern: string;
  email: string;
  name: string;
  phone: string;
  agree: boolean;
  age14: boolean;
  discountCode: string | null;
  partner: CompatPartnerForm;
  folded: boolean;
  partnerFolded: boolean;
}

function readPending(): PendingCheckout | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as PendingCheckout) : null;
  } catch {
    return null;
  }
}

interface PendingCheckout {
  birth: BirthFormInput;
  product: CatalogId;
  ask?: ReportAskInput;
  /** 궁합 상대 입력 — 결제를 다시 할 때 되살린다. */
  partner?: CompatPartnerForm;
  /** 코드 안내 메일 수신 주소(선택). 서버는 발송 후 폐기하고 저장하지 않는다. */
  email?: string;
  /** 신년운세에 포함된 운세캘린더 제작 정보 — 동의를 받고 주문 대장에 남긴다. 승인되면 여기서 지운다. */
  calendarInfo?: DiaryFormFields;
  /** 할인에 쓴 제휴 쿠폰 또는 기존 사주 코드 — 서버가 다시 확인한다. */
  discountCode?: string;
}

// 서버 api/_lib/code-email.ts 검증과 같은 수준의 형식 확인(오타 방지용).
const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;
const isValidEmail = (v: string) => v.length <= 254 && EMAIL_RE.test(v);

const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;
const isOpen = (p: CatalogItem) => PRODUCT_ACCESS[p.dbProduct] === 'open';
/** 승인·생성에 쓰는 DB 상품값 */
const dbProductOf = (id: CatalogId) => findCatalogItem(id)?.dbProduct ?? 'premium';

/** 전역 userData(랜딩·상담과 공유) → 생성/명식 파이프 입력. 공용 헬퍼 별칭(호출부 최소 변경). */
const birthFromUserData = userDataToBirthForm;

// ─── 코드 표시 + 클립보드 복사 ────────────────────────────────────────────────

function CodeWithCopy({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // 클립보드 API 불가 환경(비보안 컨텍스트 등) — 선택 가능한 텍스트로 폴백
      const ta = document.createElement('textarea');
      ta.value = code;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } finally {
        document.body.removeChild(ta);
      }
    }
  };

  return (
    <div className="rounded-2xl border border-ink-300/40 bg-paper-50 px-5 py-4">
      <p className="text-[12px] text-ink-500 text-center">사주 코드</p>
      <div className="mt-1 flex items-center justify-center gap-3">
        <p className="font-serif text-[28px] font-bold tracking-widest text-ink-900">{code}</p>
        <button
          onClick={() => void copy()}
          className={`shrink-0 px-3 py-1.5 rounded-xl border text-[13px] font-bold transition-colors ${
            copied
              ? 'border-[#432a18] bg-[#432a18] text-paper-50'
              : 'border-ink-300/40 text-ink-700 hover:border-ink-900/40'
          }`}
        >
          {copied ? '복사됨' : '복사'}
        </button>
      </div>
    </div>
  );
}

// ─── 결제 완료 화면 (코드 안내 + 자동 생성 → 조회 탭 자동 이동) ───────────────

function CheckoutDone({
  code,
  orderId,
  product,
  birth,
  ask,
  onReportReady,
  memberUid,
  email,
  emailSent,
}: {
  code: string;
  orderId: string;
  product: CatalogId;
  birth: BirthFormInput;
  ask?: ReportAskInput;
  onReportReady?: (code: string) => void;
  memberUid?: string | null;
  email?: string;
  emailSent?: boolean;
}) {
  const [sections, setSections] = useState<ReportSection[] | null>(null);
  // 코드 보관(옵트인) — 로그인 회원만. 실패해도 발급 흐름을 막지 않는다.
  const [codeSaved, setCodeSaved] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);

  const saveCode = async () => {
    if (!memberUid) return;
    setSaveBusy(true);
    try {
      await addSavedCode(memberUid, code);
      setCodeSaved(true);
    } catch {
      // 보관 실패는 조용히 무시 — 코드는 화면에 그대로 있고 조회 탭에서 다시 시도할 수 있다.
    } finally {
      setSaveBusy(false);
    }
  };

  const handleComplete = (s: ReportSection[]) => {
    setSections(s);
    // 생성 완료 → 리포트 조회 탭으로 자동 이동해 클릭 없이 표시(구매 화면에서 사전 안내됨).
    onReportReady?.(code);
  };

  return (
    <div className="space-y-6">
      <section className={`${PAPER_CARD} p-6 space-y-3`}>
        <h3 className={`${TITLE} text-[22px]`}>리포트가 발급되었습니다</h3>
        <p className="text-[14px] text-ink-700 leading-relaxed">
          아래 <strong className="font-bold text-ink-900">사주 코드</strong>가 리포트의 유일한 열쇠입니다.{' '}
          <strong className="font-bold text-ink-900">복사 버튼으로 지금 저장해 두세요.</strong> 리포트는
          생성 후 72시간 동안 ‘리포트 조회’에서 이 코드로 다시 볼 수 있습니다. 그 전에 PDF로 내려받아 두세요.
        </p>
        <CodeWithCopy code={code} />
        {includesFortuneCalendar(product) && (
          <p className="text-[14px] text-ink-700 leading-relaxed">
            함께 드리는 <strong className="font-bold text-ink-900">2027 운세캘린더 PDF</strong>는 매일 밤 9시(화·목은 11시)에
            만들기 시작해 다음 날 아침까지 메일로 보내 드립니다. 같은 코드로 ‘리포트 조회’에서도 내려받을 수 있습니다.
          </p>
        )}
        {email && (
          <p className="text-[12px] text-ink-500 leading-relaxed text-center">
            {emailSent
              ? `같은 코드를 ${email} 로도 보내 드렸습니다. 메일이 보이지 않으면 스팸함을 확인해 주세요.`
              : `${email} 로 코드 메일을 보내지 못했습니다. 위 코드를 꼭 복사해 두세요.`}
          </p>
        )}
        <p className="text-[12px] text-ink-500 leading-relaxed">
          {includesFortuneCalendar(product) ? '리포트는 코드로만 찾을 수 있으므로' : '개인정보는 저장되지 않으므로'} 코드를 분실하면 복구할 수 없습니다. 생성이 끝나면 리포트 조회
          화면으로 자동 이동해 바로 표시됩니다. 생성 도중 창이 닫혀도 괜찮습니다 — ‘리포트 조회’에서
          코드를 입력하면 추가 절차 없이 생성을 다시 시작할 수 있습니다.
        </p>
        <p className="text-[12px] text-ink-500 leading-relaxed border-t border-ink-300/20 pt-3">
          이 코드는 앞으로 다른 리포트를 받으실 때도 그대로 쓰입니다. 메모나 화면 캡처로 꼭 보관해
          두셨다가, 다음에 리포트를 구매하실 때 결제 화면에 입력해 주세요. {REPURCHASE_DISCOUNT_PERCENT}% 할인됩니다.
          {FREE_OPEN &&
            ' 무료 제공 기간에 발급된 코드는 발급일로부터 1년간 유효하며, 이후 유료 구매 이력이 생기면 기한 없이 유지됩니다.'}
        </p>

        {/* 코드 보관 (옵트인) — 로그인 회원에게만 노출. 기본은 고객이 직접 보관. */}
        {memberUid && (
          <div className="border-t border-ink-300/20 pt-3 space-y-2">
            {codeSaved ? (
              <p className="text-[12px] text-ink-500 leading-relaxed">
                이 코드를 내 계정에 보관했습니다. 코드를 잊어버려도 로그인 후 ‘리포트 조회’에서 다시
                찾을 수 있습니다.
              </p>
            ) : (
              <>
                <p className="text-[12px] text-ink-500 leading-relaxed">
                  코드를 잊어버릴까 걱정되시면 내 계정에 함께 보관해 두세요. 보관하는 것은 코드뿐이며,
                  사주와 리포트는 계정과 연결되지 않습니다.
                </p>
                <button
                  onClick={() => void saveCode()}
                  disabled={saveBusy}
                  className="px-4 py-2 rounded-xl border border-ink-300/40 text-ink-700 text-[13px] font-bold disabled:opacity-40"
                >
                  {saveBusy ? '보관 중...' : '내 계정에 코드 보관'}
                </button>
              </>
            )}
          </div>
        )}
      </section>

      {sections ? (
        <section className={`${PAPER_CARD} p-6`}>
          <p className="text-[14px] text-ink-700 leading-relaxed">
            리포트가 생성되었습니다. 잠시 후 <strong className="font-bold text-ink-900">‘리포트 조회’</strong>로
            자동 이동합니다. 이동하지 않으면 조회 탭에서 위 코드를 입력해 주세요.
          </p>
        </section>
      ) : (
        <Suspense
          fallback={
            <section className={`${PAPER_CARD} p-6`}>
              <p className="text-[14px] text-ink-500">생성 도구를 불러오는 중...</p>
            </section>
          }
        >
          <LazyReportGenerationProgress
            code={code}
            orderId={orderId}
            product={dbProductOf(product)}
            birth={birth}
            ask={ask}
            autoStart
            onComplete={handleComplete}
          />
        </Suspense>
      )}
    </div>
  );
}

/** 첫 화면에서 이미 알려 준 생년월일시 한 줄 */
function Told({ text, label, onEdit }: { text: string; label: string; onEdit: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#f6efdc] px-4 py-3">
      <p className="text-[16px] font-bold text-[#5b3a21] leading-relaxed">{text}</p>
      <button type="button" aria-label={label} onClick={onEdit} className="shrink-0 min-h-[44px] px-2 text-[14px] text-[#5b3a21] underline underline-offset-4">
        고치기
      </button>
    </div>
  );
}

// ─── 메인 탭 ────────────────────────────────────────────────────────────────

type Step = 'select' | 'birth' | 'pay' | 'confirming' | 'done' | 'error';

interface CheckoutTabProps {
  /**
   * 랜딩 상품 카드를 눌러 넘어온 경우에만 지정된다(1회성 의도). 값이 있으면 선택 단계를
   * 건너뛰고 바로 생년월일 입력으로 간다. 네비 '리포트 구매'처럼 상품을 고르지 않고
   * 들어온 경로에서는 반드시 undefined여야 선택 화면이 뜬다.
   */
  initialProduct?: CatalogId;
  /** 문답형 첫 화면에서 넘어온 질문과 상대 생년월일시 — 처음 한 번만 채운다 */
  initialAsk?: CheckoutAsk;
  /** initialProduct를 소비했음을 알린다 — App이 값을 비워 다음 진입에 새지 않게 한다. */
  onPreselectConsumed?: () => void;
  /** 전역 생년월일시(App userData) — 랜딩·상담·만세력과 단일 소스 공유. */
  userData: UserData;
  setUserData: (u: UserData) => void;
  currentSeoulYear: number;
  /** 생년월일 확정 시(다음 단계 진입) — App이 상담·만세력용 사주 분석을 미리 계산한다. */
  onBirthConfirmed?: (u: UserData) => void;
  /** 리포트 생성 완료 시 — App이 조회 탭으로 자동 이동해 코드를 자동 조회한다. */
  onReportReady?: (code: string) => void;
  /** 개인정보 처리방침 페이지 열기 (가이드 서브페이지) */
  onOpenPrivacy?: () => void;
  /** 로그인한 회원의 uid — 코드 보관(옵트인) 기능 노출 조건 */
  memberUid?: string | null;
  /** 운세 다이어리 카드 — 리포트와 주문 흐름이 달라(밤 배치 제작) 전용 페이지로 보낸다. */
  /** 다이어리·운세캘린더 상품 페이지로 */
  onOpenDiary?: (kind: FortuneKind) => void;
}

export default function CheckoutTab({
  initialProduct,
  initialAsk,
  onPreselectConsumed,
  userData,
  setUserData,
  currentSeoulYear,
  onBirthConfirmed,
  onReportReady,
  onOpenPrivacy,
  memberUid,
  onOpenDiary,
}: CheckoutTabProps) {
  const clientKey = import.meta.env.VITE_TOSS_CLIENT_KEY as string | undefined;

  const [step, setStep] = useState<Step>('select');
  const [product, setProduct] = useState<CatalogId | null>(null);
  // 가장 알고 싶은 것·가장 큰 고민 — 선택 입력, 리포트 프롬프트에만 사용.
  const [draft] = useState(() => draftFields<CheckoutDraft>(DRAFT_KEY));
  const [interest, setInterest] = useState(initialAsk?.interest ?? draft.interest ?? '');
  const [concern, setConcern] = useState(draft.concern ?? '');
  // 첫 화면에서 생일을 넣고 온 손님에게는 같은 칸을 다시 펼치지 않는다. '고치기'를 누르면 펼친다.
  const [fromAnswer] = useState(Boolean(initialAsk));
  // '입력 정보 지우기'처럼 밖에서 생일이 바뀌면 접어 둔 것을 풀어 다시 확인하게 한다
  const [given, setGiven] = useState(initialAsk || draft.folded ? userData : null);
  const folded = given === userData;
  const [partnerFolded, setPartnerFolded] = useState(initialAsk ? Boolean(initialAsk.partner) : draft.partnerFolded ?? false);
  // 궁합 리포트 전용 — 상대와의 관계·생년월일시. 전역 userData와 섞이지 않게 이 화면에만 둔다.
  const [partner, setPartner] = useState<CompatPartnerForm>(initialAsk?.partner ? { ...EMPTY_PARTNER, birth: initialAsk.partner } : draft.partner ?? EMPTY_PARTNER);
  // 코드 안내 메일 수신 주소 — 선택 입력. 서버는 발송 직후 폐기(저장·로그 없음).
  const [email, setEmail] = useState(draft.email ?? '');
  // 신년운세에 포함된 운세캘린더 — 밤에 개별 제작해 메일로 보내므로 이름·휴대폰·이메일과 동의를 받는다.
  const [name, setName] = useState((initialAsk && userData.name) || draft.name || '');
  const [phone, setPhone] = useState(draft.phone ?? '');
  const [agree, setAgree] = useState(draft.agree ?? false);
  const [age14, setAge14] = useState(draft.age14 ?? false);
  const [ageMissing, setAgeMissing] = useState(false);
  // 할인 — 제휴 쿠폰이나 구매 이력이 있는 사주 코드를 확인하면 할인된 금액으로 결제한다.
  const [codeInput, setCodeInput] = useState('');
  const [discountCode, setDiscountCode] = useState<string | null>(draft.discountCode ?? null);
  const [codeNotice, setCodeNotice] = useState<string | null>(null);
  const [codeBusy, setCodeBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 오류 화면 — 문의에 쓸 주문번호, 다음 행동, 승인 재확인에 쓸 결제 정보
  const [failedOrder, setFailedOrder] = useState<string | null>(null);
  const [retry, setRetry] = useState<PaymentRetry | null>(null);
  const [payReturn, setPayReturn] = useState<{ paymentKey: string; orderId: string; amount: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{
    code: string;
    orderId: string;
    product: CatalogId;
    birth: BirthFormInput;
    ask?: ReportAskInput;
    email?: string;
    emailSent?: boolean;
  } | null>(null);

  useEffect(() => {
    if (step === 'done') clearPurchaseDraft(DRAFT_KEY);
    else saveDraftFields(DRAFT_KEY, { interest, concern, email, name, phone, agree, age14, discountCode, partner, folded, partnerFolded } satisfies CheckoutDraft);
  }, [step, interest, concern, email, name, phone, agree, age14, discountCode, partner, folded, partnerFolded]);

  // 단계가 바뀌면 맨 위부터 보인다 — 긴 입력 화면 아래에 머물면 사주 확인 카드를 못 보고 결제하게 된다.
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [step]);

  // 결제 직전 확인에 보일 사주
  const myeongsik = useMemo(() => {
    if (birthInputError(userData)) return null;
    try {
      return buildMyeongsikFromBirth(birthFromUserData(userData));
    } catch {
      return null;
    }
  }, [userData]);

  const catalogItem = findCatalogItem(product);
  const isCompat = product === 'compat';
  const ask: ReportAskInput = { interest, concern, ...(isCompat ? partnerToAsk(partner) : {}) };
  const trimmedEmail = email.trim();
  const emailInvalid = trimmedEmail !== '' && !isValidEmail(trimmedEmail);
  const withCalendar = !FREE_OPEN && includesFortuneCalendar(product);

  const couponApplied = discountCode !== null && isPartnerCoupon(discountCode);
  const payPrice = !catalogItem ? 0 : !discountCode ? catalogItem.price : couponApplied ? couponPrice(catalogItem.price) : repurchasePrice(catalogItem.price);

  const applyDiscount = async () => {
    if (codeBusy || !codeInput.trim()) return;
    if (isPartnerCoupon(codeInput)) {
      const usable = couponPercent(codeInput) !== null;
      setDiscountCode(usable ? PARTNER_COUPON.code : null);
      setCodeNotice(usable ? null : COUPON_EXPIRED_MESSAGE);
      return;
    }
    if (looksLikeFreeCoupon(codeInput)) {
      setCodeNotice(FREE_COUPON_WRONG_PRODUCT_MESSAGE);
      return;
    }
    setCodeBusy(true);
    setCodeNotice(null);
    const result = await lookupCodeClient(codeInput);
    if (!result.info) setCodeNotice(result.message ?? '코드를 확인하지 못했습니다.');
    else if (result.info.newYearDiscountPercent === null) setCodeNotice('구매 이력이 없는 코드라 할인을 적용할 수 없습니다.');
    else setDiscountCode(result.info.code);
    setCodeBusy(false);
  };

  const selectProduct = (item: CatalogItem) => {
    if (item.kind) {
      onOpenDiary?.(item.kind);
      return;
    }
    if (!isOpen(item)) return; // 준비중 상품은 진행 불가
    setError(null);
    setProduct(item.id);
    setStep('birth');
  };

  // 결제 후 successUrl로 돌아왔을 때 confirm 처리 (마운트 1회). 무료 개방 중에는 return 파라미터가
  // 없으므로 이 경로는 건너뛰고, 대신 랜딩 상품 카드에서 넘어온 initialProduct(개방 상품)를 미리 선택한다.
  // 소비 즉시 App에 알려 값을 비운다 — 남겨두면 다음에 네비로 들어올 때도 선택 화면이 건너뛰어진다.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const flag = params.get('checkout');
    if (flag === 'fail') {
      setStep('error');
      setError(params.get('message') || '결제가 취소되었거나 실패했습니다.');
      setFailedOrder(params.get('orderId'));
      setRetry(readPending() ? 'pay' : null);
      cleanUrl();
      return;
    }
    const paymentKey = params.get('paymentKey');
    const orderId = params.get('orderId');
    const amount = params.get('amount');
    if (paymentKey && orderId && amount) {
      void confirmReturn(paymentKey, orderId, Number(amount));
      return;
    }
    const resume = takeDraftResume(DRAFT_KEY);
    const preset = findCatalogItem(initialProduct);
    if (preset && !preset.kind && isOpen(preset)) {
      setProduct(preset.id);
      setStep('birth');
      trackCharacter('visit', preset.id);
      onPreselectConsumed?.();
      return;
    }
    // 처리방침을 보고 돌아온 경우 — 입력하던 상품과 단계에서 이어 간다
    const resumed = findCatalogItem(resume?.product);
    if (resume && resumed && isOpen(resumed)) {
      setProduct(resumed.id);
      setStep(resume.step === 'pay' ? 'pay' : 'birth');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cleanUrl = () => {
    window.history.replaceState({}, '', window.location.pathname);
  };

  // ── 무료 개방 발급 (토스 없이 코드+주문 → 즉시 자동 생성) ──
  const requestFree = async () => {
    if (!product || !catalogItem || busy || emailInvalid) return;
    if (!age14) {
      setAgeMissing(true);
      return;
    }
    setError(null);
    setBusy(true);
    const birth = birthFromUserData(userData);
    const sendTo = trimmedEmail || undefined;
    try {
      const res = await fetch('/api/payment/free', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ product: catalogItem.dbProduct, myeongsik: buildMyeongsikFromBirth(birth), email: sendTo }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || '발급에 실패했습니다.');
      setDone({ code: data.code, orderId: data.orderId, product, birth, ask, email: sendTo, emailSent: Boolean(data.emailSent) });
      setStep('done');
    } catch (e) {
      setStep('error');
      setError(e instanceof Error ? e.message : '발급에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  };

  // ── 토스 결제 승인 (정식 오픈 후 FREE_OPEN=false 시 활성화) ──
  const confirmReturn = async (paymentKey: string, orderId: string, amount: number) => {
    setStep('confirming');
    setError(null);
    setFailedOrder(orderId);
    setPayReturn({ paymentKey, orderId, amount });
    const pending = readPending();
    if (!pending) {
      setRetry(null);
      setStep('error');
      setError('결제 정보를 찾을 수 없습니다. 결제창을 연 브라우저에서 다시 시도해 주세요. 결제 문자를 받으셨다면 아래 이메일로 알려 주세요.');
      cleanUrl();
      return;
    }
    try {
      const res = await fetch('/api/payment/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paymentKey,
          orderId,
          amount,
          product: dbProductOf(pending.product),
          gift: false,
          myeongsik: buildMyeongsikFromBirth(pending.birth),
          email: pending.email,
          calendarInfo: pending.calendarInfo,
          discountCode: pending.discountCode,
          source: visitSource(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new ConfirmError(data?.message || '결제 승인에 실패했습니다.', retryAfterConfirmFailure(res.status, data?.error));
      sessionStorage.removeItem(SESSION_KEY);
      cleanUrl();
      setDone({
        code: data.code,
        orderId: data.orderId,
        product: pending.product,
        birth: pending.birth,
        ask: pending.ask,
        email: pending.email,
        // 새로고침 재승인(alreadyProcessed)은 서버가 재발송하지 않으므로 첫 발송 성공으로 간주한다.
        emailSent: Boolean(data.emailSent || data.alreadyProcessed),
      });
      setStep('done');
    } catch (e) {
      const next = e instanceof ConfirmError ? e.retry : 'confirm';
      setStep('error');
      setRetry(next);
      setError(e instanceof ConfirmError ? e.message : '인터넷 연결이 끊겨 결제 결과를 받지 못했습니다.');
      // 승인 여부가 불확실하면 주소를 남겨 새로고침으로도 다시 확인할 수 있게 한다.
      if (next === 'pay') cleanUrl();
    }
  };

  /** 결제창에서 돌아온 뒤 다시 결제 — 결제 전에 적은 내용을 되살려 결제 단계로 간다. */
  const backToPay = () => {
    const pending = readPending();
    setError(null);
    if (!pending) {
      setStep('select');
      return;
    }
    setProduct(pending.product);
    setInterest(pending.ask?.interest ?? '');
    setConcern(pending.ask?.concern ?? '');
    setEmail(pending.email ?? '');
    setDiscountCode(pending.discountCode ?? null);
    if (pending.calendarInfo) {
      setName(pending.calendarInfo.name);
      setPhone(pending.calendarInfo.phone);
      setAgree(true); // 동의해야만 결제창으로 넘어갈 수 있었다
    }
    setAge14(true); // 나이 확인도 마찬가지
    const lostPartner = pending.product === 'compat' && (!pending.partner || partnerProblem(pending.partner) !== null);
    if (pending.partner) setPartner(pending.partner);
    // 보관된 생년월일이 결제 때와 다르면(저장이 막힌 브라우저 등) 입력 단계부터 다시 확인한다.
    const sameBirth = JSON.stringify(birthFromUserData(userData)) === JSON.stringify(pending.birth);
    setStep(sameBirth && myeongsik && !lostPartner ? 'pay' : 'birth');
  };

  const openPrivacy = onOpenPrivacy
    ? () => {
        markDraftResume(DRAFT_KEY, step, product);
        onOpenPrivacy();
      }
    : undefined;

  const requestPay = async () => {
    if (!clientKey || !product || !catalogItem || busy || emailInvalid) return;
    if (!age14) {
      setAgeMissing(true);
      return;
    }
    if (withCalendar) {
      const problem = !name.trim()
        ? '이름을 입력해 주세요.'
        : !PHONE_RE.test(phone.trim())
          ? '휴대폰 번호를 확인해 주세요.'
          : !trimmedEmail
            ? '운세캘린더를 받으실 이메일을 입력해 주세요.'
            : !agree
              ? '개인정보 수집·이용에 동의해 주세요.'
              : null;
      if (problem) {
        setError(problem);
        return;
      }
    }
    setError(null);
    setBusy(true);
    // 신년운세 단품은 접두어로 구분한다 — 서버가 접두어를 보고 금액(4,900원)과 캘린더 포함 여부를 정한다
    const orderNo = `${product === YEARLY_SOLO_SKU ? YEARLY_SOLO_ORDER_PREFIX : 'sj-'}${crypto.randomUUID()}`;
    const sendTo = trimmedEmail || undefined;
    const pending: PendingCheckout = { birth: birthFromUserData(userData), product, ask, ...(isCompat ? { partner } : {}), email: sendTo, ...(withCalendar ? { calendarInfo: toDiaryFields(userData, name, phone, trimmedEmail) } : {}), ...(discountCode ? { discountCode } : {}) };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(pending));
    trackCharacter('pay', product);
    try {
      const toss = await loadTossPayments(clientKey);
      const payment = toss.payment({ customerKey: ANONYMOUS });
      await payment.requestPayment({
        method: 'CARD',
        amount: { currency: 'KRW', value: payPrice },
        orderId: orderNo,
        orderName: catalogItem.orderName,
        // 토스 결제창의 이메일 칸을 미리 채워 두 번 입력하지 않게 한다.
        ...(sendTo ? { customerEmail: sendTo } : {}),
        successUrl: `${window.location.origin}${window.location.pathname}?checkout=return`,
        failUrl: `${window.location.origin}${window.location.pathname}?checkout=fail`,
        card: { useEscrow: false, flowMode: 'DEFAULT', useCardPoint: false, useAppCardOnly: false },
      });
    } catch (e) {
      sessionStorage.removeItem(SESSION_KEY);
      setError(e instanceof Error ? e.message : '결제 요청이 중단되었습니다.');
      setBusy(false);
    }
  };

  const goPay = () => {
    setError(null);
    // 결제 전 최종 날짜 검증 — 잘못된 날짜로 결제 후 생성이 실패하는 사고를 막는다.
    const birthError = birthInputError(userData) ?? (myeongsik ? null : '사주 계산에 실패했습니다. 입력을 확인해 주세요.');
    if (birthError) {
      setError(isCompat ? `내 정보: ${birthError}` : birthError);
      return;
    }
    const partnerIssue = isCompat ? partnerProblem(partner) : null;
    if (partnerIssue) {
      setError(partnerIssue);
      return;
    }
    // 입력한 생년월일시를 상담·만세력에도 즉시 재사용할 수 있도록 App에 알린다.
    onBirthConfirmed?.(userData);
    setStep('pay');
  };

  const askField =
    'w-full rounded-xl border border-ink-300/40 bg-white px-3 py-2 text-[14px] text-ink-900 placeholder:text-ink-300';

  // 무료 개방 중에는 토스 clientKey가 없어도 진행 가능. 정식 결제(FREE_OPEN=false) 시에만 키가 필요하다.
  const paymentBlocked = !FREE_OPEN && !clientKey;

  return (
    <motion.div
      ref={scrollRef}
      key="checkout"
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      transition={TAB_TRANSITION}
      className="absolute inset-0 overflow-y-auto hide-scrollbar bg-[#f6efdc] break-keep"
      data-theme="light"
    >
      <div className="relative px-4 py-10 md:py-14 md:px-10">
        <div className="max-w-3xl mx-auto space-y-6">
          <header className="text-center space-y-3 pt-2 pb-2">
            <h2 className={`${TITLE} text-[30px] md:text-[38px] leading-tight`}>리포트 받기</h2>
            <p className="text-[14px] text-ink-500 leading-relaxed">
              {FREE_OPEN
                ? '지금은 무료로 개방 중입니다. 발급되는 사주 코드로 리포트를 열람합니다.'
                : withCalendar
                  ? '결제 후 발급되는 사주 코드로 리포트를 열람합니다. 운세캘린더는 밤에 만들어 메일로 보내 드립니다.'
                  : '결제 후 발급되는 사주 코드로 리포트를 열람합니다. 코드가 유일한 열쇠입니다.'}
            </p>
          </header>

          {paymentBlocked && step !== 'done' && (
            <section className={`${PAPER_CARD} p-6`}>
              <p className="text-[14px] text-ink-700">결제 준비 중입니다. 잠시 후 다시 이용해 주세요.</p>
            </section>
          )}

          {error && step !== 'error' && step !== 'birth' && step !== 'pay' && <p className="text-[12px] text-red-600 text-center">{error}</p>}

          {/* 1) 상품 선택 — 개방(무료) 상품은 선택 가능, 준비중 상품은 배지 표시 */}
          {!paymentBlocked && step === 'select' && (
            <div className="space-y-8">
              {CATALOG_GROUPS.map((g) => (
            <section key={g.id} className="space-y-3">
            <h3 className={`${TITLE} text-[22px]`}>{g.title}</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {visibleCatalog(g.id).map((p) => {
                const open = isOpen(p);
                // 다이어리는 준비중이어도 상품 안내 페이지는 볼 수 있게 누를 수 있다.
                const ledgerKind = p.kind;
                const clickable = open || (Boolean(ledgerKind) && Boolean(onOpenDiary));
                return (
                  <button
                    key={p.id}
                    onClick={() => selectProduct(p)}
                    disabled={!clickable}
                    aria-disabled={!clickable}
                    className={`${PAPER_CARD} p-5 text-left transition-colors ${
                      open ? 'hover:border-ink-900/40' : clickable ? 'opacity-60 hover:opacity-80' : 'opacity-60 cursor-not-allowed'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className={`${TITLE} text-[21px]`}>{p.label}</p>
                      {open ? (
                        FREE_OPEN && (
                          <span className="shrink-0 rounded-full bg-seal/10 text-seal text-[12px] font-bold px-2.5 py-1">
                            무료 오픈
                          </span>
                        )
                      ) : (
                        <span className="shrink-0 rounded-full bg-ink-300/20 text-ink-500 text-[12px] font-bold px-2.5 py-1">
                          준비중
                        </span>
                      )}
                    </div>
                    <p className="text-[12px] text-ink-500 mt-1 leading-relaxed">{p.desc}</p>
                    <p className="text-[14px] font-bold text-ink-900 mt-3">
                      {ledgerKind ? (
                        // 다이어리·캘린더는 무료 오픈 대상이 아니며 취소선·할인율 없이 실제 가격만 보인다.
                        open ? priceDisplay(FORTUNE_PRODUCTS[ledgerKind].schedule).headline : <span className="text-[12px] font-normal text-ink-500">곧 순차적으로 열립니다</span>
                      ) : open && FREE_OPEN ? (
                        <>
                          무료 <span className="text-[12px] font-normal text-ink-500 line-through ml-1">{won(p.price)}</span>
                        </>
                      ) : !open ? (
                        <span className="text-[12px] font-normal text-ink-500">곧 순차적으로 열립니다</span>
                      ) : (
                        won(p.price)
                      )}
                    </p>
                  </button>
                );
              })}
            </div>
            </section>
              ))}
            </div>
          )}

          {/* 2) 생년월일시 + 질문·고민 입력 — 랜딩 무료운세와 동일 UI, 전역 공유(1회 입력 재사용) */}
          {!paymentBlocked && step === 'birth' && catalogItem && (
            <section className={`${PAPER_CARD} p-6 space-y-5`}>
              <div className="flex items-center justify-between">
                <h3 className={`${TITLE} text-[22px]`}>{catalogItem.orderName}</h3>
                <button onClick={() => setStep('select')} className="text-[12px] text-ink-500 underline">
                  상품 변경
                </button>
              </div>
              <p className="text-[14px] text-ink-500 leading-relaxed">
                {folded
                  ? '앞에서 알려 주신 생년월일시로 만들어 드립니다. 맞는지만 확인해 주세요. 이 정보는 만세력에서도 그대로 쓰이고, '
                  : '생년월일과 태어난 시간을 확인해 주세요. 사이트에서 이미 입력하셨다면 그대로 채워져 있습니다. 여기서 입력한 정보는 만세력에서도 그대로 쓰이고, '}
                {withCalendar
                  ? '리포트와 운세캘린더를 만드는 데 쓰입니다. 보관하는 정보는 다음 단계에서 동의를 받습니다.'
                  : '리포트를 만드는 데 쓰입니다. 로그인하셨다면 다음에 다시 쓰실 수 있게 계정에 저장됩니다.'}
              </p>

              {isCompat && <p className="text-[14px] font-bold text-ink-900">내 생년월일시</p>}
              {folded ? (
                <Told text={birthSummary(userData)} label="내 생년월일시 고치기" onEdit={() => setGiven(null)} />
              ) : (
                <BirthInputFields value={userData} onChange={setUserData} currentSeoulYear={currentSeoulYear} />
              )}

              {isCompat && (
                <div className="border-t border-ink-300/20 pt-4">
                  <CompatInputFields
                    value={partner}
                    onChange={setPartner}
                    currentSeoulYear={currentSeoulYear}
                    told={partnerFolded ? <Told text={birthSummary(partner.birth)} label="상대의 생년월일시 고치기" onEdit={() => setPartnerFolded(false)} /> : undefined}
                  />
                </div>
              )}

              <div className="space-y-3 border-t border-ink-300/20 pt-4">
                <label className="block space-y-1">
                  <span className="text-[12px] text-ink-500">가장 알고 싶은 것 (선택)</span>
                  <input
                    type="text"
                    value={interest}
                    onChange={(e) => setInterest(e.target.value)}
                    placeholder={isCompat ? '예: 결혼해도 괜찮을까요, 왜 자주 다툴까요' : '예: 올해 이직 시기, 건강운, 재물 흐름'}
                    maxLength={200}
                    className={askField}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[12px] text-ink-500">가장 큰 고민 (선택)</span>
                  <textarea
                    value={concern}
                    onChange={(e) => setConcern(e.target.value)}
                    placeholder="지금 가장 마음에 걸리는 일을 적어 주시면 리포트 첫 장에서 먼저 답해 드립니다."
                    maxLength={500}
                    rows={3}
                    className={`${askField} resize-none`}
                  />
                </label>
                <p className="text-[12px] text-ink-500 leading-relaxed">
                  적어 주신 내용은 리포트 생성에만 사용됩니다. 이름·연락처 등 개인정보는 적지 말아 주세요.
                </p>
              </div>

              {error && <p className="text-[12px] text-red-600">{error}</p>}
              <button onClick={goPay} className="w-full min-h-[52px] px-5 rounded-xl bg-[#5b3a21] text-paper-50 text-[16px] font-bold">
                {FREE_OPEN ? '다음' : `결제 단계로 (${won(catalogItem.price)})`}
              </button>
              <p className="text-[12px] text-ink-500 leading-relaxed">
                버튼을 누르면{' '}
                {openPrivacy ? (
                  <button type="button" onClick={openPrivacy} className="underline underline-offset-2 hover:text-ink-900">
                    개인정보 처리방침
                  </button>
                ) : (
                  '개인정보 처리방침'
                )}
                에 동의한 것으로 봅니다.
              </p>
              {fromAnswer && (
                <button type="button" onClick={() => window.history.back()} className="min-h-[44px] text-[14px] text-ink-500 underline underline-offset-4">
                  읽던 대답으로 돌아가기
                </button>
              )}
            </section>
          )}

          {/* 3) 발급/결제 확인 */}
          {!paymentBlocked && step === 'pay' && myeongsik && (
            <section className={`${PAPER_CARD} p-6 space-y-4`}>
              <BirthConfirm userData={userData} myeongsik={myeongsik} />
              <button onClick={() => setStep('birth')} className="text-[14px] text-ink-700 underline">
                다르면 다시 입력하기
              </button>
            </section>
          )}
          {!paymentBlocked && step === 'pay' && catalogItem && (
            <section className={`${PAPER_CARD} p-6 space-y-4`}>
              <div className="flex items-center justify-between">
                <h3 className={`${TITLE} text-[22px]`}>{catalogItem.orderName}</h3>
                <span className="text-[14px] font-bold text-ink-900">{FREE_OPEN ? '무료' : won(payPrice)}</span>
              </div>
              {withCalendar && (
                <>
                  <p className="text-[14px] text-ink-700 leading-relaxed">
                    리포트와 함께 2027 운세캘린더 PDF(A4 가로 14쪽)를 드립니다. 캘린더는 매일 밤 9시(화·목은 11시)에 만들기 시작해
                    다음 날 아침까지 메일로 보내 드리므로 아래 정보가 필요합니다.
                  </p>
                  <label className="block space-y-1">
                    <span className="text-[12px] text-ink-500">이름</span>
                    <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="name" className={askField} />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[12px] text-ink-500">휴대폰</span>
                    <input
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="010-1234-5678"
                      maxLength={13}
                      className={askField}
                    />
                  </label>
                </>
              )}
              <label className="block space-y-1">
                <span className="text-[12px] text-ink-500">{withCalendar ? '코드와 운세캘린더를 받을 이메일' : '코드 받을 이메일 (선택)'}</span>
                <input
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="example@email.com"
                  maxLength={254}
                  className={askField}
                />
                {emailInvalid ? (
                  <span className="block text-[12px] text-red-600">이메일 형식을 확인해 주세요.</span>
                ) : (
                  <span className="block text-[12px] text-ink-500 leading-relaxed">
                    {withCalendar
                      ? '발급된 사주 코드와 완성된 운세캘린더 안내를 이 주소로 보내 드립니다.'
                      : '입력하시면 발급된 사주 코드를 메일로도 보내 드립니다. 주소는 발송에만 쓰이고 저장되지 않습니다.'}
                  </span>
                )}
              </label>
              {!FREE_OPEN && (
                <div className="space-y-1">
                  <label htmlFor="repurchase-code" className="block text-[12px] text-ink-500">
                    할인 코드 (선택, 쿠폰 또는 전에 받은 사주 코드. 리포트 재구매는 {REPURCHASE_DISCOUNT_PERCENT}% 할인)
                  </label>
                  {discountCode ? (
                    <>
                      <p className="text-[14px] text-ink-900">{discountCode} 할인이 적용되었습니다.</p>
                      {couponApplied && <p className="text-[12px] text-ink-500">첫 결제에만 쓸 수 있고 다른 할인과 함께 쓸 수 없습니다.</p>}
                    </>
                  ) : (
                    <div className="flex gap-2">
                      <input
                        id="repurchase-code"
                        value={codeInput}
                        onChange={(e) => setCodeInput(e.target.value)}
                        placeholder="예: HW-3F9K2A"
                        maxLength={20}
                        className={askField}
                      />
                      <button
                        onClick={() => void applyDiscount()}
                        disabled={codeBusy || !codeInput.trim()}
                        className="shrink-0 px-4 py-2 rounded-xl border border-ink-300/40 text-ink-700 text-[14px] font-bold disabled:opacity-40"
                      >
                        {codeBusy ? '확인 중' : '적용'}
                      </button>
                    </div>
                  )}
                  {codeNotice && !discountCode && <p className="text-[12px] text-red-600">{codeNotice}</p>}
                </div>
              )}
              {withCalendar && (
                <div className="space-y-2 border-t border-ink-300/20 pt-3">
                  <p className="text-[12px] font-bold text-ink-700">개인정보 수집·이용 동의 (필수)</p>
                  <p className="text-[12px] text-ink-500 leading-relaxed">
                    수집 항목: 이름, 성별, 생년월일, 양력·음력, 태어난 시각, 휴대폰 번호, 이메일. 이용 목적: 운세캘린더
                    제작과 전달, 주문 안내 메일 발송. 보유 기간: 완성된 PDF 파일은 90일 뒤 삭제하며, 주문 기록은 관계
                    법령이 정한 기간 동안 보관한 뒤 파기합니다. 동의하지 않으시면 운세캘린더를 만들 수 없어 이 상품을
                    구매하실 수 없습니다.
                  </p>
                  <label className="flex items-center gap-2 text-[14px] text-ink-900">
                    <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                    위 내용에 동의합니다
                  </label>
                </div>
              )}
              {isCompat && (
                <p className="text-[14px] text-ink-700 leading-relaxed whitespace-pre-line">
                  {`상대: ${birthSummary(partner.birth)}\n관계: ${partner.relationship}`}
                </p>
              )}
              <AgeConfirm checked={age14} onChange={setAge14} missing={ageMissing} />
              {FREE_OPEN ? (
                <>
                  <p className="text-[14px] text-ink-500 leading-relaxed">
                    아래 버튼을 누르면 사주 코드가 발급되고 리포트 생성이 바로 시작됩니다. 생성은 약 2분
                    걸리며, 끝나면 <strong className="font-bold text-ink-700">리포트 조회 화면으로 자동 이동해 바로 표시됩니다.</strong>
                  </p>
                  <p className="text-[12px] text-ink-500 leading-relaxed border-t border-ink-300/20 pt-3">
                    발급되는 사주 코드는 재열람의 유일한 열쇠입니다. 코드 옆 복사 버튼으로 저장해 두시면,
                    생성 후 72시간 동안 ‘리포트 조회’에서 다시 볼 수 있습니다. 리포트는 입력하신 사주
                    정보로 개별 생성되는 맞춤형 콘텐츠이며, 오류로 정상 열람이 불가능한 경우 재생성됩니다.
                  </p>
                  <button
                    onClick={() => void requestFree()}
                    disabled={busy || emailInvalid}
                    className="w-full min-h-[52px] px-5 rounded-xl bg-[#5b3a21] text-paper-50 text-[16px] font-bold disabled:opacity-40"
                  >
                    {busy ? '발급 중...' : '무료로 리포트 받기'}
                  </button>
                </>
              ) : (
                <>
                  <p className="text-[14px] text-ink-500 leading-relaxed">
                    아래 버튼을 누르면 토스페이먼츠 결제창이 열립니다. 결제가 끝나면 리포트 코드가 발급되고
                    생성이 시작되며, 생성이 끝나면 리포트 조회 화면으로 자동 이동해 바로 표시됩니다. 코드는
                    복사 버튼으로 꼭 저장해 두세요. 리포트는{' '}
                    <strong className="font-bold text-ink-700">생성 후 72시간 동안</strong> 볼 수 있으니 그 전에 PDF로 내려받아 주세요.
                  </p>
                  {/* 청약철회 제한 사전 고지 — 전자상거래법 17조 2항. 취소·환불 정책과 문구 정합 유지. */}
                  <p className="text-[12px] text-ink-500 leading-relaxed border-t border-ink-300/20 pt-3">
                    리포트는 사주 정보를 바탕으로 개별 생성되는 맞춤형 디지털 콘텐츠로, 생성이 완료된 후에는
                    청약철회(환불)가 불가합니다. 생성 전에는 전액 환불되며, 오류로 정상 열람이 불가능한 경우에는
                    생성 후에도 재생성 또는 전액 환불해 드립니다. 결제 진행 시 위 내용에 동의한 것으로 봅니다.
                    자세한 내용은 하단 '취소·환불 정책'을 확인해 주세요.
                  </p>
                  {error && <p className="text-[12px] text-red-600">{error}</p>}
                  <button
                    onClick={() => void requestPay()}
                    disabled={busy || codeBusy || emailInvalid}
                    className="w-full min-h-[52px] px-5 rounded-xl bg-[#5b3a21] text-paper-50 text-[16px] font-bold disabled:opacity-40"
                  >
                    {busy ? '결제창 여는 중...' : `맞아요, ${won(payPrice)} 결제하기`}
                  </button>
                </>
              )}
              <button onClick={() => setStep('birth')} className="text-[12px] text-ink-500 underline">
                이전으로
              </button>
            </section>
          )}

          {/* 4) 승인 처리 중 */}
          {step === 'confirming' && (
            <section className={`${PAPER_CARD} p-6`}>
              <p className="text-[14px] text-ink-700">결제를 승인하고 있습니다. 잠시만 기다려 주세요...</p>
            </section>
          )}

          {/* 5) 완료 */}
          {step === 'done' && done && (
            <CheckoutDone
              code={done.code}
              orderId={done.orderId}
              product={done.product}
              birth={done.birth}
              ask={done.ask}
              onReportReady={onReportReady}
              memberUid={memberUid}
              email={done.email}
              emailSent={done.emailSent}
            />
          )}

          {/* 오류 */}
          {step === 'error' && (
            <PaymentErrorCard
              message={error}
              orderNo={failedOrder}
              retry={retry}
              onRetry={() => {
                if (retry === 'confirm' && payReturn) void confirmReturn(payReturn.paymentKey, payReturn.orderId, payReturn.amount);
                else backToPay();
              }}
              onHome={() => {
                cleanUrl();
                setError(null);
                setStep('select');
              }}
            />
          )}
        </div>
      </div>
    </motion.div>
  );
}
