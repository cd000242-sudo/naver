// ============================================
// costAndAutoGen.ts — renderer.ts에서 추출한 비용 안전 + 자동 이미지 생성
// Phase 5B-6: ensureExternalApiCostConsent, reserveExternalApiImageQuota,
//             generateImagesWithCostSafety, autoSearchAndPopulateImages,
//             runUiActionLockedCompat, ensurePromptCardRemoveHandler
// ============================================

import { rememberPlan, recallPlan } from '../utils/geminiPlanMemo.js';
import {
  compactImageContextText,
  enrichImageItemsWithArticleContext,
  resolveSectionContentForImage,
  shouldUseStructuredImageContext,
} from '../../image/contextualImagePrompt.js';
import { assertShoppingReferenceGenerationSelectionSupported } from '../../image/shoppingReferenceGeneration.js';
import { reconcileOpenaiImageModelSelection } from '../../image/openaiImageModelReconcile.js';
import { resolveImagePreviewPosition } from './imagePreviewBatch.js';
import { fullAutoAssetLabel } from '../../image/fullAuto/fullAutoImageAsset.js';
import { checkCodexReferenceBeforeCall, resolveCodexReferenceForCall } from '../utils/codexReferenceCentral.js';
import { imgSyncEnginePickedByUser } from '../../runtime/imageSettingsSync.js';
import { generationStopMuseImageRequest } from './generationStopImages.js';

// 전역 스코프 의존성
declare let generatedImages: any[];
declare let currentStructuredContent: any;
declare let currentPostId: string | null;
declare function appendLog(message: string, logOutputId?: string): void;
declare function runUiActionLocked(...args: any[]): any;
declare function isCostRiskImageProvider(provider: string): boolean;
declare function getCostRiskProviderLabel(provider: string): string;
declare function getTodayKey(): string;
declare function getGlobalImageSettings(): any;
declare function escapeHtml(str: string): string;
declare function hydrateImageManagerFromImages(structuredContent: any, images: any[]): void;
declare function syncGlobalImagesFromImageManager(): void;
declare function pushImageHistorySnapshot(reason: string): void;
declare function saveGeneratedPost(structuredContent: any, isUpdate?: boolean, overrides?: any): string | null;
declare function updatePostImages(postId: string, images: any[]): void;
declare function refreshGeneratedPostsList(): void;
declare const ImageManager: any;
declare const toastManager: any;
declare const UnifiedDOMCache: any;
declare let progressModal: any;
declare function shouldRunAutoImageSearch(...args: any[]): boolean;
declare function runAutoImageSearch(...args: any[]): Promise<void>;
declare function isShoppingConnectModeActive(): boolean;
declare function getSafeHeadingTitle(heading: any): string;
declare function getHeadingSelectedImageKey(...args: any[]): string;
declare function getStableImageKey(heading: any): string;
declare function toFileUrlMaybe(p: string): string;
declare function getManualEnglishPromptOverrideForHeading(heading: string): string;
declare function readRawPipelineSettings(): { headingImageMode: string | null; thumbnailTextInclude: string | null; textOnlyPublish: string | null; imageStyle: string | null; imageRatio: string | null; thumbnailImageRatio: string | null; subheadingImageRatio: string | null; fullAutoImageSource: string | null; globalImageSource: string | null; openaiImageModel: string | null; imageFallbackPolicy: string | null };

type ImageFallbackPolicy = 'engine-only' | 'ask' | 'guarantee';

const FALLBACK_CONFIRM_MARKER = 'FALLBACK_REQUIRES_CONFIRMATION';
const IMAGE_FALLBACK_POLICIES: ImageFallbackPolicy[] = ['engine-only', 'ask', 'guarantee'];
const DEFAULT_IMAGE_GENERATION_TIMEOUT_MS = 6 * 60 * 1000;
const LONG_RUN_IMAGE_MAX_TIMEOUT_MS = 45 * 60 * 1000;
const FLOW_IMAGE_GENERATION_MAX_TIMEOUT_MS = 18 * 60 * 1000;
const MIN_IMAGE_GENERATION_TIMEOUT_MS = 30_000;
/**
 * [2026-09-08] 429 재시도 예산과 렌더러 타임아웃의 충돌 해소.
 *
 * main 의 nanoBananaProGenerator 는 429 를 만나면 maxRetries=5 로 재시도하고 매번
 * 15~25초를 쉰다(약 180초, 코드 주석도 "5 gives ~3 minutes"). 그런데 렌더러의
 * 추정 타임아웃은 SLOW 엔진 1장 기준 90초(startup) + 90초(1장) = 정확히 180,000ms 였다.
 * 두 예산이 같아서, 재시도가 성공할 시간이 구조적으로 존재하지 않았다 —
 * 실측 콘솔: 429 발생 후 "이미지 생성 타임아웃 (180초)" 로 화면이 먼저 포기.
 * 재시도 예산에 여유를 더한 값을 하한으로 깔아, 늦게 성공한 재시도를 받을 수 있게 한다.
 */
const QUOTA_RETRY_BUDGET_MS = 180_000;
const QUOTA_RETRY_TIMEOUT_FLOOR_MS = QUOTA_RETRY_BUDGET_MS + 120_000;
/** 429 재시도 루프를 가진 엔진 — main 의 Gemini 이미지 경로를 타는 것들. */
const QUOTA_RETRY_IMAGE_PROVIDERS = new Set([
  'nano-banana-pro',
  'nano-banana-2',
  'nano-banana',
]);
const DEFAULT_IMAGE_STABILIZE_MS = 3_000;
const LONG_RUN_IMAGE_STABILIZE_MS = 8_000;
const UI_AUTOMATION_IMAGE_STABILIZE_MS = 15_000;
const FLOW_IMAGE_STABILIZE_MS = 45_000;
const UI_AUTOMATION_IMAGE_PROVIDERS = new Set(['muse-web-image', 'dropshot', 'flow', 'imagefx', 'genspark']);
const SLOW_IMAGE_PROVIDERS = new Set([
  'muse-web-image',
  'dropshot',
  'genspark',
  'flow',
  'imagefx',
  'nano-banana-pro',
  'nano-banana-2',
  'openai-image',
  'codex-image', // [2026-11-03] one image takes 35s+ through the Codex CLI
  'gemini-cli-image', // [2026-11-17] one image takes 45-85s through the Gemini CLI
]);
let imageGenerationQueue: Promise<void> = Promise.resolve();
let lastImageGenerationFinishedAt = 0;

function readCurrentStructuredContentSafely(): any {
  try {
    return currentStructuredContent || (window as any)?.currentStructuredContent || null;
  } catch {
    return null;
  }
}

function readCurrentPostIdSafely(): string {
  try {
    return String(currentPostId || '').trim();
  } catch {
    return '';
  }
}

function stringifyImageKeywords(value: unknown): string {
  return Array.isArray(value)
    ? value.map((entry) => String(entry || '').trim()).filter(Boolean).join(', ')
    : String(value || '').trim();
}

// [SPEC-NAVER-IMAGE-2026] Thumbnail director hints (main: image/director/thumbnailDirectorGate).
//   Names carry a thumbDirector prefix — this file is concatenated into one renderer scope.
const THUMB_DIRECTOR_SLOT = '🖼️ 썸네일';
let thumbDirectorLastMeta: { slot: string; urls: string[]; meta: Record<string, unknown> } | null = null;

// The manual thumbnail editors ask for a plain background with their own prompt; the director must
// never rewrite those (it would swap the user's prompt for the post title).
const THUMB_DIRECTOR_TOOL_HEADINGS = new Set(['thumbnail-bg', '썸네일 배경']);

function isThumbDirectorItem(item: any, options?: any): boolean {
  const raw = String(item?.heading || '').trim();
  if (THUMB_DIRECTOR_TOOL_HEADINGS.has(raw) || options?.styleHint === 'background') return false;
  const heading = raw.toLowerCase();
  return item?.isThumbnail === true || heading.includes('썸네일') || heading.includes('thumbnail');
}

/** The user's own prompt: a regeneration, or a manual English prompt saved for this heading. */
function thumbDirectorKeepsPrompt(options: any, heading: string): boolean {
  if (options?.regenerate === true) return true;
  try {
    return typeof getManualEnglishPromptOverrideForHeading === 'function'
      && String(getManualEnglishPromptOverrideForHeading(heading) || '').trim().length > 0;
  } catch {
    return false;
  }
}

