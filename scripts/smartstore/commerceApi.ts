/**
 * 네이버 커머스 API 클라이언트 — 스마트스토어 주문 수집(HANDOFF_PHASE3).
 *
 * ✅ 공식 사양(github.com/commerce-api-naver/commerce-api docs/2.0.0-RC.js)으로 확인한 것:
 *    토큰 발급 POST /external/v1/oauth2/token — 값은 모두 요청 본문(x-www-form-urlencoded), type=SELF 면 account_id 없이.
 *    주소(쿼리 문자열)에 한 번이라도 넣으면 모든 API 가 시간당 1회로 제한된다(GW.QUOTA_LIMIT, 공지 discussions/3751).
 *    client_secret_sign = base64(bcrypt(`${client_id}_${timestamp}`, client_secret)), timestamp 는 밀리초(5분 유효).
 *    토큰 유효 3시간. 날짜는 `yyyy-MM-dd'T'HH:mm:ss.SSS+09:00`. 429 = GW.RATE_LIMIT.
 * ✅ 변경 주문 조회·상세의 경로와 응답 칸은 첫 실제 주문(2026-12-22)으로 확인했다.
 * ⚠️ 발주 확인·발송 처리 응답은 문서 사이트(apicenter)를 읽지 못해 알려진 형식으로 썼다. 다르면 이 파일만 고친다.
 *
 * 키(NAVER_COMMERCE_CLIENT_ID / _SECRET)는 환경변수로만 받는다. 로그에 키·토큰·고객 정보를 남기지 않는다.
 */
import bcrypt from 'bcryptjs';

export const COMMERCE_BASE = 'https://api.commerce.naver.com/external';

export const ORDER_PATHS = {
  lastChanged: '/v1/pay-order/seller/product-orders/last-changed-statuses',
  query: '/v1/pay-order/seller/product-orders/query',
  confirm: '/v1/pay-order/seller/product-orders/confirm',
  dispatch: '/v1/pay-order/seller/product-orders/dispatch',
} as const;

/** 변경 상품 주문 조회 한 번의 최대 구간 — 24시간 */
export const MAX_WINDOW_MS = 24 * 3_600_000;

export type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
}>;

export class CommerceApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
    this.name = 'CommerceApiError';
  }
}

/** 공식 사양의 서명 — bcrypt(client_id_timestamp, secret) 를 base64 로 */
export function clientSecretSign(clientId: string, clientSecret: string, timestamp: number): string {
  const hashed = bcrypt.hashSync(`${clientId}_${timestamp}`, clientSecret);
  return Buffer.from(hashed, 'utf8').toString('base64');
}

/** KST ISO(밀리초 포함) — 커머스 API 날짜 형식 */
export function kstIsoMs(d: Date): string {
  return `${new Date(d.getTime() + 9 * 3_600_000).toISOString().slice(0, 23)}+09:00`;
}

export interface ChangedStatus {
  productOrderId: string;
  orderId?: string;
  /** PAYED · CLAIM_REQUESTED · DISPATCHED · … */
  lastChangedType: string;
  lastChangedDate?: string;
  productOrderStatus?: string;
  claimType?: string;
  claimStatus?: string;
}

/** 상품 주문 상세 — 수집에 쓰는 칸만. 원본 응답은 raw 로 둔다(probe 용). */
export interface ProductOrderDetail {
  productOrderId: string;
  productId: string;
  productOrderStatus: string;
  /** 직접입력형 옵션 글이 담기는 칸(“옵션명: 값 / 옵션명: 값”) */
  productOption: string;
  totalPaymentAmount: number;
  paymentDate: string;
  ordererTel: string;
  claimType: string;
  /** 발주 확인이 이미 됨(placeOrderStatus OK) — 자동 발주 확인 상품 등 */
  confirmed: boolean;
  /** 구매 때 정해진 배송 방법. 디지털 상품은 NOTHING(배송 없음) */
  deliveryMethod: string;
  raw: unknown;
}

