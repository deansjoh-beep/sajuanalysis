/**
 * 영업 현황 대시보드의 계산 규칙 — 서버(api/_lib/salesDashboard.ts)와 관리자 화면이 함께 쓴다.
 *
 * 결제 금액은 Postgres orders, 제작·전달 상태는 주문 대장(시트)이 기준이다. 다이어리·캘린더 주문은 양쪽에
 * 다 있으므로 주문번호로 짝지어 한 건으로 센다(스마트스토어는 orders.order_no = ss-{상품주문번호}).
 */
import { skuOf } from './diary/products.js';
import type { CharacterCount } from './characterSales.js';

export type SalesChannel = 'site' | 'smartstore';
export type SalesStage = 'info' | 'queued' | 'making' | 'dispatch' | 'shipping' | 'done' | 'problem' | 'refunded';

export const CHANNEL_LABEL: Record<SalesChannel, string> = { site: '사이트', smartstore: '스마트스토어' };
export const STAGE_LABEL: Record<SalesStage, string> = {
  info: '정보 대기',
  queued: '제작 대기',
  making: '제작 중',
  dispatch: '발송 처리 대기',
  shipping: '배송 중',
  done: '전달 완료',
  problem: '확인 필요',
  refunded: '환불',
};
export const STAGES = Object.keys(STAGE_LABEL) as SalesStage[];

export const PRODUCT_LABEL: Record<string, string> = {
  premium: '인생가이드북',
  yearly2026: '2026 일년운세',
  yearly2027: '2027 신년운세 + 캘린더',
  yearly2027Solo: '2027 신년운세 단품',
  jobCareer: '직업·재물운',
  loveMarriage: '연애·결혼운',
  compat: '궁합',
  diary2027: '2027 종합 묶음',
  diary2027Solo: '2027 운세다이어리 단품',
  calendar2027: '2027 운세캘린더',
  consult: '프리미엄 사주상담',
};
const KIND_SKU: Record<string, string> = { PDF: 'diary2027', DRY: 'diary2027Solo', CAL: 'calendar2027' };
const LEDGER_PRODUCTS = ['diary2027', 'calendar2027'];

/** Postgres 주문 1건 */
export interface DbOrder {
  orderNo: string;
  product: string;
  status: 'paid' | 'generated' | 'refunded';
  amount: number;
  createdAt: string;
}

/** 주문 대장 1행 — 생년월일·연락처·이메일은 애초에 담지 않는다. */
export interface LedgerOrder {
  orderId: string;
  channel: SalesChannel;
  channelOrderNo: string;
  paidAt: string;
  kind: string;
  amount: number;
  /** 가린 이름(홍**) */
  maskedName: string;
  status: string;
  statusAt: string;
  invoiceNo: string;
  failures: number;
  memo: string;
}

export interface SalesOrder {
  id: string;
  channel: SalesChannel;
  product: string;
  amount: number;
  paidAt: string;
  customer: string;
  stage: SalesStage;
  /** 마지막 상태 변경 시각 */
  stageAt: string | null;
  invoiceNo: string;
  /** 사람이 봐야 하는 이유. 없으면 빈 배열 */
  alerts: string[];
}

export interface SalesDashboardData {
  generatedAt: string;
  orders: SalesOrder[];
  /** 주문 대장을 읽었는가 — false 면 제작·전달 상태와 고객 이름이 빠져 있다 */
  ledgerAvailable: boolean;
  lastSmartstoreSync: string | null;
  lastBatchRun: string | null;
  /** 캐릭터 사이트에서 온 구매 흐름의 일별 횟수. 못 읽으면 null */
  character: CharacterCount[] | null;
}

export const maskName = (name: string): string => {
  const chars = [...name.trim()];
  return chars.length ? chars[0] + '*'.repeat(Math.min(Math.max(chars.length - 1, 1), 3)) : '';
};

const HOUR = 3_600_000;
const hoursSince = (iso: string, now: Date) => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : (now.getTime() - t) / HOUR;
};

function ledgerStage(row: LedgerOrder): SalesStage {
  switch (row.status) {
    case '정보 대기': return 'info';
    case '접수': return 'queued';
    case '생성 중': return 'making';
    case '전달 완료':
      return row.channel === 'smartstore' && !row.memo.includes('발송처리 완료') ? 'dispatch' : 'done';
    case '발주 준비': case '승인 대기': case '발주 완료': return 'making';
    case '배송 중': return 'shipping';
    case '완료': return 'done';
    default: return 'problem';
  }
}

