/**
 * 「손님이 찾는 글감」 (2027-01-01): the button of the shop mode. Runs on the engine the person chose, never on another one, and answers with a
 * reason instead of throwing. Nothing is written and nothing is published here.
 */
import { app, ipcMain } from 'electron';
import { loadConfig } from '../../configManager.js';
import { resolveBusinessIndustry } from '../../content/businessIndustryDetector.js';
import { findCustomerNeeds, type NeedsDeps } from '../../content/customerNeeds/customerNeeds.js';
import type { NeedsShop } from '../../content/customerNeeds/needsPrompts.js';
import { failureReason } from '../../content/deskEdit/passTime.js';
import { createCustomerNeedsStore, type KeptNeeds } from '../services/customerNeedsStore.js';
import { resolveSelectedEngineRoute } from './paraphraseAnalysisHandlers.js';

const CALL_TIMEOUT_MS = 5 * 60 * 1000;
const MAX_TOKENS = 8000;

export type NeedsResponse = { readonly ok: true; readonly kept: KeptNeeds } | { readonly ok: false; readonly error: string; readonly stopped?: boolean };

const text = (value: unknown, limit: number): string => (typeof value === 'string' ? value.replace(/\s+/gu, ' ').trim().slice(0, limit) : '');

/** The screen sends what stands in its boxes; only these few are used. */
export function readNeedsRequest(raw: unknown): { readonly shop: NeedsShop; readonly generator: string } | string {
  const request = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const info = (request.info && typeof request.info === 'object' ? request.info : {}) as Record<string, unknown>;
  const jobs = text(request.jobs, 200);
  if (jobs.length < 2) return '어떤 일을 하시는지 적어 주세요. 예: 하수구막힘, 변기막힘, 누수탐지';
  const name = text(info.name, 60);
  const industry = resolveBusinessIndustry(text(info.industry, 60) || undefined, name || undefined, jobs);
  return {
    generator: text(request.generator, 60),
    shop: { jobs, name, region: info.serviceArea === 'nationwide' ? '' : text(info.region, 80), careful: industry === 'medical' || industry === 'professional' },
  };
}

/** Undefined without the person's own search-ad key: the cards then show no number. */
async function monthlySearches(config: Record<string, unknown>): Promise<NeedsDeps['monthlyOf']> {
  const { searchAdCredentials, lookupSearchAdKeyword } = await import('../../agents/searchAdKeyword.js');
  const [key, secret, customer] = [config.naverAdApiKey, config.naverAdSecretKey, config.naverAdCustomerId].map((value) => (typeof value === 'string' ? value : undefined));
  const credentials = searchAdCredentials(key, secret, customer);
  if (!credentials) return undefined;
  return async (word) => {
    const found = await lookupSearchAdKeyword(word, credentials);
    return found ? found.monthlyPcQcCnt + found.monthlyMobileQcCnt : null;
  };
}

export function registerCustomerNeedsHandlers(): void {
  const store = createCustomerNeedsStore(() => app.getPath('userData'));
  let running: AbortController | null = null;

  ipcMain.handle('business:needsSaved', (): Promise<KeptNeeds | null> => store.load());
  ipcMain.handle('business:needsStop', () => { running?.abort(new Error('NEEDS_STOPPED')); return { ok: true }; });
  ipcMain.handle('business:needs', async (event, raw: unknown): Promise<NeedsResponse> => {
    if (running) return { ok: false, error: '이미 글감을 찾고 있습니다.' };
    const request = readNeedsRequest(raw);
    if (typeof request === 'string') return { ok: false, error: request };
    const controller = new AbortController();
    running = controller;
    const { signal } = controller;
    try {
      const config = (await loadConfig()) as unknown as Record<string, unknown>;
      const route = resolveSelectedEngineRoute(request.generator || String(config.primaryGeminiTextModel || ''), config, { tier: 'quality' });
      if (!route) return { ok: false, error: '고른 글쓰기 엔진이 연결되어 있지 않습니다. 엔진 연결을 먼저 확인해 주세요.' };
      const [{ getNaverAutocomplete }, { readAskedPosts }, monthlyOf, before] = await Promise.all([
        import('../../naverSearchApi.js'), import('../../crawler/livedStories/askedPosts.js'), monthlySearches(config), store.load(),
      ]);
      const found = await findCustomerNeeds(request.shop, {
        ask: (prompt) => route.callModel(prompt, { timeoutMs: CALL_TIMEOUT_MS, maxTokens: MAX_TOKENS, signal }),
        typedFor: getNaverAutocomplete,
        readPosts: (word) => readAskedPosts(word),
        monthlyOf,
        signal,
        onStep: (step, note) => { try { event.sender.send('business:needsStep', step, note); } catch { /* the window may be gone */ } },
      }, before?.jobs === request.shop.jobs ? before.shown : []);
      const fresh = { jobs: request.shop.jobs, region: request.shop.region, foundAt: new Date().toISOString(), ...found };
      // A full disk must not take away what was just found.
      const kept = await store.save(fresh).catch((error: Error) => { console.warn('[손님이 찾는 글감] 저장하지 못했습니다:', error.message); return { ...fresh, shown: [] }; });
      return { ok: true, kept };
    } catch (error: unknown) {
      if (signal.aborted) return { ok: false, stopped: true, error: '찾기를 멈췄습니다.' };
      const why = failureReason(error);
      console.warn(`[손님이 찾는 글감] 실패: ${why}`);
      return { ok: false, error: why || '글감을 찾지 못했습니다.' };
    } finally {
      running = null;
    }
  });
}
