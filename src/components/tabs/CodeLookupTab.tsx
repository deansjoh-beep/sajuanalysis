import { SUPPORT_EMAIL, SUPPORT_REPLY_TIME } from '../../constants/support';
import { CONSULT_DAYS, CONSULT_NAME, CONSULT_OPEN, CONSULT_PRODUCT } from '../../lib/consult/plan';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { TAB_TRANSITION } from '../../constants/styles';
import { PaperBackground } from '../welcome/PaperBackground';
import { parseLifeNavSections } from '../../lib/premiumReportCore';
import type { ProductType, ReportSection } from '../../lib/premiumOrderStore';
import type { BirthFormInput, ReportAskInput } from '../../lib/runReportGeneration';
import { buildMyeongsikFromBirth, myeongsikMatches, type MyeongsikParams } from '../../lib/buildMyeongsik';
import { getWolunData, type WolunMonth } from '../../lib/manseryeok/wolun';
import { getYearlyFortuneTargetYear } from '../../lib/yearlyFortuneProducts';
import { buildReportPdfFileName, buildReportPdfHtml, stripMarkers } from '../../lib/reportPdf';
import { buildIljinCalendarHtml, buildIljinYearCalendarHtml, getMonthIljin, getNextMonthKst, getThisMonthKst } from '../../lib/iljinCalendar';
import { addSavedCode, getSavedCodes, removeSavedCode } from '../../lib/memberStore';
import LifeIndexCard from '../lifeIndex/LifeIndexCard';
import { BirthInputFields, userDataToBirthForm } from '../BirthInputFields';
import { AgeConfirm } from '../AgeConfirm';
import { CompatInputFields, type CompatPartnerForm } from '../CompatInputFields';
import { EMPTY_PARTNER, birthSummary, partnerProblem, partnerToAsk } from '../../lib/compatForm';
import { DEFAULT_USER_DATA, type UserData } from '../../types/app';
import { birthInputError } from '../../utils/birthDate';
import { getSeoulTodayParts } from '../../lib/seoulDateGanji';
import type { ReviewSource } from '../ReviewModal';
import { DiaryStatusCard } from '../diary/DiaryStatusCard';
import { REPORT_COVERS, type ReportCoverArt } from '../../lib/reportCover';
import { includesFortuneCalendar } from '../../lib/diary/products';

/** 운세 다이어리 — 리포트 생성 파이프가 아니라 밤 배치로 만들어지는 상품. 생성·복구 대상에서 뺀다. */
// 주문 대장으로 처리하는 PDF 상품(다이어리·운세 캘린더) — 리포트 자동 생성 대상이 아니다.
const isDiaryProduct = (product: string) => product === 'diary2027' || product === 'calendar2027';

// 생성 파이프(무거운 프롬프트·LLM 코드)는 필요 시에만 로드한다.
const LazyReportGenerationProgress = lazy(() => import('../report/ReportGenerationProgress'));

/**
 * 사주 코드 열람 탭 (Phase 2-4).
 * 코드 하나로 명식·주문·리포트를 조회하고(재열람), 선물 코드를 등록하며,
 * 리포트를 섹션 탭 + 월운 캘린더로 열람한다. PDF 저장 포함.
 * (절입일 .ics 카드는 고객에게 의미가 전달되지 않아 제거 — lib/jeolipIcs는 보존, 2026-09-02)
 */

const PAPER_CARD = 'rounded-3xl border border-ink-300/30 bg-white shadow-sm';

/** 일주별 표지 그림 — 못 받으면 null. 표지 때문에 PDF 저장이 막히면 안 되므로 글자 표지로 넘어간다. */
async function fetchReportCover(code: string, product: string): Promise<{ product: string; art: ReportCoverArt } | null> {
  if (!REPORT_COVERS[product]) return null;
  try {
    const res = await fetch(`/api/code/cover?code=${encodeURIComponent(code)}`, { signal: AbortSignal.timeout(10_000) });
    return res.ok ? { product, art: (await res.json()) as ReportCoverArt } : null;
  } catch {
    return null;
  }
}

// ─── API 응답 타입 (api/code.ts lookupCode와 동일 형상) ─────────────────────

interface LookupOrder {
  orderId: string;
  product: string;
  /** 판매 단위 — 신년운세 단품(yearly2027Solo)은 캘린더가 없다 */
  sku: string;
  status: string;
  amount: number;
  followupRemaining: number;
  createdAt: string;
}

interface LookupReport {
  reportId: string;
  product: string;
  content: string;
  createdAt: string;
  expiresAt: string;
}

interface LookupResult {
  found: boolean;
  giftPending: boolean;
  myeongsik: MyeongsikParams | null;
  orders: LookupOrder[];
  reports: LookupReport[];
  regenerable: Array<{ orderId: string; product: string }>;
  newYearDiscountPercent: number | null;
  /** 무료 제공 시기 발급 코드의 1년 유효기간 경과 — true면 나머지 필드는 비어 온다 */
  codeExpired: boolean;
  /** 코드 만료 시각(ISO) — 유료 구매 이력 보유 코드는 null(무기한) */
  codeExpiresAt: string | null;
}

const PRODUCT_LABEL: Record<string, string> = {
  premium: '인생가이드북',
  yearly2027: '2027 신년운세 리포트',
  yearly2027Solo: '2027 신년운세 리포트 (단품)',
  yearly2026: '2026 일년운세 리포트',
  jobCareer: '직업·재물운 리포트',
  loveMarriage: '연애·결혼운 가이드북',
  compat: '궁합 리포트',
  diary2027: '2027 신년운세 종합 묶음',
  diary2027Solo: '2027 운세다이어리',
  calendar2027: '2027 운세캘린더',
  [CONSULT_PRODUCT]: CONSULT_NAME,
};

const STATUS_LABEL: Record<string, string> = {
  paid: '결제 완료',
  generated: '리포트 생성됨',
  refunded: '환불됨',
};

const CODE_INPUT_PATTERN = /^[A-Za-z0-9]{2}-?[A-Za-z0-9]{6}$/;

// ─── 리포트 본문 렌더 헬퍼 (구조 마커 제거는 lib/reportPdf의 stripMarkers 공용) ──

/** **강조** 만 지원하는 단순 텍스트 렌더 */
function TextBlock({ text }: { text: string }) {
  const paragraphs = stripMarkers(text)
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  return (
    <div className="space-y-3">
      {paragraphs.map((para, i) => (
        <p key={i} className="text-[14px] leading-relaxed text-ink-700 whitespace-pre-line">
          {para.split(/(\*\*[^*]+\*\*)/g).map((chunk, j) =>
            chunk.startsWith('**') && chunk.endsWith('**') ? (
              <strong key={j} className="font-bold text-ink-900">{chunk.slice(2, -2)}</strong>
            ) : (
              chunk
            ),
          )}
        </p>
      ))}
    </div>
  );
}