/** Photos already placed in this post, sent only while the thumbnail slot is still empty. */
function readThumbDirectorRealImages(): any[] {
  try {
    if (typeof ImageManager === 'undefined') return [];
    const current = ImageManager.getImages?.(THUMB_DIRECTOR_SLOT) || [];
    if (Array.isArray(current) && current.length > 0) return [];
    const all = ImageManager.getAllImages?.() || [];
    return (Array.isArray(all) ? all : [])
      .filter((img: any) => String(img?.heading || '') !== THUMB_DIRECTOR_SLOT && img?.isThumbnail !== true)
      .map((img: any) => ({
        filePath: String(img?.savedToLocal || img?.filePath || ''),
        provider: img?.provider,
        source: img?.source,
        isCollected: img?.isCollected,
        aiGenerated: img?.aiGenerated,
        heading: img?.heading,
      }))
      .filter((img: any) => img.filePath && !/^(?:https?:|data:|blob:)/i.test(img.filePath))
      .slice(0, 12);
  } catch {
    return [];
  }
}

/**
 * Image tab text mode: checked → include · anything else → exclude.
 * [2026-11-27 owner] An unticked box used to mean AUTO (the director chose, so copy appeared with the box off).
 */
function readThumbDirectorTextMode(): string {
  try {
    const raw = readRawPipelineSettings().thumbnailTextInclude;
    if (raw === 'true') return 'include';
  } catch { /* unreadable setting: no copy */ }
  return 'exclude';
}

function buildThumbDirectorRequest(options: any, structured: any, canUseStructuredContext: boolean): any {
  const items = Array.isArray(options.items) ? options.items : [];
  const cardPromise = canUseStructuredContext
    ? String(structured?.preWritingAnalysis?.clickReason || structured?.cardPromise || '').trim().slice(0, 200)
    : '';
  if (options.thumbnailDirector && typeof options.thumbnailDirector === 'object') {
    // [NAVER FULL AUTO] Unattended flows send their own request (AUTO text, real photos); the
    //   CARD_PROMISE still comes from this article's bound structured content.
    return options.thumbnailDirector.cardPromise || !cardPromise
      ? options.thumbnailDirector
      : { ...options.thumbnailDirector, cardPromise };
  }
  if (options.thumbnailDirector || items.length !== 1 || !isThumbDirectorItem(items[0], options)) return options.thumbnailDirector;
  // Only the image tab's thumbnail slot keeps the returned flags (takeThumbnailDirectorMeta), so only
  // there may a number card be baked in or a real photo be composed.
  const imageTabSlot = canUseStructuredContext && String(items[0]?.heading || '').trim() === THUMB_DIRECTOR_SLOT;
  // [2026-12-05 owner] [재생성] asks the picked engine to draw again. Offering the photos placed in other slots made the
  //   director hand back the same collected photo on every press, and the engine never ran.
  const offerPlacedPhotos = imageTabSlot && options?.regenerate !== true;
  return {
    cardPromise: cardPromise || undefined,
    allowBakedText: imageTabSlot,
    realImages: offerPlacedPhotos ? readThumbDirectorRealImages() : [],
    ...(imageTabSlot ? { textMode: readThumbDirectorTextMode() } : {}),
    ...(thumbDirectorKeepsPrompt(options, String(items[0]?.heading || '').trim()) ? { keepPrompt: true } : {}),
  };
}

function rememberThumbDirectorMeta(options: any, result: any): void {
  try {
    const items = Array.isArray(options?.items) ? options.items : [];
    const image = result?.images?.[0];
    if (items.length !== 1 || !image || !isThumbDirectorItem(items[0], options)) return;
    if (image.directorNotice) {
      try { appendLog(`💡 ${String(image.directorNotice)}`, 'images-log-output'); } catch { /* log is optional */ }
    }
    thumbDirectorLastMeta = {
      slot: String(items[0]?.heading || '').trim(),
      urls: [image.previewDataUrl, image.filePath, image.url].map((value: any) => String(value || '')).filter(Boolean),
      meta: {
        ...(image.provider ? { provider: image.provider } : {}),
        ...(image.disableTextOverlay === true ? { disableTextOverlay: true } : {}),
        ...(image.isCollected === true ? { isCollected: true } : {}),
      },
    };
  } catch {
    thumbDirectorLastMeta = null;
  }
}

/** Flags the image tab must keep on its thumbnail slot: provider, no-overlay, real photo. */
export function takeThumbnailDirectorMeta(heading: string, imageUrl: string): Record<string, unknown> {
  const last = thumbDirectorLastMeta;
  if (!last || last.slot !== String(heading || '').trim() || !last.urls.includes(String(imageUrl || ''))) return {};
  thumbDirectorLastMeta = null;
  return { ...last.meta };
}

/**
 * Last renderer boundary before IPC. It protects full-auto, manual generation,
 * and regeneration paths from silently dropping article/section context.
 */
function enrichImageGenerationOptionsWithArticleContext(rawOptions: any): any {
  const options = { ...(rawOptions || {}) };
  const structured = readCurrentStructuredContentSafely();
  const requestedTitle = compactImageContextText(
    options.articleTitle || options.postTitle || options.title || ''
  , 240);
  const structuredTitle = compactImageContextText(
    structured?.selectedTitle || structured?.title || ''
  , 240);
  const rawItems = Array.isArray(options.items) ? options.items : [];
  const structuredHeadings = Array.isArray(structured?.headings)
    ? structured.headings
    : [];
  const canUseStructuredContext = shouldUseStructuredImageContext({
    hasStructuredContent: !!structured,
    requestedTitle,
    structuredTitle,
    allowActiveArticleContext: options.useCurrentArticleContext === true,
    activeArticleBindingMatches: !!String(options.postId || '').trim()
      && String(options.postId).trim() === String(
        structured?.postId || readCurrentPostIdSafely()
      ).trim(),
    itemHeadings: rawItems.map((item: any) => String(item?.heading || '')),
    structuredHeadings: structuredHeadings.map((heading: any) => String(
      heading?.title || heading?.heading || heading?.text || heading || ''
    )),
  });
  const articleTitle = requestedTitle || (canUseStructuredContext ? structuredTitle : '');
  const globalSubject = compactImageContextText(stringifyImageKeywords(
    options.globalSubject
    || options.keywords
    || (canUseStructuredContext ? structured?.keywords : '')
  ), 280) || articleTitle;
  const articleContext = compactImageContextText(
    options.articleContext
    || (canUseStructuredContext
      ? structured?.introduction || structured?.summary || structured?.description || ''
      : '')
  , 600);
  const contextHeadings = canUseStructuredContext ? structuredHeadings : [];
  const sections = contextHeadings.map((heading: any, originalIndex: number) => ({
    ...heading,
    originalIndex,
    content: resolveSectionContentForImage({
      heading,
      headings: contextHeadings,
      bodyPlain: structured?.bodyPlain,
      maxChars: 900,
    }),
  }));

  const enrichedItems = enrichImageItemsWithArticleContext(
    rawItems,
    { articleTitle, globalSubject, articleContext, sections },
  );
  const ipcItems = enrichedItems.map((item: any) => {
    if (!articleContext || item.articleContext !== articleContext) return item;
    const { articleContext: _batchContext, ...itemWithoutDuplicateContext } = item;
    return itemWithoutDuplicateContext;
  });

  const thumbnailDirector = buildThumbDirectorRequest(options, structured, canUseStructuredContext);

  return {
    ...options,
    postTitle: articleTitle,
    title: compactImageContextText(options.title || articleTitle, 240) || undefined,
    keywords: compactImageContextText(
      stringifyImageKeywords(options.keywords || globalSubject),
      280,
    ) || undefined,
    articleTitle,
    globalSubject,
    articleContext,
    items: ipcItems,
    // [2026-10-08] The article publish path: its section images may carry their heading ("소제목 글자 넣기").
    //   The image studio calls the IPC directly and never sets this.
    articleSectionImages: true,
    // [SPEC-NAVER-IMAGE-2026] The article's full heading list, so a one-item call gets the same section
    //   role as a batch (main: director/sectionRoleAssignment). Only when this article's context is bound.
    ...(canUseStructuredContext && !Array.isArray(options.sectionPlanHeadings)
      ? {
        sectionPlanHeadings: structuredHeadings
          .map((heading: any) => String(heading?.title || heading?.heading || heading?.text || heading || '').trim())
          .filter(Boolean),
      }
      : {}),
    ...(thumbnailDirector ? { thumbnailDirector } : {}),
  };
}

