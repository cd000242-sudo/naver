/**
 * [2026-12-28 live] The stop button was pressed while a product page was open, and the crawler still opened a new
 * window 1.6 seconds later: the stop reached the writer only. Everything that opens a crawler page inside
 * runWithCrawlSignal now sees the same stop.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

export const CRAWL_CANCELLED_MESSAGE = '사용자가 작업을 취소했습니다.';

const crawlSignal = new AsyncLocalStorage<AbortSignal>();

/** Runs the crawl under this stop signal, and reports the stop itself instead of the half-finished result. */
export async function runWithCrawlSignal<T>(signal: AbortSignal, run: () => Promise<T>): Promise<T> {
  const outcome = await crawlSignal.run(signal, run).then(
    (value) => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, error }),
  );
  // The crawl swallows most failures, so the stop is checked here once more: it wins over any result or error.
  if (signal.aborted) throw new Error(CRAWL_CANCELLED_MESSAGE);
  if (outcome.ok) return outcome.value;
  throw outcome.error;
}

export function throwIfCrawlCancelled(): void {
  if (crawlSignal.getStore()?.aborted) throw new Error(CRAWL_CANCELLED_MESSAGE);
}

/** Calls `close` once when the stop arrives; the returned function takes the listener away again. */
export function onCrawlCancelled(close: () => void): () => void {
  const signal = crawlSignal.getStore();
  if (!signal) return () => undefined;
  signal.addEventListener('abort', close, { once: true });
  return () => signal.removeEventListener('abort', close);
}
