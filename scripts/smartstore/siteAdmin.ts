/** 사이트 관리자 API 호출 — 노트북에 운영 DB 주소를 두지 않는다. APP_URL + ADMIN_ACCESS_TOKEN 만 쓴다. */
export async function siteAdmin(action: 'ss-issue' | 'mark-generated', body: Record<string, unknown>, doFetch: typeof fetch = fetch): Promise<Record<string, unknown>> {
  const site = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  const token = (process.env.ADMIN_ACCESS_TOKEN || '').trim();
  if (!site || !token) throw new Error('APP_URL / ADMIN_ACCESS_TOKEN 미설정');
  const res = await doFetch(`${site}/api/code/${action}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-admin-token': token },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const out = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok || !out?.ok) throw new Error(`사이트 ${action} 실패 (${res.status} ${String(out?.error ?? '응답 형식 오류')})`);
  return out;
}
