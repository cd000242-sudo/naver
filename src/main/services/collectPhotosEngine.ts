import type { GeneratedImage, GenerateImagesOptions, ImageRequestItem } from '../../image/types.js';
import type { IssueCandidateImage, IssueHarnessScope } from '../../crawler/issueHarness/types.js';
import { isVisionEngineUnavailableError } from '../../crawler/issueHarness/visionEngineError.js';
import { isPhotoCheckMode, type PhotoCheckMode } from '../../crawler/issueHarness/photoCheckMode.js';
import { COLLECT_CONSENT_REQUIRED_MESSAGE, COLLECT_PHOTOS_ENGINE, isImageCollectConsentValid } from '../../runtime/collectPhotosPolicy.js';
import { dailyImageSourceTier } from './dailyImageSourcePolicy.js';
import { isInstagramCandidate } from '../../crawler/issueHarness/instagramPhotoFiles.js';
import { collectDailyImages, createDailyCollectDeps, type DailyCollectDeps, type DailyCollectInput, type DailyCollectedImage } from './dailyImageCollect.js';
import type { DailyRefillItem } from './dailyImageRefill.js';
import { createSiteNameResolver } from './collectPhotosSiteName.js';
import { withPhotoHint } from '../../content/photoNotes.js';
import { createIssueCollectLive, type IssueCollectLive, type IssueCollectLiveInfo } from './issueCollectLive.js';
import { trackCollectPhotos } from './collectPhotosAbort.js';
import { untilAborted } from './untilAborted.js';

/**
 * The "관련 사진 찾기" image engine: instead of drawing an image it collects a real news/article photo per heading
 * with the same collector the daily post uses (paid checks require a confirmed retry). A heading with no
 * suitable photo stays empty — no other engine is asked (no silent fallback) — and the log says how many were left.
 * News, official and other public web pages count; blog, cafe, community, SNS and shop pages and overseas image search do not.
 * [2026-11-29] Scenes captured from broadcasters' own YouTube clips (youtube-scene) count as official.
 * [2026-12-01] So do photos of the person's own verified Instagram account (instagram).
 */
export const COLLECT_PHOTOS_SOURCES: readonly string[] = ['youtube-scene', 'instagram', 'naver', 'naver-date', 'news-og', 'daum'];

/** Tier 0 (official), 1 (news) and 2 (unknown / image server) pass; only tier 3 (blog, cafe, community, SNS, shop) is refused. */
export function isCollectablePhoto(candidate: IssueCandidateImage): boolean {
  if (isInstagramCandidate(candidate)) return true;
  return dailyImageSourceTier(candidate.pageUrl || candidate.url) <= 2;
}

export const COLLECT_PHOTOS_SCOPE: IssueHarnessScope = { allowedSources: COLLECT_PHOTOS_SOURCES, candidateFilter: isCollectablePhoto };

export interface CollectPhotosRuntime {
  loadConsent(): Promise<unknown>;
  buildDeps(context: { title: string; postId?: string; log: (message: string) => void; signal: AbortSignal; photoCheckMode?: PhotoCheckMode; paidClaudePhotoRetry?: boolean; wholeArticle?: boolean; live?: IssueCollectLive }): DailyCollectDeps;
  collect(input: DailyCollectInput, deps: DailyCollectDeps): Promise<DailyCollectedImage[]>;
  readPreview(filePath: string): Promise<string>;
  log(message: string): void;
  /** The pictures found so far, for the progress window; nothing is shown without it. */
  preview?(info: IssueCollectLiveInfo): void;
}

let collectPhotosPreviewSink: ((info: IssueCollectLiveInfo) => void) | null = null;
/** main registers the progress window here, the same event the "AI 자동 수집" button listens to. */
export function setCollectPhotosPreviewSink(sink: ((info: IssueCollectLiveInfo) => void) | null): void { collectPhotosPreviewSink = sink; }

let collectPhotosLogSink: ((message: string) => void) | null = null;
/** main registers its renderer log sender here, so "N칸은 맞는 사진을 못 찾아 비워 둠" reaches the progress log. */
export function setCollectPhotosLogSink(sink: ((message: string) => void) | null): void { collectPhotosLogSink = sink; }
export function emitCollectPhotosLog(message: string): void {
  console.log(message);
  try { collectPhotosLogSink?.(message); } catch { /* the progress log is display only */ }
}

function defaultRuntime(): CollectPhotosRuntime {
  return {
    async loadConsent() { return (await (await import('../../configManager.js')).loadConfig()).imageCollectConsent; },
    buildDeps(context) {
      const siteName = createSiteNameResolver();
      return { ...createDailyCollectDeps({ ...context, scope: COLLECT_PHOTOS_SCOPE }), describeSource: candidate => siteName(candidate.pageUrl) };
    },
    collect: collectDailyImages,
    async readPreview(filePath) {
      try { return `data:image/jpeg;base64,${(await (await import('node:fs/promises')).readFile(filePath)).toString('base64')}`; } catch { return ''; }
    },
    log: emitCollectPhotosLog,
    preview: info => { try { collectPhotosPreviewSink?.(info); } catch { /* display only */ } },
  };
}

/** The cover's name in the image tab: the search plan and the picture check treat this slot as the cover, not as a paragraph. */
const COVER_HEADING = '🖼️ 썸네일';

/** The first keyword. The renderer sends the title when the article has none, and a title is not a keyword. */
function firstKeyword(options: GenerateImagesOptions, title: string): string {
  const subject = String(options.globalSubject || '').trim();
  // Compared before the split: a title may hold a comma, and its first words are no keyword either.
  return subject === title ? '' : subject.split(',')[0].trim().slice(0, 200);
}

