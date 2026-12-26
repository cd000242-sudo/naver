import { normalizePreviousPostCategoryId, parsePreviousPostUrl, type PreviousPostCandidate, type PreviousPostScope } from './previousPostPolicy.js';
import { RELATED_SCORE, relevanceScore, tokenizeForRelevance, topicWeights } from './previousPostTopic.js';

/** Why a card took its slot; useful for logs and tests. */
export type PreviousPostCardReason = 'pinned' | 'related' | 'popular' | 'latest';

export interface PreviousPostCardPick {
  readonly url: string;
  readonly title: string;
  readonly categoryId?: string;
  readonly reason: PreviousPostCardReason;
  readonly candidate: PreviousPostCandidate;
}

export interface PreviousPostCardSelectionInput {
  readonly candidates: readonly PreviousPostCandidate[];
  readonly scope: PreviousPostScope;
  readonly title?: string;
  readonly keywords?: readonly string[];
  readonly excludePostId?: string;
  /** Card URLs attached to recent posts, most recent first. */
  readonly recentUrls?: readonly string[];
  /** A card the owner chose explicitly; it always takes the first slot. */
  readonly pinned?: PreviousPostCandidate;
  readonly count?: number;
  readonly now?: number;
}

type SlotKind = 'related' | 'popular';

/** Two related posts keep the reader on the topic; one popular post shows the blog's strongest content. */
const SLOT_PLAN: readonly SlotKind[] = ['related', 'related', 'popular'];
export const MAX_PREVIOUS_POST_CARDS = SLOT_PLAN.length;

interface Entry {
  readonly candidate: PreviousPostCandidate;
  readonly key: string;
  readonly url: string;
  readonly title: string;
  readonly categoryId?: string;
  readonly sameCategory: boolean;
  readonly publishedMs: number;
  readonly relevance: number;
  readonly popularity: number;
  /** Position in recentUrls (0 = attached most recently); -1 when never attached recently. */
  readonly recentRank: number;
}

/**
 * Public likes plus comments. Both are reader actions on the same public list;
 * read counts are not exposed by the list API, so they are not used.
 */
export function popularityScore(candidate: { sympathyCount?: number; commentCount?: number }): number {
  const count = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0);
  return count(candidate.sympathyCount) + count(candidate.commentCount);
}

function postKey(url: unknown): string | undefined {
  const parsed = parsePreviousPostUrl(url);
  return parsed ? `${parsed.blogId}:${parsed.postId}` : undefined;
}

function buildEntries(input: PreviousPostCardSelectionInput, blogId: string, categoryId: string | undefined, now: number): Entry[] {
  const recentKeys = (input.recentUrls || []).map(postKey);
  const seen = new Set<string>();
  const entries: Omit<Entry, 'relevance'>[] = [];
  for (const candidate of Array.isArray(input.candidates) ? input.candidates : []) {
    if (!candidate || (input.excludePostId && candidate.id === input.excludePostId)) continue;
    if (candidate.isPublished === false || candidate.publishMode !== 'publish') continue;
    const publishedMs = Date.parse(candidate.publishedAt || '');
    const parsed = parsePreviousPostUrl(candidate.publishedUrl);
    const key = postKey(candidate.publishedUrl);
    const candidateCategory = normalizePreviousPostCategoryId(candidate.publishedCategoryId);
    if (!parsed || !key || parsed.blogId !== blogId || String(candidate.publishedBlogId || '').toLowerCase() !== blogId) continue;
    if (!candidateCategory || !Number.isFinite(publishedMs) || publishedMs > now || seen.has(key)) continue;
    seen.add(key);
    entries.push({
      candidate, key,
      url: String(candidate.publishedUrl).trim(),
      title: String(candidate.title || '').trim() || '이전 글 보기',
      categoryId: candidateCategory,
      sameCategory: candidateCategory === categoryId,
      publishedMs,
      popularity: popularityScore(candidate),
      recentRank: recentKeys.indexOf(key),
    });
  }
  const titles = entries.map(entry => tokenizeForRelevance(entry.title));
  const weights = topicWeights(input.title, input.keywords || [], titles);
  return entries.map((entry, index) => ({ ...entry, relevance: relevanceScore(weights, titles[index]) }));
}

function bySlot(kind: SlotKind) {
  return (a: Entry, b: Entry): number => {
    return (kind === 'popular' ? b.popularity - a.popularity : 0) || b.publishedMs - a.publishedMs || a.key.localeCompare(b.key);
  };
}

