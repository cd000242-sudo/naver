/**
 * Time left for the reading passes after the article is written (2026-12-26).
 *
 * The screen gives an API engine six minutes and an agent thirty (renderer contentGeneration.ts). A slow article plus two more passes
 * could run past six minutes: the finished post was thrown away and the person had paid for it. A pass that cannot finish in time is
 * left out, or gets only the time that is left.
 */
const SCREEN_LIMIT_MS = Object.freeze({ api: 360_000, agent: 1_800_000 });
/** Title review, saving and the trip back to the screen. */
const RESERVED_MS = 45_000;
const SHORTEST_PASS_MS = 60_000;
const API_ENGINES: ReadonlySet<string> = new Set(['claude', 'openai', 'gemini', 'perplexity']);

export const screenLimitMs = (provider: string): number => (API_ENGINES.has(provider) ? SCREEN_LIMIT_MS.api : SCREEN_LIMIT_MS.agent);

/** The log is read by the person using the app: the side-call route names its limits in English codes. */
export const failureReason = (error: unknown): string => {
  const text = String(error instanceof Error ? error.message : error ?? '');
  return text === 'ANALYSIS_TIMEOUT' ? '시간 초과' : text === 'ANALYSIS_CANCELLED' ? '취소됨' : text;
};

/** null = leave the pass out. */
export function passTimeoutMs(input: { readonly provider: string; readonly startedAt: number; readonly wantedMs: number; readonly now?: number }): number | null {
  const left = screenLimitMs(input.provider) - RESERVED_MS - ((input.now ?? Date.now()) - input.startedAt);
  return left < SHORTEST_PASS_MS ? null : Math.min(input.wantedMs, left);
}
