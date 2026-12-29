// src/main/services/affiliateLinkWatch.ts
// [2026-12-29 owner] 「한 번 누르면 나머지 자동」: while the member makes their link in their own browser, the app waits for that
// link to be copied. It looks at the clipboard only during such a wait, keeps nothing but a matching link, and a wait ends
// by itself.
import { affiliateLinkIn, affiliateSpaceIn, type AffiliateLane } from '../../shared/affiliateIssue.js';

export interface AffiliateFound { readonly link?: string; readonly space?: string; readonly stopped?: 'cancelled' | 'timeout' }
export interface AffiliateWatchDeps {
  readonly readText: () => string;
  readonly now: () => number;
  readonly sleep: (ms: number) => Promise<void>;
}
export const AFFILIATE_WAIT_MS = 10 * 60 * 1000;
const LOOK_EVERY_MS = 700;

/** `known` = the Brand Connect number that is saved. The same number again is no news; another one is another account. */
export function affiliateFoundIn(lane: AffiliateLane, text: string, known: string): AffiliateFound | null {
  const link = affiliateLinkIn(lane, text);
  if (link) return { link };
  const space = lane === 'brandconnect' ? affiliateSpaceIn(text) : '';
  return space && space !== known ? { space } : null;
}

export function createAffiliateLinkWatch(deps: AffiliateWatchDeps) {
  let run = 0;
  const read = (): string => { try { return deps.readText(); } catch { return ''; } };
  return {
    /** One wait at a time: a new one, or stop(), ends the one before. What was on the clipboard at the start is not a new link. */
    async wait(lane: AffiliateLane, knownSpace: string | Promise<string>): Promise<AffiliateFound> {
      run += 1;
      const mine = run;
      const until = deps.now() + AFFILIATE_WAIT_MS;
      let last = read();
      // The number comes from a file. A stop() in the meantime has to end this wait too, so it is awaited in here.
      const known = await knownSpace;
      if (mine !== run) return { stopped: 'cancelled' };
      while (deps.now() < until) {
        await deps.sleep(LOOK_EVERY_MS);
        if (mine !== run) return { stopped: 'cancelled' };
        const text = read();
        if (text === last) continue;
        last = text;
        const found = affiliateFoundIn(lane, text, known);
        if (found) return found;
      }
      return { stopped: 'timeout' };
    },
    stop(): void { run += 1; },
  };
}