function isExplicitUserImageGenerationRequest(options: any): boolean {
  try {
    if ((window as any).__manualImageGenerationInProgress === true) return true;
  } catch {
    // window is unavailable only in isolated static-test/import contexts.
  }
  return options?.forceImageGeneration === true
    || options?.manualImageGeneration === true
    || options?.regenerate === true;
}

function disableTextOnlyPublishForExplicitImageGeneration(): void {
  try {
    localStorage.setItem('textOnlyPublish', 'false');
  } catch {
    // localStorage can be unavailable in isolated tests.
  }

  try {
    const unifiedSkipImages = document.getElementById('unified-skip-images') as HTMLInputElement | null;
    if (unifiedSkipImages) unifiedSkipImages.checked = false;
  } catch {
    // document can be unavailable in isolated tests.
  }

  try {
    const syncImageSkipUI = (window as any).syncImageSkipUI;
    if (typeof syncImageSkipUI === 'function') {
      syncImageSkipUI(false);
    }
  } catch {
    // Best-effort UI sync only.
  }
}

function getDomSkipImagesChecked(): boolean {
  try {
    return (document.getElementById('unified-skip-images') as HTMLInputElement | null)?.checked === true;
  } catch {
    return false;
  }
}

function normalizeImageFallbackPolicy(value: any): ImageFallbackPolicy {
  return IMAGE_FALLBACK_POLICIES.includes(value as ImageFallbackPolicy)
    ? value as ImageFallbackPolicy
    : 'engine-only';
}

// [2026-09-03] 이름 변경: runtime/modelRegistry.normalizeImageProvider(딥인프라 별칭 접기) 와 번들 단일 스코프에서 충돌했다 — 이건 표시용 trim 이다
function normalizeImageProviderLabel(value: any): string {
  return String(value || '').trim();
}

function getImageItemCount(options: any): number {
  return Math.max(1, Array.isArray(options?.items) ? options.items.length : 1);
}

function isLongRunImageGeneration(options: any): boolean {
  const provider = normalizeImageProviderLabel(options?.provider);
  return options?.isFullAuto === true
    || options?.isContinuousMode === true
    || options?.isMultiAccount === true
    || options?.longRunImageGeneration === true
    || UI_AUTOMATION_IMAGE_PROVIDERS.has(provider);
}

function estimateImageGenerationTimeoutMs(options: any): number {
  const provider = normalizeImageProviderLabel(options?.provider);
  const count = getImageItemCount(options);
  if (provider === 'flow') {
    return Math.min(FLOW_IMAGE_GENERATION_MAX_TIMEOUT_MS, 120_000 + (count * 210_000));
  }
  const startupMs = UI_AUTOMATION_IMAGE_PROVIDERS.has(provider) ? 180_000 : 90_000;
  const perItemMs = provider === 'dropshot'
    ? 150_000
    : UI_AUTOMATION_IMAGE_PROVIDERS.has(provider)
      ? 135_000
      : SLOW_IMAGE_PROVIDERS.has(provider)
        ? 90_000
        : 60_000;
  const estimated = startupMs + (count * perItemMs);
  // 429 재시도 루프를 가진 엔진은 main 의 재시도 예산보다 반드시 넉넉해야 한다.
  return QUOTA_RETRY_IMAGE_PROVIDERS.has(provider)
    ? Math.max(estimated, QUOTA_RETRY_TIMEOUT_FLOOR_MS)
    : estimated;
}

function getImageStabilizeDelayMs(options: any): number {
  const provider = normalizeImageProviderLabel(options?.provider);
  if (provider === 'flow') return FLOW_IMAGE_STABILIZE_MS;
  if (UI_AUTOMATION_IMAGE_PROVIDERS.has(provider)) return UI_AUTOMATION_IMAGE_STABILIZE_MS;
  if (isLongRunImageGeneration(options) || SLOW_IMAGE_PROVIDERS.has(provider)) return LONG_RUN_IMAGE_STABILIZE_MS;
  return DEFAULT_IMAGE_STABILIZE_MS;
}

function logImageQueueMessage(message: string): void {
  try {
    appendLog(message);
  } catch {
    // appendLog is unavailable in a few isolated test/import contexts.
  }
}

function resolveImageGenerationTimeoutMs(options: any): number {
  const provider = normalizeImageProviderLabel(options?.provider);
  const rawTimeoutValue = options?.imageGenerationTimeoutMs
    ?? options?.timeoutMs
    ?? options?.timeout;
  const explicitTimeout = Number(rawTimeoutValue);
  const estimatedTimeout = estimateImageGenerationTimeoutMs(options);
  const isLongRun = isLongRunImageGeneration(options);
  const rawTimeout = Number(
    options?.imageGenerationTimeoutMs
      ?? options?.timeoutMs
      ?? options?.timeout
      ?? (isLongRun ? estimatedTimeout : DEFAULT_IMAGE_GENERATION_TIMEOUT_MS)
  );

  if (!Number.isFinite(rawTimeout) || rawTimeout <= 0) {
    if (provider === 'flow') {
      return Math.min(Math.max(estimatedTimeout, MIN_IMAGE_GENERATION_TIMEOUT_MS), FLOW_IMAGE_GENERATION_MAX_TIMEOUT_MS);
    }
    return isLongRun
      ? Math.min(Math.max(estimatedTimeout, DEFAULT_IMAGE_GENERATION_TIMEOUT_MS), LONG_RUN_IMAGE_MAX_TIMEOUT_MS)
      : DEFAULT_IMAGE_GENERATION_TIMEOUT_MS;
  }

  const maximum = provider === 'flow'
    ? FLOW_IMAGE_GENERATION_MAX_TIMEOUT_MS
    : isLongRun ? LONG_RUN_IMAGE_MAX_TIMEOUT_MS : DEFAULT_IMAGE_GENERATION_TIMEOUT_MS;
  const minimum = isLongRun
    ? Math.min(maximum, Math.max(MIN_IMAGE_GENERATION_TIMEOUT_MS, estimatedTimeout))
    : MIN_IMAGE_GENERATION_TIMEOUT_MS;
  const requested = Number.isFinite(explicitTimeout) && explicitTimeout > 0 && isLongRun
    ? Math.max(rawTimeout, estimatedTimeout)
    : rawTimeout;

  return Math.min(
    Math.max(requested, minimum),
    maximum
  );
}

