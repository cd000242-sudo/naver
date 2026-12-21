import type { HeadingQuerySet, IssueCollectPayload, IssueHarnessOptions, IssueCandidateImage } from './types.js';

/** Parallel I/O only. Commit in rank order and never request more than can still be used. */
export async function orderedWindow<T, R>(
  items: readonly T[], width: number, remaining: () => number,
  prepare: (item: T) => Promise<R>, consume: (value: R) => void | Promise<void>, signal?: AbortSignal,
): Promise<void> {
  type Prepared = { value: R } | { error: unknown };
  const pending: Promise<Prepared>[] = [];
  let cursor = 0;
  while (!signal?.aborted) {
    const capacity = Math.min(Math.max(1, Math.floor(width)), Math.floor(remaining()));
    while (pending.length < capacity && cursor < items.length && !signal?.aborted) {
      const item = items[cursor++];
      // Capture rejections immediately, even when an earlier transfer is still in flight.
      pending.push(prepare(item).then(value => ({ value }), error => ({ error })));
    }
    const next = pending.shift();
    if (!next || signal?.aborted) return;
    const result = await next;
    if (signal?.aborted) return;
    if ('error' in result) throw result.error;
    await consume(result.value);
  }
}


/** Warm only the first two slots (at most 8 pages), reserving capacity for missing sections. */
export async function prepareBodyPhotos(
  payload: IssueCollectPayload, sets: HeadingQuerySet[], options: IssueHarnessOptions,
): Promise<IssueCandidateImage[]> {
  if (options.scenePhotos || options.scope || !options.visionRoute || !options.sceneResearch ||
      !payload.mainKeyword || options.signal?.aborted || !sets.length) return [];
  try {
    return await options.sceneResearch(payload.mainKeyword, sets.slice(0, 2).map(q => ({
      ...q, headingBody: payload.headings.find(h=>h.title.trim()===q.heading.trim())?.body,
    })), 0, options.signal);
  } catch {
    console.warn('[IssueHarness] 본문 사진 사전 검색 실패, 개별 소제목 검색을 계속합니다.');
    return [];
  }
}
