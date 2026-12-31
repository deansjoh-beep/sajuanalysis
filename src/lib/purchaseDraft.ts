/**
 * 구매 화면 입력 내용 임시 보관 — 구매 도중 개인정보 처리방침 등 다른 탭을 보고 와도 다시 입력하지 않게 한다.
 * 연락처가 들어 있으므로 메모리에만 두고 브라우저 저장소에는 쓰지 않는다(창을 닫거나 새로고침하면 사라진다).
 */
export interface PurchaseDraft {
  fields: Record<string, unknown>;
  /** 처리방침을 열 때의 구매 단계. 있으면 돌아왔을 때 그 단계에서 이어 간다. */
  resume?: { step: string; product?: string | null };
}

const drafts = new Map<string, PurchaseDraft>();

export function draftFields<T extends object>(key: string): Partial<T> {
  return (drafts.get(key)?.fields ?? {}) as Partial<T>;
}

export function saveDraftFields(key: string, fields: object): void {
  drafts.set(key, { ...drafts.get(key), fields: { ...fields } });
}

export function markDraftResume(key: string, step: string, product?: string | null): void {
  drafts.set(key, { fields: drafts.get(key)?.fields ?? {}, resume: { step, product } });
}

/** 이어 갈 단계를 꺼낸다 — 한 번 꺼내면 비워 다음 방문은 처음 화면부터 시작한다. */
export function takeDraftResume(key: string): PurchaseDraft['resume'] {
  const draft = drafts.get(key);
  if (!draft?.resume) return undefined;
  const { resume } = draft;
  drafts.set(key, { fields: draft.fields });
  return resume;
}

export function clearPurchaseDraft(key?: string): void {
  if (key) drafts.delete(key);
  else drafts.clear();
}
