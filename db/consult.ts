/**
 * 상담 시작 — 코드별 상담 기본정보(consult_profiles)를 만들고 불러온다. server.ts와 api/code.ts가 공유.
 *
 * - 코드가 있으면: 그 코드의 명식으로 기본정보를 불러온다(없거나 오래됐으면 다시 만들어 저장).
 * - 코드가 없으면: 입력한 명식으로 새 코드를 발급하고 기본정보를 저장한다.
 * - 계산은 항상 서버가 한다. 클라이언트가 보낸 기본정보는 받지 않는다.
 * - 생년월일시 원문·이름은 받지도 저장하지도 않는다(명식 파라미터만).
 */
import { and, eq, lte, notExists, sql } from 'drizzle-orm';
import type { Db } from './client.js';
import { codeExpiresAt, FREE_CODE_VALIDITY_DAYS, issueCode, lookupCode } from './code.js';
import { CODE_PATTERN, normalizeCode } from './purge.js';
import { codes, consultProfiles, orders, type MyeongsikParams } from './schema.js';
import { kstDayOf } from './usage.js';
import { CONSULT_OPEN, NO_ACCESS } from '../src/lib/consult/plan.js';
import {
  buildConsultProfile,
  CONSULT_PROFILE_VERSION,
  sanitizeMyeongsik,
  type ConsultProfile,
} from '../src/lib/consult/profile.js';

/** 상담에 넘기는 리포트 본문 상한(자) — 가장 최근 유효 리포트 1건 */
const REPORT_TEXT_LIMIT = 20_000;

/** 코드의 기본정보를 돌려준다. 계산 버전·기준 연도가 같으면 저장분, 아니면 새로 만들어 갱신한다. */
export async function ensureConsultProfile(
  db: Db,
  codeId: string,
  myeongsik: MyeongsikParams,
  now: Date = new Date(),
): Promise<ConsultProfile> {
  const baseYear = Number(kstDayOf(now).slice(0, 4));
  const [row] = await db.select().from(consultProfiles).where(eq(consultProfiles.codeId, codeId));
  if (row && row.version === CONSULT_PROFILE_VERSION && row.baseYear === baseYear) return row.profile;

  const profile = buildConsultProfile(myeongsik, baseYear);
  const values = { version: CONSULT_PROFILE_VERSION, baseYear, profile, updatedAt: now };
  await db
    .insert(consultProfiles)
    .values({ codeId, ...values })
    .onConflictDoUpdate({ target: consultProfiles.codeId, set: values });
  return profile;
}

export interface ConsultResponse {
  status: number;
  body: Record<string, unknown>;
}

const fail = (status: number, error: string, message: string) => ({ ok: false as const, response: { status, body: { error, message } } });

/** 코드로 상담 자료(명식·기본정보·주문·유효 리포트)를 읽는다. 상담 시작과 답변이 함께 쓴다. */
export async function loadConsult(db: Db, rawCode: unknown, now: Date = new Date()) {
  const code = normalizeCode(String(rawCode || '').trim());
  if (!CODE_PATTERN.test(code)) return fail(400, 'CODE_INVALID', '코드 형식이 올바르지 않습니다. (예: HW-3F9K2A)');
  const found = await lookupCode(db, code, now, false);
  if (!found.found) return fail(404, 'CODE_NOT_FOUND', '해당 코드를 찾을 수 없습니다.');
  if (found.codeExpired) return fail(410, 'CODE_EXPIRED', '유효기간이 지난 코드입니다. 생년월일시를 입력하시면 새 코드로 시작할 수 있습니다.');
  if (found.giftPending) return fail(409, 'GIFT_PENDING', '아직 등록하지 않은 선물 코드입니다. 리포트 조회 화면에서 먼저 등록해 주세요.');
  const myeongsik = sanitizeMyeongsik(found.myeongsik);
  if (!myeongsik) return fail(422, 'MYEONGSIK_INVALID', '이 코드의 사주 정보를 읽지 못했습니다. 생년월일시를 다시 입력해 주세요.');

  const [codeRow] = await db.select({ id: codes.id }).from(codes).where(eq(codes.code, code));
  const profile = await ensureConsultProfile(db, codeRow.id, myeongsik, now);
  const latest = [...found.reports].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  return {
    ok: true as const,
    code,
    myeongsik,
    profile,
    orders: found.orders,
    access: found.consultAccess,
    report: latest ? { product: latest.product as string, content: latest.content.slice(0, REPORT_TEXT_LIMIT) } : null,
    newYearDiscountPercent: found.newYearDiscountPercent,
    codeExpiresAt: found.codeExpiresAt,
  };
}

/** 상담을 열지 않은 동안의 응답 */
export const CONSULT_CLOSED: ConsultResponse = {
  status: 403,
  body: { error: 'CONSULT_CLOSED', message: '지금은 상담을 운영하지 않습니다.' },
};

/** POST /api/code/consult — body: { code } 또는 { myeongsik } */
export async function handleConsultStart(
  body: Record<string, unknown>,
  db: Db,
  now: Date = new Date(),
): Promise<ConsultResponse> {
  if (!CONSULT_OPEN) return CONSULT_CLOSED;
  const rawCode = String(body.code || '').trim();

  if (!rawCode) {
    const myeongsik = sanitizeMyeongsik(body.myeongsik);
    if (!myeongsik) {
      return { status: 400, body: { error: 'MYEONGSIK_INVALID', message: '생년월일시 정보를 확인해 주세요.' } };
    }
    const issued = await db.transaction(async (tx) => {
      const row = await issueCode(tx as unknown as Db, myeongsik);
      return { code: row.code, profile: await ensureConsultProfile(tx as unknown as Db, row.id, myeongsik, now) };
    });
    return {
      status: 200,
      body: {
        ok: true,
        issued: true,
        code: issued.code,
        myeongsik,
        profile: issued.profile,
        access: NO_ACCESS,
        report: null,
        newYearDiscountPercent: null,
        codeExpiresAt: codeExpiresAt(now, []),
      },
    };
  }

  const loaded = await loadConsult(db, rawCode, now);
  if (loaded.ok === false) return loaded.response;
  const { ok: _ok, orders: _orders, ...session } = loaded;
  return { status: 200, body: { ok: true, issued: false, ...session } };
}

/**
 * 유효기간(1년)이 지난 상담 전용 코드를 지운다 — 주문이 하나도 없는 코드만.
 * 선물 코드처럼 상담 기록이 없는 코드는 대상이 아니다. 기본정보는 cascade로 함께 지워진다.
 */
export async function purgeExpiredConsultCodes(db: Db, now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - FREE_CODE_VALIDITY_DAYS * 86_400_000);
  const deleted = await db
    .delete(codes)
    .where(
      and(
        lte(codes.createdAt, cutoff),
        sql`exists (select 1 from ${consultProfiles} where ${consultProfiles.codeId} = ${codes.id})`,
        notExists(db.select({ one: sql`1` }).from(orders).where(eq(orders.codeId, codes.id))),
      ),
    )
    .returning();
  return deleted.length;
}
