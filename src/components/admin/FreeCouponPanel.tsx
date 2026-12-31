import { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { makeCouponImage } from '../../lib/couponImage';
import { FREE_COUPON_LIMITS, FREE_COUPON_PREFIXES, freeCouponMessage, freeCouponPrefix, type FreeCouponPrefix, type FreeCouponRow, type FreeCouponStatus } from '../../lib/freeCoupon';
import { TokenForm } from './SalesDashboardPanel';

/** 무료 쿠폰 발행과 발행 대장 (/api/payment/free-coupons). 보내기는 이 기기의 공유 창이나 문자 앱을 열 뿐, 직접 발송하지 않는다. */

const TOKEN_KEY = 'adminApiToken';
const DEFAULT_MEMO: Record<FreeCouponPrefix, string> = { FREE: '쓰레드 신년 퀴즈', OJH: '직접 전달' };
const KIND: Record<FreeCouponPrefix, string> = { FREE: 'FREE · 신년 퀴즈 정답자용', OJH: 'OJH · 직접 전달용' };
const CARD = 'rounded-2xl border border-white/60 bg-white/70 p-5';
const BTN = 'px-4 py-2.5 rounded-xl text-[13px] font-bold disabled:opacity-40';
const FIELD = 'w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-[14px]';
const STATUS: Record<FreeCouponStatus, { label: string; style: string }> = {
  issued: { label: '사용 전', style: 'bg-sky-100 text-sky-900' },
  used: { label: '사용함', style: 'bg-emerald-100 text-emerald-900' },
  cancelled: { label: '취소', style: 'bg-zinc-200 text-zinc-600' },
  expired: { label: '기간 끝남', style: 'bg-amber-100 text-amber-900' },
};
const when = (iso: string) =>
  new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

function saveFile(file: File, url: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
}

export function FreeCouponPanel() {
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) || '');
  const [rows, setRows] = useState<FreeCouponRow[] | null>(null);
  const [name, setName] = useState('');
  const [memo, setMemo] = useState(DEFAULT_MEMO.FREE);
  const [prefix, setPrefix] = useState<FreeCouponPrefix>('FREE');
  const [count, setCount] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [open, setOpen] = useState<{ row: FreeCouponRow; file: File; url: string } | null>(null);

  const request = useCallback(async (body?: object) => {
    const res = await fetch('/api/payment/free-coupons', {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = (await res.json().catch(() => ({}))) as { coupons?: FreeCouponRow[]; coupon?: FreeCouponRow; message?: string };
    if (res.status === 401) {
      sessionStorage.removeItem(TOKEN_KEY);
      setToken('');
      throw new Error('토큰이 올바르지 않습니다.');
    }
    if (!res.ok || !data.coupons) throw new Error(data.message || '발행 대장을 불러오지 못했습니다.');
    setRows(data.coupons);
    return data;
  }, [token]);

  const run = useCallback(async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : '처리하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (token) void run(async () => void (await request()));
  }, [token, request, run]);
  useEffect(() => () => { if (open) URL.revokeObjectURL(open.url); }, [open]);

  const show = async (row: FreeCouponRow) => {
    const file = await makeCouponImage(row.code);
    const next = { row, file, url: URL.createObjectURL(file) };
    setOpen(next);
    return next;
  };

  const issue = () =>
    run(async () => {
      if (count > 1) {
        // 여러 장은 한 장씩 차례로 대장에 적는다 — 중간에 멈추면 그때까지 발행한 장만 대장에 남는다
        for (let i = 1; i <= count; i += 1) await request({ op: 'issue', name: `${name.trim()} ${i}`, memo, prefix });
        setName('');
        setCount(1);
        setNotice(`${prefix} 쿠폰 ${count}장을 발행했습니다. 이미지는 대장의 ‘다시 보내기’에서 한 장씩 저장할 수 있습니다.`);
        return;
      }
      const { coupon } = await request({ op: 'issue', name, memo, prefix });
      if (!coupon) return;
      setName('');
      const made = await show(coupon);
      saveFile(made.file, made.url);
      setNotice(`${coupon.name}님 쿠폰을 발행하고 이미지 파일을 저장했습니다.`);
    });

  const cancel = (row: FreeCouponRow) => {
    if (!window.confirm(`${row.name}님 쿠폰(${row.code})을 취소할까요? 취소하면 이 번호는 쓸 수 없습니다.`)) return;
    void run(async () => {
      await request({ op: 'cancel', code: row.code });
      if (open?.row.code === row.code) setOpen(null);
      setNotice('쿠폰을 취소했습니다.');
    });
  };

  const message = open ? freeCouponMessage(window.location.origin, open.row.code) : '';
  const share = async (data: ShareData) => {
    setError('');
    try {
      await navigator.share(data);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setError('공유 창을 열지 못했습니다. 저장된 이미지와 안내 글을 직접 보내 주세요.');
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setNotice('안내 글을 복사했습니다.');
    } catch {
      setError('복사하지 못했습니다. 아래 안내 글을 직접 선택해 복사해 주세요.');
    }
  };

  if (!token) {
    return <TokenForm title="무료쿠폰" error={error} onSubmit={(value) => { sessionStorage.setItem(TOKEN_KEY, value); setError(''); setToken(value); }} />;
  }

  const issuedOf = (p: FreeCouponPrefix) => rows?.filter((r) => r.status !== 'cancelled' && freeCouponPrefix(r.code) === p).length ?? 0;
  const usedOf = (p: FreeCouponPrefix) => rows?.filter((r) => r.status === 'used' && freeCouponPrefix(r.code) === p).length ?? 0;
  const left = FREE_COUPON_LIMITS[prefix] - issuedOf(prefix);
  const canShareFile = open !== null && typeof navigator.canShare === 'function' && navigator.canShare({ files: [open.file] });
  const onPhone = /Android|iPhone|iPad/i.test(navigator.userAgent);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-bold text-zinc-900">무료쿠폰</h2>
          <p className="text-[13px] text-zinc-600">2027 신년운세 종합 묶음, 2027년 1월 31일까지</p>
        </div>
        <button onClick={() => void run(async () => void (await request()))} disabled={busy} className="flex items-center gap-1.5 text-[13px] font-bold text-zinc-600 disabled:opacity-40">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />} 새로고침
        </button>
      </div>

      <div className="space-y-1 text-[14px] text-zinc-800">
        {FREE_COUPON_PREFIXES.map((p) => (
          <p key={p}>
            <b>{p}</b> 발행 <b>{issuedOf(p)}</b> / {FREE_COUPON_LIMITS[p]}장 · 사용 <b>{usedOf(p)}</b>장 · 남은 수량 <b>{FREE_COUPON_LIMITS[p] - issuedOf(p)}</b>장
          </p>
        ))}
      </div>

      <form className={`${CARD} space-y-3`} onSubmit={(e) => { e.preventDefault(); void issue(); }}>
        <div className="flex gap-3">
          <label className="block flex-1 space-y-1 text-[13px] text-zinc-600">
            <span>종류</span>
            <select value={prefix} onChange={(e) => { const p = e.target.value as FreeCouponPrefix; setPrefix(p); setMemo(DEFAULT_MEMO[p]); setCount(1); }} className={FIELD}>
              {FREE_COUPON_PREFIXES.map((p) => <option key={p} value={p}>{KIND[p]}</option>)}
            </select>
          </label>
          <label className="block w-24 space-y-1 text-[13px] text-zinc-600">
            <span>장수</span>
            <input type="number" min={1} max={Math.max(1, left)} value={count} onChange={(e) => setCount(Math.trunc(Number(e.target.value)) || 1)} className={FIELD} />
          </label>
        </div>
        <label className="block space-y-1 text-[13px] text-zinc-600">
          <span>받는 분 (아이디나 별명 · 여러 장이면 뒤에 번호가 붙습니다)</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={30} className={FIELD} />
        </label>
        <label className="block space-y-1 text-[13px] text-zinc-600">
          <span>메모 (선택)</span>
          <input value={memo} onChange={(e) => setMemo(e.target.value)} maxLength={100} className={FIELD} />
        </label>
        <button disabled={busy || !name.trim() || count < 1 || count > left} className={`${BTN} bg-indigo-600 text-white`}>
          쿠폰 발행
        </button>
      </form>

      {error && <p className="text-[13px] text-rose-700" role="alert">{error}</p>}
      {notice && <p className="text-[13px] text-emerald-800" role="status">{notice}</p>}

      {open && (
        <section className={`${CARD} flex flex-col md:flex-row gap-5`} aria-label="발행한 쿠폰">
          <img src={open.url} alt={`무료 쿠폰 ${open.row.code}`} className="w-56 self-center md:self-start rounded-xl shadow" />
          <div className="flex-1 min-w-0 space-y-3">
            <h3 className="text-[14px] font-bold text-zinc-900">{open.row.name}님 쿠폰 보내기</h3>
            <div className="flex flex-wrap gap-2">
              {canShareFile && (
                <button onClick={() => void share({ files: [open.file] })} className={`${BTN} bg-indigo-600 text-white`}>쿠폰 이미지 보내기</button>
              )}
              {onPhone && 'share' in navigator && (
                <button onClick={() => void share({ text: message })} className={`${BTN} bg-white border border-zinc-300 text-zinc-800`}>안내 글 보내기</button>
              )}
              {onPhone && (
                <a href={`sms:?&body=${encodeURIComponent(message)}`} className={`${BTN} bg-white border border-zinc-300 text-zinc-800`}>문자로 보내기</a>
              )}
              <button onClick={() => void copy()} className={`${BTN} bg-white border border-zinc-300 text-zinc-800`}>안내 글 복사</button>
              <button onClick={() => saveFile(open.file, open.url)} className={`${BTN} bg-white border border-zinc-300 text-zinc-800`}>이미지 저장</button>
            </div>
            <p className="text-[12px] text-zinc-600 leading-relaxed">
              {onPhone
                ? '‘쿠폰 이미지 보내기’와 ‘안내 글 보내기’에서 카카오톡이나 메시지를 고르세요. 안내 글의 주소를 누르면 쿠폰 번호가 자동으로 들어갑니다.'
                : '저장된 이미지를 카카오톡 대화창에 끌어다 놓고, 안내 글을 복사해 붙여 넣으세요. 휴대폰으로 이 화면을 열면 카카오톡과 문자로 바로 보낼 수 있습니다.'}
            </p>
            <p className="text-[12px] text-rose-700 leading-relaxed">
              쓰레드로 보낼 때는 ‘안내 글 복사’를 누른 뒤 상대방과의 메시지 창에 붙여 넣으세요. 공유 창에서 쓰레드를 고르거나 답글에 붙이면 쿠폰 번호가 모두에게 보입니다.
            </p>
            <pre className="whitespace-pre-wrap break-all rounded-xl bg-zinc-50 border border-zinc-200 p-3 text-[12px] text-zinc-700 font-sans">{message}</pre>
          </div>
        </section>
      )}

      <section className={CARD} aria-label="발행 대장">
        <h3 className="text-[14px] font-bold text-zinc-900 mb-2">발행 대장</h3>
        {rows?.length === 0 && <p className="text-[13px] text-zinc-600">아직 발행한 쿠폰이 없습니다.</p>}
        <ul>
          {[...(rows ?? [])].reverse().map((r) => (
            <li key={r.code} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-zinc-200 py-3 text-[13px] text-zinc-700">
              <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-bold ${STATUS[r.status].style}`}>{STATUS[r.status].label}</span>
              <b className="text-zinc-900">{r.name}</b>
              <span>{r.code}</span>
              <span className="text-zinc-500">발행 {r.issuedAt ? when(r.issuedAt) : '기록 없음'}{r.usedAt ? ` · 사용 ${when(r.usedAt)}` : ''}</span>
              {r.memo && <span className="text-zinc-500">{r.memo}</span>}
              {r.status === 'issued' && (
                <span className="ml-auto flex gap-3">
                  <button onClick={() => void run(async () => void (await show(r)))} disabled={busy} className="font-bold text-indigo-700">다시 보내기</button>
                  <button onClick={() => cancel(r)} disabled={busy} className="font-bold text-rose-700">취소</button>
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
