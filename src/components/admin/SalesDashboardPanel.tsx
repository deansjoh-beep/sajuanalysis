import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle, Loader2, RefreshCw, ShoppingBag } from 'lucide-react';
import {
  CHANNEL_LABEL, STAGES, STAGE_LABEL, kstDay, recentDays, summarize,
  type SalesChannel, type SalesDashboardData, type SalesOrder, type SalesStage,
} from '../../lib/salesDashboard';
import { summarizeCharacter } from '../../lib/characterSales';

/** 영업 현황 — 사이트·스마트스토어 주문과 전달 상태를 한 화면에서 본다(GET /api/payment/sales, 읽기 전용). */

const TOKEN_KEY = 'adminApiToken'; // 매출·검수 화면과 같은 토큰을 쓴다
const REFRESH_MS = 5 * 60_000;
const ROWS_PER_PAGE = 30;
const CARD = 'rounded-2xl border border-white/60 bg-white/70 p-5';
const CHANNEL_COLOR: Record<SalesChannel, string> = { site: '#257de0', smartstore: '#f47230' };

const PERIODS = [
  { id: 'today', label: '오늘', days: 1 },
  { id: 'week', label: '7일', days: 7 },
  { id: 'month', label: '30일', days: 30 },
  { id: 'all', label: '전체', days: null },
] as const;
type PeriodId = (typeof PERIODS)[number]['id'];

const STAGE_STYLE: Record<SalesStage, string> = {
  info: 'bg-amber-100 text-amber-900',
  queued: 'bg-zinc-100 text-zinc-700',
  making: 'bg-sky-100 text-sky-900',
  dispatch: 'bg-violet-100 text-violet-900',
  shipping: 'bg-sky-100 text-sky-900',
  done: 'bg-emerald-100 text-emerald-900',
  problem: 'bg-rose-100 text-rose-900',
  refunded: 'bg-zinc-200 text-zinc-600',
};

const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;
const when = (iso: string | null) => {
  if (!iso || Number.isNaN(Date.parse(iso))) return '기록 없음';
  return new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
};
const hoursAgo = (iso: string | null) => (iso ? (Date.now() - Date.parse(iso)) / 3_600_000 : Infinity);