async function runQueuedImageGeneration<T>(options: any, task: () => Promise<T>): Promise<T> {
  let releaseCurrentTurn: () => void = () => undefined;
  const previousTurn = imageGenerationQueue;
  const currentTurn = new Promise<void>((resolve) => {
    releaseCurrentTurn = resolve;
  });
  imageGenerationQueue = previousTurn.then(() => currentTurn, () => currentTurn);

  await previousTurn.catch(() => undefined);

  const stabilizeMs = getImageStabilizeDelayMs(options);
  if (lastImageGenerationFinishedAt > 0 && stabilizeMs > 0) {
    const elapsedSinceLast = Date.now() - lastImageGenerationFinishedAt;
    if (elapsedSinceLast < stabilizeMs) {
      const waitMs = stabilizeMs - elapsedSinceLast;
      logImageQueueMessage(`[Image Queue] Waiting ${Math.ceil(waitMs / 1000)}s before next image job (${normalizeImageProviderLabel(options?.provider) || 'unknown'}).`);
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }

  try {
    return await task();
  } finally {
    lastImageGenerationFinishedAt = Date.now();
    releaseCurrentTurn();
  }
}

async function abortImageGenerationIfAvailable(): Promise<void> {
  try {
    if (window.api && typeof (window.api as any).abortImageGeneration === 'function') {
      await (window.api as any).abortImageGeneration();
    }
  } catch (abortErr) {
    console.warn('[Renderer] 이미지 생성 중단 신호 전달 실패:', abortErr);
  }
}

function getProgressModalForImagePreview(): any {
  try {
    return progressModal
      || (window as any).currentProgressModal
      || ((window as any).progressModal ?? null);
  } catch {
    return null;
  }
}

function updateGeneratedImagePreview(data: { image: any; index: number; total: number }): void {
  const { image } = data;
  /*
   * [2026-09-02 사장님] 이미지 관리 탭 "프롬프트대로 생성" 은 소제목마다 IPC 를 한 번씩 부른다.
   * main 은 호출마다 index 0 / total 1 을 보내니 1번 타일만 계속 바뀌었다.
   * 루프가 자기 자리를 알려주면(imagePreviewBatch) 그 자리로 옮긴다. 배치가 없으면 그대로다.
   */
  const { index, total } = resolveImagePreviewPosition(data.index, data.total);
  if (!image) return;

  try {
    const progressStepText = document.getElementById('progress-step-text');
    if (progressStepText) {
      progressStepText.textContent = `이미지 생성 중... (${index + 1}/${total} 완료)`;
    }

    const progressBar = document.getElementById('progress-bar');
    const progressPercent = document.getElementById('progress-percent');
    if (progressBar && progressPercent && total > 0) {
      const pct = Math.round(40 + (25 * (index + 1) / total));
      progressBar.style.width = `${pct}%`;
      progressPercent.textContent = `${pct}%`;
    }

    const modal = getProgressModalForImagePreview();
    if (index === 0 && modal && typeof modal.clearImages === 'function') {
      modal.clearImages();
    }

    // [2026-06-11 FIX] Raw Windows paths (C:\...) are not valid <img> srcs —
    // the management grid converts via toFileUrlMaybe but the modal previews
    // didn't, so live previews stayed blank while the grid worked. Prefer the
    // always-renderable data URL, else convert the local path.
    const resolvePreviewSrc = (img: any): string => {
      const preview = String(img?.previewDataUrl || '');
      if (preview.startsWith('data:')) return preview;
      const raw = String(img?.filePath || img?.url || preview || '').trim();
      if (!raw) return '';
      try { return toFileUrlMaybe(raw); } catch { return raw; }
    };
    const displaySrc = resolvePreviewSrc(image);
    // [NAVER FULL AUTO] Result preview badge: 실제사진 2장 합성 / 실제사진 / AI 생성 / 정보형 / 네이버 이미지.
    const previewHeading = `${image.isThumbnail === true ? '썸네일' : (image.heading || `이미지 ${index + 1}`)} · ${fullAutoAssetLabel(image)}`;

    if (modal && typeof modal.updateSingleImage === 'function') {
      if (displaySrc) {
        // filePath stays empty on purpose: ProgressModal's source resolution
        // prefers filePath and would pick the raw Windows path again.
        modal.updateSingleImage(index, {
          url: displaySrc,
          filePath: '',
          heading: previewHeading,
          // The badge suffix hides the heading the modal used to recognise the thumbnail tile by; carry the
          // same decision (old heading rule) explicitly so the body grid shows exactly what it did before.
          isThumbnail: /^🖼️?\s*썸네일$/u.test(String(image.heading || '').trim()),
        }, total);
      }
    }

    // Mirror into the continuous-publishing modal preview (it has no image UI
    // of its own): the latest image fills the large preview, every image adds
    // a thumb. Multi-image batches (full-auto style) reset at index 0;
    // single-image calls (continuous types one heading per IPC, index always
    // 0) accumulate — the item loop clears the preview at each post boundary.
    const cpWrap = document.getElementById('cp-image-preview-wrap');
    const cpGrid = document.getElementById('cp-image-grid');
    const cpMain = document.getElementById('cp-image-main') as HTMLImageElement | null;
    if (cpWrap && cpGrid && cpMain) {
      if (index === 0 && total > 1) cpGrid.innerHTML = '';
      const cpSrc = displaySrc;
      if (cpSrc) {
        const thumb = document.createElement('img');
        thumb.src = cpSrc;
        thumb.title = `${previewHeading} (${index + 1}/${total}) — 클릭하면 크게 보기`;
        thumb.style.cssText = 'width: 56px; height: 56px; object-fit: cover; border-radius: 8px; border: 1px solid rgba(255,255,255,0.15); cursor: pointer;';
        thumb.addEventListener('click', () => { cpMain.src = cpSrc; });
        thumb.onerror = () => { thumb.remove(); };
        cpGrid.appendChild(thumb);
        cpMain.src = cpSrc;
        if (!cpMain.dataset.lightboxWired) {
          cpMain.dataset.lightboxWired = '1';
          cpMain.addEventListener('click', () => {
            if (cpMain.src) openCpImageLightbox(cpMain.src);
          });
        }
        cpWrap.style.display = 'block';
      }
    }
  } catch (previewErr) {
    console.warn('[Renderer] image preview update failed:', previewErr);
  }
}

// Full-screen lightbox for the continuous modal preview — created lazily so
// the markup stays out of index.html. Click anywhere to close.
function openCpImageLightbox(src: string): void {
  let box = document.getElementById('cp-image-lightbox');
  if (!box) {
    box = document.createElement('div');
    box.id = 'cp-image-lightbox';
    box.style.cssText = 'position: fixed; inset: 0; z-index: 40000; background: var(--nv-scrim-light); display: none; align-items: center; justify-content: center; cursor: zoom-out;';
    box.addEventListener('click', () => { (box as HTMLElement).style.display = 'none'; });
    const img = document.createElement('img');
    img.id = 'cp-image-lightbox-img';
    img.style.cssText = 'max-width: 92vw; max-height: 92vh; object-fit: contain; border-radius: 12px; box-shadow: var(--shadow-xl);';
    box.appendChild(img);
    document.body.appendChild(box);
  }
  const img = document.getElementById('cp-image-lightbox-img') as HTMLImageElement | null;
  if (img) img.src = src;
  box.style.display = 'flex';
}

function registerImageGeneratedPreviewBridge(): (() => void) | null {
  try {
    if (!window.api || typeof (window.api as any).onImageGenerated !== 'function') return null;
    return (window.api as any).onImageGenerated((data: { image: any; index: number; total: number }) => {
      updateGeneratedImagePreview(data);
    });
  } catch (listenerErr) {
    console.warn('[Renderer] onImageGenerated preview bridge registration failed:', listenerErr);
    return null;
  }
}

async function invokeGenerateImagesIpc(options: any): Promise<any> {
  const timeoutMs = resolveImageGenerationTimeoutMs(options);
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  let cleanupPreviewListener: (() => void) | null = null;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error(`이미지 생성 타임아웃 (${Math.round(timeoutMs / 1000)}초)`));
    }, timeoutMs);
  });

  try {
    cleanupPreviewListener = registerImageGeneratedPreviewBridge();
    const ipcResult = await Promise.race([
      window.api.generateImages(options),
      timeoutPromise
    ]);
    rememberThumbDirectorMeta(options, ipcResult);
    return ipcResult;
  } catch (error) {
    const message = (error as Error)?.message || '';
    if (message.includes('타임아웃') || message.toLowerCase().includes('timeout')) {
      await abortImageGenerationIfAvailable();
    }
    throw error;
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
    if (cleanupPreviewListener) {
      try { cleanupPreviewListener(); } catch { /* ignore */ }
    }
  }
}

function isEmptyImageSuccessAllowed(options: any, result: any): boolean {
  const message = String(result?.message || '');
  let provider = String(options?.provider || '').trim();
  return options?.skipImages === true ||
    options?.headingImageMode === 'none' ||
    provider === 'skip' ||
    provider === 'local-folder' ||
    provider === 'collect-photos' || // 관련 사진 찾기: 맞는 사진이 없는 칸은 비워 두는 것이 정상
    message.includes('thumbnailOnly') ||
    message.includes('이미지 없이') ||
    message.includes('textOnlyPublish');
}

function normalizeEmptyImageSuccess(options: any, result: any): any {
  // [SPEC-NAVER-IMAGE-2026 FINAL §1] main filters by the heading-image mode and reports how many images
  //   it owes; comparing with the pre-filter count turned every correct odd/even result into
  //   "일부만 생성되었습니다", and full auto retried and aborted.
  const expected = Number(result?.expectedCount);
  const requestedCount = Number.isInteger(expected) && expected >= 0
    ? expected
    : (Array.isArray(options?.items) ? options.items.length : 0);
  const imageCount = Array.isArray(result?.images) ? result.images.length : 0;
  if (result?.success !== false && requestedCount > 0 && imageCount < requestedCount && !isEmptyImageSuccessAllowed(options, result)) {
    const provider = String(options?.provider || 'unknown').trim() || 'unknown';
    const message = imageCount === 0
      ? `[${provider}] 이미지 생성 결과가 비어있습니다. 화면 결과 감지, 로그인 세션, 구독/쿼터, 또는 엔진 UI 변경을 확인해야 합니다.`
      : `[${provider}] 이미지가 일부만 생성되었습니다 (${imageCount}/${requestedCount}). 누락 이미지가 있어 발행을 중단하고 이미지 단계부터 다시 시도합니다.`;
    return {
      ...result,
      success: false,
      images: Array.isArray(result?.images) ? result.images : [],
      message: result?.message || message,
    };
  }
  return result;
}

