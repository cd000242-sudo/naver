/**
 * Puts what people went through in front of the writer of a keyword or shopping post (2026-12-30). Runs beside the study of the result
 * page (searchStudy/studySource.ts) and never stops an article.
 *
 * News, prices and laws have no "I tried everything" in them, so those categories are left alone; so are clinics and law offices, whose
 * advertising may not carry other people's cases.
 */
import type { CompactMode } from '../compactPrompt/compactOutput.js';
import { resolveBusinessIndustry } from '../businessIndustryDetector.js';
import type { BusinessInfoPromptInput } from '../businessInfoPromptBlock.js';
import { isExperienceCategory } from '../kinExperienceMaterial.js';
import { narrowSearchQueries } from '../searchQueryNarrowing.js';
import type { StudyWiring } from '../searchStudy/studySource.js';
import { findLivedStories, type LivedStory, type StoryDeps } from './livedStories.js';
import { storyMaterial } from './storyBlock.js';

const ASK_SUBSCRIPTION_MS = 120_000;
const ASK_API_MS = 45_000;
const ASK_MAX_TOKENS = 1_600;

interface LivedSource {
  readonly rawText?: string;
  readonly title?: string;
  readonly categoryHint?: string;
  readonly productInfo?: { readonly name?: string } | null;
  readonly productReviews?: readonly string[];
  readonly businessInfo?: BusinessInfoPromptInput | null;
  readonly livedStories?: readonly LivedStory[] | null;
}

/** What the look-up goes by, or null when this post has no lived trouble behind it. */
export function storyTopic(source: LivedSource, mode: CompactMode | null, keyword: string): { readonly topic: string; readonly reviews?: readonly string[] } | null {
  if (mode === 'affiliate') {
    const topic = String(source.productInfo?.name || source.title || keyword).trim();
    return topic ? { topic, reviews: source.productReviews ?? [] } : null;
  }
  const queries = narrowSearchQueries(keyword);
  const word = queries[1] || queries[0] || keyword.trim();
  if (!word || mode === null || mode === 'custom') return null;
  if (mode === 'business') {
    const industry = resolveBusinessIndustry(source.businessInfo?.industry, source.businessInfo?.name, keyword);
    return industry === 'medical' || industry === 'professional' ? null : { topic: word };
  }
  const category = String(source.categoryHint ?? '').trim();
  return isExperienceCategory(category) || (!category && mode !== 'homefeed') ? { topic: word } : null;
}

export async function livedStoriesFor(source: LivedSource, wiring: StudyWiring, readPosts?: StoryDeps['readPosts']): Promise<readonly LivedStory[]> {
  if (source.livedStories || process.env.BLN_LIVED_STORIES === '0') return source.livedStories ?? [];
  const wanted = storyTopic(source, wiring.mode, wiring.keyword);
  if (!wanted) return [];
  const log = wiring.log ?? console.log;
  const route = await wiring.resolveRoute().catch(() => null);
  if (!route) return [];
  return findLivedStories(wanted, {
    ask: (prompt) => route.callModel(prompt, { maxTokens: ASK_MAX_TOKENS, timeoutMs: route.subscription ? ASK_SUBSCRIPTION_MS : ASK_API_MS, signal: wiring.signal }),
    readPosts: readPosts ?? (async (word) => (await import('../../crawler/livedStories/askedPosts.js')).readAskedPosts(word)),
    log,
  });
}

/** The stories stand in the material as well: the guards that check quotes and facts read only that. */
export const withLivedStories = <T extends LivedSource>(source: T, stories: readonly LivedStory[]): T =>
  (stories.length === 0 || source.livedStories ? source : { ...source, livedStories: stories, rawText: [String(source.rawText ?? '').trim(), storyMaterial(stories)].filter(Boolean).join('\n\n') });
