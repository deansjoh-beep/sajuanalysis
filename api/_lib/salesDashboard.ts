import type { Db } from '../../db/client.js';
import { listCharacterCounts } from './characterSales.js';
import { listPaidOrders } from '../../db/sales.js';
import { buildSalesOrders, maskName, type LedgerOrder, type SalesDashboardData } from '../../src/lib/salesDashboard.js';
import { googleSheetTab, isDiarySheetConfigured, orderTab, SUMMARY_TAB, type SheetTab } from './diary/googleSheets.js';
import { Ledger } from './diary/ledger.js';
import { SMARTSTORE_CHANNEL } from './diary/smartstore.js';

export interface SalesTabs {
  orders: SheetTab;
  summary: SheetTab;
}

async function readLedger(tab: SheetTab): Promise<LedgerOrder[]> {
  const ledger = await Ledger.load(tab);
  return ledger.all().filter((r) => r.get('주문ID')).map((r) => ({
    orderId: r.get('주문ID'),
    channel: r.get('채널') === SMARTSTORE_CHANNEL ? 'smartstore' : 'site',
    channelOrderNo: r.get('채널주문번호'),
    paidAt: r.get('결제일시'),
    kind: r.get('상품'),
    amount: Number(r.get('금액').replace(/[^\d]/g, '')) || 0,
    maskedName: maskName(r.get('이름')),
    status: r.get('상태'),
    statusAt: r.get('상태변경일시'),
    invoiceNo: r.get('송장번호'),
    failures: Number(r.get('실패횟수')) || 0,
    memo: r.get('메모'),
  }));
}

/** GET /api/payment/sales — [관리자] 사이트·스마트스토어 주문과 전달 현황. 읽기만 한다. 권한 검사는 부르는 쪽에서 먼저. */
export async function getSalesDashboard(db: Db, tabs?: SalesTabs, now = new Date()): Promise<SalesDashboardData> {
  const readSheets = async () => {
    if (!tabs && !isDiarySheetConfigured()) return null;
    try {
      const summaryRows = (tabs?.summary ?? googleSheetTab(SUMMARY_TAB)).readAll().catch(() => [] as string[][]);
      const [ledger, summary] = await Promise.all([readLedger(tabs?.orders ?? (await orderTab())), summaryRows]);
      return { ledger, summary };
    } catch (error) {
      // 대장을 못 읽어도 결제 현황은 보여 준다.
      console.error('[sales] 주문 대장 조회 실패:', error instanceof Error ? error.message : 'unknown');
      return null;
    }
  };
  const [dbOrders, sheets, character] = await Promise.all([listPaidOrders(db), readSheets(), listCharacterCounts(db)]);
  const summaryValue = (label: string) => sheets?.summary.find((row) => row[0] === label)?.[1] || null;
  return {
    generatedAt: now.toISOString(),
    orders: buildSalesOrders(dbOrders, sheets?.ledger ?? null, now),
    ledgerAvailable: Boolean(sheets),
    lastSmartstoreSync: summaryValue('스마트스토어 마지막 수집'),
    lastBatchRun: summaryValue('마지막 실행'),
    character,
  };
}
