import { useEffect, useRef, useState } from 'react';
import { FORTUNE_PRODUCTS, josa, type FortuneKind } from '../../lib/diary/products';
import { DELIVERY_TIME_NOTE } from '../../lib/diary/timing';

/**
 * 사주 코드 페이지의 운세 다이어리·운세 캘린더 진행 상태 — 접수됨 → 만드는 중 → 내려받기.
 * 완성될 때까지 30초마다 스스로 확인해, 메일을 기다리지 않고 이 화면에서 바로 내려받게 한다.
 * 서버(/api/code/diary-status)는 개인정보 없이 단계와 15분짜리 서명 URL 만 돌려준다.
 */

const PAPER_CARD = 'rounded-3xl border border-ink-300/30 bg-white shadow-sm';

type Stage = 'waitingInfo' | 'received' | 'generating' | 'ready' | 'problem';

interface StatusResponse {
  found: boolean;
  kind?: FortuneKind;
  stage?: Stage;
  paidDate?: string;
  delayed?: boolean;
  files?: Array<{ edition: string; label: string; url: string }>;
}

const STEPS: Array<{ key: Stage; label: string }> = [
  { key: 'received', label: '접수됨' },
  { key: 'generating', label: '만드는 중' },
  { key: 'ready', label: '내려받기' },
];

/** 만드는 중일 때 다시 확인하는 간격(조회 제한: 한 주소에서 분당 10회) */
const POLL_MS = 30_000;
/** 내려받기 링크(15분)가 끝나기 전에 새로 받는 간격 */
const LINK_REFRESH_MS = 13 * 60_000;

const stageText = (kind: FortuneKind): Record<Stage, string> => {
  const noun = FORTUNE_PRODUCTS[kind].noun;
  return {
  waitingInfo: `${josa(noun, '을', '를')} 만들려면 태어난 날짜와 시각이 필요해요. 메일로 보내 드린 입력 링크에서 정보를 넣어 주세요.`,
  received: `주문이 접수됐어요. 곧 만들기 시작해요. ${DELIVERY_TIME_NOTE}`,
  generating: `지금 ${josa(noun, '을', '를')} 만들고 있어요. ${DELIVERY_TIME_NOTE}`,
  ready:
    kind === 'CAL'
      ? '운세캘린더가 완성됐어요. 아래에서 내려받으세요. A4 가로로 인쇄하면 돼요.'
      : `주문하신 PDF가 완성됐어요. 아래에서 내려받으세요. 다이어리는 A5 크기로 양면${kind === 'PDF' ? ', 운세캘린더는 A4 가로로' : ''} 인쇄하면 돼요.`,
  problem: `${josa(noun, '을', '를')} 만드는 중에 확인이 필요한 부분이 생겼어요. 확인한 뒤 다시 만들어 메일로 알려 드릴게요.`,
  };
};