// ─── 월운 캘린더 (절입일 기준 월 구분 표기) ─────────────────────────────────

const MONTH_BLOCK_RE = /\[\s*MONTH_START\s*\]\s*([\s\S]*?)\s*\[\s*MONTH_CONTENT\s*\]([\s\S]*?)\[\s*MONTH_END\s*\]/g;

function fmtKstDay(iso: string): string {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function MonthCalendar({ content, sajuYear }: { content: string; sajuYear: number }) {
  const months = useMemo(() => {
    const blocks: Array<{ title: string; body: string }> = [];
    for (const m of content.matchAll(MONTH_BLOCK_RE)) {
      blocks.push({ title: m[1].trim().split('\n')[0], body: m[2].trim() });
    }
    return blocks;
  }, [content]);
  // 리포트 월블록은 양력 1~12월(己丑/축월부터)인데 getWolunData(Y)는 사주년(입춘, 庚寅/인월부터
  // 이듬해 축월까지)이라, 양력 1월의 축월은 직전 사주년(Y-1)에 속한다. 두 해 월운을 합쳐 12개월을
  // 모두 커버한다(간지가 겹치지 않아 find로 안전하게 매칭됨).
  const wolun: WolunMonth[] = useMemo(
    () => [...getWolunData(sajuYear), ...getWolunData(sajuYear - 1)],
    [sajuYear],
  );
  const [open, setOpen] = useState<number | null>(null);

  if (months.length === 0) return <TextBlock text={content} />;

  return (
    <div className="space-y-3">
      <p className="text-[12px] text-ink-500">
        사주의 달은 매월 1일이 아니라 절입일에 바뀝니다. 각 달의 구간을 절입 기준으로 표기했습니다.
      </p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {months.map((block, i) => {
          // 절입 구간은 인덱스가 아니라 간지로 매칭한다. 리포트 월블록은 양력월(1월=己丑/축월)부터,
          // getWolunData는 사주년(입춘=庚寅/인월)부터라 시작 월이 한 칸 어긋나므로, 인덱스로 짝지으면
          // 각 달의 절입이 한 달씩 밀린다. 제목에 든 간지(예: '甲午')로 정확히 찾는다(없으면 표기 생략).
          const w = wolun.find((x) => block.title.includes(x.ganzhi));
          return (
            <div key={i} className={`${PAPER_CARD} p-4`}>
              <button className="w-full text-left" onClick={() => setOpen(open === i ? null : i)}>
                {w && (
                  <p className="text-[12px] text-ink-500">
                    {w.jeolName} {fmtKstDay(w.startKstISO)} ~ {fmtKstDay(w.endKstISO)} · {w.ganzhi}월
                  </p>
                )}
                <p className="text-[14px] font-bold text-ink-900 mt-1">{stripMarkers(block.title)}</p>
              </button>
              {open === i && (
                <div className="mt-3 border-t border-ink-300/20 pt-3">
                  <TextBlock text={block.body} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── 생년월일 입력 공용 필드 (선물 리딤 · 미생성 복구 공유) ─────────────────
// 랜딩·결제와 동일한 공용 컴포넌트(BirthInputFields)를 그대로 사용한다 —
// 결제 때 입력한 값을 같은 UI로 재현할 수 있고, 음력 윤달도 입력 가능하다.

function BirthFields({ birth, onChange }: { birth: UserData; onChange: (u: UserData) => void }) {
  return (
    <BirthInputFields value={birth} onChange={onChange} currentSeoulYear={getSeoulTodayParts().year} />
  );
}

// ─── 선물 코드 등록 폼 ──────────────────────────────────────────────────────

function GiftRedeemForm({ code, onRedeemed }: { code: string; onRedeemed: (birth: BirthFormInput) => void }) {
  const [birth, setBirth] = useState<UserData>(DEFAULT_USER_DATA);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [age14, setAge14] = useState(false);
  const [ageMissing, setAgeMissing] = useState(false);

  const submit = async () => {
    const birthError = birthInputError(birth);
    if (birthError) {
      setError(birthError);
      return;
    }
    if (!age14) {
      setError(null);
      setAgeMissing(true);
      return;
    }
    // 등록은 되돌릴 수 없으므로(코드당 1회) 선택값을 한 번 확인받는다 — 셀렉트 폼은 기본값 그대로 제출될 수 있다.
    const calLabel = birth.calendarType === 'solar' ? '양력' : birth.calendarType === 'lunar' ? '음력(평)' : '음력(윤)';
    if (
      !window.confirm(
        `${calLabel} ${birth.birthYear}년 ${birth.birthMonth}월 ${birth.birthDay}일` +
          `${birth.unknownTime ? ' (생시 모름)' : ` ${birth.birthHour}시 ${birth.birthMinute}분`}, ` +
          `${birth.gender === 'M' ? '남자' : '여자'} 사주로 등록합니다. 한 번 등록하면 변경할 수 없습니다. 맞습니까?`
      )
    ) {
      return;
    }
    const birthForm = userDataToBirthForm(birth);
    setBusy(true);
    setError(null);
    try {
      const myeongsik = buildMyeongsikFromBirth(birthForm);
      const res = await fetch('/api/code/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, myeongsik }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.message || '등록에 실패했습니다.');
      // 생년월일이 메모리에 있는 유일한 시점 — 생성 파이프로 그대로 넘긴다.
      onRedeemed(birthForm);
    } catch (e) {
      setError(e instanceof Error ? e.message : '등록에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={`${PAPER_CARD} p-6 space-y-4`}>
      <h3 className="font-serif text-[18px] font-bold text-ink-900">선물 코드 등록</h3>
      <p className="text-[14px] text-ink-500 leading-relaxed">
        이 코드는 아직 사주가 등록되지 않은 선물 코드입니다. 생년월일과 태어난 시간을 입력하면
        코드에 사주가 등록되고 리포트를 받을 수 있습니다. 한 번 등록하면 변경할 수 없습니다.
      </p>
      <BirthFields birth={birth} onChange={setBirth} />
      <AgeConfirm checked={age14} onChange={setAge14} missing={ageMissing} />
      {error && <p className="text-[12px] text-red-600">{error}</p>}
      <button
        onClick={submit}
        disabled={busy}
        className="px-5 py-2.5 rounded-xl bg-ink-900 text-paper-50 text-[14px] font-bold disabled:opacity-40"
      >
        {busy ? '등록 중...' : '사주 등록하기'}
      </button>
    </section>
  );
}

// ─── 리포트 다시 만들기 폼 (생성 중 이탈 복구 · 72시간 만료 뒤 재생성) ─────────

/**
 * status='paid'인데 리포트가 없는 주문 — 결제 확정 직후 브라우저 이탈 등으로 생성이
 * 완료되지 못한 경우다. 서버에 생년월일 원문이 없으므로(개인정보 무저장) 재입력을 받아
 * 등록된 명식(간지)과 일치하는지 검증한 뒤, 추가 결제 없이 생성을 다시 시작한다.
 * expired: 72시간이 지나 본문이 파기된 주문 — 같은 절차로 고객이 직접 다시 만든다.
 */
function RecoverGenerationForm({
  order,
  expired = false,
  storedMyeongsik,
  onVerified,
}: {
  order: { product: string };
  expired?: boolean;
  storedMyeongsik: MyeongsikParams;
  onVerified: (birth: BirthFormInput, ask?: ReportAskInput) => void;
}) {
  const [birth, setBirth] = useState<UserData>(DEFAULT_USER_DATA);
  // 궁합은 상대 정보도 다시 받는다 — 서버에 남기지 않으므로 결제 때와 같은지는 확인할 수 없어 한 번 더 묻는다.
  const isCompat = order.product === 'compat';
  const [partner, setPartner] = useState<CompatPartnerForm>(EMPTY_PARTNER);
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const birthError = birthInputError(birth);
    if (birthError) {
      setError(birthError);
      return;
    }
    setError(null);
    const birthForm = userDataToBirthForm(birth);
    let entered: MyeongsikParams;
    try {
      entered = buildMyeongsikFromBirth(birthForm);
    } catch {
      setError('사주 계산에 실패했습니다. 입력을 확인해 주세요.');
      return;
    }
    if (!myeongsikMatches(storedMyeongsik, entered)) {
      setError('입력한 생년월일이 이 코드에 등록된 명식과 일치하지 않습니다. 결제 때 입력한 정보와 동일하게 입력해 주세요.');
      return;
    }
    if (isCompat) {
      const problem = partnerProblem(partner);
      if (problem) {
        setError(problem);
        return;
      }
      if (!window.confirm(`상대는 ${birthSummary(partner.birth)}입니다. 리포트를 만든 뒤에는 상대를 바꿀 수 없습니다. 맞습니까?`)) return;
      onVerified(birthForm, partnerToAsk(partner));
      return;
    }
    onVerified(birthForm);
  };

  return (
    <section className={`${PAPER_CARD} p-6 space-y-4`}>
      <h3 className="font-serif text-[18px] font-bold text-ink-900">
        {PRODUCT_LABEL[order.product] ?? order.product} — {expired ? '다시 만들기' : '리포트가 아직 생성되지 않았습니다'}
      </h3>
      <p className="text-[14px] text-ink-500 leading-relaxed">
        {expired
          ? '추가 결제 없이 새로 만들어 드립니다. 새로 쓰는 글이라 전에 보신 내용과 표현이 조금 다를 수 있고, 다시 72시간 동안 볼 수 있습니다. '
          : '결제는 정상 완료되었지만, 생성 도중 창이 닫히는 등의 이유로 리포트가 만들어지지 않았습니다. 추가 결제 없이 지금 바로 생성할 수 있습니다. '}
        개인정보를 저장하지 않는 원칙 때문에 생년월일을
        한 번 더 입력해 주세요. 등록된 명식과 일치하는지 확인한 뒤 생성이 시작됩니다.
      </p>
      {isCompat && <p className="text-[14px] font-bold text-ink-900">내 생년월일시</p>}
      <BirthFields birth={birth} onChange={setBirth} />
      {isCompat && (
        <div className="border-t border-ink-300/20 pt-4">
          <CompatInputFields value={partner} onChange={setPartner} currentSeoulYear={getSeoulTodayParts().year} />
        </div>
      )}
      {error && <p className="text-[12px] text-red-600">{error}</p>}
      <button
        onClick={submit}
        className="px-5 py-2.5 rounded-xl bg-ink-900 text-paper-50 text-[14px] font-bold"
      >
        {expired ? '확인하고 다시 만들기' : '확인하고 리포트 생성하기'}
      </button>
    </section>
  );
}

// ─── 베타 피드백 폼 (리포트 말미) ────────────────────────────────────────────

/** ⛔ 문항·선택지는 OWNER 확정 전 임시안 — 서버(db/feedback.ts)의 허용값과 동일하게 유지할 것 */
const FEEDBACK_QUESTIONS: Array<{ key: string; label: string; options: string[] }> = [
  { key: 'accuracy', label: '해석이 실제와 얼마나 맞았나요?', options: ['잘 맞았다', '보통이다', '잘 맞지 않았다'] },
  { key: 'bestSection', label: '가장 유익했던 부분은?', options: ['총운·큰 흐름', '월별·시기 조언', '실행 체크리스트', '기타'] },
  { key: 'recommend', label: '주변에 추천할 의향이 있나요?', options: ['추천하겠다', '보통이다', '추천하지 않겠다'] },
];

function FeedbackForm({
  code,
  product,
  onWriteReview,
}: {
  code: string;
  product: string;
  /** 공개 후기 작성 모달 열기 — 제출 완료 후에만 안내한다(익명 피드백과 별개 절차). */
  onWriteReview?: (source: ReviewSource) => void;
}) {
  const [rating, setRating] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (rating < 1) {
      setError('별점을 선택해 주세요.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/code/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, product, rating, answers, comment }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.message || '제출에 실패했습니다.');
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : '제출에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <section className={`${PAPER_CARD} p-6 space-y-4`}>
        <p className="text-[14px] text-ink-700">소중한 의견 감사합니다. 더 나은 풀이로 보답하겠습니다.</p>
        {onWriteReview && (
          <div className="border-t border-ink-300/20 pt-4 space-y-3">
            <p className="text-[14px] text-ink-700 leading-relaxed">
              방금 남기신 의견은 품질 개선에만 쓰이는 익명 응답입니다. 다른 분들께도 도움이 되도록,
              사이트에 공개되는 후기를 따로 남겨주시겠어요?
            </p>
            <p className="text-[12px] text-ink-500 leading-relaxed">
              공개 후기는 닉네임과 함께 첫 화면에 실립니다.
            </p>
            <button
              onClick={() => onWriteReview('lookup-feedback')}
              className="px-5 py-2.5 rounded-xl border border-ink-300/40 text-ink-700 text-[14px] font-bold"
            >
              후기 남기기
            </button>
          </div>
        )}
      </section>
    );
  }

  return (
    <section className={`${PAPER_CARD} p-6 space-y-5`}>
      <div>
        <h3 className="font-serif text-[18px] font-bold text-ink-900">리포트는 어떠셨나요?</h3>
        <p className="text-[12px] text-ink-500 mt-1">
          응답은 코드 기준으로 익명 수집되며, 풀이 품질 개선에만 사용됩니다. 서술란에 개인정보는 적지 말아 주세요.
        </p>
      </div>

      <div className="flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            onClick={() => setRating(n)}
            aria-label={`${n}점`}
            className={`text-[22px] leading-none ${n <= rating ? 'text-seal' : 'text-ink-300/50'}`}
          >
            ★
          </button>
        ))}
        {rating > 0 && <span className="ml-2 text-[12px] text-ink-500">{rating}점</span>}
      </div>

      {FEEDBACK_QUESTIONS.map((q) => (
        <div key={q.key} className="space-y-2">
          <p className="text-[14px] text-ink-900">{q.label}</p>
          <div className="flex flex-wrap gap-2">
            {q.options.map((opt) => (
              <button
                key={opt}
                onClick={() => setAnswers((prev) => ({ ...prev, [q.key]: opt }))}
                className={`px-3 py-1.5 rounded-xl text-[13px] font-bold transition-all ${
                  answers[q.key] === opt ? 'bg-ink-900 text-paper-50' : 'border border-ink-300/40 text-ink-700'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>
      ))}

      <textarea
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder="자유롭게 남기고 싶은 말이 있다면 적어주세요 (선택)"
        rows={3}
        className="w-full rounded-xl border border-ink-300/40 bg-white px-3 py-2 text-[14px] text-ink-900"
      />

      {error && <p className="text-[12px] text-red-600">{error}</p>}
      <button
        onClick={submit}
        disabled={busy}
        className="px-5 py-2.5 rounded-xl bg-ink-900 text-paper-50 text-[14px] font-bold disabled:opacity-40"
      >
        {busy ? '제출 중...' : '의견 보내기'}
      </button>
    </section>
  );
}

// ─── 메인 탭 ────────────────────────────────────────────────────────────────

export default function CodeLookupTab({
  initialCode,
  onWriteReview,
  memberUid,
  memberName,
  onRequestLogin,
  onStartConsult,
}: {
  initialCode?: string;
  onWriteReview?: (source: ReviewSource) => void;
  /** 로그인한 회원의 uid — 코드 보관(옵트인) 기능 노출 조건 */
  memberUid?: string | null;
  /** 로그인한 회원의 표시 이름 — PDF 저장 파일명에만 쓰인다(서버로 전송하지 않음) */
  memberName?: string | null;
  onRequestLogin?: () => void;
  /** 이 코드로 상담 시작 — 실패하면 보일 문장을 돌려준다 */
  onStartConsult?: (code: string) => Promise<string | null>;
} = {}) {
  const [consultBusy, setConsultBusy] = useState(false);
  const [consultError, setConsultError] = useState<string | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [code, setCode] = useState('');
  const [result, setResult] = useState<LookupResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeReportIdx, setActiveReportIdx] = useState(0);
  const [pdfBusy, setPdfBusy] = useState(false);
  // PDF 저장 직후 저장 위치 안내를 노출한다(요청 시점에만).
  const [pdfSaved, setPdfSaved] = useState(false);
  const [iljinBusy, setIljinBusy] = useState(false);
  const [iljinSaved, setIljinSaved] = useState(false);
  const [yearIljinBusy, setYearIljinBusy] = useState(false);
  const [yearIljinSaved, setYearIljinSaved] = useState<number | null>(null);
  // 계정에 보관한 코드 목록 (옵트인 — 로그인 회원만)
  const [savedCodes, setSavedCodes] = useState<string[]>([]);
  const [saveBusy, setSaveBusy] = useState(false);
  // 리딤/복구 직후 생성 대기 상태 — 생년월일이 메모리에 있는 세션에서만 유효.
  const [pendingGen, setPendingGen] = useState<{ birth: BirthFormInput; ask?: ReportAskInput; orderId: string; product: ProductType; autoStart?: boolean } | null>(null);
  // 만료된 리포트 중 고객이 다시 만들기로 고른 주문
  const [regenOrderId, setRegenOrderId] = useState<string | null>(null);
  // 생성 직후 자동 진입(initialCode) 시 조회가 끝나면 리포트 섹션으로 바로 스크롤한다.
  // 뷰포트가 페이지 상단(코드 입력·명식 카드)에 머물면 리포트가 안 보여 "한 번 더 눌러야
  // 나온다"로 느껴지기 때문. 수동 조회에는 적용하지 않는다.
  const [pendingAutoScroll, setPendingAutoScroll] = useState(false);
  const reportViewRef = useRef<HTMLElement | null>(null);

  const normalized = codeInput.trim().toUpperCase().replace(/^([A-Z0-9]{2})([A-Z0-9]{6})$/, '$1-$2');

  const lookup = async (target: string): Promise<LookupResult | null> => {
    setLoading(true);
    setError(null);
    setResult(null);
    setRegenOrderId(null);
    try {
      const res = await fetch(`/api/code?code=${encodeURIComponent(target)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data?.message || '조회에 실패했습니다.');
      setCode(target);
      setResult(data as LookupResult);
      setActiveReportIdx(0);
      return data as LookupResult;
    } catch (e) {
      setError(e instanceof Error ? e.message : '조회에 실패했습니다.');
      return null;
    } finally {
      setLoading(false);
    }
  };

  // 리포트 생성 직후 자동 진입(App handleReportReady) — 코드를 채우고 클릭 없이 바로 조회한다.
  useEffect(() => {
    if (initialCode) {
      setCodeInput(initialCode);
      setPendingAutoScroll(true);
      void lookup(initialCode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 자동 진입 조회가 끝나 리포트 섹션이 마운트되면 그 위치로 즉시 이동한다.
  // (중첩 스크롤 컨테이너에서는 smooth 동작이 무시돼 즉시 이동으로 처리한다.)
  useEffect(() => {
    if (!pendingAutoScroll || !result) return;
    if (result.reports.length > 0) {
      reportViewRef.current?.scrollIntoView({ block: 'start' });
    }
    setPendingAutoScroll(false);
  }, [pendingAutoScroll, result]);

  // 로그인 상태가 확인되면 계정에 보관된 코드 목록을 불러온다(실패는 무시 — 부가 기능).
  useEffect(() => {
    if (!memberUid) {
      setSavedCodes([]);
      return;
    }
    let cancelled = false;
    getSavedCodes(memberUid)
      .then((codes) => {
        if (!cancelled) setSavedCodes(codes);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [memberUid]);

  const isCodeSaved = Boolean(code) && savedCodes.includes(code);

  const toggleSaveCode = async () => {
    if (!memberUid || !code) return;
    setSaveBusy(true);
    try {
      if (isCodeSaved) {
        await removeSavedCode(memberUid, code);
        setSavedCodes((prev) => prev.filter((c) => c !== code));
      } else {
        await addSavedCode(memberUid, code);
        setSavedCodes((prev) => [...prev, code]);
      }
    } catch {
      setError('코드 보관 상태를 바꾸지 못했습니다. 잠시 후 다시 시도해 주세요.');
    } finally {
      setSaveBusy(false);
    }
  };

  // 리딤 성공 → 재조회로 주문 확보 → 리포트 없는 주문이면 생성 단계로 진입.
  const handleRedeemed = async (birth: BirthFormInput) => {
    const data = await lookup(code);
    if (!data) return;
    const hasReport = (product: string) => data.reports.some((r) => r.product === product);
    const target = data.orders.find((o) => o.status !== 'refunded' && !isDiaryProduct(o.product) && !hasReport(o.product));
    // 궁합은 상대 정보가 더 필요하다 — 아래 복구 폼(recoverTarget)이 나와 상대를 함께 받는다.
    if (target && target.product !== 'compat') {
      setPendingGen({ birth, orderId: target.orderId, product: target.product as ProductType });
    }
  };

  const handleGenerated = () => {
    setPendingGen(null);
    void lookup(code);
  };

  const submit = () => {
    if (!CODE_INPUT_PATTERN.test(codeInput.trim())) {
      setError('코드 형식이 올바르지 않습니다. (예: HW-3F9K2A)');
      return;
    }
    lookup(normalized);
  };

  // 신년운세에 포함된 14쪽 운세 캘린더(밤 배치)가 대장에 있는지 — 포함되기 전 주문(false)에만 예전 12쪽 일진 캘린더를 보인다.
  const [calendarFound, setCalendarFound] = useState<{ code: string; found: boolean | null } | null>(null);
  const hasIncludedCalendar = Boolean(result?.orders.some((o) => includesFortuneCalendar(o.sku) && o.status !== 'refunded'));
  const hasDiaryOrder = Boolean(result?.orders.some((o) => isDiaryProduct(o.product) && o.status !== 'refunded'));

  // 결제 완료(paid) 상태로 남아 있는데 리포트가 없는 주문 = 생성 중 이탈로 미생성.
  // regenerable(generated 후 만료)과 구분되는 무료 복구 대상.
  const recoverTarget = useMemo(() => {
    if (!result || result.giftPending || !result.myeongsik) return null;
    return (
      result.orders.find(
        (o) => o.status === 'paid' && !isDiaryProduct(o.product) && o.product !== CONSULT_PRODUCT && !result.reports.some((r) => r.product === o.product),
      ) ?? null
    );
  }, [result]);

  const regenTarget = result?.regenerable.find((r) => r.orderId === regenOrderId) ?? null;

  const activeReport = result?.reports[activeReportIdx] ?? null;
  // 표지(cover)·빈 섹션은 화면 열람에서 제외한다(표지는 PDF 전용).
  const sections: ReportSection[] = useMemo(
    () =>
      activeReport
        ? parseLifeNavSections(activeReport.content, []).filter(
            (s) => s.id !== 'cover' && Boolean(stripMarkers(s.summary) || stripMarkers(s.content)),
          )
        : [],
    [activeReport],
  );
  const sectionRefs = useRef<(HTMLDivElement | null)[]>([]);
  const scrollToSection = (i: number) => {
    // 중첩 스크롤 컨테이너에서는 smooth 동작이 무시돼 즉시 이동으로 처리한다.
    sectionRefs.current[i]?.scrollIntoView({ block: 'start' });
  };

  const downloadPdf = async () => {
    if (!result || !activeReport) return;
    setPdfBusy(true);
    setPdfSaved(false);
    try {
      const html = buildReportPdfHtml({
        code,
        productLabel: PRODUCT_LABEL[activeReport.product] ?? '사주 리포트',
        myeongsik: result.myeongsik,
        sections,
        cover: await fetchReportCover(code, activeReport.product),
      });
      // 서버로 보내는 fileName은 종전대로 코드 기반 — 회원 이름은 서버·스토리지에 남기지 않는다.
      const res = await fetch('/api/generate-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, html, fileName: `사주리포트_${code.replace(/[^A-Z0-9-]/g, '')}` }),
      });
      if (!res.ok) throw new Error('PDF 생성에 실패했습니다. 잠시 후 다시 시도해 주세요.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = buildReportPdfFileName(memberName, result.myeongsik, code);
      a.click();
      URL.revokeObjectURL(url);
      setPdfSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'PDF 생성에 실패했습니다.');
    } finally {
      setPdfBusy(false);
    }
  };

  // 이번 달·다음 달 일진 캘린더 (무료 부가) — 구매 이력(환불 제외) 보유 코드에만 제공. 고객이 선택.
  const iljinEligible = useMemo(
    () => Boolean(result?.myeongsik) && (result?.orders.some((o) => o.status !== 'refunded') ?? false),
    [result],
  );
  const [iljinTarget, setIljinTarget] = useState<'current' | 'next'>('next');
  const iljinTargetMonth = iljinTarget === 'current' ? getThisMonthKst() : getNextMonthKst();

  // 연간(신년) 운세 구매 코드 — 상품이 가리키는 해의 열두 달 전체 일진 캘린더(12p)를 한 PDF로 제공 (환불 제외).
  const yearIljinYears = useMemo(() => {
    if (!result?.myeongsik) return [] as number[];
    const years = result.orders
      .filter((o) => o.status !== 'refunded')
      .filter((o) => !includesFortuneCalendar(o.sku) || (calendarFound?.code === code && calendarFound.found === false))
      .map((o) => getYearlyFortuneTargetYear(o.sku)) // 단품은 연간 캘린더 없음
      .filter((y): y is number => y !== null);
    return Array.from(new Set(years)).sort((a, b) => b - a);
  }, [result, calendarFound, code]);

  const downloadYearIljin = async (year: number) => {
    if (!result?.myeongsik) return;
    setYearIljinBusy(true);
    setYearIljinSaved(null);
    try {
      const html = buildIljinYearCalendarHtml(year, result.myeongsik, code);
      const res = await fetch('/api/generate-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, html, fileName: `일진캘린더_${year}년_12개월_${code.replace(/[^A-Z0-9-]/g, '')}` }),
      });
      if (!res.ok) throw new Error('연간 일진 캘린더 생성에 실패했습니다. 잠시 후 다시 시도해 주세요.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `일진캘린더_${year}년_12개월_${code}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      setYearIljinSaved(year);
    } catch (e) {
      setError(e instanceof Error ? e.message : '연간 일진 캘린더 생성에 실패했습니다.');
    } finally {
      setYearIljinBusy(false);
    }
  };

  const downloadIljin = async () => {
    if (!result?.myeongsik) return;
    setIljinBusy(true);
    setIljinSaved(false);
    try {
      const { year, month } = iljinTargetMonth;
      const dayPillar = result.myeongsik.pillars.day;
      // 명식 전체를 넘긴다 — 등급에 원국 강약·용신과 대운·세운·월운까지 반영된다.
      const html = buildIljinCalendarHtml(getMonthIljin(year, month, result.myeongsik), dayPillar, code);
      const res = await fetch('/api/generate-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, html, fileName: `일진캘린더_${year}년${month}월_${code.replace(/[^A-Z0-9-]/g, '')}` }),
      });
      if (!res.ok) throw new Error('일진 캘린더 생성에 실패했습니다. 잠시 후 다시 시도해 주세요.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `일진캘린더_${year}년${month}월_${code}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      setIljinSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : '일진 캘린더 생성에 실패했습니다.');
    } finally {
      setIljinBusy(false);
    }
  };

  const expiresIn = (iso: string): string => {
    const hours = Math.max(0, Math.floor((new Date(iso).getTime() - Date.now()) / 3_600_000));
    return hours >= 24 ? `${Math.floor(hours / 24)}일 ${hours % 24}시간` : `${hours}시간`;
  };

  return (
    <motion.div
      key="lookup"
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
            <h2 className="font-serif text-[28px] md:text-[36px] font-bold text-ink-900 leading-tight">리포트 조회</h2>
            <p className="text-[14px] text-ink-500 leading-relaxed">
              구매 시 받은 사주 코드로 리포트를 다시 열람하세요. 코드가 유일한 열쇠입니다.
            </p>
          </header>

          {/* 코드 입력 */}
          <section className={`${PAPER_CARD} p-6`}>
            <div className="flex gap-2">
              <input
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && submit()}
                placeholder="예: HW-3F9K2A"
                className="flex-1 rounded-xl border border-ink-300/40 bg-white px-4 py-3 text-[14px] tracking-widest uppercase text-ink-900"
              />
              <button
                onClick={submit}
                disabled={loading}
                className="px-5 py-3 rounded-xl bg-ink-900 text-paper-50 text-[14px] font-bold disabled:opacity-40"
              >
                {loading ? '조회 중...' : '조회'}
              </button>
            </div>
            {error && <p className="mt-3 text-[12px] text-red-600">{error}</p>}

            {/* 계정에 보관된 코드 — 분실 대비 옵트인 보관함 */}
            {memberUid && savedCodes.length > 0 && (
              <div className="mt-4 border-t border-ink-300/20 pt-4">
                <p className="text-[12px] text-ink-500">내 계정에 보관된 코드</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {savedCodes.map((c) => (
                    <button
                      key={c}
                      onClick={() => {
                        setCodeInput(c);
                        void lookup(c);
                      }}
                      className="px-3 py-1.5 rounded-xl border border-ink-300/40 text-ink-700 text-[13px] font-bold tracking-wider"
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* 코드 만료 — 무료 제공 시기 발급 코드는 1년 유효 */}
          {result && result.codeExpired && (
            <section className={`${PAPER_CARD} p-6`}>
              <p className="text-[14px] text-ink-700 leading-relaxed">
                무료 제공 기간에 발급된 코드는 발급일로부터 1년간 유효합니다. 이 코드는{' '}
                {result.codeExpiresAt
                  ? `${new Date(result.codeExpiresAt).toLocaleDateString('ko-KR')}에 만료되었습니다.`
                  : '만료되었습니다.'}{' '}
                새 리포트가 필요하시면 ‘리포트 받기’에서 다시 발급받아 주세요.
              </p>
            </section>
          )}

          {/* 운세 다이어리 주문 — 진행 상태·내려받기. 정보 대기(명식 없음) 주문도 선물 등록 폼 대신 이 카드를 본다. */}
          {result && !result.codeExpired && (hasDiaryOrder || hasIncludedCalendar) && (
            <DiaryStatusCard code={code} optional={!hasDiaryOrder} onFound={(found) => setCalendarFound({ code, found })} />
          )}

          {result && !result.codeExpired && result.giftPending && !hasDiaryOrder && <GiftRedeemForm code={code} onRedeemed={handleRedeemed} />}

          {pendingGen && (
            <Suspense
              fallback={
                <section className={`${PAPER_CARD} p-6`}>
                  <p className="text-[14px] text-ink-500">생성 도구를 불러오는 중...</p>
                </section>
              }
            >
              <LazyReportGenerationProgress
                code={code}
                orderId={pendingGen.orderId}
                product={pendingGen.product}
                birth={pendingGen.birth}
                ask={pendingGen.ask}
                autoStart={pendingGen.autoStart}
                onComplete={handleGenerated}
              />
            </Suspense>
          )}

          {result && !result.codeExpired && !result.giftPending && (
            <>
              {/* 명식 + 주문 요약 */}
              <section className={`${PAPER_CARD} p-6 space-y-4`}>
                {result.myeongsik && (
                  <div>
                    <p className="text-[12px] text-ink-500">등록된 명식</p>
                    <p className="font-serif text-[18px] font-bold text-ink-900 tracking-wider mt-1">
                      {result.myeongsik.pillars.year}년 {result.myeongsik.pillars.month}월 {result.myeongsik.pillars.day}일{' '}
                      {result.myeongsik.pillars.hour ?? '시간 미상'}
                    </p>
                    <p className="text-[12px] text-ink-500 mt-1">
                      대운수 {result.myeongsik.daeunsu} · {result.myeongsik.daeunDirection === 'forward' ? '순행' : '역행'}
                    </p>
                    {onStartConsult && (
                      <button
                        onClick={async () => {
                          setConsultBusy(true);
                          setConsultError(null);
                          const message = await onStartConsult(code);
                          if (!message) return;
                          setConsultError(message);
                          setConsultBusy(false);
                        }}
                        disabled={consultBusy}
                        className="mt-3 px-5 py-2.5 rounded-xl bg-ink-900 text-paper-50 text-[14px] font-bold disabled:opacity-40"
                      >
                        {consultBusy ? '불러오는 중...' : '이 사주로 상담하기'}
                      </button>
                    )}
                    {consultError && <p className="mt-2 text-[14px] text-rose-600">{consultError}</p>}
                  </div>
                )}
                <div className="space-y-2">
                  {result.orders.map((o) => (
                    <div key={o.orderId} className="flex items-center justify-between border-t border-ink-300/20 pt-2">
                      <div>
                        <p className="text-[14px] text-ink-900">{PRODUCT_LABEL[o.sku] ?? PRODUCT_LABEL[o.product] ?? o.product}</p>
                        <p className="text-[12px] text-ink-500">
                          {isDiaryProduct(o.product)
                            ? (STATUS_LABEL[o.status] ?? o.status)
                            : o.product === CONSULT_PRODUCT
                              ? o.status === 'refunded' ? STATUS_LABEL.refunded : `첫 상담부터 ${CONSULT_DAYS}일`
                              : `${STATUS_LABEL[o.status] ?? o.status}${CONSULT_OPEN && o.followupRemaining > 0 ? ` · 상담 질문 ${o.followupRemaining}회 남음` : ''}`}
                        </p>
                      </div>
                      <p className="text-[12px] text-ink-500">{new Date(o.createdAt).toLocaleDateString('ko-KR')}</p>
                    </div>
                  ))}
                  {result.orders.length === 0 && (
                    <p className="text-[14px] text-ink-500">아직 구매 내역이 없습니다.</p>
                  )}
                </div>
                {result.newYearDiscountPercent != null && (
                  <p className="text-[12px] text-ink-500 border-t border-ink-300/20 pt-3">
                    재구매 혜택: 리포트 결제 화면에 이 코드를 입력하시면 {result.newYearDiscountPercent}% 할인됩니다.
                  </p>
                )}
                <p className="text-[12px] text-ink-500 border-t border-ink-300/20 pt-3">
                  {result.codeExpiresAt
                    ? `코드 유효기간: ${new Date(result.codeExpiresAt).toLocaleDateString('ko-KR')}까지 — 무료 제공 기간에 발급된 코드는 1년간 유효하며, 유료 구매 이력이 생기면 기한 없이 유지됩니다.`
                    : '코드 유효기간: 제한 없음 — 유료 구매 이력이 있는 코드는 기한 없이 유지됩니다.'}
                </p>

                {/* 코드 보관 (옵트인) — 기본은 고객이 직접 보관, 원하면 계정에 남겨 분실에 대비 */}
                <div className="border-t border-ink-300/20 pt-3 space-y-2">
                  {memberUid ? (
                    <>
                      <p className="text-[12px] text-ink-500 leading-relaxed">
                        {isCodeSaved
                          ? '이 코드를 내 계정에 보관 중입니다. 코드를 잊어버려도 로그인하면 다시 찾을 수 있습니다.'
                          : '코드를 잊어버릴까 걱정되시면 내 계정에 보관해 두세요. 보관하는 것은 코드뿐이며, 사주와 리포트는 계정과 연결되지 않습니다.'}
                      </p>
                      <button
                        onClick={() => void toggleSaveCode()}
                        disabled={saveBusy}
                        className="px-4 py-2 rounded-xl border border-ink-300/40 text-ink-700 text-[13px] font-bold disabled:opacity-40"
                      >
                        {saveBusy ? '처리 중...' : isCodeSaved ? '보관 해제' : '내 계정에 코드 보관'}
                      </button>
                    </>
                  ) : (
                    <>
                      <p className="text-[12px] text-ink-500 leading-relaxed">
                        로그인하시면 이 코드를 계정에 보관해 둘 수 있습니다. 코드를 잊어버려도 다시 찾을 수
                        있으며, 보관하는 것은 코드뿐입니다.
                      </p>
                      {onRequestLogin && (
                        <button
                          onClick={onRequestLogin}
                          className="px-4 py-2 rounded-xl border border-ink-300/40 text-ink-700 text-[13px] font-bold"
                        >
                          로그인하고 코드 보관하기
                        </button>
                      )}
                    </>
                  )}
                </div>
              </section>

              {/* 인생 100년 지수 — 재물·인연·관운·건강. 저장된 명식만으로 계산(LLM 미사용, 원가 0) */}
              {result.myeongsik && <LifeIndexCard myeongsik={result.myeongsik} />}

              {/* 결제 후 미생성 주문 복구 — 명식 일치 검증 후 무료 생성 */}
              {recoverTarget && !pendingGen && result.myeongsik && (
                <RecoverGenerationForm
                  order={recoverTarget}
                  storedMyeongsik={result.myeongsik}
                  onVerified={(birth, ask) =>
                    setPendingGen({
                      birth,
                      ask,
                      orderId: recoverTarget.orderId,
                      product: recoverTarget.product as ProductType,
                      autoStart: true,
                    })
                  }
                />
              )}

              {/* 만료 → 고객이 직접 무료로 다시 만들기 */}
              {result.regenerable.length > 0 && !pendingGen && (
                <section className={`${PAPER_CARD} p-6 space-y-3`}>
                  <p className="text-[14px] text-ink-700 leading-relaxed">
                    열람 기간(72시간)이 지나 본문이 파기된 리포트입니다. 추가 결제 없이 다시 만들 수 있습니다. 잘 되지 않으면{' '}
                    <a href={`mailto:${SUPPORT_EMAIL}`} className="underline">{SUPPORT_EMAIL}</a>로 알려 주세요 ({SUPPORT_REPLY_TIME}).
                  </p>
                  {result.regenerable.map((r) => (
                    <div key={r.orderId} className="flex items-center justify-between gap-3 border-t border-ink-300/20 pt-3">
                      <p className="text-[14px] text-ink-900">{PRODUCT_LABEL[r.product] ?? r.product}</p>
                      {result.myeongsik && regenOrderId !== r.orderId && (
                        <button
                          onClick={() => setRegenOrderId(r.orderId)}
                          className="shrink-0 px-4 py-2 rounded-xl bg-ink-900 text-paper-50 text-[14px] font-bold"
                        >
                          무료로 다시 만들기
                        </button>
                      )}
                    </div>
                  ))}
                </section>
              )}
              {regenTarget && !pendingGen && result.myeongsik && (
                <RecoverGenerationForm
                  key={regenTarget.orderId}
                  order={regenTarget}
                  expired
                  storedMyeongsik={result.myeongsik}
                  onVerified={(birth, ask) =>
                    setPendingGen({
                      birth,
                      ask,
                      orderId: regenTarget.orderId,
                      product: regenTarget.product as ProductType,
                      autoStart: true,
                    })
                  }
                />
              )}

              {/* 리포트 열람 */}
              {result.reports.length > 0 && (
                <section ref={reportViewRef} className={`${PAPER_CARD} p-6 space-y-5 scroll-mt-6`}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      {result.reports.length > 1 ? (
                        <div className="flex gap-2">
                          {result.reports.map((r, i) => (
                            <button
                              key={r.reportId}
                              onClick={() => setActiveReportIdx(i)}
                              className={`px-3 py-1.5 rounded-xl text-[13px] font-bold ${
                                i === activeReportIdx ? 'bg-ink-900 text-paper-50' : 'border border-ink-300/40 text-ink-700'
                              }`}
                            >
                              {PRODUCT_LABEL[r.product] ?? r.product}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <h3 className="font-serif text-[18px] font-bold text-ink-900">
                          {PRODUCT_LABEL[activeReport!.product] ?? activeReport!.product}
                        </h3>
                      )}
                      <p className="text-[12px] text-ink-500 mt-1">
                        열람 가능 기간이 {expiresIn(activeReport!.expiresAt)} 남았습니다. 만료 후 본문은 파기됩니다.
                      </p>
                    </div>
                    <button
                      onClick={downloadPdf}
                      disabled={pdfBusy}
                      className="px-4 py-2 rounded-xl border border-ink-300/40 text-ink-700 text-[13px] font-bold disabled:opacity-40"
                    >
                      {pdfBusy ? 'PDF 생성 중...' : 'PDF로 저장'}
                    </button>
                  </div>

                  {/* PDF 저장 위치 안내 — 저장을 누른 뒤에만 노출 */}
                  {pdfSaved && (
                    <p className="text-[12px] text-ink-500 leading-relaxed border-t border-ink-300/20 pt-4">
                      PDF를 내려받았습니다. PC는 ‘다운로드’ 폴더, 휴대폰은 ‘파일’ 또는 ‘다운로드’ 앱에서 확인하실 수 있습니다.
                      브라우저에 따라 저장 위치를 고르는 창이 뜨거나 새 탭으로 열릴 수 있으며, 이때는 공유·저장 버튼으로 저장해 주세요.
                    </p>
                  )}

                  {/* 목차 — 섹션 바로가기 */}
                  {sections.length > 1 && (
                    <nav className="flex flex-wrap gap-x-4 gap-y-1.5 border-t border-ink-300/20 pt-4">
                      {sections.map((s, i) => (
                        <button
                          key={s.id + i}
                          onClick={() => scrollToSection(i)}
                          className="text-[13px] text-ink-500 underline-offset-4 hover:text-ink-900 hover:underline"
                        >
                          {s.title}
                        </button>
                      ))}
                    </nav>
                  )}

                  {/* 본문 통독 */}
                  {sections.length > 0 ? (
                    <div>
                      {sections.map((s, i) => (
                        <div
                          key={s.id + i}
                          ref={(el) => {
                            sectionRefs.current[i] = el;
                          }}
                          className="scroll-mt-6 space-y-4 border-t border-ink-300/20 pt-6 first:border-t-0 first:pt-0"
                        >
                          <h4 className="font-serif text-[18px] font-bold text-ink-900">{s.title}</h4>
                          {stripMarkers(s.summary) && (
                            <p className="text-[14px] font-bold text-ink-900 leading-relaxed">
                              {stripMarkers(s.summary)}
                            </p>
                          )}
                          {s.id === 'monthly' && getYearlyFortuneTargetYear(activeReport!.product) !== null ? (
                            <MonthCalendar content={s.content} sajuYear={getYearlyFortuneTargetYear(activeReport!.product)!} />
                          ) : (
                            <TextBlock text={s.content} />
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <TextBlock text={activeReport!.content} />
                  )}
                </section>
              )}

              {/* 공개 후기 유도는 리포트 말미 익명 피드백 제출 완료 후 한 곳에서만 한다
                  (FeedbackForm 참고 — 단독 카드와 중복돼 제거, 2026-09-02) */}

              {/* 연간(신년) 운세 구매 코드 — 그 해 열두 달 일진 캘린더 전체(12p). 월별 카드보다 위에 둔다 */}
              {yearIljinYears.map((year) => (
                <section key={year} className={`${PAPER_CARD} p-6 space-y-3`}>
                  <div>
                    <h3 className="font-serif text-[18px] font-bold text-ink-900">{year}년 열두 달 일진 캘린더</h3>
                    <p className="text-[12px] text-ink-500 mt-1">
                      {year} 신년운세 리포트 구매자께 드리는 연간 캘린더입니다. 1월부터 12월까지 달마다 한 장씩,
                      이 코드의 원국과 대운·세운·월운을 반영한 하루하루의 간지·십성·길흉을 벽걸이 달력 형태의
                      PDF 12장에 담았습니다.
                    </p>
                  </div>
                  <div className="flex justify-end">
                    <button
                      onClick={() => void downloadYearIljin(year)}
                      disabled={yearIljinBusy}
                      className="px-4 py-2 rounded-xl border border-ink-300/40 text-ink-700 text-[13px] font-bold disabled:opacity-40"
                    >
                      {yearIljinBusy ? '12장 생성 중...' : `${year}년 전체 PDF 내려받기 (12p)`}
                    </button>
                  </div>
                  {yearIljinSaved === year && (
                    <p className="text-[12px] text-ink-500 leading-relaxed border-t border-ink-300/20 pt-3">
                      PDF를 내려받았습니다. PC는 ‘다운로드’ 폴더, 휴대폰은 ‘파일’ 또는 ‘다운로드’ 앱에서
                      확인하실 수 있습니다. 달마다 한 장씩 인쇄해 벽에 걸어두시면 한 해 계획에 쓰기 좋습니다.
                    </p>
                  )}
                </section>
              ))}

              {/* 이번 달·다음 달 일진 캘린더 — 구매 이력 보유 코드 무료 부가 서비스, 고객이 월 선택 */}
              {iljinEligible && (
                <section className={`${PAPER_CARD} p-6 space-y-3`}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="font-serif text-[18px] font-bold text-ink-900">
                        {iljinTargetMonth.year}년 {iljinTargetMonth.month}월 일진 캘린더
                      </h3>
                      <p className="text-[12px] text-ink-500 mt-1">
                        리포트 구매자께 매달 무료로 드립니다. 이 코드의 일주 기준으로 하루하루의
                        간지·십성·길흉을 벽걸이 달력 형태의 PDF 한 장에 담았습니다.
                      </p>
                    </div>
                    <div className="flex gap-1">
                      {(['current', 'next'] as const).map((t) => (
                        <button
                          key={t}
                          onClick={() => { setIljinTarget(t); setIljinSaved(false); }}
                          className={`px-3 py-1.5 rounded-xl text-[13px] font-bold ${
                            t === iljinTarget ? 'bg-ink-900 text-paper-50' : 'border border-ink-300/40 text-ink-700'
                          }`}
                        >
                          {t === 'current' ? '이번 달' : '다음 달'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      onClick={() => void downloadIljin()}
                      disabled={iljinBusy}
                      className="px-4 py-2 rounded-xl border border-ink-300/40 text-ink-700 text-[13px] font-bold disabled:opacity-40"
                    >
                      {iljinBusy ? '생성 중...' : 'PDF 내려받기'}
                    </button>
                  </div>
                  {iljinSaved && (
                    <p className="text-[12px] text-ink-500 leading-relaxed border-t border-ink-300/20 pt-3">
                      PDF를 내려받았습니다. PC는 ‘다운로드’ 폴더, 휴대폰은 ‘파일’ 또는 ‘다운로드’ 앱에서
                      확인하실 수 있습니다. 인쇄해 책상 앞에 붙여두시면 한 달 계획에 쓰기 좋습니다.
                    </p>
                  )}
                </section>
              )}
            </>
          )}

          {/* 리포트 말미 피드백 (베타) */}
          {result && !result.giftPending && activeReport && (
            <FeedbackForm code={code} product={activeReport.product} onWriteReview={onWriteReview} />
          )}

        </div>
      </div>
    </motion.div>
  );
}
