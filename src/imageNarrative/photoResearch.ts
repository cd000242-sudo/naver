/** Joins the photo post to the result page of the word customers type (2026-12-30; what is asked: narrativeBuilder/photoStudy.ts). */
import { fetchPostBody } from '../analytics/serpProbe.js';
import { readSearchScreen } from '../crawler/searchScreen/searchScreenPage.js';
import { studyForPhotos, type PhotoStudy, type PhotoStudyInput } from './narrativeBuilder/photoStudy.js';
import type { WordDeps } from './narrativeBuilder/photoWord.js';

const squash = (text: string): string => text.replace(/\s+/gu, '').toLowerCase();

/** Monthly searches from the person's own search-ad key; undefined when there is none. */
async function monthlySearches(): Promise<WordDeps['monthlyOf']> {
  const [{ loadConfig }, { searchAdCredentials, lookupSearchAdKeyword }] = await Promise.all([import('../configManager.js'), import('../agents/searchAdKeyword.js')]);
  const { naverAdApiKey, naverAdSecretKey, naverAdCustomerId } = await loadConfig();
  const credentials = searchAdCredentials(naverAdApiKey, naverAdSecretKey, naverAdCustomerId);
  if (!credentials) return undefined;
  return async (keyword) => { const found = await lookupSearchAdKeyword(keyword, credentials); return found ? found.monthlyPcQcCnt + found.monthlyMobileQcCnt : null; };
}

async function isCompleted(keyword: string): Promise<boolean> {
  const { getNaverAutocomplete } = await import('../naverSearchApi.js');
  return (await getNaverAutocomplete(keyword)).some((said) => squash(said).startsWith(squash(keyword)));
}

export const createPhotoResearch = (word?: string) => async (input: Omit<PhotoStudyInput, 'word'>): Promise<PhotoStudy | null> => {
  const monthlyOf = word ? undefined : await monthlySearches().catch(() => undefined);
  return studyForPhotos({ ...input, word }, { readScreen: (keyword) => readSearchScreen(keyword), readBody: (url) => fetchPostBody(url), isTyped: isCompleted, ...(monthlyOf ? { monthlyOf } : {}) });
};