export function DiaryStatusCard({
  code,
  optional = false,
  onFound,
}: {
  code: string;
  /** 신년운세 코드 — 캘린더가 포함되기 전 주문이면 대장에 없으므로 카드를 숨긴다 */
  optional?: boolean;
  /** 대장에서 이 코드의 주문을 찾았는지. 조회 실패면 null */
  onFound?: (found: boolean | null) => void;
}) {
  const [data, setData] = useState<StatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const loadedAt = useRef(0);
  const seq = useRef(0);

  /** quiet = 자동 확인 — 잠깐의 오류로 보던 화면을 지우지 않는다 */
  const load = async (quiet = false) => {
    const mine = ++seq.current;
    loadedAt.current = Date.now();
    if (!quiet) {
      setLoading(true);
      setError(null);
    }
    try {
      const res = await fetch(`/api/code/diary-status?code=${encodeURIComponent(code)}`);
      const body = await res.json().catch(() => ({}));
      if (mine !== seq.current) return;
      if (!res.ok) throw new Error(body?.message || '다이어리 상태를 불러오지 못했어요.');
      setError(null);
      setData(body as StatusResponse);
      onFound?.(Boolean((body as StatusResponse).found));
    } catch (e) {
      if (quiet || mine !== seq.current) return;
      onFound?.(null);
      setError(e instanceof Error ? e.message : '다이어리 상태를 불러오지 못했어요.');
    } finally {
      if (!quiet) setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  const stage = data?.stage;
  const waiting = stage === 'received' || stage === 'generating' || data?.found === false;
  const every = stage === 'ready' ? LINK_REFRESH_MS : waiting && !(optional && data?.found === false) ? POLL_MS : 0;
  useEffect(() => {
    if (!every) return;
    const check = () => {
      if (document.visibilityState === 'visible' && Date.now() - loadedAt.current >= every - 1000) void load(true);
    };
    const timer = window.setInterval(check, every);
    document.addEventListener('visibilitychange', check); // 다른 앱에 다녀오면 바로 확인
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, every]);

  if (optional && data?.found !== true && !error) return null;

  const kind: FortuneKind = data?.kind ?? (optional ? 'CAL' : 'PDF');
  const stepIdx = stage ? STEPS.findIndex((s) => s.key === stage) : -1;

  return (
    <section className={`${PAPER_CARD} p-6 space-y-4`}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-serif text-[18px] font-bold text-ink-900">{FORTUNE_PRODUCTS[kind].name}</h3>
        <button onClick={() => void load()} disabled={loading} className="text-[12px] text-ink-500 underline disabled:opacity-40">
          {loading ? '확인 중...' : '새로고침'}
        </button>
      </div>

      {error && <p className="text-[12px] text-red-600">{error}</p>}
      {data && !data.found && (
        <p className="text-[14px] text-ink-500 leading-relaxed">
          주문 정보를 아직 찾지 못했어요. 결제 직후라면 잠시만 기다려 주세요. 이 화면이 스스로 다시 확인해요.
        </p>
      )}

      {stage && (
        <>
          {stepIdx >= 0 && (
            <ol className="grid grid-cols-3 gap-2">
              {STEPS.map((s, i) => (
                <li
                  key={s.key}
                  className={`rounded-xl border px-3 py-2 text-center text-[12px] font-bold ${
                    i <= stepIdx ? 'border-ink-900 text-ink-900' : 'border-ink-300/40 text-ink-300'
                  }`}
                >
                  {s.label}
                </li>
              ))}
            </ol>
          )}
          <p className="text-[14px] text-ink-700 leading-relaxed" aria-live="polite">{stageText(kind)[stage]}</p>
          {(stage === 'received' || stage === 'generating') && (
            <p className="text-[12px] text-ink-500 leading-relaxed">
              {data?.delayed && <strong className="font-bold text-ink-900">평소보다 늦어지고 있어요. 순서대로 만들고 있으니 조금만 더 기다려 주세요. </strong>}
              이 화면을 열어 두시면 완성되는 대로 여기에 내려받기 버튼이 나와요. 닫으셔도 괜찮아요. 완성되면 메일로도 알려 드리고, 사주
              코드로 ‘리포트 조회’에서 언제든 내려받으실 수 있어요.
            </p>
          )}
          {stage === 'ready' && data?.files && (
            <div className="space-y-2">
              {data.files.map((f) => (
                <a
                  key={f.edition}
                  href={f.url}
                  rel="noopener noreferrer"
                  className="flex items-center justify-between rounded-xl border border-ink-300/40 px-4 py-3 text-[14px] text-ink-900 hover:border-ink-900/40"
                >
                  <span>{f.label}</span>
                  <span className="text-[12px] text-ink-500">PDF 내려받기</span>
                </a>
              ))}
              <p className="text-[12px] text-ink-500 leading-relaxed">
                내려받기가 열리지 않으면 새로고침을 눌러 주세요. 파일은 완성된 날로부터
                90일 동안 보관된 뒤 자동으로 지워지니, 그 전에 내려받아 두세요.
              </p>
            </div>
          )}
        </>
      )}
    </section>
  );
}
