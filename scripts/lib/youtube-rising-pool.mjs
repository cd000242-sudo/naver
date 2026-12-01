/**
 * Several calls at a time for the "떡상 영상 보드" (2026-11-29). The channel table made the run long: dozens of playlistItems.list
 * calls and as many videos.list calls, one after another. They are independent, so they go out CONCURRENCY at a time. Every call
 * still has its own timeout and takes its time from the one shared run budget (youtube-rising-fetch.mjs), so the script still ends
 * inside the workflow's `timeout 120`.
 */

/** Calls in the air at once. */
export const CONCURRENCY = 6;

/**
 * `fn(item, index)` for every item, at most `limit` at a time, calls starting in input order; the results are in input order.
 * A call that throws counts as a failed call (null) and never stops the others.
 */
export async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const at = next++;
      try { results[at] = await fn(items[at], at); } catch { results[at] = null; }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
