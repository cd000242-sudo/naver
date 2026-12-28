import type { IssueCandidateImage, IssueCollectPayload, IssueHarnessScope } from '../../crawler/issueHarness/types.js';
import { hammingDistance } from '../../crawler/issueHarness/candidateFetcher.js';
import { fullAutoHeadingTitle } from '../../image/fullAuto/fullAutoImageRequest.js';
import type { DailyRefillItem } from './dailyImageRefill.js';
import type { IssueCollectLive } from './issueCollectLive.js';
import type { PhotoCheckMode } from '../../crawler/issueHarness/photoCheckMode.js';
import { withPhotoHint } from '../../content/photoNotes.js';

/**
 * Real-photo slots for a daily post (2026-10-29 사장님 "수집이 실패하지 않게 — 면책 동의했으면 그 사람 책임").
 * One run of the issue collector, preserving its reviewed order for each section. A section cannot borrow
 * another section's photo: a clean image may still show the wrong event or scene for this paragraph.
 */
export interface DailyCollectedImage {
  filePath: string; heading: string; isThumbnail: boolean; provider: 'collected';
  sourceUrl?: string; caption?: string;
}
export interface DailyCollectDeps {
  collect(payload: IssueCollectPayload): Promise<{ images: Record<string, string[]>; candidates: Record<string, IssueCandidateImage[]> }>;
  /** Downloads and decodes; null when the photo cannot be used (dead link, too small, not an image). */
  fetch(candidate: IssueCandidateImage): Promise<{ buffer: Buffer; dhash: bigint } | null>;
  save(buffer: Buffer, slot: DailyRefillItem): Promise<string>;
  /** Optional publisher name for the source line (og:site_name); the page host is used when it returns nothing. */
  describeSource?(candidate: IssueCandidateImage): Promise<string | undefined>;
  log?(message: string): void;
  signal?: AbortSignal;
}
/**
 * Compatibility with existing callers. Every collection now requires the slot's own reviewed candidates,
 * including the default daily route; false or an omitted option does not permit unreviewed cross-borrowing.
 */
export interface DailyCollectScope { ownHeadingOnly?: boolean }
export interface DailyCollectInput {
  title: string; headings: readonly string[]; intro?: string; mainKeyword?: string; slots: readonly DailyRefillItem[]; scope?: DailyCollectScope;
  /** Each heading's own paragraph (heading to text) so the search plan reads the body, not just the heading text. */
  headingBodies?: Readonly<Record<string, string>>;
  /** What the collector calls the cover slot; the title when omitted. */
  coverHeading?: string;
  /** [2026-12-28] Every photo the collector placed under a heading (up to three), as the "AI 자동 수집" button does; without it one per slot. */
  placeAll?: boolean;
}

/** Near-identical photos (resized or re-encoded copies) differ by only a few dHash bits. */
const SAME_PHOTO_BITS = 8;
/** Bounded downloads per slot so one bad heading cannot eat the preparation hour. */
const TRIES_PER_SLOT = 10;
/** The collector's own ceiling (issueHarness/harness.ts perHeadingTarget). */
const PHOTOS_PER_HEADING = 3;

function reviewedOrder(list: readonly IssueCandidateImage[]): IssueCandidateImage[] {
  return list.filter((candidate, index) => candidate.url && list.findIndex(item => item.url === candidate.url) === index);
}

/** Match final heading titles by identity, so an empty title cannot shift the remaining paragraphs. */
export function dailyCollectHeadingBodies(headings: unknown): Readonly<Record<string, string>> {
  if (!Array.isArray(headings)) return {};
  return Object.fromEntries(headings.flatMap(heading => {
    if (!heading || typeof heading !== 'object') return [];
    const title = fullAutoHeadingTitle(heading);
    const content = typeof heading.content === 'string' ? heading.content.trim() : '';
    const body = content || (typeof heading.body === 'string' ? heading.body.trim() : '');
    const read = withPhotoHint(body, (heading as { photoHint?: unknown }).photoHint);
    return title && read ? [[title, read]] : [];
  }));
}
function hostOf(url: string | undefined): string {
  try { return new URL(String(url)).hostname.replace(/^www\./, ''); } catch { return ''; }
}

/**
 * The app's real collector, downloader and image store. Unattended runs never opt in to paid vision.
 * Only a confirmed interactive Claude retry can enable it. Photos are re-encoded as JPEG because the
 * Naver editor rejects some formats the web serves (.avif was refused in the 10-24 diagnostic report).
 */
