// src/main/services/issueCollectCancel.ts
// [2026-12-16] Which collections are running for which window, so the progress window's cancel button can stop
// the one it started (issue:cancelCollect). Before, the stop signal fired only when the window itself was destroyed.

const running = new Map<unknown, Set<AbortController>>();

/** Registers a running collection for its owner (the sender window); call the returned function when it ends. */
export function trackIssueCollect(owner: unknown, controller: AbortController): () => void {
  const list = running.get(owner) ?? new Set<AbortController>();
  list.add(controller);
  running.set(owner, list);
  return () => {
    list.delete(controller);
    if (list.size === 0 && running.get(owner) === list) running.delete(owner);
  };
}

/** Stops every collection that owner is running. Returns how many were stopped. */
export function cancelIssueCollect(owner: unknown): number {
  const list = running.get(owner);
  if (!list) return 0;
  let stopped = 0;
  for (const controller of list) {
    if (controller.signal.aborted) continue;
    controller.abort();
    stopped += 1;
  }
  return stopped;
}
