import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { loadTossPayments, ANONYMOUS } from '@tosspayments/tosspayments-sdk';
import { TAB_TRANSITION } from '../../constants/styles';
import { PaperBackground } from '../welcome/PaperBackground';
import { AGE_REQUIRED, AgeConfirm } from '../AgeConfirm';
import { BirthInputFields, userDataToBirthForm } from '../BirthInputFields';
import { buildMyeongsikFromBirth, type MyeongsikParams } from '../../lib/buildMyeongsik';
import { BirthConfirm } from '../BirthConfirm';
import { PaymentErrorCard } from '../PaymentErrorCard';
import { birthInputError } from '../../utils/birthDate';
import { ConfirmError, retryAfterConfirmFailure, type PaymentRetry } from '../../lib/paymentRetry';
import { clearPurchaseDraft, draftFields, markDraftResume, saveDraftFields, takeDraftResume } from '../../lib/purchaseDraft';
import type { UserData } from '../../types/app';
import { PRODUCT_ACCESS } from '@/db/productAccess';
import { COUPON_EXPIRED_MESSAGE, COUPON_INVALID_MESSAGE, couponPercent, couponPrice, isPartnerCoupon, PARTNER_COUPON } from '../../lib/partnerCoupon';
import { FREE_COUPON_WRONG_PRODUCT_MESSAGE, looksLikeFreeCoupon, normalizeFreeCoupon } from '../../lib/freeCoupon';
import { priceDisplay } from '../../lib/diary/pricing';
import { DIARY_SOLO_SKU, FORTUNE_PRODUCTS, josa, type FortuneKind } from '../../lib/diary/products';
import { trackCharacter, visitSource } from '../../lib/characterVisit';
import { PHONE_RE, toDiaryFields, type DiaryFormFields } from '../../lib/diary/orderFields';

/**
 * 신년운세 종합 묶음(PDF, /diary)·운세다이어리 단품(DRY, /diary-only)·운세캘린더(CAL, /calendar) — 상품 소개 · 주문 폼 · 명식 확인 ·
 * 토스 결제 · 정보 입력(정보 대기 주문). 두 상품은 같은 흐름·같은 주문 대장을 쓰고 문구만 다르다(HANDOFF_PHASE2 9절).
 * 결제 복귀: {경로}?diary=return|fail. 정보 입력 링크: {경로}#info=사주코드.
 *
 * 이 상품은 이름·생년월일·연락처·이메일을 주문 대장(구글 시트)에 남긴다(OWNER 결정 2026-12-21) —
 * 다른 리포트 상품과 달리 개인정보 수집·이용 동의를 따로 받는다. Postgres 에는 여전히 개인정보가 없다.
 */

const PAPER_CARD = 'rounded-3xl border border-ink-300/30 bg-white shadow-sm';
const FIELD = 'w-full rounded-xl border border-ink-300/40 bg-white px-3 py-2 text-[14px] text-ink-900 placeholder:text-ink-300';
const SESSION_KEY = (kind: FortuneKind) => (kind === 'CAL' ? 'sj_calendar_pending' : kind === 'DRY' ? 'sj_diary_only_pending' : 'sj_diary_pending');

const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;
const CODE_RE = /^[A-Z0-9]{2}-[A-Z0-9]{6}$/;

/**
 * 환불 규정 — HANDOFF_PHASE2 7절 (2026-12-21 확정) 문구 그대로. 운세캘린더는 9절(같은 환불 규정)에 따라
 * 상품 이름 자리만 바꾼다.
 */
export const refundPolicy = (kind: FortuneKind) => [
  {
    title: kind === 'CAL' ? '[PDF 운세캘린더]' : kind === 'DRY' ? '[PDF 운세다이어리]' : '[PDF 신년운세 종합 묶음]',
    lines: [
      '고객님의 생년월일시로 개별 제작되는 디지털 상품입니다.',
      `결제 당일 밤 9시 ${FORTUNE_PRODUCTS[kind].noun} 제작이 시작된 뒤에는 전자상거래법 제17조 제2항에 따라 청약철회가 제한됩니다.`,
      '제작 시작 전에는 전액 환불해 드립니다. 파일이 열리지 않거나 내용에 오류가 있으면 다시 만들어 드립니다.',
    ],
  },
  {
    title: '[입력 정보 오류]',
    lines: [
      '고객님이 입력한 생년월일시가 잘못되어 다시 만들어야 하는 경우,',
      'PDF는 1회에 한해 무료로 다시 만들어 드립니다.',
    ],
  },
];
export const DIARY_REFUND_POLICY = refundPolicy('PDF');

