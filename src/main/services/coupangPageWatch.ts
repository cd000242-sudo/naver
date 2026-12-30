/**
 * Waits until the person has copied the Coupang page they opened themselves (2026-12-30). The clipboard is read only during such a wait, only a
 * copy of a product page is kept, and a wait ends by itself.
 */
import { parseCoupangPage, productIdOf, type CoupangPage } from '../../crawler/coupangPage.js';

export interface CoupangWatchDeps { readonly readText: () => string; readonly now: () => number; readonly sleep: (ms: number) => Promise<void> }
export type CoupangFound = { readonly page: CoupangPage } | { readonly stopped: 'cancelled' | 'timeout' | 'other-product'; readonly name?: string };

export const COUPANG_WAIT_MS = 10 * 60 * 1000;
const LOOK_EVERY_MS = 700;

export function createCoupangPageWatch(deps: CoupangWatchDeps) {
  let run = 0;
  const read = (): string => { try { return deps.readText(); } catch { return ''; } };
  return {
    async wait(link: string): Promise<CoupangFound> {
      run += 1;
      const mine = run;
      const end = deps.now() + COUPANG_WAIT_MS;
      const wanted = productIdOf(link);
      let last = read();
      while (deps.now() < end) {
        await deps.sleep(LOOK_EVERY_MS);
        if (mine !== run) return { stopped: 'cancelled' };
        const text = read();
        if (text === last) continue;
        last = text;
        const page = parseCoupangPage(text);
        if (!page) continue;
        return wanted && page.id && page.id !== wanted ? { stopped: 'other-product', name: page.name } : { page };
      }
      return { stopped: 'timeout' };
    },
    stop(): void { run += 1; },
  };
}
