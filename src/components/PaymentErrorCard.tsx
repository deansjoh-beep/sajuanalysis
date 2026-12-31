import { SUPPORT_EMAIL, SUPPORT_REPLY_TIME } from '../constants/support';
import type { PaymentRetry } from '../lib/paymentRetry';

/** 결제 실패 화면 — 주문번호, 다음 행동 하나, 문의처. 리포트와 다이어리·캘린더 구매가 함께 쓴다. */
export function PaymentErrorCard({
  message,
  orderNo,
  retry,
  onRetry,
  onHome,
}: {
  message: string | null;
  orderNo: string | null;
  retry: PaymentRetry | null;
  onRetry: () => void;
  onHome: () => void;
}) {
  const mailto = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(orderNo ? `결제 문의 (주문번호 ${orderNo})` : '결제 문의')}`;
  return (
    <section className="rounded-3xl border border-ink-300/30 bg-white shadow-sm p-6 space-y-3">
      <p className="text-[14px] text-red-600">{message}</p>
      {retry === 'confirm' && (
        <p className="text-[14px] text-ink-700 leading-relaxed">
          결제가 됐는지 아직 확인하지 못했습니다. 새로 결제하지 마시고 아래 버튼으로 다시 확인해 주세요. 같은 주문은 두 번 결제되지 않습니다.
        </p>
      )}
      {orderNo && (
        <p className="text-[14px] text-ink-700 break-all">
          주문번호 <span className="select-all">{orderNo}</span>
        </p>
      )}
      <p className="text-[14px] text-ink-700">
        문의: <a href={mailto} className="underline">{SUPPORT_EMAIL}</a> ({SUPPORT_REPLY_TIME})
      </p>
      <div className="flex flex-wrap gap-2 pt-1">
        {retry && (
          <button onClick={onRetry} className="px-4 py-2 rounded-xl bg-ink-900 text-paper-50 text-[14px] font-bold">
            {retry === 'confirm' ? '결제 다시 확인하기' : '결제 화면으로 돌아가기'}
          </button>
        )}
        <button onClick={onHome} className="px-4 py-2 rounded-xl border border-ink-300/40 text-ink-700 text-[14px] font-bold">
          처음으로
        </button>
      </div>
    </section>
  );
}
