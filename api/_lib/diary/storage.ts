import { existsSync, readFileSync } from 'node:fs';
import { parseServiceAccount, resolveBucketName, type ServiceAccountLike } from '../firebase-admin-utils.js';
import type { FortuneKind } from '../../../src/lib/diary/products.js';

/**
 * 다이어리 PDF 저장소(Firebase Storage) — 업로드(배치)·서명 URL(사주 코드 페이지)·90일 삭제(배치).
 *
 * 경로: diary/{사주코드}/{주문ID}/{파일}.pdf — 다이어리 annual·q1~q4 5개, 운세 캘린더 calendar 1개
 * 대장 PDF링크 열에는 폴더 경로(gs://버킷/diary/코드/주문ID/)만 적는다 — 서명 URL 은 요청 때마다 짧게 만든다.
 */

export const DIARY_EDITIONS = ['annual', 'q1', 'q2', 'q3', 'q4'] as const;
export type DiaryEdition = (typeof DIARY_EDITIONS)[number];

export const DIARY_EDITION_LABEL: Record<DiaryEdition, string> = {
  annual: '연간판',
  q1: '1분기판 (1~3월)',
  q2: '2분기판 (4~6월)',
  q3: '3분기판 (7~9월)',
  q4: '4분기판 (10~12월)',
};

/** 운세 캘린더(A4 가로 14쪽) — 파일 하나 */
export const CALENDAR_FILES = ['calendar'] as const;
export type CalendarFile = (typeof CALENDAR_FILES)[number];
export type FortuneFile = DiaryEdition | CalendarFile;

export const FILES_BY_KIND: Record<FortuneKind, readonly FortuneFile[]> = { PDF: DIARY_EDITIONS, CAL: CALENDAR_FILES };

const FILE_LABEL: Record<FortuneFile, string> = { ...DIARY_EDITION_LABEL, calendar: '운세 캘린더 (A4 가로 14쪽)' };

/** 내려받을 때 파일 이름 — 캘린더는 9절 규칙 `2027 운세캘린더 A4 {이름}.pdf` */
export function downloadFileName(kind: FortuneKind, file: FortuneFile, name: string): string {
  if (kind === 'CAL') return `2027 운세캘린더 A4 ${name.replace(/[\\/:*?"<>|]/g, '').trim() || '고객'}.pdf`;
  return `2027-diary-${file}.pdf`;
}

/** RFC 6266/5987 — 한글 파일 이름 */
function contentDisposition(fileName: string): string {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

export const DIARY_RETENTION_DAYS = 90;
const SIGNED_URL_TTL_MS = 15 * 60 * 1000;

function loadServiceAccount(): ServiceAccountLike | null {
  const fromEnv = parseServiceAccount();
  if (fromEnv) return fromEnv;
  // 로컬(dev 서버·노트북 배치): 저장소 루트의 service-account.json (gitignore)
  if (existsSync('service-account.json')) {
    try {
      const j = JSON.parse(readFileSync('service-account.json', 'utf8'));
      return { project_id: j.project_id, client_email: j.client_email, private_key: j.private_key };
    } catch {
      return null;
    }
  }
  return null;
}

async function bucket() {
  const sa = loadServiceAccount();
  if (!sa) throw new Error('Firebase 서비스 계정 미설정 — 다이어리 저장소를 쓸 수 없습니다');
  const { cert, getApps, initializeApp } = await import('firebase-admin/app');
  const { getStorage } = await import('firebase-admin/storage');
  const name = resolveBucketName(sa.project_id);
  const app = getApps()[0] ?? initializeApp({ credential: cert(sa as never), storageBucket: name });
  return getStorage(app).bucket(name);
}

export function diaryFolder(code: string, orderId: string): string {
  return `diary/${code}/${orderId}/`;
}

/** 배치: 상품의 파일 전부 업로드 → 대장에 적을 폴더 경로(gs://…) 반환. */
export async function uploadDiaryPdfs(
  kind: FortuneKind,
  code: string,
  orderId: string,
  files: Partial<Record<FortuneFile, Buffer>>,
  name: string,
): Promise<string> {
  const b = await bucket();
  const folder = diaryFolder(code, orderId);
  for (const file of FILES_BY_KIND[kind]) {
    const buf = files[file];
    if (!buf) throw new Error(`업로드할 파일 없음: ${file}`);
    await b.file(`${folder}${file}.pdf`).save(buf, {
      metadata: { contentType: 'application/pdf', contentDisposition: contentDisposition(downloadFileName(kind, file, name)) },
      resumable: false,
    });
  }
  return `gs://${b.name}/${folder}`;
}

/** 사주 코드 페이지: 대장 PDF링크(gs://버킷/폴더/) → 권별 15분 서명 URL. */
export async function signDiaryLinks(
  pdfLink: string,
  kind: FortuneKind = 'PDF',
): Promise<Array<{ edition: FortuneFile; label: string; url: string }>> {
  const m = /^gs:\/\/[^/]+\/(diary\/.+\/)$/.exec(pdfLink.trim());
  if (!m) throw new Error('PDF링크 형식 오류');
  const b = await bucket();
  const expires = Date.now() + SIGNED_URL_TTL_MS;
  return Promise.all(
    FILES_BY_KIND[kind].map(async (edition) => {
      const [url] = await b.file(`${m[1]}${edition}.pdf`).getSignedUrl({ version: 'v4', action: 'read', expires });
      return { edition, label: FILE_LABEL[edition], url };
    }),
  );
}

/** 배치: 업로드 후 90일 지난 다이어리 파일 삭제. 지운 파일 수. */
export async function purgeOldDiaryPdfs(now = Date.now()): Promise<number> {
  const b = await bucket();
  const [files] = await b.getFiles({ prefix: 'diary/' });
  const cutoff = now - DIARY_RETENTION_DAYS * 86_400_000;
  let n = 0;
  for (const f of files) {
    const created = Date.parse(String(f.metadata.timeCreated || ''));
    if (Number.isFinite(created) && created < cutoff) {
      await f.delete({ ignoreNotFound: true });
      n++;
    }
  }
  return n;
}
