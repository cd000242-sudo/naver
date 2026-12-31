/**
 * What a finished business post gets from the place and the job (2026-12-31): the tags on arrival, the title at the very end.
 *
 * Keyword posts and photo posts both end here, so a title and a tag say the same place whichever way the post was made.
 */
import type { BusinessInfoPromptInput } from '../businessInfoPromptBlock.js';
import { userAuthoredPrompt } from '../../contentRequestSections.js';
import { businessTags, coreJob } from './businessTags.js';
import { carriesWords, placeTitle } from './businessTitle.js';
import { jobPlaceOf, type JobPlace } from './jobPlace.js';

export interface BusinessSource {
  readonly contentMode?: unknown;
  readonly businessInfo?: BusinessInfoPromptInput | null;
  readonly metadata?: { readonly keywords?: unknown } | null;
  readonly personalExperience?: string;
  readonly customPrompt?: string;
}

const keywordsOf = (source: BusinessSource): readonly string[] => (Array.isArray(source.metadata?.keywords) ? source.metadata.keywords.map((word) => String(word ?? '').trim()).filter(Boolean) : []);

/** Collected articles are left out on purpose: the places in them belong to other shops. */
export function businessPlaceOf(source: BusinessSource, keyword?: string): JobPlace {
  const words = keywordsOf(source);
  return jobPlaceOf({
    info: source.businessInfo,
    keyword: keyword || words[0],
    moreKeywords: words.slice(1),
    notes: [source.personalExperience, userAuthoredPrompt(String(source.customPrompt ?? '').trim())].filter(Boolean).join('\n'),
  });
}

/** The names of jobs the writer listed for this customer. */
export function customerWords(article: unknown): readonly string[] {
  const words = (article as { readonly customer?: { readonly words?: unknown } } | null | undefined)?.customer?.words;
  return Array.isArray(words) ? words.filter((word): word is string => typeof word === 'string' && word.trim().length > 0).slice(0, 8) : [];
}

export interface TagRequest {
  readonly given: unknown;
  readonly words: readonly string[];
  readonly keyword?: string;
  readonly place: JobPlace;
  readonly name?: string;
}

/** The job the person typed comes first; the writer's list only adds to it. */
export function tagsOf({ given, words, keyword, place, name }: TagRequest): string[] {
  const list = Array.isArray(given) ? given : [];
  const typed = keyword ? coreJob(keyword, place) : '';
  // A sentence in the keyword box ("하수구가 막혔을 때 부르는 곳") is not the name of a job.
  const first = typed && typed.length <= 10 ? [typed] : [];
  const made = businessTags({ given: list, words: [...first, ...words], place, name });
  return made.length > 0 ? made.map((tag) => `#${tag}`) : list.map(String);
}

export function businessTagsFor(article: unknown, source: BusinessSource, keyword?: string): string[] {
  return tagsOf({ given: (article as { readonly hashtags?: unknown } | null)?.hashtags, words: customerWords(article), keyword: keyword || keywordsOf(source)[0], place: businessPlaceOf(source, keyword), name: source.businessInfo?.name });
}

/** The keyword is not pushed to the front of a title that says the job already: that made "부산 하수구막힘 부산진구 연지동 …". */
export function saysJob(title: string, keyword: string, source: BusinessSource): boolean {
  return carriesWords(title, keyword) || carriesWords(title, coreJob(keyword, businessPlaceOf(source, keyword)));
}

/** Last look at the title. A title the person fixed is not touched. */
export function settleBusinessTitle<T extends { selectedTitle?: string }>(content: T, source: BusinessSource, keyword: string | undefined, locked: boolean): T {
  const title = String(content.selectedTitle ?? '').trim();
  if (locked || !title) return content;
  const made = placeTitle(title, businessPlaceOf(source, keyword));
  if (made === title) return content;
  console.log(`[업체 제목] 적어 준 곳을 제목에 채웠습니다: "${title}" → "${made}"`);
  return { ...content, selectedTitle: made };
}