export function createDailyCollectDeps(context: {
  title: string; postId?: string; log?: (message: string) => void; signal?: AbortSignal; scope?: IssueHarnessScope;
  /** [2026-11-15] Set only by a re-run the owner chose ("관련 사진 찾기"); the daily post never sets it. */
  photoCheckMode?: PhotoCheckMode;
  paidClaudePhotoRetry?: boolean;
  /** [2026-12-28] The request holds every slot of one article: run the same job as the "AI 자동 수집" button (issueCollectHandlers). */
  wholeArticle?: boolean;
  /** The pictures found so far, for the progress window. Display only. */
  live?: Pick<IssueCollectLive, 'onScene' | 'onPhotosPlaced' | 'onReference'>;
}): DailyCollectDeps {
  return {
    log: context.log, signal: context.signal,
    async collect(payload) {
      const { loadConfig, applyConfigToEnv } = await import('../../configManager.js');
      const { resolveIssueCollectRoutes } = await import('../ipc/issueCollectHandlers.js');
      const { collectIssueImages } = await import('../../crawler/issueHarness/harness.js');
      const config = await loadConfig();
      applyConfigToEnv(config);
      const paidRetry = context.photoCheckMode === 'api-claude' && context.paidClaudePhotoRetry === true;
      const { planCaller, planEngineLabel, visionRoute } = resolveIssueCollectRoutes(config, paidRetry, context.photoCheckMode, paidRetry);
      if (paidRetry && visionRoute?.vendor !== 'claude') throw new Error('Claude API 키를 확인한 뒤 다시 수집해 주세요.');
      if (paidRetry) context.log?.('Claude API로 검색어를 선정하고 사진을 검사합니다. 사용량에 따라 요금이 청구됩니다.');
      if (context.photoCheckMode === 'caption') context.log?.('🆓 무료 판정(사진 설명 글 기준)으로 진행합니다 — 워터마크·구도는 확인하지 못해 정확도가 낮습니다.');
      const options = { planCaller, planEngineLabel, visionRoute, log: context.log, ...(context.scope ? { scope: context.scope } : {}),
        youtubeSceneCapture: config.youtubeSceneCapture !== false, instagramPhotoCapture: config.instagramPhotoCapture !== false, signal: context.signal };
      // Unattended subscriptions use the same checked section repairs. Keep a caller's
      // explicit source restriction and do not opt a paid or caption pass into extra calls.
      const whole = context.wholeArticle === true && !paidRetry;
      const single = !whole && (!visionRoute?.free || paidRetry || Boolean(context.scope) || !payload.headings.some(h => h.body?.trim()));
      const ownBlogId = String(config.savedNaverId || '').trim() || undefined;
      const { collectWithAutoWiden } = await import('./issueCollectWiden.js');
      const { collectComplete } = await import('./issueCollectComplete.js');
      const { runPlanStage } = await import('../../crawler/issueHarness/planStage.js');
      const { createPhashRegistry } = await import('../../crawler/issueHarness/funnel.js');
      // [2026-12-25] Either way a post gets its public pages first and no heading is left empty while something was seen.
      const { live } = context;
      return collectComplete(payload, { ...options, ...(live ? { onPhotosPlaced: live.onPhotosPlaced, sceneCaptureView: { visible: false, onScene: live.onScene } } : {}), ...(single ? {} : { pursueSectionPhotos: !whole || Boolean(visionRoute) }),
        ...(whole ? { sceneResearch: visionRoute ? (await import('../../crawler/issueHarness/sceneResearch.js')).publicSceneResearch(ownBlogId) : undefined } : {}) }, {
        plan: whole ? (await import('./issueCoverStage.js')).createCoverBriefPlan(runPlanStage, { ownBlogId, ...(live ? { onReference: live.onReference } : {}) }) : runPlanStage, newRegistry: createPhashRegistry,
        search: (open, limits, plan) => single ? collectIssueImages(open, { ...limits, plan })
          : collectWithAutoWiden(open, limits, { collect: collectIssueImages, plan: async () => plan, newRegistry: createPhashRegistry }),
      });
    },
    async fetch(candidate) {
      const { fetchAndValidateCandidate } = await import('../../crawler/issueHarness/candidateFetcher.js');
      const fetched = await fetchAndValidateCandidate(candidate);
      return fetched ? { buffer: fetched.buffer, dhash: fetched.dhash } : null;
    },
    async save(buffer, slot) {
      const { default: sharp } = await import('sharp');
      const { writeImageFile } = await import('../../image/imageUtils.js');
      const jpeg = await sharp(buffer).rotate().flatten({ background: '#ffffff' }).jpeg({ quality: 90 }).toBuffer();
      return (await writeImageFile(jpeg, 'jpg', slot.heading, context.title, context.postId, { keepAspect: true })).filePath;
    },
  };
}

