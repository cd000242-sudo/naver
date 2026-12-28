/** Resolves with `fallback` as soon as the signal aborts, so a call that cannot be interrupted is left behind. */
export function untilAborted<T>(work: Promise<T>, signal: AbortSignal | undefined, fallback: T): Promise<T> {
  if (!signal) return work;
  return new Promise<T>((resolve, reject) => {
    const giveUp = (): void => resolve(fallback);
    const done = (): void => signal.removeEventListener('abort', giveUp);
    if (signal.aborted) giveUp(); else signal.addEventListener('abort', giveUp, { once: true });
    // Both handlers are attached, so a failure that arrives after the abort is not left unhandled.
    work.then(value => { done(); resolve(value); }, error => { done(); reject(error); });
  });
}