function DailyChart({ orders, days }: { orders: SalesOrder[]; days: string[] }) {
  const [active, setActive] = useState<number | null>(null);
  const rows = useMemo(() => {
    const byDay = new Map(days.map((day) => [day, { day, site: 0, smartstore: 0, count: 0 }]));
    for (const order of orders) {
      const row = byDay.get(kstDay(order.paidAt));
      if (!row || order.stage === 'refunded') continue;
      row[order.channel] += order.amount;
      row.count++;
    }
    return [...byDay.values()];
  }, [orders, days]);
  const max = Math.max(...rows.map((r) => r.site + r.smartstore), 0);
  const top = Math.max(10_000, Math.ceil(max / 10_000) * 10_000);
  const shown = active === null ? null : rows[active];
  const labelEvery = days.length > 10 ? 7 : 1;

  return (
    <section className={CARD} aria-label="일별 매출">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h3 className="text-[14px] font-bold text-zinc-900">일별 매출 (최근 {days.length}일)</h3>
        <div className="flex gap-4 text-[12px] text-zinc-600">
          {(Object.keys(CHANNEL_LABEL) as SalesChannel[]).map((channel) => (
            <span key={channel} className="flex items-center gap-1.5">
              <i className="w-2.5 h-2.5 rounded-sm" style={{ background: CHANNEL_COLOR[channel] }} />
              {CHANNEL_LABEL[channel]}
            </span>
          ))}
        </div>
      </div>
      <p className="h-5 text-[12px] text-zinc-700" aria-live="polite">
        {shown
          ? `${shown.day} · 사이트 ${won(shown.site)} · 스마트스토어 ${won(shown.smartstore)} · ${shown.count}건`
          : max === 0 ? '이 기간에는 매출이 없습니다.' : '막대를 가리키거나 누르면 그날 금액이 나옵니다.'}
      </p>
      <div className="relative mt-2 border-t border-dashed border-zinc-200">
        <span className="absolute right-0 -top-5 text-[12px] text-zinc-500">{won(top)}</span>
        <div className="flex items-end h-40 border-b border-zinc-300" onMouseLeave={() => setActive(null)}>
          {rows.map((row, i) => (
            <button
              key={row.day}
              type="button"
              onMouseEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              onClick={() => setActive(i)}
              aria-label={`${row.day} 매출 ${won(row.site + row.smartstore)}, ${row.count}건`}
              className={`flex-1 h-full min-w-0 flex flex-col justify-end items-center gap-[2px] ${active === i ? 'bg-zinc-100' : ''}`}
            >
              {(['smartstore', 'site'] as const).filter((channel) => row[channel] > 0).map((channel, k) => (
                <span
                  key={channel}
                  className={`w-3/5 max-w-6 ${k === 0 ? 'rounded-t' : ''}`}
                  style={{ height: `${(row[channel] / top) * 96}%`, background: CHANNEL_COLOR[channel] }}
                />
              ))}
            </button>
          ))}
        </div>
        <div className="flex mt-1.5 text-[12px] text-zinc-500">
          {rows.map((row, i) => (
            <span key={row.day} className="flex-1 min-w-0 flex justify-center whitespace-nowrap">
              {(rows.length - 1 - i) % labelEvery === 0 ? `${Number(row.day.slice(5, 7))}/${Number(row.day.slice(8))}` : ''}
            </span>
          ))}
        </div>
      </div>
      <details className="mt-3 text-[12px] text-zinc-600">
        <summary className="cursor-pointer">표로 보기</summary>
        <table className="mt-2 w-full max-w-lg text-left">
          <thead><tr className="text-zinc-500"><th className="py-1">날짜</th><th>사이트</th><th>스마트스토어</th><th>주문</th></tr></thead>
          <tbody>
            {rows.filter((r) => r.count > 0).reverse().map((r) => (
              <tr key={r.day} className="border-t border-zinc-100"><td className="py-1">{r.day}</td><td>{won(r.site)}</td><td>{won(r.smartstore)}</td><td>{r.count}건</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}

export function TokenForm({ title = '영업 현황', error, onSubmit }: { title?: string; error: string; onSubmit: (token: string) => void }) {
  const [value, setValue] = useState('');
  return (
    <form
      className={`${CARD} max-w-md space-y-4`}
      onSubmit={(event) => { event.preventDefault(); if (value.trim()) onSubmit(value.trim()); }}
    >
      <h2 className="text-[16px] font-bold text-zinc-900">{title}</h2>
      <label className="block space-y-2 text-[13px] text-zinc-600">
        <span>관리자 토큰을 입력하세요. ‘매출·검수’ 화면과 같은 토큰이고, 이 창을 닫을 때까지 기억합니다.</span>
        <input type="password" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-[14px]" />
      </label>
      <button className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-[13px] font-bold">연결</button>
      {error && <p className="text-[13px] text-rose-700" role="alert">{error}</p>}
    </form>
  );
}

export function SalesDashboardPanel() {
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) || '');
  const [data, setData] = useState<SalesDashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [period, setPeriod] = useState<PeriodId>('month');
  const [channel, setChannel] = useState<'all' | SalesChannel>('all');
  const [stage, setStage] = useState<'all' | SalesStage>('all');
  const [visible, setVisible] = useState(ROWS_PER_PAGE);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch('/api/payment/sales', { headers: { 'x-admin-token': token } });
      const body = await res.json().catch(() => null);
      if (res.status === 401) {
        sessionStorage.removeItem(TOKEN_KEY);
        setToken('');
        throw new Error('토큰이 올바르지 않습니다.');
      }
      if (!res.ok || !body) throw new Error(body?.message || '영업 현황을 불러오지 못했습니다.');
      setData(body as SalesDashboardData);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : '영업 현황을 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  const orders = data?.orders ?? [];
  const days = PERIODS.find((p) => p.id === period)!.days;
  const inPeriod = useMemo(() => {
    if (days === null) return orders;
    const first = recentDays(days)[0];
    return orders.filter((order) => kstDay(order.paidAt) >= first);
  }, [orders, days]);
  const inChannel = channel === 'all' ? inPeriod : inPeriod.filter((o) => o.channel === channel);
  const listed = stage === 'all' ? inChannel : inChannel.filter((o) => o.stage === stage);
  const needsAction = orders.filter((o) => o.alerts.length > 0);

  if (!token) {
    return <TokenForm error={error} onSubmit={(next) => { sessionStorage.setItem(TOKEN_KEY, next); setError(''); setToken(next); }} />;
  }

  const sums = summarize(inPeriod);
  const character = data?.character ? summarizeCharacter(data.character, days === null ? null : recentDays(days)[0]) : null;
  const chartDays = recentDays(period === 'today' || period === 'week' ? 7 : 30);
  // 노트북이 꺼져 있으면 수집과 배치가 함께 멈춘다. 배치는 하루 한 번(화·목 23시)이다.
  const syncStale = hoursAgo(data?.lastSmartstoreSync ?? null) > 2;
  const batchStale = hoursAgo(data?.lastBatchRun ?? null) > 30;
  const chip = (on: boolean) => `min-h-[36px] px-3.5 rounded-xl text-[13px] font-bold ${on ? 'bg-indigo-600 text-white' : 'bg-white/80 border border-zinc-200 text-zinc-700 hover:bg-white'}`;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-[18px] font-bold text-zinc-900"><ShoppingBag className="w-5 h-5" /> 영업 현황</h2>
          <p className="text-[12px] text-zinc-500 mt-1">{data ? `${when(data.generatedAt)} 기준, 5분마다 새로 불러옵니다.` : '불러오는 중입니다.'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {PERIODS.map((p) => (
            <button key={p.id} aria-pressed={period === p.id} className={chip(period === p.id)} onClick={() => { setPeriod(p.id); setVisible(ROWS_PER_PAGE); }}>{p.label}</button>
          ))}
          <button onClick={() => void load()} disabled={loading} className={`${chip(false)} flex items-center gap-1.5 disabled:opacity-50`}>
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />} 새로고침
          </button>
        </div>
      </header>

      {error && <p role="alert" className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-[13px] text-rose-800">{error}{data && ' 아래는 마지막으로 불러온 내용입니다.'}</p>}

      {data && (
        <>
          {!data.ledgerAvailable && (
            <p role="alert" className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-[13px] text-amber-900">
              주문 대장을 읽지 못했습니다. 결제 금액은 맞지만 다이어리·캘린더의 제작 상태와 고객 이름은 정확하지 않습니다.
            </p>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {([['all', '전체'], ['site', CHANNEL_LABEL.site], ['smartstore', CHANNEL_LABEL.smartstore]] as const).map(([key, label]) => (
              <div key={key} className={CARD}>
                <p className="text-[13px] text-zinc-600">{label} 매출</p>
                <p className="text-[24px] font-bold text-zinc-900 mt-1">{won(sums[key].revenue)}</p>
                <p className="text-[13px] text-zinc-600 mt-1">주문 {sums[key].count}건{sums[key].refunded > 0 && `, 환불 ${sums[key].refunded}건 제외`}</p>
              </div>
            ))}
          </div>
          <p className="text-[12px] text-zinc-500 leading-relaxed">
            고객 결제 금액이며 수수료는 빼지 않았습니다. 실제 결제로 바뀌기 전의 시험 결제가 섞여 있을 수 있습니다. 스마트스토어에서 처리한 환불은 자동으로 반영되지 않습니다.
          </p>

          <section className={CARD}>
            <h3 className="flex items-center gap-2 text-[14px] font-bold text-zinc-900">
              {needsAction.length ? <AlertTriangle className="w-4 h-4 text-rose-600" /> : <CheckCircle className="w-4 h-4 text-emerald-600" />}
              {needsAction.length ? `챙겨야 할 주문 ${needsAction.length}건` : '챙겨야 할 주문이 없습니다'}
            </h3>
            {needsAction.length > 0 && (
              <ul className="mt-3 divide-y divide-zinc-200 max-h-72 overflow-y-auto">
                {needsAction.map((o) => (
                  <li key={o.id} className="py-2.5 text-[13px] text-zinc-700">
                    <b className="text-zinc-900">{o.alerts.join(', ')}</b>
                    <span className="block mt-0.5 text-[12px] text-zinc-600 break-words">{o.id} · {CHANNEL_LABEL[o.channel]} · {o.product}{o.customer && ` · ${o.customer}`} · {when(o.paidAt)} 결제</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <DailyChart orders={orders} days={chartDays} />

          <section className={CARD} aria-label="캐릭터 사이트에서 온 구매">
            <h3 className="text-[14px] font-bold text-zinc-900">캐릭터 사이트에서 온 구매</h3>
            {!character ? (
              <p role="alert" className="mt-2 text-[13px] text-amber-900">집계를 읽지 못했습니다.</p>
            ) : (
              <>
                <dl className="mt-3 grid grid-cols-3 gap-3">
                  {([['visit', '구매 화면 방문'], ['pay', '결제 시도'], ['paid', '결제 완료']] as const).map(([key, label]) => (
                    <div key={key}>
                      <dt className="text-[12px] text-zinc-600">{label}</dt>
                      <dd className="text-[24px] font-bold text-zinc-900">{character.total[key].toLocaleString('ko-KR')}</dd>
                    </div>
                  ))}
                </dl>
                {character.rows.length === 0 ? (
                  <p className="mt-3 text-[13px] text-zinc-500">이 기간에는 기록이 없습니다.</p>
                ) : (
                  <table className="mt-3 w-full text-left text-[13px] text-zinc-700">
                    <thead><tr className="text-[12px] text-zinc-500 border-b border-zinc-200"><th className="py-2 font-normal">상품</th><th className="font-normal text-right">방문</th><th className="font-normal text-right">시도</th><th className="font-normal text-right">완료</th></tr></thead>
                    <tbody>
                      {character.rows.map((r) => (
                        <tr key={r.sku} className="border-b border-zinc-100"><td className="py-2">{r.label}</td><td className="text-right">{r.visit}</td><td className="text-right">{r.pay}</td><td className="text-right">{r.paid}</td></tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <p className="mt-3 text-[12px] text-zinc-500 leading-relaxed">결제 시도는 결제 버튼을 누른 횟수라 한 사람이 여러 번 누르면 모두 셉니다. 결제 완료에서 환불은 빼지 않습니다.</p>
              </>
            )}
          </section>

          <section className={`${CARD} space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-[14px] font-bold text-zinc-900">주문과 배송 현황</h3>
              <div className="flex gap-2">
                {(['all', 'site', 'smartstore'] as const).map((key) => (
                  <button key={key} aria-pressed={channel === key} className={chip(channel === key)} onClick={() => { setChannel(key); setVisible(ROWS_PER_PAGE); }}>
                    {key === 'all' ? '모두' : CHANNEL_LABEL[key]}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button aria-pressed={stage === 'all'} className={chip(stage === 'all')} onClick={() => setStage('all')}>모든 상태 {inChannel.length}</button>
              {STAGES.map((key) => ({ key, count: inChannel.filter((o) => o.stage === key).length }))
                .filter(({ key, count }) => count > 0 || key === stage)
                .map(({ key, count }) => (
                  <button key={key} aria-pressed={stage === key} className={chip(stage === key)} onClick={() => { setStage(key); setVisible(ROWS_PER_PAGE); }}>{STAGE_LABEL[key]} {count}</button>
                ))}
            </div>

            {listed.length === 0 ? (
              <p className="py-8 text-center text-[13px] text-zinc-500">조건에 맞는 주문이 없습니다.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-[13px]">
                  <thead>
                    <tr className="text-[12px] text-zinc-500 border-b border-zinc-200">
                      {['결제', '채널', '상품', '고객', '금액', '상태', '상태 변경', '주문번호'].map((h) => <th key={h} className={`py-2 pr-4 font-normal whitespace-nowrap ${h === '금액' ? 'text-right' : ''}`}>{h}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {listed.slice(0, visible).map((o) => (
                      <tr key={o.id} className="border-b border-zinc-100 text-zinc-700">
                        <td className="py-2.5 pr-4 whitespace-nowrap">{when(o.paidAt)}</td>
                        <td className="pr-4 whitespace-nowrap">{CHANNEL_LABEL[o.channel]}</td>
                        <td className="pr-4">{o.product}</td>
                        <td className="pr-4 whitespace-nowrap">{o.customer || '없음'}</td>
                        <td className="pr-4 whitespace-nowrap text-right font-bold">{won(o.amount)}</td>
                        <td className="pr-4 whitespace-nowrap">
                          <span className={`px-2.5 py-1 rounded-lg text-[12px] font-bold ${STAGE_STYLE[o.stage]}`}>{STAGE_LABEL[o.stage]}</span>
                          {o.invoiceNo && <span className="block mt-1 text-[12px] text-zinc-500">송장 {o.invoiceNo}</span>}
                        </td>
                        <td className="pr-4 whitespace-nowrap">{o.stageAt ? when(o.stageAt) : '없음'}</td>
                        <td className="whitespace-nowrap text-[12px] text-zinc-500">{o.id}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {visible < listed.length && (
              <button className={chip(false)} onClick={() => setVisible((n) => n + ROWS_PER_PAGE)}>더 보기 ({listed.length - visible}건 남음)</button>
            )}
          </section>

          <section className={`${CARD} text-[13px] text-zinc-700 space-y-2`}>
            <h3 className="text-[14px] font-bold text-zinc-900">자동 작업</h3>
            <p>스마트스토어 주문 수집: 마지막 {when(data.lastSmartstoreSync)}{syncStale && <b className="text-rose-700"> (멈춘 것 같습니다. 노트북이 켜져 있는지 확인해 주세요)</b>}</p>
            <p>다이어리·캘린더 밤 배치: 마지막 {when(data.lastBatchRun)}{batchStale && <b className="text-rose-700"> (하루 넘게 실행되지 않았습니다)</b>}</p>
          </section>
        </>
      )}
    </div>
  );
}