export interface DispatchItem {
  productOrderId: string;
  /** 주문의 배송 방법 그대로(디지털 상품은 NOTHING). SS_DELIVERY_METHOD 로 덮어쓸 수 있다 */
  deliveryMethod: string;
  dispatchDate: string;
}

export interface CommerceApi {
  lastChanged(from: Date, to: Date): Promise<ChangedStatus[]>;
  details(productOrderIds: string[]): Promise<ProductOrderDetail[]>;
  confirm(productOrderIds: string[]): Promise<{ ok: string[]; failed: Array<{ id: string; reason: string }> }>;
  dispatch(items: DispatchItem[]): Promise<{ ok: string[]; failed: Array<{ id: string; reason: string }> }>;
}

const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));

/** 상세 응답 한 건 → ProductOrderDetail ({ order, productOrder } 묶음 또는 평평한 모양 둘 다 받는다) */
export function toDetail(item: unknown): ProductOrderDetail {
  const o = (item ?? {}) as Record<string, any>;
  const po = (o.productOrder ?? o) as Record<string, any>;
  const order = (o.order ?? {}) as Record<string, any>;
  const optionText = [po.productOption, ...(Array.isArray(po.inputOptions) ? po.inputOptions.map((x: any) => `${str(x?.name ?? x?.optionName)}: ${str(x?.value ?? x?.optionValue)}`) : [])]
    .filter((x) => str(x).trim())
    .join(' / ');
  return {
    productOrderId: str(po.productOrderId),
    productId: str(po.productId ?? po.originalProductId),
    productOrderStatus: str(po.productOrderStatus),
    productOption: optionText,
    totalPaymentAmount: Number(po.totalPaymentAmount ?? 0) || 0,
    paymentDate: str(order.paymentDate ?? po.paymentDate),
    ordererTel: str(order.ordererTel ?? po.shippingAddress?.tel1),
    claimType: str(po.claimType),
    confirmed: str(po.placeOrderStatus) === 'OK',
    deliveryMethod: str(po.expectedDeliveryMethod),
    raw: item,
  };
}

/** 성공·실패 목록 응답(confirm·dispatch) → ok / failed */
function successFail(data: any, ids: string[]): { ok: string[]; failed: Array<{ id: string; reason: string }> } {
  const ok = (data?.successProductOrderIds ?? data?.successProductOrderInfos?.map((x: any) => x.productOrderId) ?? []).map(str);
  const failed = (data?.failProductOrderInfos ?? []).map((x: any) => ({ id: str(x.productOrderId), reason: str(x.message ?? x.code) }));
  // 목록이 비어 있는데 HTTP 성공이면 모두 성공으로 본다
  if (!ok.length && !failed.length) return { ok: ids, failed: [] };
  return { ok, failed };
}

/** 시간당 호출 제한 — 몇 초 쉬어서는 풀리지 않는다 */
export const QUOTA_LIMIT = 'GW.QUOTA_LIMIT';

/** 429(순간 요청량 초과)면 이만큼 쉬고 다시 — 토큰·주문 호출 모두. 시간당 제한(QUOTA_LIMIT)은 다시 부르지 않는다 */
const RATE_LIMIT_WAITS_MS = [1000, 2000, 4000, 8000];

