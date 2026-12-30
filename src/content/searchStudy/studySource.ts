/**
 * Puts the study in front of the writer: called once per article, right after the collected material was cleaned (2026-12-27).
 *
 * Every way of starting an article passes here - a keyword, an address, the daily scheduler, many accounts. Shopping posts are left out:
 * their material is the product page and its reviews, and other people's posts about the product are exactly what must not get in.
 */
import type { CompactMode } from '../compactPrompt/compactOutput.js';
import { userAuthoredPrompt } from '../../contentRequestSections.js';
import { narrowSearchQueries } from '../searchQueryNarrowing.js';
import { lookUpForMode } from './studyLookUp.js';
import { studyBeforeWriting, type FoundDocument, type StudyDeps } from './searchStudy.js';
import type { SearchStudy } from './studyTypes.js';

const ASK_SUBSCRIPTION_MS = 150_000;
const ASK_API_MS = 45_000;
const ASK_MAX_TOKENS = 1_600;

interface StudySource {
  readonly rawText?: string;
  readonly customPrompt?: string;
  readonly businessInfo?: { readonly faq?: string; readonly extra?: string; readonly industry?: string; readonly price?: string; readonly noCall?: string; readonly checkFirst?: string; readonly aftercare?: string } | null;
  readonly searchStudy?: SearchStudy | null;
}

interface StudyRoute {
  readonly subscription?: boolean;
  callModel(prompt: string, options: { maxTokens?: number; timeoutMs?: number; signal?: AbortSignal }): Promise<string>;
}

export interface StudyWiring {
  readonly keyword: string;
  readonly mode: CompactMode | null;
  readonly resolveRoute: () => Promise<StudyRoute | null>;
  readonly credentials: { readonly clientId?: string; readonly clientSecret?: string };
  readonly signal?: AbortSignal;
  readonly log?: (line: string) => void;
}

export function searchWith(wiring: Pick<StudyWiring, 'mode' | 'credentials'>, log: (line: string) => void): StudyDeps['search'] {
  return async (query, { max, deadlineAt }): Promise<readonly FoundDocument[]> => {
    const { clientId, clientSecret } = wiring.credentials;
    if (!clientId || !clientSecret) return [];
    log(`[빈자리 조사] 더 찾아봅니다: ${query}`);
    const { collectTopArticleFullTexts } = await import('../../sourceAssembler.js');
    return lookUpForMode(query, String(wiring.mode), { max, deadlineAt }, async (words, wanted) => {
      const found = await collectTopArticleFullTexts(words, clientId, clientSecret, () => undefined, wanted.deadlineAt, { maxSuccess: wanted.max, skipResearch: true, newsOnly: wanted.newsOnly });
      return found.documents.map((doc) => ({ title: String(doc.title || ''), body: String(doc.body || ''), url: doc.url }));
    });
  };
}

function requestOf(source: StudySource, mode: CompactMode): string {
  const own = source.businessInfo;
  const business = mode === 'business' ? [own?.industry, own?.extra, own?.faq, own?.price, own?.noCall, own?.checkFirst, own?.aftercare].filter(Boolean).join('\n') : '';
  return [userAuthoredPrompt(String(source.customPrompt ?? '').trim()), business].filter(Boolean).join('\n');
}

export async function studySource<T extends StudySource>(source: T, wiring: StudyWiring): Promise<T> {
  const log = wiring.log ?? console.log;
  const { mode, keyword } = wiring;
  if (!mode || mode === 'affiliate' || !keyword.trim() || source.searchStudy !== undefined || process.env.BLN_SEARCH_STUDY === '0') return source;
  try {
    const route = await wiring.resolveRoute();
    const { readSearchScreen } = await import('../../crawler/searchScreen/searchScreenPage.js');
    const now = new Date();
    const queries = narrowSearchQueries(keyword);
    const startedAt = Date.now();
    const { study, extraMaterial } = await studyBeforeWriting({
      keyword: queries[1] || queries[0] || keyword,
      mode,
      material: String(source.rawText || ''),
      today: `${now.getFullYear()}년 ${now.getMonth() + 1}월 ${now.getDate()}일`,
      request: requestOf(source, mode),
    }, {
      readScreen: (word) => readSearchScreen(word, log),
      ask: route ? (prompt, maxTokens = ASK_MAX_TOKENS) => route.callModel(prompt, { maxTokens, timeoutMs: route.subscription ? ASK_SUBSCRIPTION_MS : ASK_API_MS, signal: wiring.signal }) : null,
      search: searchWith(wiring, log),
      readBody: async (url) => (await import('../../analytics/serpProbe.js')).fetchPostBody(url),
      log,
    });
    log(`[빈자리 조사] 끝 — ${Math.round((Date.now() - startedAt) / 1000)}초, 더 넣은 자료 ${extraMaterial.length}자`);
    return { ...source, searchStudy: study, ...(extraMaterial ? { rawText: `${String(source.rawText || '')}\n\n${extraMaterial}` } : {}) };
  } catch (error) {
    log(`[빈자리 조사] 건너뜁니다: ${String((error as Error)?.message || error).split('\n')[0].slice(0, 100)}`);
    return source;
  }
}
