import { eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { codes } from '../../db/schema.js';
import { COVER_ART_YEAR, type ReportCoverArt } from '../../src/lib/reportCover.js';
import { storageBucket } from './diary/storage.js';

/**
 * GET /api/code/cover?code= — 그 코드 일주의 리포트 표지 그림(data URI)·낙관·사자성어.
 * 그림은 판매용이라 공개 저장소·정적 폴더에 두지 않고 Firebase Storage `covers/` 에 비공개로 둔다.
 * 코드에 저장된 일주 한 장만 내려준다(일주를 골라 받을 수 없다).
 */
export type CoverFileReader = (path: string) => Promise<Buffer>;

const readFromStorage: CoverFileReader = async (path) => {
  const [buf] = await (await storageBucket()).file(path).download();
  return buf;
};

export interface CoverListItem {
  day: string;
  approved: boolean;
  idiom: { text: string; ko: string; mean: string };
}

const ILJU = /^[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]$/;

export async function loadReportCover(day: string, read: CoverFileReader = readFromStorage): Promise<ReportCoverArt | null> {
  if (!ILJU.test(day)) return null;
  const list = JSON.parse((await read(`covers/covers-${COVER_ART_YEAR}.json`)).toString('utf8')) as { items: CoverListItem[] };
  const item = list.items.find((x) => x.day === day);
  if (!item?.approved) return null;
  const [image, seal] = await Promise.all([read(`covers/${COVER_ART_YEAR}/${day}.jpg`), read(`covers/seals/${day}.png`)]);
  const { text, ko, mean } = item.idiom;
  return {
    image: `data:image/jpeg;base64,${image.toString('base64')}`,
    seal: `data:image/png;base64,${seal.toString('base64')}`,
    idiom: { text, ko, mean },
  };
}

export async function handleReportCover(
  code: string,
  db: Db,
  read?: CoverFileReader,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const [row] = await db.select({ myeongsik: codes.myeongsik }).from(codes).where(eq(codes.code, code));
  const day = row?.myeongsik?.pillars?.day;
  const art = day ? await loadReportCover(day, read) : null;
  if (!art) return { status: 404, body: { error: 'COVER_NOT_FOUND', message: '표지 그림이 없습니다.' } };
  return { status: 200, body: { ...art } };
}