export function createCommerceApi(opts: { clientId: string; clientSecret: string; fetch?: Fetch; now?: () => number; sleep?: (ms: number) => Promise<void> }): CommerceApi {
  const rawFetch: Fetch = opts.fetch ?? ((url, init) => fetch(url, init));
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const doFetch: Fetch = async (url, init) => {
    for (const wait of RATE_LIMIT_WAITS_MS) {
      const res = await rawFetch(url, init);
      if (res.status !== 429) return res;
      const text = await res.text();
      if (text.includes(QUOTA_LIMIT)) return { ok: false, status: 429, text: async () => text };
      await sleep(wait);
    }
    return rawFetch(url, init);
  };
  const now = opts.now ?? (() => Date.now());
  let token: { value: string; expiresAt: number } | null = null;

  async function getToken(): Promise<string> {
    if (token && token.expiresAt - now() > 10 * 60_000) return token.value;
    const timestamp = now();
    const form = new URLSearchParams({
      client_id: opts.clientId,
      timestamp: String(timestamp),
      client_secret_sign: clientSecretSign(opts.clientId, opts.clientSecret, timestamp),
      grant_type: 'client_credentials',
      type: 'SELF',
    });
    const res = await doFetch(`${COMMERCE_BASE}/v1/oauth2/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: form.toString() });
    const body = await parse(res);
    if (!body?.access_token) throw new CommerceApiError(res.status, 'NO_TOKEN', '토큰 응답에 access_token 이 없어요');
    token = { value: String(body.access_token), expiresAt: now() + Number(body.expires_in ?? 10_800) * 1000 };
    return token.value;
  }

  async function parse(res: Awaited<ReturnType<Fetch>>): Promise<any> {
    const text = await res.text();
    let body: any = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = null; }
    if (!res.ok) {
      // 응답 본문을 통째로 남기지 않는다(고객 정보가 섞일 수 있음) — 코드·메시지만
      throw new CommerceApiError(res.status, str(body?.code) || `HTTP_${res.status}`, str(body?.message).slice(0, 200) || `HTTP ${res.status}`);
    }
    return body;
  }

  async function call(path: string, init: { method: string; query?: Record<string, string>; body?: unknown }): Promise<any> {
    const q = init.query ? `?${new URLSearchParams(init.query)}` : '';
    for (let attempt = 0; ; attempt++) {
      const res = await doFetch(`${COMMERCE_BASE}${path}${q}`, {
        method: init.method,
        headers: { authorization: `Bearer ${await getToken()}`, 'content-type': 'application/json' },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      });
      if (res.status === 401 && attempt < 1) {
        token = null;
        continue;
      }
      return parse(res);
    }
  }

  return {
    async lastChanged(from, to) {
      const out: ChangedStatus[] = [];
      let cursorFrom = kstIsoMs(from);
      let moreSequence: string | undefined;
      for (let page = 0; page < 100; page++) {
        const query: Record<string, string> = { lastChangedFrom: cursorFrom, lastChangedTo: kstIsoMs(to) };
        if (moreSequence) query.moreSequence = moreSequence;
        const body = await call(ORDER_PATHS.lastChanged, { method: 'GET', query });
        const data = body?.data ?? {};
        for (const s of data.lastChangeStatuses ?? []) {
          out.push({
            productOrderId: str(s.productOrderId), orderId: str(s.orderId), lastChangedType: str(s.lastChangedType),
            lastChangedDate: str(s.lastChangedDate), productOrderStatus: str(s.productOrderStatus),
            claimType: str(s.claimType), claimStatus: str(s.claimStatus),
          });
        }
        if (!data.more?.moreFrom) break;
        cursorFrom = str(data.more.moreFrom);
        moreSequence = str(data.more.moreSequence) || undefined;
      }
      return out;
    },
    async details(ids) {
      const out: ProductOrderDetail[] = [];
      for (let i = 0; i < ids.length; i += 300) {
        const body = await call(ORDER_PATHS.query, { method: 'POST', body: { productOrderIds: ids.slice(i, i + 300) } });
        for (const item of body?.data ?? []) out.push(toDetail(item));
      }
      return out;
    },
    async confirm(ids) {
      if (!ids.length) return { ok: [], failed: [] };
      const body = await call(ORDER_PATHS.confirm, { method: 'POST', body: { productOrderIds: ids } });
      return successFail(body?.data, ids);
    },
    async dispatch(items) {
      if (!items.length) return { ok: [], failed: [] };
      const body = await call(ORDER_PATHS.dispatch, { method: 'POST', body: { dispatchProductOrders: items } });
      return successFail(body?.data, items.map((x) => x.productOrderId));
    },
  };
}