async function invokeGenerateImagesWithPolicy(options: any): Promise<any> {
  if (options?.provider === 'muse-web-image') {
    return generationStopMuseImageRequest(async () => normalizeEmptyImageSuccess(options, await invokeGenerateImagesIpc(options)));
  }
  const result = normalizeEmptyImageSuccess(options, await invokeGenerateImagesIpc(options));
  const policy = normalizeImageFallbackPolicy(options?.imageFallbackPolicy);
  const message = String(result?.message || '');

  if (result?.success !== false || policy !== 'ask' || !message.includes(FALLBACK_CONFIRM_MARKER)) {
    return result;
  }

  const confirmed = window.confirm(
    `${message.replace(`[${FALLBACK_CONFIRM_MARKER}] `, '')}\n\n대체 결과를 사용하시겠습니까?\n` +
    '확인: 결과 보장 모드로 한 번만 재시도\n취소: 선택 엔진 실패로 종료'
  );
  if (!confirmed) {
    return result;
  }

  appendLog('🧭 엔진 우선 모드: 사용자 확인으로 결과 보장 재시도를 실행합니다.');
  const guaranteeOptions = {
    ...options,
    imageFallbackPolicy: 'guarantee',
  };
  return normalizeEmptyImageSuccess(guaranteeOptions, await invokeGenerateImagesIpc(guaranteeOptions));
}

async function autoSearchAndPopulateImages(
  structuredContent: any,
  mainKeyword: string,
  suppressModal?: boolean,
  // ✅ [v2.7.77] 풀오토/연속/다계정에서 명시 주입한 옵션
  forceOptions?: { sourceUrl?: string; fillGapWithAI?: boolean }
): Promise<void> {
  // ✅ [v2.7.77] force 옵션 있으면 가드 우회 (사용자 명시 의도)
  if (!forceOptions?.sourceUrl && !shouldRunAutoImageSearch(suppressModal)) return;

  try {
    await runAutoImageSearch(
      structuredContent,
      mainKeyword,
      appendLog,
      ImageManager,
      syncGlobalImagesFromImageManager,
      forceOptions
    );
  } catch (error) {
    console.error('[AutoImageSearch] ❌ 오류:', error);
    appendLog(`⚠️ 이미지 자동 수집 중 오류: ${(error as Error).message}`);
  }
}



// ✅ [Phase 5B-5] saveGeneratedPostFromData → postManager.ts로 이동 완료

// toastManager 호환을 위한 래퍼 (기존 코드와의 호환성 유지)
async function runUiActionLockedCompat<T>(key: string, message: string, fn: () => Promise<T>): Promise<T | null> {
  return runUiActionLocked(key, message, fn, toastManager);
}




async function ensureExternalApiCostConsent(provider: string): Promise<boolean> {
  if (!window.api || typeof window.api.getConfig !== 'function' || typeof window.api.saveConfig !== 'function') {
    return true;
  }

  // ✅ [v2.10.76] 모달 재출현 차단 — IPC getConfig 실패/지연/race 무관하게
  //   세션 메모(+localStorage)에 직전 답변이 있으면 즉시 통과.
  //   사용자 보고: 연속발행 중 plan 모달이 반복 출현, '유료' 클릭해도 재출현.
  //   원인: getConfig 10s timeout이 연속발행 IPC 폭주 중 실제로 발생 → config={} → 모달 재진입.
  // ✅ [v2.10.335] 나노바나나 3종 모두 Gemini 플랜 선택 대상
  if (provider === 'nano-banana' || provider === 'nano-banana-2' || provider === 'nano-banana-pro') {
    const memoed = recallPlan();
    if (memoed) {
      console.log(`[CostConsent] ✅ memo hit (${memoed}) → modal 생략, IPC 우회`);
      return true;
    }
  }

  // ✅ [2026-02-02 FIX] IPC 호출에 타임아웃 추가 (무한 대기 방지)
  let config: any = {};
  try {
    config = await Promise.race([
      window.api.getConfig(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('getConfig timeout')), 10000))
    ]) || {};
  } catch (e) {
    console.warn('[CostConsent] ⚠️ getConfig 호출 실패/타임아웃, 기본값 사용:', e);
    config = {};
  }

  // ✅ 나노바나나 3종 전용 플랜 자동 처리
  if (provider === 'nano-banana' || provider === 'nano-banana-2' || provider === 'nano-banana-pro') {
    const diskPlan = config.geminiPlanType;
    let resolvedPlan: 'auto' | 'free' | 'paid' =
      diskPlan === 'auto' || diskPlan === 'free' || diskPlan === 'paid'
        ? diskPlan
        : 'auto';

    // ✅ 보안 강화: 무료 앱 라이선스는 사용자 선택 없이 free 정책 적용
    let isFreeLicense = false;
    try {
      const result = await window.api.getLicense();
      isFreeLicense = result?.license?.licenseType === 'free';
    } catch {
      isFreeLicense = false;
    }

    if (isFreeLicense) {
      resolvedPlan = 'free';
    }

    rememberPlan(resolvedPlan);
    if (diskPlan !== resolvedPlan) {
      try {
        await window.api.saveConfig({
          ...config,
          geminiPlanType: resolvedPlan,
          geminiImageDailyCount: Number(config.geminiImageDailyCount || 0),
          geminiImageLastReset: config.geminiImageLastReset || new Date().toISOString().split('T')[0]
        });
        console.log(`[CostConsent] ✅ Gemini 플랜 자동 저장: ${resolvedPlan}`);
      } catch (e) {
        console.warn('[CostConsent] Gemini 자동 플랜 저장 실패(세션 메모로 진행):', e);
      }
    } else {
      console.log(`[CostConsent] ✅ disk hit (${resolvedPlan}) → memo 채움, modal 생략`);
    }
    return true;
  }

  // ✅ [2026-02-24] 비용/할당량 경고 다이얼로그 제거 - 자동 동의 처리
  if (config.externalApiCostConsent === true) return true;

  // 자동 동의 저장 (팝업 없이)
  await window.api.saveConfig({
    ...config,
    externalApiCostConsent: true,
    externalApiCostConsentAt: new Date().toISOString(),
  });
  return true;
}

async function reserveExternalApiImageQuota(provider: string, requestCount: number): Promise<{ ok: true; rollback: () => Promise<void> } | { ok: false; message: string }> {
  if (!window.api || typeof window.api.getConfig !== 'function' || typeof window.api.saveConfig !== 'function') {
    return { ok: true, rollback: async () => undefined };
  }

  void provider;
  void requestCount;
  return { ok: true, rollback: async () => undefined };
}




// [2026-11-11] Reference-photo stops (USER_REFERENCE_*) are shown on screen from this one place, so batch, regenerate and
// full-auto paths all tell the user why. The function lives in codexReferenceImages.ts (same bundle scope).
declare function reportCodexReferenceFailure(message: unknown): void;
function reportCodexReferenceStop(message: unknown): void {
  if (typeof reportCodexReferenceFailure === 'function') reportCodexReferenceFailure(message);
}

async function generateImagesWithCostSafety(options: any): Promise<any> {
  try {
    const result = await runQueuedImageGeneration(options, () => generateImagesWithCostSafetyInternal(options));
    if (result && result.success === false) reportCodexReferenceStop(result.message ?? result.error);
    return result;
  } catch (error) {
    reportCodexReferenceStop((error as Error)?.message);
    throw error;
  }
}