function toSlot(item: ImageRequestItem): DailyRefillItem {
  const prompt = String(item.prompt || item.heading || '');
  return { heading: item.heading, prompt, englishPrompt: String(item.englishPrompt || prompt), isThumbnail: item.isThumbnail === true,
    imageRatio: String((item as { imageRatio?: string }).imageRatio || '1:1') };
}

function toGeneratedImage(photo: DailyCollectedImage, preview: string, items: readonly ImageRequestItem[]): GeneratedImage {
  const source = items.find(item => item.heading === photo.heading && (item.isThumbnail === true) === photo.isThumbnail);
  return {
    heading: photo.heading, filePath: photo.filePath, previewDataUrl: preview, provider: 'collected' as GeneratedImage['provider'],
    isThumbnail: photo.isThumbnail, sourceUrl: photo.sourceUrl, caption: photo.caption, isCollected: true,
    // A real photo: no Korean copy is drawn on it and the AI mark must not attach (the provider is not on that list).
    disableTextOverlay: true, requestedProvider: COLLECT_PHOTOS_ENGINE, actualProvider: 'collected',
    ...((source as { originalIndex?: number } | undefined)?.originalIndex !== undefined ? { originalIndex: (source as { originalIndex?: number }).originalIndex } : {}),
  };
}

export async function generateCollectedPhotos(
  options: GenerateImagesOptions,
  onImageGenerated?: (image: GeneratedImage, index: number, total: number) => void,
  runtime: CollectPhotosRuntime = defaultRuntime(),
): Promise<GeneratedImage[]> {
  if (!isImageCollectConsentValid(await runtime.loadConsent())) throw new Error(COLLECT_CONSENT_REQUIRED_MESSAGE);
  if (options.isShoppingConnect) throw new Error('쇼핑커넥트 상품 이미지에는 관련 사진 찾기를 쓸 수 없어요. 다른 이미지 엔진을 골라 주세요.');
  if (!options.items.length || options.stopCheck?.()) return [];
  const slots = options.items.map(toSlot);
  const headings = slots.filter(slot => !slot.isThumbnail).map(slot => slot.heading);
  const title = String(options.articleTitle || options.postTitle || slots.find(slot => slot.isThumbnail)?.heading || headings[0] || '').trim();
  if (!title) throw new Error('글 제목이 없어 관련 사진을 찾을 수 없어요.');
  // Each section image item carries its paragraph (sectionContent); the search plan reads it with the title and intro.
  const headingBodies = Object.fromEntries(options.items
    .filter(item => !item.isThumbnail && (String(item.sectionContent || '').trim() || item.photoHint))
    .map(item => [item.heading, withPhotoHint(item.sectionContent, item.photoHint)]));
  // [2026-12-28] The renderer says when a request holds the whole article; a one-slot retry keeps the quick search.
  const wholeArticle = options.collectWholeArticle === true;
  const mainKeyword = wholeArticle ? firstKeyword(options, title) : '';
  // The log lines already reach the progress log, so only events that carry a picture are sent.
  const live = wholeArticle && runtime.preview ? createIssueCollectLive(info => { if (info.preview) runtime.preview?.(info); }) : undefined;
  const abort = new AbortController();
  const untrack = trackCollectPhotos(abort);
  const watcher = setInterval(() => { if (options.stopCheck?.()) abort.abort(); }, 1000);
  try {
    // [2026-11-15] Only a mode the owner picked is passed on; without one the deps behave exactly as before.
    const deps = runtime.buildDeps({
      title, postId: options.postId, log: runtime.log, signal: abort.signal, ...(wholeArticle ? { wholeArticle } : {}), ...(live ? { live } : {}),
      ...(options.photoCheckMode === 'api-claude' && options.paidClaudePhotoRetry === true ? { paidClaudePhotoRetry: true } : {}),
      ...(isPhotoCheckMode(options.photoCheckMode) ? { photoCheckMode: options.photoCheckMode } : {}),
    });
    let photos: DailyCollectedImage[];
    try {
      // A picture check that is already running cannot be interrupted, so a stop does not wait for it.
      photos = await untilAborted(runtime.collect({
        title, headings, slots, scope: { ownHeadingOnly: true }, ...(wholeArticle ? { coverHeading: COVER_HEADING, placeAll: true } : {}), ...(mainKeyword ? { mainKeyword } : {}),
        ...(options.articleContext ? { intro: options.articleContext.slice(0, 1200) } : {}),
        ...(Object.keys(headingBodies).length ? { headingBodies } : {}),
      }, deps), abort.signal, []);
      if (abort.signal.aborted) throw new Error('PUBLISH_CANCELLED');
    } catch (error) {
      // [2026-11-15] The picture check could not run (usage limit / login). That is a failure, not "no matching photo":
      //   say so in the progress log and let the error reach the caller. No other way of judging is tried.
      if (isVisionEngineUnavailableError(error)) runtime.log(`[이미지생성] ⛔ 관련 사진 찾기를 멈췄어요 — ${error.message}`);
      throw error;
    }
    const empty = slots.filter(slot => !photos.some(photo => photo.heading === slot.heading && photo.isThumbnail === slot.isThumbnail));
    runtime.log(`[이미지생성] 📷 관련 사진 찾기: ${slots.length}칸 중 ${slots.length - empty.length}칸 채움${empty.length ? ` · ${empty.length}칸은 맞는 사진을 못 찾아 비워 둠 (${empty.map(slot => slot.heading).join(', ')})` : ''}`);
    await live?.settle();
    const images: GeneratedImage[] = [];
    for (const photo of photos) {
      const image = toGeneratedImage(photo, await runtime.readPreview(photo.filePath), options.items);
      images.push(image);
      onImageGenerated?.(image, images.length - 1, slots.length);
    }
    return images;
  } finally {
    clearInterval(watcher);
    untrack();
  }
}