/** 상품별 화면 문구 */
const COPY: Record<FortuneKind, { subtitle: string; items: string[]; files: string; doneFiles: string; email: string }> = {
  PDF: {
    subtitle: '2027 신년운세, 운세다이어리, 운세캘린더를 한 번에 받는 묶음이에요. 내 사주로 한 해의 흐름과 좋은 날, 조심할 날을 미리 짚어 드려요.',
    items: [
      '2027 신년운세 리포트 (A4) — 한 해의 흐름과 열두 달 풀이',
      '다이어리 연간판 1권 (A5, 32쪽) — 한 해의 흐름, 열두 달 요약, 10년마다 바뀌는 큰 운 안내',
      '다이어리 분기판 4권 (A5) — 석 달씩 나눈 월간 달력과 주간 펼침면, 날마다 한 줄 조언',
      '2027 운세캘린더 (A4 가로, 14쪽) — 한 해 총정리와 열두 달 일진 달력',
      '다이어리와 캘린더에는 날짜마다 좋은 날·조심할 날 표시와, 특히 중요한 날의 짧은 해설이 있어요',
    ],
    files: 'PDF 파일 일곱 개로 보내 드려요. 다이어리 다섯 권은 A5 크기로 양면 인쇄하면 바로 쓰실 수 있어요.',
    doneFiles: '완성되면 신년운세, 다이어리 다섯 권, 운세캘린더를 내려받을 수 있어요.',
    email: '이메일 (완성 안내를 받으실 주소)',
  },
  DRY: {
    subtitle: '내 사주로 날마다 좋은 날과 조심할 날을 미리 짚어 둔, 한 해를 함께 쓰는 다이어리예요.',
    items: [
      '연간판 1권 (A5, 32쪽) — 한 해의 흐름, 열두 달 요약, 10년마다 바뀌는 큰 운 안내',
      '분기판 4권 (A5) — 석 달씩 나눈 월간 달력과 주간 펼침면, 날마다 한 줄 조언',
      '날짜마다 좋은 날·조심할 날 표시와, 특히 중요한 날의 짧은 해설이 있어요',
      '신년운세 리포트와 운세캘린더는 들어 있지 않아요',
    ],
    files: 'PDF 파일 다섯 개로 보내 드려요. A5 크기로 양면 인쇄하면 바로 쓰실 수 있어요.',
    doneFiles: '완성되면 다이어리 다섯 권을 내려받을 수 있어요.',
    email: '이메일 (완성된 다이어리 안내를 받으실 주소)',
  },
  CAL: {
    subtitle: '내 사주로 열두 달의 흐름과 날마다의 일진을 한눈에 보는, 벽에 걸어 두는 운세캘린더예요.',
    items: [
      '한 해 총정리 1쪽 — 2027년 전체 흐름과 가장 좋은 달·조심할 달',
      '월별 요약 1쪽 — 열두 달을 카드 열두 장으로 정리',
      '월별 일진 달력 12쪽 — 날마다 좋은 날·조심할 날 표시와 짧은 해설',
    ],
    files: 'A4 가로 14쪽짜리 PDF 파일 한 개로 보내 드려요. A4 가로로 인쇄하면 바로 달력으로 쓰실 수 있어요.',
    doneFiles: '완성되면 운세캘린더를 내려받을 수 있어요.',
    email: '이메일 (완성된 운세캘린더 안내를 받으실 주소)',
  },
};

interface DiaryPending {
  diary: DiaryFormFields;
  myeongsik: MyeongsikParams;
  /** 적용한 할인 쿠폰 — 결제를 다시 할 때 되살린다. */
  coupon?: string;
}

/** 처리방침을 보고 와도 유지하는 입력 내용 */
interface DiaryDraft {
  name: string;
  phone: string;
  email: string;
  agree: boolean;
  age14: boolean;
  couponInput: string;
  coupon: string | null;
}

function readPending(kind: FortuneKind): DiaryPending | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY(kind));
    return raw ? (JSON.parse(raw) as DiaryPending) : null;
  } catch {
    return null;
  }
}

type Step = 'intro' | 'form' | 'confirm' | 'confirming' | 'done' | 'error' | 'info' | 'infoDone';

export interface DiaryTabProps {
  userData: UserData;
  setUserData: (u: UserData) => void;
  currentSeoulYear: number;
  onOpenPrivacy?: () => void;
  onOpenLookup?: (code: string) => void;
  /** PDF = 신년운세 종합 묶음(기본), DRY = 다이어리 단품, CAL = 운세캘린더 */
  kind?: FortuneKind;
}

