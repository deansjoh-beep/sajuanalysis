import { collection, getDocs, limit, orderBy, query, where, type Timestamp } from 'firebase/firestore';
import { db } from '../firebase';

/** 후기 조회의 단일 소스 — 랜딩(최근 3개)과 전체 후기 페이지(/reviews)가 함께 쓴다. */
export interface ReviewDoc {
  id: string;
  authorName: string;
  content: string;
  rating: number;
  imageUrls?: string[];
  sourcePage?: string;
  adminReply?: string;
  createdAt?: Timestamp | null;
  approvedAt?: Timestamp | null;
}

export const LANDING_REVIEW_COUNT = 3;
/** 전체 페이지가 한 번에 읽는 상한. 넘기 시작하면 커서 방식으로 바꾼다. */
export const MAX_REVIEWS = 500;

export const isReviewsPath = (pathname: string) => /^\/reviews\/?$/.test(pathname);

const publishedMillis = (review: ReviewDoc) =>
  review.approvedAt?.toMillis?.() ?? review.createdAt?.toMillis?.() ?? 0;

/** 개발 중 넣은 시험 글(sourcePage 'test')은 손님 후기가 아니므로 빼고, 최신순으로 돌려준다. */
export const toPublicReviews = (docs: ReviewDoc[]): ReviewDoc[] =>
  docs.filter((review) => review.sourcePage !== 'test').sort((a, b) => publishedMillis(b) - publishedMillis(a));

export const averageRating = (reviews: ReviewDoc[]): string | null =>
  reviews.length ? (reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length).toFixed(1) : null;

async function fetchApproved(max: number): Promise<ReviewDoc[]> {
  const approved = where('status', '==', 'approved');
  const read = async (...constraints: Parameters<typeof query>[1][]) => {
    const snap = await getDocs(query(collection(db, 'reviews'), ...constraints));
    return toPublicReviews(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as ReviewDoc));
  };
  try {
    return await read(approved, orderBy('approvedAt', 'desc'), limit(max));
  } catch (error) {
    // 색인이 없는 환경 — 정렬 없이 읽어 화면에서 정렬한다.
    console.warn('[reviews] 정렬 조회 실패, 단순 조회로 대체:', error);
    return read(approved, limit(MAX_REVIEWS));
  }
}

/** 시험 글이 섞여도 3개가 채워지도록 조금 넉넉히 읽는다. */
export const fetchRecentReviews = async () =>
  (await fetchApproved(LANDING_REVIEW_COUNT + 5)).slice(0, LANDING_REVIEW_COUNT);

export const fetchAllReviews = () => fetchApproved(MAX_REVIEWS);
