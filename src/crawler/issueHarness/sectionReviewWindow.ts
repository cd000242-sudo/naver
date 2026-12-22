import type { FetchedCandidate } from './candidateFetcher.js';
import type { VisionGateBudget } from './visionGate.js';

/** Keep all profile, login and browser operations in the original order. */
export function serializeSources<A extends unknown[], R>(load: (...args: A) => Promise<R>) {
  let idle = Promise.resolve();
  return (...args: A) => {
    const value = idle.then(() => load(...args));
    // The caller observes the error. Release the queue even when a source fails.
    idle = value.then(() => undefined, () => undefined);
    return value;
  };
}

type Outcome<T> = { value: T } | { error: unknown };

/** Overlap the next independent review with the current one. The two calls
 * cannot spend the same allowance. Only the ordered consumer may place images. */
export async function reviewSections<T>(
  count: number, shared: VisionGateBudget, ceiling: number, overlap: boolean,
  signal: AbortSignal | undefined,
  review: (index: number, budget: VisionGateBudget, limit: number, hasNext: boolean) => Promise<T>,
  place: (result: T) => void, stop?: AbortController,
): Promise<void> {
  const limit = Math.min(shared.maxImages, ceiling);
  if (!overlap || count < 2) {
    for (let i = 0; i < count && !signal?.aborted; i++) {
      const available = Math.max(0, limit - shared.inspected);
      const share = Math.ceil(available / (count - i));
      place(await review(i, shared, shared.inspected + share, available > share));
    }
    return;
  }

  const pending: Promise<Outcome<T>>[] = [];
  let reserved = 0;
  let next = 0;
  let failed = false;
  const start = (i: number, share: number, more: boolean) => {
    reserved += share;
    const budget = { maxImages: share, inspected: 0 };
    return review(i, budget, share, more)
      .then(value => ({ value }), error => { failed = true; stop?.abort(); return { error }; })
      .finally(() => {
        reserved -= share;
        shared.inspected += budget.inspected;
      });
  };
  try {
    while ((next < count || pending.length) && !signal?.aborted) {
      while (!failed && pending.length < 2 && next < count && !signal?.aborted) {
        const available = Math.max(0, limit - shared.inspected - reserved);
        if (!available && pending.length) break;
        const share = Math.ceil(available / (count - next));
        pending.push(start(next++, share, available > share));
      }
      const head = pending.shift();
      if (!head) break;
      const result = await head;
      if ('error' in result) throw result.error;
      if (!signal?.aborted) place(result.value);
    }
  } finally {
    await Promise.all(pending);
  }
}

export const reviewedPhoto = (item: FetchedCandidate) => ({
  ...item.candidate, width: item.width, height: item.height,
  ...(item.relevanceScore !== undefined ? { relevanceScore: item.relevanceScore } : {}),
  ...(item.qualityScore !== undefined ? { qualityScore: item.qualityScore } : {}),
  // Source-adapter metadata is not evidence: only the vision-returned fields may certify a role.
  verifiedRoles: item.verifiedRoles,
  evidenceLevel: item.evidenceLevel,
});
