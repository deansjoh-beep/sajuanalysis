/** 유료 리포트를 만들 자격 — 관리자 토큰, 또는 아직 만들 수 있는 주문(코드 + 주문번호). AI 프록시와 PDF 가 같이 쓴다. */
import { getDb } from '../../db/client.js';
import { canGenerateReport } from '../../db/code.js';
import { safeEqual } from './safe-compare.js';

export interface ReportAccess {
  isAdmin: boolean;
  canGenerate: (code: string, orderId: string) => Promise<boolean>;
}

export function isAdminRequest(headers: Record<string, string | string[] | undefined>): boolean {
  const token = (process.env.ADMIN_ACCESS_TOKEN || '').trim();
  return Boolean(token) && safeEqual(String(headers['x-admin-token'] || ''), token);
}

export const reportAccess = (headers: Record<string, string | string[] | undefined>): ReportAccess => ({
  isAdmin: isAdminRequest(headers),
  canGenerate: async (code, orderId) => canGenerateReport(await getDb(), code, orderId),
});

/** 자격이 있으면 null, 없으면 거절 사유 */
export async function checkOrder(order: any, access: ReportAccess): Promise<{ status: number; message: string } | null> {
  if (access.isAdmin) return null;
  const code = String(order?.code ?? '').trim();
  const orderId = String(order?.orderId ?? '').trim();
  if (!code || !/^[0-9a-f-]{36}$/i.test(orderId)) return { status: 401, message: '주문 확인이 필요합니다.' };
  return (await access.canGenerate(code, orderId)) ? null : { status: 403, message: '리포트를 만들 수 있는 주문이 아닙니다.' };
}