export async function collectDailyImages(input: DailyCollectInput, deps: DailyCollectDeps): Promise<DailyCollectedImage[]> {
  if (!input.slots.length) return [];
  // 2026-10-29 실측: the collector keeps about one clean photo per heading, so a post of N headings came back
  //   with N photos for N+1 slots and the thumbnail stayed empty. The title gets its own search.
  const wantsThumbnail = input.slots.some(slot => slot.isThumbnail) && !input.headings.includes(input.title);
  const cover = input.coverHeading || input.title;
  const searched = wantsThumbnail ? [cover, ...input.headings] : [...input.headings];
  const result = await deps.collect({
    title: input.title, headings: searched.map(title => ({ title, ...(input.headingBodies?.[title] ? { body: input.headingBodies[title] } : {}) })),
    ...(input.intro ? { intro: input.intro } : {}), ...(input.mainKeyword ? { mainKeyword: input.mainKeyword } : {}),
  });
  const byHeading = new Map(searched.map(heading => {
    const pool = result.candidates?.[heading] || [];
    // The collector's own placed picks lead, then the rest of that heading's pool.
    const placed = (result.images?.[heading] || []).map(url => pool.find(c => c.url === url) || { url, sourceName: 'collected', query: heading });
    return [heading, reviewedOrder([...placed, ...pool])];
  }));
  const triedUrls = new Set<string>();
  const usedHashes: bigint[] = [];
  const filled: DailyCollectedImage[] = [];
  const fill = async (slot: DailyRefillItem, own: readonly IssueCandidateImage[]): Promise<boolean> => {
    let tries = 0;
    for (const candidate of own) {
      if (tries >= TRIES_PER_SLOT) break;
      if (!candidate.url || triedUrls.has(candidate.url)) continue;
      triedUrls.add(candidate.url);
      tries += 1;
      const fetched = await deps.fetch(candidate).catch(() => null);
      if (!fetched || usedHashes.some(hash => hammingDistance(hash, fetched.dhash) <= SAME_PHOTO_BITS)) continue;
      const filePath = await deps.save(fetched.buffer, slot).catch(() => '');
      if (!filePath) continue;
      usedHashes.push(fetched.dhash);
      const source = candidate.pageUrl || candidate.url;
      const siteName = candidate.credit ? undefined : await Promise.resolve(deps.describeSource?.(candidate)).catch(() => undefined);
      filled.push({ filePath, heading: slot.heading, isThumbnail: slot.isThumbnail, provider: 'collected',
        sourceUrl: source, caption: candidate.credit || `출처: ${siteName || hostOf(source) || candidate.sourceName}` });
      return true;
    }
    return false;
  };
  const missed = new Set<DailyRefillItem>();
  for (const slot of input.slots) {
    if (deps.signal?.aborted) throw new Error('PUBLISH_CANCELLED');
    const own = byHeading.get(slot.isThumbnail ? (wantsThumbnail ? cover : input.title) : slot.heading) || [];
    if (await fill(slot, own)) continue;
    missed.add(slot);
    deps.log?.(`   ⚠️ "${slot.heading}" — 해당 ${slot.isThumbnail ? '제목' : '소제목'}의 검수 사진이 부족해 빈 슬롯 유지`);
  }
  // Second photos come last, so they can never take the only photo of another slot.
  for (const slot of input.placeAll ? input.slots.filter(item => !item.isThumbnail && !missed.has(item)) : []) {
    const placed = (result.images?.[slot.heading] || []).slice(0, PHOTOS_PER_HEADING);
    for (const url of placed.slice(1)) {
      if (deps.signal?.aborted) throw new Error('PUBLISH_CANCELLED');
      await fill(slot, (byHeading.get(slot.heading) || []).filter(candidate => candidate.url === url));
    }
  }
  deps.log?.(`   📷 실제 사진 수집: ${input.slots.length - missed.size}/${input.slots.length}자리 채움`);
  return filled;
}
