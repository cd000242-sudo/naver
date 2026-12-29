import { parsePreviousPostUrl } from '../shared/previousPostPolicy.js';

export type EditorTailCta = {
  readonly text?: string;
  readonly link?: string;
  // [v2.11.142] Per-CTA position ('bottom' | 'heading-N'). Absent → the global
  // ctaPosition decides (legacy behaviour preserved).
  readonly position?: string;
};

export type EditorTailPlanInput = {
  readonly previousPostUrl?: string;
  readonly affiliateLink?: string;
  readonly ctas?: readonly EditorTailCta[];
  readonly ctaPosition?: string;
  readonly skipCta?: boolean;
  readonly hashtags?: readonly string[];
  readonly hashtagLimit?: number;
  // [2026-10-13] How many headings the post really has. A CTA aimed at heading-5 in a 3-heading post used to
  //   vanish (no section matched and the bottom filter excluded it); with the count known it lands at the bottom.
  readonly headingCount?: number;
};

export type EditorTailPlan = {
  readonly effectiveCtas: EditorTailCta[];
  readonly bottomCtas: EditorTailCta[];
  readonly skippedDuplicateCtaCount: number;
  /** CTAs whose link repeats an earlier CTA's link — only the first is kept (one link card per URL). */
  readonly skippedSameLinkCtaCount: number;
  /** CTAs whose heading slot does not exist in this post — routed to the bottom instead of lost. */
  readonly headingOverflowCtaCount: number;
  readonly isHeadingPosition: boolean;
  readonly previousPost: {
    readonly url: string;
    readonly shouldInsert: boolean;
    readonly skippedBecauseAffiliateDuplicate: boolean;
  };
  readonly hashtagsToApply: string[];
  readonly hashtagGapEnterCountAfterPreviousPost: number;
  readonly hashtagGapEnterCountWithoutPreviousPost: number;
};

export function normalizeComparableUrl(value?: string): string {
  return String(value || '')
    .trim()
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '');
}

export function isHeadingCtaPosition(value?: string): boolean {
  return /^heading-\d+$/.test(String(value || ''));
}

/** [v2.11.142] Effective position of one CTA: own position wins, else global, else bottom. */
export function resolveCtaPosition(cta: EditorTailCta | undefined, globalPosition?: string): string {
  const own = String(cta?.position || '').trim();
  if (own) return own;
  const global = String(globalPosition || '').trim();
  return global || 'bottom';
}

/**
 * [v2.11.206] 이 섹션 아래에 장소 블록을 넣을 차례인지.
 *
 * 장소는 CTA와 달리 글당 하나뿐이라 목록이 아니라 위치 문자열 하나만 본다.
 * 이름이 비어 있으면(앱에서 확정 안 함) 어떤 위치든 삽입하지 않는다.
 */
export function shouldInsertPlaceAtHeading(
  placeName: string | undefined,
  placePosition: string | undefined,
  headingNumber: number,
): boolean {
  if (!String(placeName || '').trim()) return false;
  return String(placePosition || '').trim() === `heading-${headingNumber}`;
}

/**
 * [v2.11.206] 본문 맨 끝(해시태그 앞)에 장소를 넣을 차례인지.
 *
 * 위치를 'bottom'으로 고른 글뿐 아니라, 'heading-5'를 골랐는데 소제목이 3개뿐이라
 * 그 자리가 아예 없었던 글도 여기로 온다. 사용자가 원한 건 "이 글에 지도"이지
 * "5번 아래가 아니면 말고"가 아니다 — 자리를 못 찾았으면 꼬리에 넣고 로그를 남긴다.
 */
export function shouldInsertPlaceAtTail(
  placeName: string | undefined,
  alreadyHandled: boolean,
): boolean {
  if (!String(placeName || '').trim()) return false;
  return !alreadyHandled;
}