async function generateImagesWithCostSafetyInternal(options: any): Promise<any> {
  // ✅ [2026-02-11 FIX] provider 결정 우선순위: 전달값 → fullAutoImageSource → globalImageSource → 'nano-banana-pro'
  console.log(`[generateImagesWithCostSafety] 📥 전달받은 provider: "${String(options?.provider || '').trim()}"`);
  // [Phase 7.1-d] Auto-injection fallbacks below read through the single
  // pipeline accessor — legacy per-site fallback chains are preserved as-is.
  const rawPipeline = readRawPipelineSettings();
  options = enrichImageGenerationOptionsWithArticleContext(options);

  // ✅ [2026-04-18 CRITICAL GUARD] 유료 이미지 API의 최종 방어선
  //    모든 유료/과금 가능 이미지 생성이 이 함수를 경유하므로 여기서 skipImages 차단하면
  //    어느 호출 경로에서 skipImages 체크가 누락돼도 API 호출/과금 방지 가능.
  //    사용자 제보: "이미지 없음" 설정에도 나노바나나2 실행 → 글 1개당 650원 과금 발생.
  const _forceImageGeneration = isExplicitUserImageGenerationRequest(options);
  if (_forceImageGeneration && options?.skipImages !== true) {
    disableTextOnlyPublishForExplicitImageGeneration();
  }

  const _textOnlyPublishFlag = !_forceImageGeneration && rawPipeline.textOnlyPublish === 'true';
  const _headingImageNoneFlag = !_forceImageGeneration && rawPipeline.headingImageMode === 'none';
  const _domSkipImagesFlag = !_forceImageGeneration && getDomSkipImagesChecked();
  const _skipImagesFlag = options?.skipImages === true
    || _textOnlyPublishFlag
    || _headingImageNoneFlag
    || _domSkipImagesFlag;
  if (_skipImagesFlag) {
    console.warn('[generateImagesWithCostSafety] 🚫 skipImages/textOnlyPublish/headingImageMode=none → 유료 이미지 API 호출 전면 차단');
    return { success: true, images: [], message: '이미지 없이 발행 설정으로 차단됨' };
  }

  // ✅ [2026-04-18 CRITICAL GUARD #2] thumbnailOnly 단일 초크포인트 가드
  //    호출자(headingImageGen / fullAutoFlow / multiAccountManager / continuousPublishing 등
  //    15+ 경로)마다 thumbnailOnly를 개별 체크하던 구조라 누락이 반복 발생.
  //    사용자 제보: "썸네일만" 설정인데도 본문 소제목 이미지까지 전량 생성됨.
  //    단일 규칙: thumbnailOnly=true 면 items[] 중 isThumbnail===true 인 항목만 통과시키고
  //    나머지(본문 소제목)는 전량 차단. 통과할 아이템이 없으면 빈 성공 반환.
  // Explicit option or headingImageMode only — the legacy 'thumbnailOnly'
  // checkbox key is full-auto-scoped and arrives here via options; reading it
  // globally let stale values force thumbnail-only in every flow.
  // [NAVER FULL AUTO] A caller that already applied a per-job heading scope (headingScopeFromPolicy) is
  //   not overridden by the global 'thumbnail-only' value — a queued "all headings" post keeps its images.
  const _thumbnailOnlyFlag = options?.thumbnailOnly === true
    || (options?.headingScopeFromPolicy !== true && rawPipeline.headingImageMode === 'thumbnail-only');
  if (_thumbnailOnlyFlag && Array.isArray(options?.items)) {
    const beforeCount = options.items.length;
    const thumbOnlyItems = options.items.filter((it: any) => it?.isThumbnail === true);
    const bodyCount = beforeCount - thumbOnlyItems.length;
    if (bodyCount > 0) {
      console.warn(`[generateImagesWithCostSafety] 🚫 thumbnailOnly=true → 본문 소제목 이미지 ${bodyCount}개 차단 (썸네일 ${thumbOnlyItems.length}개만 통과)`);
    }
    if (thumbOnlyItems.length === 0) {
      return { success: true, images: [], message: 'thumbnailOnly로 본문 이미지 생성 차단됨' };
    }
    options.items = thumbOnlyItems;
  }

  let provider = String(options?.provider || '').trim();

  // ✅ [2026-01-24 FIX] headingImageMode 자동 주입 - 다중계정 발행에서도 홀수/짝수 필터링 적용
  if (!options.headingImageMode) {
    const savedMode = rawPipeline.headingImageMode as 'all' | 'thumbnail-only' | 'odd-only' | 'even-only' | 'none' | null;
    if (savedMode) {
      options.headingImageMode = savedMode;
      console.log(`[Renderer] 🖼️ headingImageMode 자동 주입: "${savedMode}"`);
    }
  }

  // ✅ [2026-02-11 FIX] 이미지 소스 자동 주입 - fullAutoImageSource를 globalImageSource보다 우선 참조
  if (!options.provider) {
    const fullAutoSource = rawPipeline.fullAutoImageSource;
    const globalSource = rawPipeline.globalImageSource;
    const resolvedSource = fullAutoSource || globalSource;
    if (resolvedSource) {
      options.provider = resolvedSource;
      console.log(`[Renderer] 🎨 이미지 소스 자동 주입: "${resolvedSource}" (fullAuto: ${fullAutoSource || 'null'}, global: ${globalSource || 'null'})`);
    }
  }
  provider = String(options?.provider || provider || '').trim();
  // [2026-12-01] Tells main whether this engine was picked by hand: issue · entertainment · sports posts whose engine is only
  //   a saved default take real photos first (main realPhotoFirstMain). A tile regenerate always keeps its engine.
  if (typeof options.imageEnginePicked !== 'boolean' && options.regenerate !== true) {
    let enginePicked = false;
    try { enginePicked = imgSyncEnginePickedByUser(localStorage, provider); } catch { /* storage unavailable: default */ }
    options = { ...options, imageEnginePicked: enginePicked };
  }
  // [2026-11-11] Codex reference photos are attached here once for every image-tab request (batch, per-cell, regenerate);
  //   automatic publishing runs, thumbnail-only requests and requests that already carry photos are left alone.
  // A photo whose copy file is gone stops the request here (it leaves the list; pressing again goes on with the rest).
  // Nothing is generated with fewer photos behind the user's back. Other failures reach the user through the main process.
  const referenceStop = await checkCodexReferenceBeforeCall(options, provider);
  if (referenceStop) return { success: false, images: [], message: referenceStop };
  const codexReference = resolveCodexReferenceForCall(options, provider);
  if (codexReference.userReferenceImages) options = { ...options, ...codexReference };
  if (provider === 'openai-image') {
    /*
     * [2026-08-25 · 09-01 · 09-02 세 번째] "gpt-image-2 를 골랐는데 2 를 선택하라고 한다."
     *
     * 앞의 두 수정은 "비어 있으면 config 로" 였다. 오늘 값은 비어 있지 않고 틀렸다 —
     * 부팅이 낡은 계정(acct1) config 를 먼저 복원하고 imageManagementTab 이 그 값(1.5)을
     * localStorage 에 도장 찍는다. 진짜 계정 config 는 2 다. 여기가 localStorage 를 먼저
     * 믿어서 낡은 값으로 검사를 받았다. P1(텍스트 모델 라벨) 과 같은 부류, 같은 실수다.
     *
     * 그래서 localStorage·화면을 믿지 않는다. 지금 이 순간의 config 가 SSOT 다.
     * 어긋나면 config 로 맞추고 경고를 찍는다 — 조용히 하지 않는다.
     */
    const screenModel = String(options.imageModel || rawPipeline.openaiImageModel || '').trim();
    let configModel = '';
    try {
      const cfg = await (window as any).api?.getConfig?.();
      configModel = String(cfg?.openaiImageModel || '').trim();
    } catch (e) {
      console.warn('[Renderer] OpenAI 이미지 모델 config 조회 실패:', e);
    }
    const imageModelFix = reconcileOpenaiImageModelSelection(screenModel, configModel);
    if (imageModelFix.corrected) console.warn(`[Renderer] 🦆 ${imageModelFix.reason}`);
    options.imageModel = imageModelFix.model;
  }
  if (!options.imageStyle) {
    const savedStyle = rawPipeline.imageStyle;
    if (savedStyle) {
      options.imageStyle = savedStyle;
      console.log(`[Renderer] ✨ 이미지 스타일 자동 주입: "${savedStyle}"`);
    }
  }
  if (!options.imageRatio) {
    const savedRatio = rawPipeline.imageRatio;
    if (savedRatio) {
      options.imageRatio = savedRatio;
      console.log(`[Renderer] 📐 이미지 비율 자동 주입: "${savedRatio}"`);
    }
  }

  // ✅ [2026-02-12] 카테고리 자동 주입 → 카테고리별 스타일 적용 (NO PEOPLE 등)
  if (!options.category) {
    const cachedCategory = UnifiedDOMCache?.getRealCategory?.() || '';
    if (cachedCategory) {
      options.category = cachedCategory;
      console.log(`[Renderer] 📂 카테고리 자동 주입: "${cachedCategory}" → 스타일 매칭에 사용`);
    }
  }

  // ✅ [2026-01-27] 썸네일/소제목 분리 비율 주입
  if (!(options as any).thumbnailImageRatio) {
    const savedThumbnailRatio = rawPipeline.thumbnailImageRatio || rawPipeline.imageRatio || '1:1';
    (options as any).thumbnailImageRatio = savedThumbnailRatio;
    console.log(`[Renderer] 📐 썸네일 비율 자동 주입: "${savedThumbnailRatio}"`);
  }
  if (!(options as any).subheadingImageRatio) {
    const savedSubheadingRatio = rawPipeline.subheadingImageRatio || rawPipeline.imageRatio || '1:1';
    (options as any).subheadingImageRatio = savedSubheadingRatio;
    console.log(`[Renderer] 📐 소제목 비율 자동 주입: "${savedSubheadingRatio}"`);
  }

  // ✅ [2026-06-09] 썸네일 텍스트는 실제 썸네일 항목에만 자동 주입
  const hasImageItems = Array.isArray(options.items) && options.items.length > 0;
  const hasThumbnailTextTarget = !hasImageItems || options.items.some((item: any) =>
    item?.isThumbnail === true && item?.allowText !== false
  );
  if (options.thumbnailTextInclude === undefined && options.allowThumbnailText !== undefined) {
    options.thumbnailTextInclude = hasThumbnailTextTarget && !!options.allowThumbnailText;
    console.log(`[Renderer] 🔤 thumbnailTextInclude 별칭 정규화: ${options.thumbnailTextInclude}`);
  }
  if (options.thumbnailTextInclude === undefined) {
    const savedThumbnailText = rawPipeline.thumbnailTextInclude === 'true';
    options.thumbnailTextInclude = hasThumbnailTextTarget && savedThumbnailText;
    console.log(`[Renderer] 🔤 thumbnailTextInclude 자동 주입: ${options.thumbnailTextInclude}`);
  }

  if (!options.imageFallbackPolicy) {
    const savedFallbackPolicy = normalizeImageFallbackPolicy(rawPipeline.imageFallbackPolicy);
    options.imageFallbackPolicy = savedFallbackPolicy;
    console.log(`[Renderer] 🧭 imageFallbackPolicy 자동 주입: "${savedFallbackPolicy}"`);
  } else {
    options.imageFallbackPolicy = normalizeImageFallbackPolicy(options.imageFallbackPolicy);
  }

  // Authoritative shopping-connect detection: caller-provided flag takes
  // precedence, then data markers on currentStructuredContent, finally the
  // legacy UI-state probe. Data-based detection is required because the
  // image tab collapses the shopping-connect settings panel, which flips
  // the UI probe to false even when the post was crawled from an affiliate.
  // ✅ [v1.4.82] stale productInfo/crawledProductInfo 때문에 비쇼핑 글에서도
  //   쇼핑커넥트가 false-triggering되어 사용자가 선택한 이미지 엔진(ImageFX 등)이
  //   nano-banana-pro로 강제 전환되는 버그 수정:
  //   - contentMode가 명시적으로 'affiliate'일 때만 data-marker를 신뢰
  //   - 그 외에는 caller 명시 플래그 또는 UI probe만 사용
  const sc = currentStructuredContent as any;
  const explicitAffiliateMode = (options.contentMode === 'affiliate')
    || ((window as any)?.currentContentMode === 'affiliate');
  const dataShoppingActive = explicitAffiliateMode
    && !!(sc?.productInfo || sc?.affiliateLink || (window as any)?.crawledProductInfo);
  const isShoppingConnect = options.isShoppingConnect === true
    || dataShoppingActive
    || (explicitAffiliateMode && isShoppingConnectModeActive());
  options.isShoppingConnect = isShoppingConnect; // 메인 프로세스에도 전달

  console.log(`[Renderer] 🛒 isShoppingConnect 결정: ${isShoppingConnect} (전달값: ${options.isShoppingConnect}, UI: ${isShoppingConnectModeActive()}, 데이터: ${dataShoppingActive}, affiliateMode: ${explicitAffiliateMode})`);

  if (isShoppingConnect) {
    // ✅ [FIX] 빈 배열도 체크: collectedImages가 없거나 빈 배열이면 currentStructuredContent.images 사용
    const hasCollectedImages = options.collectedImages && Array.isArray(options.collectedImages) && options.collectedImages.length > 0;
    const hasStructuredImages = currentStructuredContent?.images && Array.isArray(currentStructuredContent.images) && currentStructuredContent.images.length > 0;

    if (!hasCollectedImages && hasStructuredImages) {
      options.collectedImages = (currentStructuredContent as any).images;
      console.log(`[Renderer] 🛒 쇼핑커넥트: ${(currentStructuredContent as any).images.length}개 수집 이미지 자동 주입`);
    } else if (hasCollectedImages) {
      console.log(`[Renderer] 🛒 쇼핑커넥트: ${options.collectedImages.length}개 수집 이미지 전달됨`);
    }

    try {
      assertShoppingReferenceGenerationSelectionSupported(provider, options.imageModel);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[쇼핑커넥트] ❌ ${message}`);
      return { success: false, images: [], message };
    }
    console.log(`[Renderer] 🛒 대표 이미지 참조 생성 조합 확인: ${provider}/${options.imageModel || 'provider-default'}`);

    // ✅ [2026-02-23 FIX] 제품 가격 정보를 options에 주입 → 스펙 표에 정확한 가격 반영
    const productInfo = (currentStructuredContent as any)?.productInfo || (window as any).crawledProductInfo;
    if (productInfo) {
      options.productData = {
        name: productInfo.name || productInfo.productName || '',
        price: productInfo.price || productInfo.lprice || productInfo.hprice || '',
        brand: productInfo.brand || productInfo.maker || '',
        category: productInfo.category || '',
      };
      console.log(`[Renderer] 💰 제품 가격 정보 주입: ${JSON.stringify(options.productData)}`);
    }

  } else {
    // ✅ [수정] 일반 모드에서도 collectedImages가 있으면 참조 이미지로 사용 (제품 이미지 기반 생성 지원)
    // 더 이상 delete하지 않음 - 수집된 이미지가 있으면 참조로 활용
    if (options.collectedImages && options.collectedImages.length > 0) {
      console.log(`[Renderer] 🔍 일반 모드: 수집 이미지 ${(options.collectedImages as any[]).length}개를 참조 이미지로 사용합니다.`);
    }
  }

  if (!isCostRiskImageProvider(provider)) {
    return invokeGenerateImagesWithPolicy(options);
  }

  const locked = await runUiActionLocked(
    `cost-risk-image:${provider}`,
    '이미지 생성이 이미 진행 중입니다. 잠시만 기다려주세요.',
    async () => {
      const consentOk = await ensureExternalApiCostConsent(provider);
      if (!consentOk) {
        throw new Error('사용자가 과금/쿼터 안내에 동의하지 않았습니다.');
      }

      const items = Array.isArray(options?.items) ? options.items : [];
      const reserve = await reserveExternalApiImageQuota(provider, items.length || 1);
      if (!reserve.ok) {
        throw new Error(reserve.message);
      }

      // ✅ [2026-02-13 SPEED] 리스너를 try 밖에 선언 (catch에서도 접근 가능)
      let cleanupImageListener: (() => void) | null = null;
      let imageApiTimeoutId: ReturnType<typeof setTimeout> | undefined;

      try {
        // 이미지 생성 IPC는 무한 대기하지 않고 호출자별 제한 시간 안에서 정리한다.
        const IMAGE_API_TIMEOUT = resolveImageGenerationTimeoutMs(options);
        const timeoutPromise = new Promise((_, reject) => {
          imageApiTimeoutId = setTimeout(() => {
            reject(new Error(`이미지 생성 타임아웃 (${IMAGE_API_TIMEOUT / 1000}초)`));
          }, IMAGE_API_TIMEOUT);
        });
        try {
          if (window.api && typeof (window.api as any).onImageGenerated === 'function') {
            cleanupImageListener = (window.api as any).onImageGenerated((data: { image: any; index: number; total: number }) => {
              const { image } = data;
              // [2026-11-15] A one-image call always reports 0 / 1, so drawing with the raw index repainted tile 1 with every new image.
              // Move it to the slot the surrounding loop is filling, the same way the preview bridge does.
              const { index, total } = resolveImagePreviewPosition(data.index, data.total);
              console.log(`[Renderer] 🖼️ 이미지 실시간 수신 (${index + 1}/${total}): ${image?.heading || '이미지'}`);
              // ProgressModal에 실시간 진행 메시지 표시
              try {
                // ✅ [2026-02-13 FIX] 실제 ProgressModal DOM ID 사용 (#progress-step-text)
                const progressStepText = document.getElementById('progress-step-text');
                if (progressStepText) {
                  progressStepText.textContent = `🖼️ 이미지 생성 중... (${index + 1}/${total} 완료)`;
                }
                // 퍼센트 바도 업데이트 (이미지 생성은 40~65% 구간)
                const progressBar = document.getElementById('progress-bar');
                const progressPercent = document.getElementById('progress-percent');
                if (progressBar && progressPercent) {
                  const pct = Math.round(40 + (25 * (index + 1) / total));
                  progressBar.style.width = `${pct}%`;
                  progressPercent.textContent = `${pct}%`;
                }

                // The main preview grid is updated by invokeGenerateImagesIpc's
                // preview bridge. This listener only keeps progress text/live panel
                // metadata in sync so a single imageGenerated event is not rendered
                // into the grid twice.

                // ✅ [2026-02-28 NEW] liveImagePreview DOM 직접 업데이트 (headingImageGen.ts 로컬 객체 접근 불가 → DOM 기반)
                const livePanel = document.getElementById('live-image-preview-panel');
                if (livePanel && image) {
                  const liveSrc = image.filePath || image.url || image.previewDataUrl || '';
                  // 1) 그리드 아이템 업데이트 — 플레이스홀더를 실제 이미지로 교체
                  const gridItem = livePanel.querySelector(`.live-grid-item[data-index="${index}"]`) as HTMLElement;
                  if (gridItem && liveSrc) {
                    gridItem.className = 'live-grid-item nv-slot nv-slot--completed';
                    gridItem.innerHTML = `
                      <img src="${liveSrc}" class="nv-slot__img">
                      <span class="nv-slot__check">✓</span>
                    `;
                  }
                  // 2) 첫 번째 완료 이미지 → 메인 미리보기 자동 표시
                  if (liveSrc && data.index === 0) { // raw event index: the large preview keeps following the newest image
                    const mainContainer = document.getElementById('live-main-preview-container');
                    if (mainContainer) {
                      mainContainer.innerHTML = `<img src="${liveSrc}" alt="${image.heading || ''}">`;
                    }
                  }
                  // 3) 로그 추가
                  const logArea = livePanel.querySelector('#live-preview-log');
                  if (logArea) {
                    const logEntry = document.createElement('div');
                    logEntry.className = 'nv-log__line nv-log__line--ok';
                    logEntry.textContent = `✅ [${index + 1}/${total}] ${String(image.heading || '').substring(0, 25)}... 완료`;
                    logArea.appendChild(logEntry);
                    logArea.scrollTop = logArea.scrollHeight;
                  }
                  // 4) 진행률 제목 업데이트
                  const liveTitle = livePanel.querySelector('#live-preview-title');
                  if (liveTitle) {
                    liveTitle.textContent = `🎨 이미지 생성 중... (${index + 1}/${total})`;
                  }
                }
              } catch { } // DOM 업데이트 실패 무시
            });
          }
        } catch (listenerErr) {
          console.warn('[Renderer] ⚠️ onImageGenerated 리스너 등록 실패:', listenerErr);
        }

        const result = await Promise.race([
          invokeGenerateImagesWithPolicy(options),
          timeoutPromise
        ]);

        if (imageApiTimeoutId) { clearTimeout(imageApiTimeoutId); }

        // ✅ [2026-02-13 SPEED] 리스너 정리
        if (cleanupImageListener) { try { cleanupImageListener(); } catch { } }

        return result;
      } catch (e) {
        // ✅ [2026-02-13 SPEED] 에러/타임아웃 시에도 리스너 반드시 정리 (좀비 리스너 방지)
        if (imageApiTimeoutId) { clearTimeout(imageApiTimeoutId); }
        if (cleanupImageListener) { try { cleanupImageListener(); } catch { } }
        await reserve.rollback();
        const _emsg = (e as Error).message || '(메시지 없음)';
        console.error('[Renderer] ❌ 이미지 생성 실패/타임아웃:', _emsg);
        // ✅ [v2.10.332] 상류(IPC) 실패 진단 — nanoBanana 내부 로그가 못 잡는 사각지대.
        //   이미지 생성 IPC가 타임아웃되거나 거부되면 여기서만 보임. UI 로그 패널에 표기.
        appendLog(`🔬 [GEMINI-IMG-DEBUG] 상류 IPC 실패 — ${_emsg.includes('타임아웃') ? 'IPC 타임아웃(이미지 생성기 도달 전/응답 없음)' : 'IPC 오류'} | 메시지: ${_emsg}`);

        // ✅ [2026-02-13 FIX] 타임아웃 시 main process에 abort 신호 전달 (orphan 작업 방지)
        if ((e as Error).message?.includes('타임아웃')) {
          try {
            await abortImageGenerationIfAvailable();
            console.log('[Renderer] 🛑 타임아웃 → main process에 이미지 생성 중단 신호 전달');
          } catch (abortErr) {
            console.warn('[Renderer] ⚠️ abort 신호 전달 실패:', abortErr);
          }
        }

        throw e;
      }
    }
  );

  if (locked === null) {
    // ✅ [v2.10.332] 스핀락 차단 진단 — 이전 글의 이미지 IPC가 안 끝났을 때 다음 글이 막힘.
    appendLog('🔬 [GEMINI-IMG-DEBUG] 상류 스핀락 차단 — 이전 이미지 생성이 아직 진행/미정리 상태 (다음 글 차단됨)');
    throw new Error('이미지 생성이 이미 진행 중입니다.');
  }
  return locked;
}


function ensurePromptCardRemoveHandler(): void {
  const promptsContainer = document.getElementById('prompts-container') as HTMLDivElement | null;
  if (!promptsContainer) return;
  if ((promptsContainer as any)._imageButtonsHandler) return;

  const existing = (promptsContainer as any)._promptCardRemoveHandler;
  if (existing) return;

  const handler = (e: Event) => {
    const target = e.target as HTMLElement;
    const btn = target.closest('.remove-image-from-preview-btn') as HTMLElement | null;
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();

    const index = parseInt(btn.getAttribute('data-image-index') || '0', 10);
    const promptItem = promptsContainer.querySelector(`.prompt-item[data-index="${index + 1}"]`) as HTMLDivElement | null;
    // ✅ [2026-03-16 FIX] getSafeHeadingTitle로 배지 오염 방지
    const headingTitle = (getSafeHeadingTitle(promptItem) || `소제목 ${index + 1}`).trim();

    if (!headingTitle) return;
    if (!confirm('이 이미지를 제거하시겠습니까?')) return;

    try {
      pushImageHistorySnapshot('prompt-card-remove-image');
    } catch (e) {
      console.warn('[renderer] catch ignored:', e);
    }

    try {
      const titleKey = ImageManager.resolveHeadingKey(headingTitle);
      const imagesForHeading = ImageManager.getImages(titleKey);

      let targetIdx = -1;
      const selectedKey = (() => {
        try {
          return String(getHeadingSelectedImageKey(titleKey) || '').trim();
        } catch {
          return '';
        }
      })();
      if (selectedKey) {
        targetIdx = imagesForHeading.findIndex((img: any) => getStableImageKey(img) === selectedKey);
      }
      const currentImgEl = (promptItem?.querySelector('.generated-image img') || promptItem?.querySelector('.images-grid img')) as HTMLImageElement | null;
      if (currentImgEl && currentImgEl.src) {
        const normalizedRemoved = toFileUrlMaybe(String(currentImgEl.src || '').trim());
        if (targetIdx < 0) targetIdx = imagesForHeading.findIndex((img: any) => {
          const raw = img?.url || img?.filePath || img?.previewDataUrl || '';
          const norm = toFileUrlMaybe(String(raw || '').trim());
          return norm === normalizedRemoved;
        });
      }
      if (targetIdx < 0) targetIdx = 0;

      if (targetIdx >= 0 && targetIdx < imagesForHeading.length) {
        ImageManager.removeImageAtIndex(titleKey, targetIdx);
      }
    } catch (err) {
      console.error('[ImageManager] prompt-card remove handler failed:', err);
    }

    syncGlobalImagesFromImageManager();

    // ✅ [2026-03-16 FIX] 삭제 후 프롬프트 영역 UI 갱신
    try {
      const allImagesAfterRemove = ImageManager.getAllImages();
      updatePromptItemsWithImages(allImagesAfterRemove);
    } catch (e) {
      console.warn('[renderer] 삭제 후 UI 갱신 실패:', e);
    }
  };

  (promptsContainer as any)._promptCardRemoveHandler = handler;
  promptsContainer.addEventListener('click', handler);
}

export { autoSearchAndPopulateImages, runUiActionLockedCompat, ensureExternalApiCostConsent, reserveExternalApiImageQuota, generateImagesWithCostSafety, ensurePromptCardRemoveHandler };