function alertsOf(stage: SalesStage, row: LedgerOrder | undefined, since: string, now: Date): string[] {
  if (stage === 'refunded') return [];
  const alerts: string[] = [];
  const memo = row?.memo ?? '';
  const waited = hoursSince(since, now);
  if (stage === 'problem') alerts.push(memo.includes('발송처리 실패') ? '스마트스토어 발송 처리 실패' : memo.includes('알 수 없는 상품 번호') ? '알 수 없는 상품 번호' : '제작 실패 또는 예외 상태');
  if (stage === 'info') alerts.push('고객 정보 입력을 기다리는 중');
  if (memo.includes('취소 요청')) alerts.push('고객이 취소를 요청함');
  if (stage !== 'problem' && memo.includes('발송처리 실패') && !memo.includes('발송처리 완료')) alerts.push('스마트스토어 발송 처리 실패');
  if (memo.includes('발주확인 실패') && !memo.includes('발주확인 완료')) alerts.push('스마트스토어 발주 확인 실패');
  if (memo.includes('도착 메일 발송 실패')) alerts.push('도착 메일이 나가지 않음');
  if (row && row.failures > 0 && (stage === 'queued' || stage === 'making')) alerts.push(`제작 ${row.failures}회 실패 후 재시도 대기`);
  // 밤 배치는 하루 한 번(화·목 23시) — 다음 배치까지 최대 26시간이므로 30시간이면 한 번을 놓친 것
  if (stage === 'queued' && waited > 30) alerts.push(row ? '밤 배치를 한 번 이상 놓침' : '결제 후 리포트가 아직 만들어지지 않음');
  if (stage === 'making' && waited > 6) alerts.push('제작 중 상태로 멈춤');
  if (stage === 'dispatch' && waited > 3) alerts.push('발송 처리가 늦어지는 중');
  return alerts;
}

export function buildSalesOrders(dbOrders: DbOrder[], ledger: LedgerOrder[] | null, now = new Date()): SalesOrder[] {
  const keyOf = (row: LedgerOrder) => (row.channel === 'smartstore' ? `ss-${row.channelOrderNo}` : row.channelOrderNo);
  const rows = new Map((ledger ?? []).map((row) => [keyOf(row), row]));
  const out: SalesOrder[] = [];

  for (const order of dbOrders) {
    const row = rows.get(order.orderNo);
    rows.delete(order.orderNo);
    const channel: SalesChannel = order.orderNo.startsWith('ss-') ? 'smartstore' : 'site';
    // 리포트는 결제 직후 화면에서 만들어진다. 신년운세 묶음은 리포트와 캘린더가 둘 다 끝나야 완료다.
    const reportStage: SalesStage = order.status === 'generated' ? 'done' : 'queued';
    let stage: SalesStage;
    let ledgerDriven = Boolean(row);
    if (order.status === 'refunded') stage = 'refunded';
    else if (!row) stage = reportStage;
    else {
      stage = ledgerStage(row);
      if (stage === 'done' && !LEDGER_PRODUCTS.includes(order.product) && reportStage !== 'done') {
        stage = reportStage;
        ledgerDriven = false;
      }
    }
    const stageAt = ledgerDriven ? row!.statusAt || null : null;
    const alerts = alertsOf(stage, ledgerDriven ? row : undefined, stageAt ?? order.createdAt, now);
    if (ledger && !row && order.status !== 'refunded' && LEDGER_PRODUCTS.includes(order.product)) alerts.push('주문 대장에 없는 주문');
    const sku = row && row.kind in KIND_SKU && LEDGER_PRODUCTS.includes(order.product) ? KIND_SKU[row.kind] : skuOf(order.product, order.orderNo);
    out.push({
      id: row?.orderId || order.orderNo.slice(0, 20),
      channel,
      product: PRODUCT_LABEL[sku] ?? sku,
      amount: order.amount,
      paidAt: order.createdAt,
      customer: row?.maskedName ?? '',
      stage,
      stageAt,
      invoiceNo: row?.invoiceNo ?? '',
      alerts,
    });
  }

  // 대장에만 있는 주문(상품 번호를 모르는 스마트스토어 주문 등)
  for (const row of rows.values()) {
    const stage = ledgerStage(row);
    out.push({
      id: row.orderId,
      channel: row.channel,
      product: PRODUCT_LABEL[KIND_SKU[row.kind]] ?? (row.kind || '상품 미확인'),
      amount: row.amount,
      paidAt: row.paidAt,
      customer: row.maskedName,
      stage,
      stageAt: row.statusAt || null,
      invoiceNo: row.invoiceNo,
      alerts: alertsOf(stage, row, row.statusAt || row.paidAt, now),
    });
  }
  return out.sort((a, b) => Date.parse(b.paidAt) - Date.parse(a.paidAt));
}

export const kstDay = (value: string | Date): string =>
  new Date(new Date(value).getTime() + 9 * HOUR).toISOString().slice(0, 10);

/** 오늘을 포함한 최근 n일의 날짜(KST), 오래된 순 */
export const recentDays = (n: number, now = new Date()): string[] =>
  Array.from({ length: n }, (_, i) => kstDay(new Date(now.getTime() - (n - 1 - i) * 24 * HOUR)));

export interface ChannelSummary { count: number; revenue: number; refunded: number }

/** 매출·건수는 환불을 뺀 값이다. */
export function summarize(orders: SalesOrder[]): Record<'all' | SalesChannel, ChannelSummary> {
  const empty = (): ChannelSummary => ({ count: 0, revenue: 0, refunded: 0 });
  const sum = { all: empty(), site: empty(), smartstore: empty() };
  for (const order of orders) {
    for (const bucket of [sum.all, sum[order.channel]]) {
      if (order.stage === 'refunded') bucket.refunded++;
      else {
        bucket.count++;
        bucket.revenue += order.amount;
      }
    }
  }
  return sum;
}