export default function DiaryTab({ userData, setUserData, currentSeoulYear, onOpenPrivacy, onOpenLookup, kind = 'PDF' }: DiaryTabProps) {
  const product = FORTUNE_PRODUCTS[kind];
  const copy = COPY[kind];
  const noun = product.noun;
  const clientKey = import.meta.env.VITE_TOSS_CLIENT_KEY as string | undefined;
  // 준비중(soon)이면 소개만 보이고 주문은 막힌다. 로컬 개발에서는 흐름 확인을 위해 열어 둔다.
  const orderable = PRODUCT_ACCESS[product.dbProduct] === 'open' || import.meta.env.DEV;

  const [step, setStep] = useState<Step>('intro');
  // 가격은 날짜로 정해진다(출시 기념가 → 정가) — 화면 단계가 바뀔 때마다 다시 계산해 자정 경계를 넘겨도 맞게 보인다.
  const price = useMemo(() => priceDisplay(product.schedule), [step, product]);
  const [draft] = useState(() => draftFields<DiaryDraft>(kind));
  const [name, setName] = useState(draft.name ?? '');
  const [phone, setPhone] = useState(draft.phone ?? '');
  const [email, setEmail] = useState(draft.email ?? '');
  const [agree, setAgree] = useState(draft.agree ?? false);
  const [age14, setAge14] = useState(draft.age14 ?? false);
  const [ageMissing, setAgeMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 오류 화면 — 문의에 쓸 주문번호, 다음 행동, 승인 재확인에 쓸 결제 정보
  const [failedOrder, setFailedOrder] = useState<string | null>(null);
  const [retry, setRetry] = useState<PaymentRetry | null>(null);
  const [payReturn, setPayReturn] = useState<{ paymentKey: string; orderId: string; amount: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ code: string; emailSent: boolean } | null>(null);
  const [infoCode, setInfoCode] = useState('');
  const [couponInput, setCouponInput] = useState(draft.couponInput ?? '');
  const [coupon, setCoupon] = useState<string | null>(draft.coupon ?? null);
  const [couponNotice, setCouponNotice] = useState<string | null>(null);
  const [couponBusy, setCouponBusy] = useState(false);
  const isFree = coupon !== null && looksLikeFreeCoupon(coupon);

  const fields = useMemo(() => toDiaryFields(userData, name, phone, email), [userData, name, phone, email]);
  const myeongsik = useMemo(() => {
    if (birthInputError(userData)) return null;
    try {
      return buildMyeongsikFromBirth(userDataToBirthForm(userData));
    } catch {
      return null;
    }
  }, [userData]);

  useEffect(() => {
    if (step === 'done') clearPurchaseDraft(kind);
    else saveDraftFields(kind, { name, phone, email, agree, age14, couponInput, coupon } satisfies DiaryDraft);
  }, [step, kind, name, phone, email, agree, age14, couponInput, coupon]);

  // 단계가 바뀌면 맨 위부터 보인다 — 긴 입력 화면 아래에 머물면 사주 확인 카드를 못 보고 결제하게 된다.
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [step]);

  const cleanUrl = () => window.history.replaceState({}, '', product.path);

  // 결제 복귀 / 정보 입력 링크 처리 (마운트 1회)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const info = (hash.get('info') || '').trim().toUpperCase();
    if (CODE_RE.test(info)) {
      setInfoCode(info);
      setStep('info');
      return;
    }
    // 무료 쿠폰 안내 글의 주소 — 코드를 미리 넣어 둔다
    const linked = hash.get('coupon') || '';
    if (looksLikeFreeCoupon(linked)) setCouponInput(normalizeFreeCoupon(linked));
    const flag = params.get('diary');
    if (flag === 'fail') {
      setStep('error');
      setError(params.get('message') || '결제가 취소되었거나 실패했어요.');
      setFailedOrder(params.get('orderId'));
      setRetry(readPending(kind) ? 'pay' : null);
      cleanUrl();
      return;
    }
    const paymentKey = params.get('paymentKey');
    const orderId = params.get('orderId');
    const amount = params.get('amount');
    if (flag === 'return' && paymentKey && orderId && amount) {
      void confirmReturn(paymentKey, orderId, Number(amount));
      return;
    }
    // 처리방침을 보고 돌아온 경우 — 입력하던 단계에서 이어 간다
    if (takeDraftResume(kind)) setStep('form');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const confirmReturn = async (paymentKey: string, orderId: string, amount: number) => {
    setStep('confirming');
    setError(null);
    setFailedOrder(orderId);
    setPayReturn({ paymentKey, orderId, amount });
    const pending = readPending(kind);
    if (!pending) {
      setRetry(null);
      setStep('error');
      setError('주문 정보를 찾을 수 없어요. 결제가 끝났다면 결제 확인 메일을 확인하시고, 문제가 있으면 문의해 주세요.');
      cleanUrl();
      return;
    }
    try {
      const res = await fetch('/api/payment/diary-confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentKey, orderId, amount, diary: pending.diary, myeongsik: pending.myeongsik, source: visitSource() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new ConfirmError(data?.message || '결제 승인에 실패했어요.', retryAfterConfirmFailure(res.status, data?.error));
      // 개인정보가 담긴 임시 보관분은 승인 즉시 지운다.
      sessionStorage.removeItem(SESSION_KEY(kind));
      cleanUrl();
      setDone({ code: data.code, emailSent: Boolean(data.emailSent || data.alreadyProcessed) });
      setStep('done');
    } catch (e) {
      const next = e instanceof ConfirmError ? e.retry : 'confirm';
      setStep('error');
      setRetry(next);
      setError(e instanceof ConfirmError ? e.message : '인터넷 연결이 끊겨 결제 결과를 받지 못했어요.');
      // 승인 여부가 불확실하면 주소를 남겨 새로고침으로도 다시 확인할 수 있게 한다.
      if (next === 'pay') cleanUrl();
    }
  };

  /** 결제창에서 돌아온 뒤 다시 결제 — 결제 전에 적은 내용을 되살려 확인 단계로 간다. */
  const backToPay = () => {
    const pending = readPending(kind);
    setError(null);
    if (!pending) {
      setStep('intro');
      return;
    }
    const d = pending.diary;
    setName(d.name);
    setPhone(d.phone);
    setEmail(d.email);
    setAgree(true); // 동의와 나이 확인을 해야만 결제창으로 넘어갈 수 있었다
    setAge14(true);
    setCoupon(pending.coupon ?? null);
    // 보관된 생년월일이 결제 때와 다르면(저장이 막힌 브라우저 등) 입력 단계부터 다시 확인한다.
    const now = toDiaryFields(userData, d.name, d.phone, d.email);
    setStep(myeongsik && JSON.stringify(now) === JSON.stringify(d) ? 'confirm' : 'form');
  };

  const openPrivacy = onOpenPrivacy
    ? () => {
        markDraftResume(kind, step);
        onOpenPrivacy();
      }
    : undefined;

  const formError = (): string | null => {
    if (!fields.name) return '이름을 입력해 주세요.';
    const birthError = birthInputError(userData);
    if (birthError) return birthError;
    if (!PHONE_RE.test(fields.phone)) return '휴대폰 번호를 확인해 주세요.';
    if (!EMAIL_RE.test(fields.email)) return '이메일 주소를 확인해 주세요.';
    if (!agree) return '개인정보 수집·이용에 동의해 주세요.';
    if (!age14) return AGE_REQUIRED;
    if (!myeongsik) return '사주 계산에 실패했어요. 입력을 확인해 주세요.';
    return null;
  };

  const goConfirm = () => {
    const err = formError();
    setError(err);
    if (err) return;
    setStep('confirm');
    if (!coupon && looksLikeFreeCoupon(couponInput)) void applyCoupon();
  };

  const postFree = async (body: object) => {
    const res = await fetch('/api/payment/diary-free', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as { code?: string; emailSent?: boolean; message?: string };
    if (!res.ok) throw new Error(data.message || '주문을 접수하지 못했어요. 잠시 후 다시 시도해 주세요.');
    return data;
  };

  const applyCoupon = async () => {
    if (looksLikeFreeCoupon(couponInput)) {
      if (couponBusy) return;
      if (kind !== 'PDF') {
        setCouponNotice(FREE_COUPON_WRONG_PRODUCT_MESSAGE);
        return;
      }
      setCouponBusy(true);
      setCouponNotice(null);
      try {
        await postFree({ coupon: couponInput, check: true });
        setCoupon(normalizeFreeCoupon(couponInput));
      } catch (e) {
        setCouponNotice(e instanceof Error ? e.message : COUPON_INVALID_MESSAGE);
      } finally {
        setCouponBusy(false);
      }
      return;
    }
    const usable = couponPercent(couponInput) !== null;
    setCoupon(usable ? PARTNER_COUPON.code : null);
    setCouponNotice(usable ? null : isPartnerCoupon(couponInput) ? COUPON_EXPIRED_MESSAGE : COUPON_INVALID_MESSAGE);
  };

  /** 무료 쿠폰 — 결제창 없이 바로 주문을 넣는다 */
  const orderFree = async () => {
    if (!myeongsik || busy) return;
    setError(null);
    setBusy(true);
    try {
      const data = await postFree({ coupon, diary: fields, myeongsik });
      if (!data.code) throw new Error('주문을 접수하지 못했어요. 잠시 후 다시 시도해 주세요.');
      setDone({ code: data.code, emailSent: Boolean(data.emailSent) });
      setStep('done');
    } catch (e) {
      setError(e instanceof Error ? e.message : '주문을 접수하지 못했어요.');
    } finally {
      setBusy(false);
    }
  };

  const requestPay = async () => {
    if (!clientKey || !myeongsik || busy) return;
    setError(null);
    setBusy(true);
    const pending: DiaryPending = { diary: fields, myeongsik, ...(coupon ? { coupon } : {}) };
    sessionStorage.setItem(SESSION_KEY(kind), JSON.stringify(pending));
    trackCharacter('pay', kind === 'DRY' ? DIARY_SOLO_SKU : product.dbProduct);
    try {
      // 주문 생성 — 서버가 지금 가격으로 금액을 고정한 주문번호를 준다(승인 때 이 금액으로 검증).
      const intentRes = await fetch('/api/payment/diary-intent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, ...(coupon ? { coupon } : {}) }),
      });
      const intent = (await intentRes.json().catch(() => ({}))) as { orderId?: string; amount?: number; message?: string };
      if (!intentRes.ok || !intent.orderId || !intent.amount) throw new Error(intent.message || '주문을 만들지 못했어요. 잠시 후 다시 시도해 주세요.');
      const toss = await loadTossPayments(clientKey);
      const payment = toss.payment({ customerKey: ANONYMOUS });
      await payment.requestPayment({
        method: 'CARD',
        amount: { currency: 'KRW', value: intent.amount },
        orderId: intent.orderId,
        orderName: product.name,
        customerEmail: fields.email,
        customerName: fields.name,
        successUrl: `${window.location.origin}${product.path}?diary=return`,
        failUrl: `${window.location.origin}${product.path}?diary=fail`,
        card: { useEscrow: false, flowMode: 'DEFAULT', useCardPoint: false, useAppCardOnly: false },
      });
    } catch (e) {
      sessionStorage.removeItem(SESSION_KEY(kind));
      setError(e instanceof Error ? e.message : '결제 요청이 중단되었어요.');
      setBusy(false);
    }
  };

  const submitInfo = async () => {
    if (busy) return;
    const birthError = birthInputError(userData);
    if (birthError) {
      setError(birthError);
      return;
    }
    if (!age14) {
      setError(null);
      setAgeMissing(true);
      return;
    }
    if (!myeongsik) {
      setError('사주 계산에 실패했어요. 입력을 확인해 주세요.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { gender, birthDate, calendar, birthTime } = fields;
      const res = await fetch('/api/code/diary-info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: infoCode, diary: { gender, birthDate, calendar, birthTime }, myeongsik }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || '정보를 저장하지 못했어요.');
      window.history.replaceState({}, '', product.path);
      setStep('infoDone');
    } catch (e) {
      setError(e instanceof Error ? e.message : '정보를 저장하지 못했어요.');
    } finally {
      setBusy(false);
    }
  };

  const privacyLink = openPrivacy ? (
    <button type="button" onClick={openPrivacy} className="underline underline-offset-2 hover:text-ink-900">
      개인정보 처리방침
    </button>
  ) : (
    '개인정보 처리방침'
  );

  return (
    <motion.div
      ref={scrollRef}
      key={kind}
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      transition={TAB_TRANSITION}
      className="absolute inset-0 overflow-y-auto hide-scrollbar bg-paper-50"
      data-theme="light"
    >
      <div className="sticky top-0 left-0 w-full h-screen pointer-events-none -mb-[100vh]">
        <PaperBackground />
      </div>

      <div className="relative px-4 py-10 md:py-14 md:px-10">
        <div className="max-w-3xl mx-auto space-y-6">
          <header className="text-center space-y-3 pt-2 pb-2">
            <h2 className="font-serif text-[28px] md:text-[36px] font-bold text-ink-900 leading-tight">{product.name}</h2>
            <p className="text-[14px] text-ink-500 leading-relaxed">
              {copy.subtitle}
            </p>
          </header>

          {(step === 'intro' || step === 'form') && looksLikeFreeCoupon(couponInput) && (
            <p className={`${PAPER_CARD} px-6 py-4 text-[14px] text-ink-900 leading-relaxed`}>
              무료 쿠폰({couponInput})을 가지고 오셨네요. 주문 정보를 입력하시면 다음 화면에서 쿠폰이 적용돼요.
            </p>
          )}

          {/* 1) 상품 소개 */}
          {step === 'intro' && (
            <>
              <section className={`${PAPER_CARD} p-6 space-y-4`}>
                <h3 className="font-serif text-[18px] font-bold text-ink-900">받으시는 것</h3>
                <ul className="space-y-2 text-[14px] text-ink-700 leading-relaxed">
                  {copy.items.map((it) => (
                    <li key={it}>{it}</li>
                  ))}
                </ul>
                <p className="text-[14px] text-ink-700 leading-relaxed">
                  {copy.files}
                </p>
                <p className="text-[14px] text-ink-700 leading-relaxed">
                  태어난 시각을 모르셔도 주문할 수 있어요. 그 경우 태어난 시각을 빼고 연·월·일만으로 만들어 드려요.
                </p>
              </section>

              <section className={`${PAPER_CARD} p-6 space-y-3`}>
                <h3 className="font-serif text-[18px] font-bold text-ink-900">받으시는 때</h3>
                <p className="text-[14px] text-ink-700 leading-relaxed">
                  매일 밤 9시까지 결제하신 주문은 그날 밤에 만들어, 다음 날 아침까지 메일로 보내 드려요. 밤 9시
                  이후 결제분은 다음 날 밤에 만들어요. 진행 상황은 결제 뒤 받으시는 사주 코드로 ‘리포트 조회’에서
                  언제든 볼 수 있어요.
                </p>
                <p className="text-[12px] text-ink-500 leading-relaxed">
                  완성된 PDF 파일은 90일 동안 보관된 뒤 자동으로 지워져요. 그 전에 내려받아 두세요.
                </p>
              </section>

              <section className={`${PAPER_CARD} p-6 space-y-3`}>
                <h3 className="font-serif text-[18px] font-bold text-ink-900">취소·환불</h3>
                {refundPolicy(kind).map((block) => (
                  <div key={block.title} className="space-y-1">
                    <p className="text-[12px] font-bold text-ink-700">{block.title}</p>
                    {block.lines.map((l) => (
                      <p key={l} className="text-[12px] text-ink-500 leading-relaxed">
                        {l}
                      </p>
                    ))}
                  </div>
                ))}
              </section>

              <section className={`${PAPER_CARD} p-6 flex items-center justify-between gap-4`}>
                <div>
                  <p className="text-[14px] font-bold text-ink-900">
                    {price.headline} <span className="text-[12px] font-normal text-ink-500">부가세 포함</span>
                  </p>
                  {price.note && <p className="text-[12px] text-ink-500 mt-1">{price.note}</p>}
                </div>
                {orderable ? (
                  <button onClick={() => setStep('form')} className="px-5 py-2.5 rounded-xl bg-ink-900 text-paper-50 text-[14px] font-bold">
                    주문하기
                  </button>
                ) : (
                  <span className="rounded-full bg-ink-300/20 text-ink-500 text-[12px] font-bold px-3 py-1.5">준비중</span>
                )}
              </section>
            </>
          )}

          {/* 2) 주문 폼 */}
          {step === 'form' && (
            <section className={`${PAPER_CARD} p-6 space-y-5`}>
              <div className="flex items-center justify-between">
                <h3 className="font-serif text-[18px] font-bold text-ink-900">주문 정보</h3>
                <button onClick={() => setStep('intro')} className="text-[12px] text-ink-500 underline">
                  상품 안내로
                </button>
              </div>
              <label className="block space-y-1">
                <span className="text-[12px] text-ink-500">이름</span>
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} className={FIELD} autoComplete="name" />
              </label>

              <BirthInputFields value={userData} onChange={setUserData} currentSeoulYear={currentSeoulYear} />

              <label className="block space-y-1">
                <span className="text-[12px] text-ink-500">휴대폰</span>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="010-1234-5678"
                  maxLength={13}
                  className={FIELD}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[12px] text-ink-500">{copy.email}</span>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  inputMode="email"
                  autoComplete="email"
                  placeholder="example@email.com"
                  maxLength={254}
                  className={FIELD}
                />
              </label>

              <div className="space-y-2 border-t border-ink-300/20 pt-4">
                <p className="text-[12px] font-bold text-ink-700">개인정보 수집·이용 동의 (필수)</p>
                <p className="text-[12px] text-ink-500 leading-relaxed">
                  수집 항목: 이름, 성별, 생년월일, 양력·음력, 태어난 시각, 휴대폰 번호, 이메일. 이용 목적: {product.name.replace('2027 ', '')}
                  제작과 전달, 주문 안내 메일 발송. 보유 기간: 완성된 PDF 파일은 90일 뒤 삭제하며, 주문 기록은 관계 법령이
                  정한 기간 동안 보관한 뒤 파기합니다. 동의하지 않으시면 {josa(noun, '을', '를')} 만들 수 없어요. 자세한 내용은 {privacyLink}을
                  확인해 주세요.
                </p>
                <label className="flex items-center gap-2 text-[14px] text-ink-900">
                  <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                  위 내용에 동의해요
                </label>
                <AgeConfirm checked={age14} onChange={setAge14} />
              </div>

              {error && <p className="text-[12px] text-red-600">{error}</p>}
              <button onClick={goConfirm} className="px-5 py-2.5 rounded-xl bg-ink-900 text-paper-50 text-[14px] font-bold">
                다음 — 사주 확인
              </button>
            </section>
          )}

          {/* 3) 명식 확인 → 결제 */}
          {step === 'confirm' && myeongsik && (
            <section className={`${PAPER_CARD} p-6 space-y-5`}>
              <BirthConfirm userData={userData} myeongsik={myeongsik} />
              <p className="text-[12px] text-ink-500 leading-relaxed">
                만세력으로 계산한 네 기둥이에요. 생년월일이나 시각이 다르면 ‘다시 입력’을 눌러 고쳐 주세요. 결제 뒤
                입력 정보가 잘못된 것을 아시면 1회에 한해 무료로 다시 만들어 드려요.
              </p>
              {error && <p className="text-[12px] text-red-600">{error}</p>}
              {!clientKey ? (
                <p className="text-[14px] text-ink-700">결제 준비 중이에요. 잠시 후 다시 이용해 주세요.</p>
              ) : (
                <>
                  <div className="space-y-1 border-t border-ink-300/20 pt-3">
                    <label htmlFor="fortune-coupon" className="block text-[12px] text-ink-500">
                      할인 코드 (선택, 쿠폰)
                    </label>
                    {coupon ? (
                      <>
                        <p className="text-[14px] text-ink-900">{isFree ? `${coupon} 무료 쿠폰이 적용되었어요.` : `${coupon} 할인이 적용되었어요.`}</p>
                        <p className="text-[12px] text-ink-500">{isFree ? '한 번만 쓸 수 있는 쿠폰이에요. 주문하시면 바로 사용됩니다.' : '첫 결제에만 쓸 수 있고 다른 할인과 함께 쓸 수 없어요.'}</p>
                      </>
                    ) : (
                      <div className="flex gap-2">
                        <input id="fortune-coupon" value={couponInput} onChange={(e) => setCouponInput(e.target.value)} maxLength={20} className={FIELD} />
                        <button
                          onClick={() => void applyCoupon()}
                          disabled={couponBusy || !couponInput.trim()}
                          className="shrink-0 px-4 py-2 rounded-xl border border-ink-300/40 text-ink-700 text-[14px] font-bold disabled:opacity-40"
                        >
                          적용
                        </button>
                      </div>
                    )}
                    {couponNotice && !coupon && <p className="text-[12px] text-red-600">{couponNotice}</p>}
                  </div>
                  <p className="text-[12px] text-ink-500 leading-relaxed border-t border-ink-300/20 pt-3">
                    {isFree
                      ? '무료 쿠폰 주문은 결제 금액이 없어요. 위 정보가 맞는지 한 번 더 확인해 주세요.'
                      : '결제 당일 밤 9시 제작이 시작된 뒤에는 전자상거래법 제17조 제2항에 따라 청약철회가 제한돼요. 제작 시작 전에는 전액 환불해 드려요. 결제하시면 위 취소·환불 규정에 동의한 것으로 봐요.'}
                  </p>
                  <button
                    onClick={() => void (isFree ? orderFree() : requestPay())}
                    disabled={busy || couponBusy}
                    className="w-full px-5 py-3 rounded-xl bg-ink-900 text-paper-50 text-[14px] font-bold disabled:opacity-40"
                  >
                    {isFree ? (busy ? '주문 접수 중...' : '맞아요, 무료로 주문하기') : busy ? '결제창 여는 중...' : `맞아요, ${coupon ? `${couponPrice(price.amount).toLocaleString('ko-KR')}원 결제하기` : price.payLabel}`}
                  </button>
                </>
              )}
              <button onClick={() => setStep('form')} className="text-[12px] text-ink-500 underline">
                다시 입력
              </button>
            </section>
          )}

          {step === 'confirming' && (
            <section className={`${PAPER_CARD} p-6`}>
              <p className="text-[14px] text-ink-700">결제를 확인하고 주문을 접수하고 있어요. 잠시만 기다려 주세요...</p>
            </section>
          )}

          {/* 4) 접수 완료 */}
          {step === 'done' && done && (
            <section className={`${PAPER_CARD} p-6 space-y-4`}>
              <h3 className="font-serif text-[18px] font-bold text-ink-900">주문이 접수됐어요</h3>
              <p className="text-[14px] text-ink-700 leading-relaxed">
                매일 밤 9시(화·목은 11시)에 만들기 시작해요. 그 전에 주문하셨으면 내일 아침까지, 지나서 주문하셨으면 모레 아침까지 {josa(noun, '을', '를')} 메일로 보내 드릴게요. 아래 사주
                코드로 ‘리포트 조회’에서 진행 상황을 볼 수 있고, {copy.doneFiles}
              </p>
              <div className="rounded-2xl border border-ink-300/40 bg-paper-50 px-5 py-4 text-center">
                <p className="text-[12px] text-ink-500">사주 코드</p>
                <p className="font-serif text-[28px] font-bold tracking-widest text-ink-900 select-all">{done.code}</p>
              </div>
              <p className="text-[12px] text-ink-500 leading-relaxed">
                {done.emailSent
                  ? '접수 확인 메일도 보내 드렸어요. 메일이 보이지 않으면 스팸함을 확인해 주세요.'
                  : '접수 확인 메일을 보내지 못했어요. 위 사주 코드를 꼭 메모해 두세요.'}
              </p>
              {onOpenLookup && (
                <button
                  onClick={() => onOpenLookup(done.code)}
                  className="px-4 py-2 rounded-xl border border-ink-300/40 text-ink-700 text-[13px] font-bold"
                >
                  진행 상황 보기
                </button>
              )}
            </section>
          )}

          {/* 정보 입력 (정보 대기 주문 — 입력 요청 메일 링크) */}
          {step === 'info' && (
            <section className={`${PAPER_CARD} p-6 space-y-5`}>
              <h3 className="font-serif text-[18px] font-bold text-ink-900">태어난 정보 입력</h3>
              <p className="text-[14px] text-ink-700 leading-relaxed">
                사주 코드 <strong className="font-bold text-ink-900">{infoCode}</strong> 주문의 {josa(noun, '을', '를')} 만들려면 태어난
                날짜와 시각이 필요해요. 입력해 주시면 그날 밤에 바로 만들어 드릴게요.
              </p>
              <BirthInputFields value={userData} onChange={setUserData} currentSeoulYear={currentSeoulYear} />
              <AgeConfirm checked={age14} onChange={setAge14} missing={ageMissing} />
              {error && <p className="text-[12px] text-red-600">{error}</p>}
              <button
                onClick={() => void submitInfo()}
                disabled={busy}
                className="px-5 py-2.5 rounded-xl bg-ink-900 text-paper-50 text-[14px] font-bold disabled:opacity-40"
              >
                {busy ? '저장 중...' : '입력 완료'}
              </button>
            </section>
          )}

          {step === 'infoDone' && (
            <section className={`${PAPER_CARD} p-6 space-y-3`}>
              <h3 className="font-serif text-[18px] font-bold text-ink-900">정보가 접수됐어요</h3>
              <p className="text-[14px] text-ink-700 leading-relaxed">
                매일 밤 9시(화·목은 11시)에 만들기 시작해요. 그 전에 주문하셨으면 내일 아침까지, 지나서 주문하셨으면 모레 아침까지 {josa(noun, '을', '를')} 메일로 보내 드릴게요.
              </p>
              {onOpenLookup && (
                <button
                  onClick={() => onOpenLookup(infoCode)}
                  className="px-4 py-2 rounded-xl border border-ink-300/40 text-ink-700 text-[13px] font-bold"
                >
                  진행 상황 보기
                </button>
              )}
            </section>
          )}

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
                setStep('intro');
              }}
            />
          )}
        </div>
      </div>
    </motion.div>
  );
}