/** True when `position` names a heading slot the post does not have (unknown count → never missing). */
export function isHeadingSlotMissing(position: string, headingCount: number | undefined): boolean {
  const match = /^heading-(\d+)$/.exec(position);
  if (!match || !Number.isFinite(headingCount)) return false;
  return Number(match[1]) > Math.max(0, Math.floor(headingCount as number));
}

/** Keeps the first CTA for each link; CTAs without a link are never collapsed. */
export function dedupeCtasByLink(ctas: readonly EditorTailCta[]): EditorTailCta[] {
  const seen = new Set<string>();
  return ctas.filter((cta) => {
    const key = normalizeComparableUrl(cta?.link);
    if (!key) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** [v2.11.142] CTAs that belong under heading N (1-based) — per-CTA position with global fallback. */
export function selectSectionCtas(
  ctas: readonly EditorTailCta[] | undefined,
  globalPosition: string | undefined,
  headingNumber: number,
): EditorTailCta[] {
  if (!Array.isArray(ctas) || ctas.length === 0) return [];
  const target = `heading-${headingNumber}`;
  return ctas.filter((cta) => resolveCtaPosition(cta, globalPosition) === target);
}

export function getHashtagGapEnterCount(previousPostTailInserted: boolean): number {
  void previousPostTailInserted;
  return 5;
}

/** Label recorded for the affiliate card the plan adds by itself; the line actually typed comes from the hook pool. */
export const AFFILIATE_ENDING_LABEL = '상품 정보 확인하기';

/** `previousPostCards` is the number of previous-post cards actually left in the body (true = legacy single card). */
export function getExpectedLinkCardMin(
  previousPostCards: boolean | number,
  effectiveCtas: readonly EditorTailCta[] = [],
): number {
  const ctaLinkCount = effectiveCtas.filter((cta) => Boolean(cta?.link)).length;
  const previousCount = typeof previousPostCards === 'number'
    ? Math.max(0, Math.floor(previousPostCards) || 0)
    : (previousPostCards ? 1 : 0);
  return previousCount + ctaLinkCount;
}

export const MAX_PREVIOUS_POST_TAIL_CARDS = 3;
/** [2026-12-29 owner] A shopping post ends with the issued link and exactly one previous post. */
export const AFFILIATE_PREVIOUS_POST_CARDS = 1;

export function isAffiliatePost(input: { readonly contentMode?: unknown; readonly affiliateLink?: unknown }): boolean {
  return input.contentMode === 'affiliate' || Boolean(String(input.affiliateLink || '').trim());
}

export type PreviousPostCardEntry = { readonly url: string; readonly title?: string };

/**
 * Ordered previous-post cards to type at the tail. The legacy previousPostUrl stays first;
 * extra cards must be same-blog Naver posts and never repeat the affiliate link, a CTA link
 * or another card.
 */
function cardIdentity(url?:string):string {
  const post = parsePreviousPostUrl(url);
  return post ? 'naver:' + post.blogId + '/' + post.postId : normalizeComparableUrl(url);
}

export function resolvePreviousPostCardList(input: {
  readonly previousPostUrl?: string;
  readonly previousPostTitle?: string;
  readonly previousPostCards?: readonly PreviousPostCardEntry[];
  readonly affiliateLink?: string;
  readonly contentMode?: string;
  readonly ctas?: readonly EditorTailCta[];
}): PreviousPostCardEntry[] {
  const limit = isAffiliatePost(input) ? AFFILIATE_PREVIOUS_POST_CARDS : MAX_PREVIOUS_POST_TAIL_CARDS;
  const firstUrl = String(input.previousPostUrl || '').trim();
  if (!firstUrl) return [];
  const affiliate = cardIdentity(input.affiliateLink);
  const ctaLinks = new Set((input.ctas || []).map((cta) => cardIdentity(cta?.link)).filter(Boolean));
  const firstBlog = parsePreviousPostUrl(firstUrl)?.blogId;
  const seen = new Set<string>();
  const list: PreviousPostCardEntry[] = [];
  if (cardIdentity(firstUrl) !== affiliate) {
    list.push({ url: firstUrl, title: input.previousPostTitle });
  }
  seen.add(cardIdentity(firstUrl));
  for (const card of Array.isArray(input.previousPostCards) ? input.previousPostCards : []) {
    const url = String(card?.url || '').trim();
    const key = cardIdentity(url);
    if (list.length >= limit) break;
    if (!key || seen.has(key) || key === affiliate || ctaLinks.has(key)) continue;
    if (!firstBlog || parsePreviousPostUrl(url)?.blogId !== firstBlog) continue;
    seen.add(key);
    list.push({ url, title: card.title });
  }
  return list;
}

function selectTailHashtags(hashtags: readonly string[] = [], limit = 5): string[] {
  return hashtags
    .map((tag) => String(tag || '').trim())
    .filter(Boolean)
    .slice(0, Math.max(0, limit));
}

export function planEditorTail(input: EditorTailPlanInput): EditorTailPlan {
  const initialCtas = Array.isArray(input.ctas) ? [...input.ctas] : [];
  const previousPostUrl = String(input.previousPostUrl || '').trim();
  const previousPostComparable = normalizeComparableUrl(previousPostUrl);
  const affiliateComparable = normalizeComparableUrl(input.affiliateLink);
  const skippedBecauseAffiliateDuplicate =
    Boolean(previousPostComparable) && previousPostComparable === affiliateComparable;

  const withoutPreviousPost = previousPostComparable
    ? initialCtas.filter((cta) => normalizeComparableUrl(cta?.link) !== previousPostComparable)
    : initialCtas;
  const skippedDuplicateCtaCount = initialCtas.length - withoutPreviousPost.length;
  // [2026-12-29] The renderer fills the CTA box with the previous post, so "no CTA yet" was never true and a shopping post
  //   lost its own link. The affiliate card is now part of the plan: always at the bottom, always first.
  const affiliateLink = String(input.affiliateLink || '').trim();
  const affiliateCtas: EditorTailCta[] = affiliateLink && !input.skipCta
    ? [{ text: AFFILIATE_ENDING_LABEL, link: affiliateLink, position: 'bottom' }]
    : [];
  const wanted = [...affiliateCtas, ...withoutPreviousPost];
  const effectiveCtas = dedupeCtasByLink(wanted);
  const skippedSameLinkCtaCount = wanted.length - effectiveCtas.length;
  const isHeadingPosition = isHeadingCtaPosition(input.ctaPosition);
  // [v2.11.142] Per-CTA positions: bottom CTAs are the ones whose EFFECTIVE position
  // (own > global > 'bottom') is not a heading slot. A mixed set now works — some CTAs
  // land under headings (inserted in the section loop) and the rest at the bottom.
  // [2026-10-13] A heading slot beyond the post's heading count has no section to receive it → bottom.
  const overflows = (cta: EditorTailCta): boolean =>
    isHeadingSlotMissing(resolveCtaPosition(cta, input.ctaPosition), input.headingCount);
  const bottomCtas = !input.skipCta
    ? effectiveCtas.filter((cta) => !isHeadingCtaPosition(resolveCtaPosition(cta, input.ctaPosition)) || overflows(cta))
    : [];
  const headingOverflowCtaCount = input.skipCta ? 0 : effectiveCtas.filter(overflows).length;

  return {
    effectiveCtas,
    bottomCtas,
    skippedDuplicateCtaCount,
    skippedSameLinkCtaCount,
    headingOverflowCtaCount,
    isHeadingPosition,
    previousPost: {
      url: previousPostUrl,
      shouldInsert: Boolean(previousPostUrl) && !skippedBecauseAffiliateDuplicate,
      skippedBecauseAffiliateDuplicate,
    },
    hashtagsToApply: selectTailHashtags(input.hashtags || [], input.hashtagLimit ?? 5),
    hashtagGapEnterCountAfterPreviousPost: getHashtagGapEnterCount(true),
    hashtagGapEnterCountWithoutPreviousPost: getHashtagGapEnterCount(false),
  };
}
