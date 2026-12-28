// src/main/services/collectPhotosAbort.ts
// [2026-12-28] A photo search for a whole article runs for minutes, and the stop button only reached the drawing engines.
// Every running search is known here, so abortImageGeneration (stop button, timed-out request) ends it as well.

const runningSearches = new Set<AbortController>();

/** Registers a search that has started. The returned function removes it when the search has ended. */
export function trackCollectPhotos(controller: AbortController): () => void {
  runningSearches.add(controller);
  return () => { runningSearches.delete(controller); };
}

/** Stops every running search. A search that starts afterwards is not affected. */
export function abortCollectedPhotos(): void {
  runningSearches.forEach(controller => controller.abort());
}
