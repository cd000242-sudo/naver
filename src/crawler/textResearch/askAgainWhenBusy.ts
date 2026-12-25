// Several searches start together and the per-second limit refuses some of them with 429: 24 searches came back empty on
// 12/05 and 12/07 that way. One more try after a pause; a used-up daily quota simply answers 429 again.
const PAUSE_MS = 1100;
const JITTER_MS = 700;

export async function askAgainWhenBusy<T extends { readonly status: number }>(ask: () => Promise<T>, pauseMs = PAUSE_MS + Math.random() * JITTER_MS): Promise<T> {
  const first = await ask();
  if (first.status !== 429) return first;
  await new Promise((resolve) => setTimeout(resolve, pauseMs));
  return ask();
}