/** Fresh same-category → fresh other-category → recently used same-category → recently used other-category. */
function tiersOf(pool: readonly Entry[]): Entry[][] {
  const fresh = pool.filter(entry => entry.recentRank < 0);
  const used = pool.filter(entry => entry.recentRank >= 0);
  return [
    fresh.filter(entry => entry.sameCategory), fresh.filter(entry => !entry.sameCategory),
    used.filter(entry => entry.sameCategory), used.filter(entry => !entry.sameCategory),
  ];
}

/**
 * Posts about the same subject, best first. They come before the "fresh first" tiers: a reader who just finished this post does not
 * know which cards other posts carried, but does notice when none of the three has anything to do with it. Only the cards of the
 * very last post stay out, so two posts in a row never end the same way.
 */
function relatedOf(pool: readonly Entry[]): Entry[] {
  const rank = (entry: Entry) => entry.relevance + (entry.sameCategory ? 0.1 : 0) - (entry.recentRank >= 0 ? 0.3 : 0);
  return pool.filter(entry => entry.relevance >= RELATED_SCORE && !(entry.recentRank >= 0 && entry.recentRank < SLOT_PLAN.length))
    .sort((a, b) => rank(b) - rank(a) || b.publishedMs - a.publishedMs || a.key.localeCompare(b.key));
}

function pickForSlot(pool: readonly Entry[], kind: SlotKind): { entry: Entry; reason: PreviousPostCardReason } | null {
  const [related] = kind === 'related' ? relatedOf(pool) : [];
  if (related) return { entry: related, reason: 'related' };
  const tier = tiersOf(pool).find(list => list.length > 0);
  if (!tier) return null;
  const compare = bySlot(kind);
  // Recently used cards come back oldest-first, so the same card does not return on consecutive posts.
  const sorted = [...tier].sort((a, b) => (a.recentRank >= 0 ? b.recentRank - a.recentRank : 0) || compare(a, b));
  const entry = sorted[0];
  return { entry, reason: kind === 'popular' && entry.popularity > 0 ? 'popular' : 'latest' };
}

function toPick(entry: Entry, reason: PreviousPostCardReason): PreviousPostCardPick {
  return { url: entry.url, title: entry.title, categoryId: entry.categoryId, reason, candidate: entry.candidate };
}

/**
 * Deterministic card choice for the end of a post: two related posts and one popular post,
 * same category first, avoiding cards attached to recent posts while alternatives exist.
 */
export function selectPreviousPostCards(input: PreviousPostCardSelectionInput): PreviousPostCardPick[] {
  const blogId = String(input.scope?.blogId || '').trim().toLowerCase();
  const categoryId = normalizePreviousPostCategoryId(input.scope?.categoryId);
  const now = input.now ?? Date.now();
  const count = Math.max(0, Math.min(MAX_PREVIOUS_POST_CARDS, Math.floor(input.count ?? MAX_PREVIOUS_POST_CARDS)));
  if (!/^[a-z0-9_-]+$/.test(blogId) || !Number.isFinite(now) || count === 0) return [];

  const entries = buildEntries(input, blogId, categoryId, now);
  const picks: PreviousPostCardPick[] = [];
  const taken = new Set<string>();
  const pinnedKey = postKey(input.pinned?.publishedUrl);
  const pinnedParsed = parsePreviousPostUrl(input.pinned?.publishedUrl);
  let slots: readonly SlotKind[] = SLOT_PLAN.slice(0, count);
  if (input.pinned && pinnedKey && pinnedParsed?.blogId === blogId) {
    const pinnedEntry = entries.find(entry => entry.key === pinnedKey);
    picks.push(pinnedEntry ? toPick(pinnedEntry, 'pinned') : {
      url: String(input.pinned.publishedUrl).trim(),
      title: String(input.pinned.title || '').trim() || '이전 글 보기',
      categoryId: normalizePreviousPostCategoryId(input.pinned.publishedCategoryId),
      reason: 'pinned', candidate: input.pinned,
    });
    taken.add(pinnedKey);
    slots = SLOT_PLAN.slice(1, count);
  }
  // Nothing in this category is about the subject but another category has it: open with this category's best-liked post and keep
  // both related places, instead of spending one on an unrelated newest post.
  if (picks.length === 0 && slots.length === SLOT_PLAN.length) {
    const related = relatedOf(entries);
    if (related.length > 0 && !related.some(entry => entry.sameCategory)) slots = ['popular', 'related', 'related'];
  }
  for (const kind of slots) {
    let pool = entries.filter(entry => !taken.has(entry.key));
    // The first card doubles as the legacy same-category previous post.
    if (picks.length === 0 && pool.some(entry => entry.sameCategory)) pool = pool.filter(entry => entry.sameCategory);
    const chosen = pickForSlot(pool, kind);
    if (!chosen) break;
    taken.add(chosen.entry.key);
    picks.push(toPick(chosen.entry, chosen.reason));
  }
  return picks;
}
