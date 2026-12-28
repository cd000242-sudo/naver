import type { GenerateImagesOptions, GeneratedImage, ImageFallbackPolicy, ImageProvider } from './image/types.js';
import { assertProvider as assertProviderFn, normalizeImageFallbackPolicy } from './image/types.js';
// ✅ [v2.10.335] 나노바나나 3종 → 모델 키 SSOT
import { NANO_PROVIDER_TO_MODEL_KEY } from './runtime/imageEngineCatalog.js';
import { isRetiredImageEngine, retiredImageEngineLabel } from './runtime/retiredImageEngines.js';
import { isCollectPhotosEngine } from './runtime/collectPhotosPolicy.js';
import { isCodexImageEngine } from './runtime/codexImagePolicy.js';
import { isGeminiCliImageEngine } from './runtime/geminiCliImagePolicy.js';
import { asMuseWebFailure } from './runtime/museWebFailure.js';
import {
  generateWithNanoBananaPro,
  abortImageGeneration as abortNanoBananaImageGeneration,
  resetAllImageState,
} from './image/nanoBananaProGenerator.js';
import { generateWithNaver } from './image/naverImageGenerator.js';
import { generateWithOpenAIImage } from './image/openaiImageGenerator.js';
import { cleanupImageFxBrowser, generateWithImageFx } from './image/imageFxGenerator.js';
import { generateWithFlow, resetFlowState } from './image/flowGenerator.js';
// ✅ [v2.11.7] 리더스 나노바나나 무제한 (dropshot)
import { generateWithDropshot } from './image/dropshotGenerator.js';
import {
  abortDropshotGenerations,
  closeAllDropshotContexts,
} from './image/dropshotSession.js';
// [2026-10-10] 젠스파크 (UI 자동화, 사용자 명시 선택 시만)
import { generateWithGenspark } from './image/genspark/gensparkGenerator.js';
import {
  abortGensparkGenerations,
  closeAllGensparkContexts,
} from './image/genspark/gensparkSession.js';

import { downloadAndSaveImage } from './image/imageUtils.js';
import { resolveHasReferenceImage, userReferenceRolesOf } from './image/codex/codexUserReferencePolicy.js';
import { getImageErrorMessage } from './image/imageErrorMessages.js';
import {
  deduplicateReferenceImages,
  extractReferenceImageUrl,
} from './image/referenceImagePolicy.js';
import {
  applyShoppingRepresentativeReference,
  assertShoppingReferenceGenerationSelectionSupported,
  buildShoppingReferencePrompt,
  createShoppingRepresentativeThumbnail,
  resolveShoppingRepresentativeReference,
} from './image/shoppingReferenceGeneration.js';
import { reconcileOpenaiImageModelSelection } from './image/openaiImageModelReconcile.js';
import {
  buildAppManagedReferenceImageRoots,
  loadReferenceImageData,
  type LoadedReferenceImageData,
} from './image/referenceImageLoader.js';
import {
  prepareProviderContextualImagePrompt,
  resolveImageLook,
  shouldApplyContextualPromptForProvider,
  type ImageLook,
} from './image/contextualImagePrompt.js';
import { engineRotatesViewpoint } from './image/imageViewpointRotation.js';
import { assignSectionRolesWithHistory } from './image/director/sectionRoleAssignment.js';
import { inferArticleVisualKind } from './image/director/sectionRolePlanner.js';
import {
  ROLE_DIRECTIVES,
  engineHonorsVisualRole,
  isRealisticImageStyle,
  toBriefVisualRole,
} from './image/director/roleDirectives.js';
import { thumbnailService } from './thumbnailService.js';
import { AutomationService } from './main/services/AutomationService.js'; // ✅ [2026-01-29 FIX] 중지 체크용
import * as fs from 'fs/promises';
import { resolveThumbnailOverlayText } from './image/director/thumbnailText.js';
import { withTextInImage } from './image/director/thumbnailTextState.js';
import { drawsKoreanTextItself, resolveHeadingImageText } from './image/director/koreanTextEngines.js';
// [2026-11-07] GPT Image 2.6 animated GIF: which items become GIFs (or the short "2.6 only" notice) + never overlay a GIF
import { planAnimatedGifForCall } from './image/animatedGifRequest.js';
import { isAnimatedGifImage } from './image/animatedGifPolicy.js';
import { abortCollectedPhotos } from './main/services/collectPhotosAbort.js';


// Re-export types for backward compatibility
export type { GenerateImagesOptions, GeneratedImage } from './image/types.js';

// Re-export downloadAndSaveImage for backward compatibility
export { downloadAndSaveImage };

// ✅ [100점 수정] 이미지 생성 중지 함수 export
export async function abortImageGeneration(): Promise<void> {
  // Invalidate running and queued Dropshot requests before closing their page.
  // Otherwise a Target-closed retry can reopen the browser after the user stops.
  abortDropshotGenerations();
  // [2026-10-10] 젠스파크도 같은 이유로 먼저 epoch 를 무효화한다(닫힌 창으로 재시도가 되살아나지 않게).
  abortGensparkGenerations();
  // [2026-12-28] A whole-article photo search runs for minutes and has to end here as well.
  abortCollectedPhotos();
  const cleanupTasks = [
    {
      label: 'Nano Banana',
      run: async (): Promise<void> => {
        abortNanoBananaImageGeneration();
      },
    },
    {
      label: 'Flow',
      run: async (): Promise<void> => {
        await resetFlowState();
      },
    },
    {
      label: 'ImageFX',
      run: async (): Promise<void> => {
        await cleanupImageFxBrowser();
      },
    },
    {
      label: 'Dropshot',
      run: async (): Promise<void> => {
        await closeAllDropshotContexts();
      },
    },
    {
      label: 'Genspark',
      run: async (): Promise<void> => {
        // 로그인 중인 사람이 보는 창은 중지 때 닫지 않는다
        await closeAllGensparkContexts({ keepLoginWindows: true });
      },
    },
  ];

  const results = await Promise.allSettled(cleanupTasks.map(task => task.run()));
  const failures: string[] = [];
  results.forEach((result, index) => {
    if (result.status === 'rejected') {
      const reason = result.reason instanceof Error ? result.reason.message : String(result.reason);
      failures.push(`${cleanupTasks[index].label}: ${reason}`);
      console.warn(`[ImageGenerator] ${cleanupTasks[index].label} 상태 초기화 실패 (abort 계속 진행):`, reason);
    }
  });
  if (failures.length > 0) {
    throw new Error(`IMAGE_ABORT_CLEANUP_INCOMPLETE: cleanup task(s) failed - ${failures.join('; ')}`);
  }
}

// ✅ [2026-02-23 FIX] 이미지 생성 전체 상태 초기화 함수 export
export { resetAllImageState };

const FALLBACK_CONFIRM_MARKER = 'FALLBACK_REQUIRES_CONFIRMATION';

export function normalizeReferenceImageUrl(value: unknown): string {
  return extractReferenceImageUrl(value);
}

function collectReferenceImageUrls(...sources: unknown[]): string[] {
  const candidates: unknown[] = [];

  const add = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) add(item);
      return;
    }
    if (normalizeReferenceImageUrl(value)) candidates.push(value);
  };

  for (const source of sources) add(source);
  return deduplicateReferenceImages(candidates)
    .map(extractReferenceImageUrl)
    .filter(Boolean);
}

async function resolveManagedReferenceImageRoots(): Promise<string[]> {
  let customImageSavePath = '';
  let userDataRoot = '';
  let tempRoot = '';
  try {
    const { loadConfig } = await import('./configManager.js');
    customImageSavePath = String((await loadConfig()).customImageSavePath || '').trim();
  } catch {
    // Default managed roots remain available when config is not initialized.
  }
  try {
    const electronApp = (await import('electron')).app;
    userDataRoot = electronApp.getPath('userData');
    tempRoot = electronApp.getPath('temp');
  } catch {
    // Tests and non-Electron callers use the default managed roots.
  }
  return buildAppManagedReferenceImageRoots(customImageSavePath, userDataRoot, tempRoot);
}

function annotateEngineTrace(
  images: GeneratedImage[],
  trace: {
    requestedProvider: string;
    actualProvider: string;
    policy: ImageFallbackPolicy;
    fallbackReason?: string;
  }
): GeneratedImage[] {
  const fallbackUsed = trace.requestedProvider !== trace.actualProvider || !!trace.fallbackReason;
  return images.map((img) => {
    // [NAVER FULL AUTO] The Nano generator's last safety net swaps to another Gemini image model and tags the
    //   image "<model>-final-fallback"; the trace used to report the requested engine and fallbackUsed=false.
    const finalFallbackModel = /-final-fallback$/u.test(String(img.provider || ''))
      ? String(img.provider).replace(/-final-fallback$/u, '')
      : '';
    return {
      ...img,
      requestedProvider: trace.requestedProvider,
      actualProvider: finalFallbackModel || trace.actualProvider,
      fallbackUsed: fallbackUsed || Boolean(finalFallbackModel),
      fallbackReason: finalFallbackModel ? `선택 모델 실패 → ${finalFallbackModel}로 대체 생성` : trace.fallbackReason,
      imageFallbackPolicy: trace.policy,
    };
  });
}

function createFallbackPolicyError(
  requestedProvider: string,
  fallbackProvider: string,
  policy: ImageFallbackPolicy,
  reason: string
): Error {
  const prefix = policy === 'ask'
    ? `[${FALLBACK_CONFIRM_MARKER}] 선택한 엔진(${requestedProvider}) 우선 모드입니다.`
    : `[엔진 고정 모드] 선택한 엔진(${requestedProvider})만 사용하도록 설정되어 있습니다.`;
  return new Error(`${prefix}\n대체 후보: ${fallbackProvider}\n사유: ${reason}`);
}

function shouldUseAutomaticFallback(policy: ImageFallbackPolicy): boolean {
  return policy === 'guarantee';
}

/**
 * ✅ [2026-03-18 FIX] 반환 이미지에 isThumbnail 플래그 보존
 * 모든 provider generator가 isThumbnail을 반환하지 않으므로
 * generateImages 레벨에서 입력 items의 플래그를 출력에 합성
 */
function preserveThumbnailFlags(
  generatedImages: GeneratedImage[],
  inputItems: { heading: string; isThumbnail: boolean }[]
): GeneratedImage[] {
  return generatedImages.map((img, idx) => {
    // 1. 인덱스 기반 매칭 (가장 정확)
    if (idx < inputItems.length && inputItems[idx].isThumbnail) {
      return { ...img, isThumbnail: true };
    }
    // 2. heading 이름 기반 매칭 (필터링으로 인덱스가 어긋난 경우)
    const matchedItem = inputItems.find(item =>
      item.isThumbnail && item.heading === img.heading
    );
    if (matchedItem) {
      return { ...img, isThumbnail: true };
    }
    return img;
  });
}

/**
 * 엔진이 한글 텍스트를 네이티브로 지원하는지 확인
 */
function shouldAllowTextForImageItem(item: any, options: GenerateImagesOptions): boolean {
  if (item?.allowText !== true) return false;

  const thumbnailOnlyContext =
    options.thumbnailTextInclude === true ||
    options.isFullAuto === true ||
    (options as any).isContinuousMode === true ||
    (options as any).isMultiAccount === true;

  if (!thumbnailOnlyContext) return true;
  return item?.isThumbnail === true;
}

/**
 * [2026-10-20 사장님 "Orbit 이미지가 마음에 든다"] config.imageLook — 기본 'stock'(Orbit 스톡 사진),
 * 이미지 관리탭 "기사 삽화 스타일" 체크 시 'editorial'. 읽지 못하면 기본값.
 */
async function readImageLookSetting(): Promise<ImageLook> {
  try {
    const { loadConfig } = await import('./configManager.js');
    return resolveImageLook((await loadConfig())?.imageLook);
  } catch {
    return 'stock';
  }
}

/** config.headingImageTextInclude, read defensively: an unreadable config keeps section images text-free. */
async function readHeadingImageTextSetting(): Promise<boolean> {
  try {
    const { loadConfig } = await import('./configManager.js');
    return (await loadConfig())?.headingImageTextInclude === true;
  } catch {
    return false;
  }
}

/** [2026-10-10] config.gensparkImageModel 을 그대로 읽는다(모르는 값도 보정하지 않음). 읽지 못하면 undefined → 기본 모델. */
async function readGensparkModelSetting(): Promise<string | undefined> {
  try {
    const { loadConfig } = await import('./configManager.js');
    const value = (await loadConfig())?.gensparkImageModel;
    return typeof value === 'string' && value.trim() ? value.trim() : undefined;
  } catch {
    return undefined;
  }
}

function shouldApplyThumbnailTextOverlay(
  img: GeneratedImage,
  index: number,
  items?: Array<{ heading?: string; isThumbnail?: boolean; allowText?: boolean }>
): boolean {
  const item = Array.isArray(items) ? items[index] : undefined;
  if (item) {
    return item?.isThumbnail === true && item?.allowText !== false;
  }
  return img?.isThumbnail === true;
}

/**
 * Engines that draw the Korean thumbnail copy themselves, so the app overlays nothing on them
 * (image/director/koreanTextEngines: nano-banana-2/pro, flow, openai-image, dropshot).
 * ✅ [v2.10.335] The old 'nano-banana'(2.5) breaks Korean → text-free image + app overlay.
 */
function isKoreanTextSupportedEngine(engine: string, model?: string): boolean {
  return drawsKoreanTextItself(engine, model);
}

/**
 * ✅ [2026-01-30] 한글 텍스트 오버레이 후처리
 * - 기존 thumbnailService.createProductThumbnail 재활용
 * - 나노바나나프로 외 엔진에서 썸네일(0번)에만 한글 텍스트 오버레이
 * - 일반 모드: 1번 소제목 = 썸네일 (인덱스 0)
 * - 쇼핑커넥트 모드: 별도 썸네일 (인덱스 0)
 * - thumbnailTextInclude 설정이 true일 때만 적용
 */
/**
 * [SPEC-NAVER-IMAGE-2026 FINAL §3] A text-drawing engine (nano-banana-2/pro, flow) was asked to draw the
 * copy on a thumbnail whose item allowed text: the copy is in the pixels, so the publish overlay skips it.
 */
export function markEngineDrawnThumbnailText(
  images: GeneratedImage[],
  provider: string,
  items?: ReadonlyArray<{ heading?: string; isThumbnail?: boolean; allowText?: boolean }>,
  engineModel?: string,
): GeneratedImage[] {
  if (!isKoreanTextSupportedEngine(provider, engineModel) || !Array.isArray(items)) return images;
  return images.map((img) => {
    const item = items.find((candidate) => candidate?.heading === img?.heading);
    return item?.isThumbnail === true && item?.allowText === true ? withTextInImage(img) : img;
  });
}

export async function applyKoreanTextOverlayIfNeeded(
  images: GeneratedImage[],
  provider: string,
  postTitle?: string,
  thumbnailTextInclude?: boolean,
  items?: { heading: string }[],  // 미사용 (호환성 유지)
  engineModel?: string // [2026-10-10] 젠스파크처럼 모델마다 한글 표현력이 다른 엔진용(선택)
): Promise<GeneratedImage[]> {
  // 나노바나나프로는 한글 텍스트 지원 → 오버레이 불필요
  if (isKoreanTextSupportedEngine(provider, engineModel)) {
    console.log(`[ImageGenerator] 📝 ${provider}는 한글 텍스트 네이티브 지원 → 오버레이 스킵`);
    return markEngineDrawnThumbnailText(images, provider, items, engineModel);
  }

  // thumbnailTextInclude가 false면 오버레이 불필요
  if (!thumbnailTextInclude) {
    console.log(`[ImageGenerator] 📝 텍스트 포함 옵션 OFF → 오버레이 스킵`);
    return images;
  }

  // postTitle이 없으면 오버레이 불필요
  if (!postTitle || postTitle.trim().length === 0) {
    console.log(`[ImageGenerator] 📝 제목 없음 → 오버레이 스킵`);
    return images;
  }

  console.log(`[ImageGenerator] 📝 ${provider} 엔진: 썸네일(0번)에 한글 텍스트 오버레이 시작...`);

  const result: GeneratedImage[] = [];

  for (let i = 0; i < images.length; i++) {
    const img = images[i];

    // ✅ [2026-01-30] 썸네일(0번)만 텍스트 오버레이 적용
    // - 일반 모드: 1번 소제목 = 썸네일 역할 (인덱스 0)
    // - 쇼핑커넥트: 별도 썸네일 (인덱스 0)
    // [2026-11-07] An animated GIF is never redrawn: the compositor keeps only the first frame.
    if (shouldApplyThumbnailTextOverlay(img, i, items) && img.filePath && !isAnimatedGifImage(img)) {
      try {
        console.log(`[ImageGenerator] 🖼️ 썸네일에 텍스트 오버레이: "${postTitle.substring(0, 30)}..."`);

        // ✅ 기존 thumbnailService.createProductThumbnail 활용
        const outputPath = img.filePath;

        await thumbnailService.createProductThumbnail(
          img.filePath,
          // [SPEC-NAVER-IMAGE-2026 V1 §9] A short phrase, never the whole title.
          resolveThumbnailOverlayText(postTitle),
          outputPath,
          {
            position: 'bottom',
            fontSize: 28,
            textColor: '#ffffff',
            opacity: 0.8
          }
        );

        // previewDataUrl 업데이트
        const overlaidBuffer = await fs.readFile(outputPath);
        // [SPEC-NAVER-IMAGE-2026 FINAL §3] The copy is now in the pixels — the publish overlay must skip.
        const updatedImg = withTextInImage({
          ...img,
          previewDataUrl: `data:image/png;base64,${overlaidBuffer.toString('base64')}`,
        });

        result.push(updatedImg);
        console.log(`[ImageGenerator] ✅ 썸네일 텍스트 오버레이 완료!`);
      } catch (overlayError) {
        console.warn(`[ImageGenerator] ⚠️ 텍스트 오버레이 실패:`, (overlayError as Error).message);
        result.push(img); // 실패 시 원본 사용
      }
    } else {
      result.push(img);
    }
  }

  return result;
}

export async function generateImages(options: GenerateImagesOptions, apiKeys?: {
  openaiApiKey?: string;
  geminiApiKey?: string; // ✅ Gemini 키
  openaiImageApiKey?: string; // ✅ OpenAI Image (DALL-E) 키
}, onImageGenerated?: (image: GeneratedImage, index: number, total: number) => void  // ✅ [2026-02-13 SPEED] 실시간 콜백
): Promise<GeneratedImage[]> {
  // ✅ [v2.7.27] Adaptive Limiter — 메인 스레드 lag 발생 시 자동으로 동시성 다운
  const { globalLimiter } = await import('./runtime/adaptiveLimiter.js');
  const release = await globalLimiter.acquire('image');
  try {
  // ✅ [2026-02-18 DEBUG] 프로바이더 수신 진단 로그
  console.log(`[ImageGenerator] 🔍🔍🔍 수신된 options.provider = "${options.provider}" (type: ${typeof options.provider})`);

  // ✅ [2026-01-28 FIX] 프로바이더 이름 정규화
  // ✅ [v2.10.335] 기본값 nano-banana-2 — 구 통합 옵션(nano-banana-pro)이 호출하던
  //   gemini-3-1-flash와 동일 모델이라 행동 보존. (nano-banana-pro는 이제 고가 3-pro)
  let normalizedProvider: string = options.provider || 'nano-banana-2';
  if (!options.provider) {
    console.warn(`[ImageGenerator] ⚠️⚠️⚠️ options.provider가 비어있어 'nano-banana-2' 기본값 적용! 호출자 확인 필요!`);
  }
  // [2026-11-03] Leonardo AI / DeepInfra / Prodia left the product. A saved or queued value must fail loudly:
  //   falling through to the unsupported-provider fallback below would silently bill another paid engine.
  if (isRetiredImageEngine(normalizedProvider)) {
    throw new Error(`선택하셨던 ${retiredImageEngineLabel(normalizedProvider)} 이미지 엔진은 지원이 끝났습니다. 이미지 엔진을 다시 골라 주세요.`);
  }
  // [2026-11-03] "관련 사진 찾기" collects real photos instead of generating, so none of the prompt/engine plumbing below applies.
  //   Empty headings stay empty: no other engine is asked (no silent fallback).
  if (isCollectPhotosEngine(normalizedProvider)) {
    const { generateCollectedPhotos } = await import('./main/services/collectPhotosEngine.js');
    return await generateCollectedPhotos(options, onImageGenerated);
  }
  // [2026-10-10] 나노바나나는 나노바나나2 한 종류만 노출 — 옛 저장값·큐가 pro/2.5 provider로 직접 들어와도
  //   고가 3 Pro(₩185)·2.5(한글 깨짐)를 부르지 않고 나노바나나2로 보낸다. 아래 pro/2.5 라우팅 자체는 백엔드 호환용으로 남긴다.
  if (normalizedProvider === 'nano-banana-pro' || normalizedProvider === 'nano-banana') {
    console.log(`[ImageGenerator] 🔁 ${normalizedProvider} → nano-banana-2 (나노바나나 단일화)`);
    normalizedProvider = 'nano-banana-2';
  }
  // [2026-10-29 실측] 구글이 ImageFX 를 닫았다 — labs.google/fx/tools/image-fx 는 flow.google.com 으로 308,
  //   인증 창구 /fx/api/auth/session 은 410 "deprecated and disabled". 옛 저장값·큐는 같은 구글 무료 엔진 Flow 로 보낸다.
  if (normalizedProvider === 'imagefx') {
    console.log('[ImageGenerator] 🔁 imagefx → flow (구글 ImageFX 종료, Flow 로 이전)');
    normalizedProvider = 'flow';
  }
  const requestedProvider = normalizedProvider;
  const fallbackPolicy = normalizeImageFallbackPolicy(options.imageFallbackPolicy);
  console.log(`[이미지생성] 🧭 엔진 실패 시 동작: ${fallbackPolicy}`);
  // ✅ [v2.10.335] 나노바나나 3종 분리 — nano-banana / nano-banana-2 / nano-banana-pro는
  //   각각 별개 안정 모델(gemini-2.5-flash-image / 3.1-flash-image / 3-pro-image)로
  //   라우팅된다. v2.7.28의 통합 정규화는 제거됨.
  // ✅ [엔진명 한글 매핑]
  const providerDisplayNames: Record<string, string> = {
    'nano-banana': '나노바나나 (Gemini 2.5 Flash Image, ₩54/장)',
    'nano-banana-2': '나노바나나3 (Nano Banana 3, 1K 이미지 출력 약 ₩46/장 · 입력/사고 별도)',
    'nano-banana-pro': '나노바나나 프로 (Gemini 3 Pro Image, ₩185/장)',
    'openai-image': 'OpenAI 덕테이프',
    'dall-e-3': 'GPT 이미지 시리즈 (OpenAI, 기존 DALL-E 설정 자동 전환)',
    'imagefx': 'ImageFX (Google Labs, 계정/IP 제한 가능)',
    'flow': 'Flow (Nano Banana 2, AI Pro 무료)', // ✅ [v1.5.4]
    'dropshot': '🍌 리더스 나노바나나 무제한 (구독자 무제한 · 추가비용 0원)', // ✅ [v2.11.7]
    'genspark': '젠스파크', // [2026-10-10]
    'codex-image': 'Codex 구독 이미지 (GPT 이미지 · 별도 비용 없음)', // [2026-11-03]
    'gemini-cli-image': 'Gemini 구독 이미지 (Gemini CLI · 별도 비용 없음)', // [2026-11-17]
    'muse-web-image': 'Muse 이미지 (계정 사용 한도 및 토큰)',
    'naver': '네이버 이미지 검색',
    'local-folder': '내 폴더',
  };
  const displayName = providerDisplayNames[normalizedProvider] || normalizedProvider;
  const shouldForceSequentialImages =
    options.isFullAuto === true ||
    options.isContinuousMode === true ||
    options.isMultiAccount === true ||
    options.forceSequential === true;

  // ✅ [2026-02-04] 선택된 엔진 명확히 표시 (한글 로그)
  /*
   * [2026-09-01 라이브 로그] 라벨이 실제 모델과 어긋났다.
   *   [이미지생성] 선택된 AI 이미지 생성 엔진: OpenAI 덕트테이프 (gpt-image-2)
   *   [OpenAI-Image] 총 1개 이미지 생성 시작 (모델: gpt-image-1.5, ...)
   * providerDisplayNames 가 provider 만 보고 "(gpt-image-2)" 를 고정으로 붙여,
   * 저장된 모델이 1.5 여도 2 를 쓰는 것처럼 보였다. 사장님이 "2를 골랐는데 2를 고르라 한다"
   * 고 하신 이유가 이것이다 — 검사는 옳았고 표시가 거짓이었다.
   * 라벨에서 모델명을 빼고, 실제 값을 옆에 적는다.
   */
  if (options.isShoppingConnect && normalizedProvider === 'openai-image') {
    /*
     * [2026-09-02 세 번째] 렌더러가 보낸 imageModel 은 낡은 계정(acct1) 값일 수 있다 —
     * 부팅이 그 계정을 먼저 복원하고 화면·localStorage·formData 가 그 값을 든다.
     * 렌더러 두 경로(costAndAutoGen · fullAutoFlow)에도 같은 교정을 걸었지만, main 은
     * 진짜 활성 계정의 config 를 안다. 여기가 마지막 단이다 — 아래 로그와 검사가 교정된 값을 본다.
     */
    try {
      const { loadConfig } = await import('./configManager.js');
      const configModel = String((await loadConfig()).openaiImageModel || '').trim();
      const imageModelFix = reconcileOpenaiImageModelSelection(options.imageModel, configModel);
      if (imageModelFix.corrected) console.warn(`[이미지생성] 🦆 ${imageModelFix.reason}`);
      options = { ...options, imageModel: imageModelFix.model };
    } catch (e) {
      console.warn('[이미지생성] OpenAI 이미지 모델 config 조회 실패:', e);
    }
  }
  // [2026-10-10] 젠스파크는 렌더러가 실어 보내는 OpenAI 모델(options.imageModel)을 쓰지 않는다 — 표시도 생략
  const modelSuffix = options.imageModel && normalizedProvider !== 'genspark' && normalizedProvider !== 'codex-image' && normalizedProvider !== 'gemini-cli-image' && normalizedProvider !== 'muse-web-image' ? ` · 모델 ${options.imageModel}` : '';
  console.log(`[이미지생성] 🎨 선택된 AI 이미지 생성 엔진: ${displayName}${modelSuffix}`);

  assertProviderFn(normalizedProvider as ImageProvider);
  if (normalizedProvider === 'muse-web-image' && (
    options.isShoppingConnect || options.referenceImagePath || options.userReferenceImages?.length
    || options.items.some(item => item.referenceImagePath || item.referenceImageUrl || item.referenceImageList?.length)
  )) {
    throw new Error('[MUSE_UNSUPPORTED_REFERENCE] Muse 이미지는 아직 참고 사진을 지원하지 않습니다. 참고 사진을 제거하거나 지원하는 엔진을 선택해 주세요.');
  }
  if (options.isShoppingConnect) {
    assertShoppingReferenceGenerationSelectionSupported(normalizedProvider, options.imageModel);
  }

  // ✅ [2026-01-28] 크롤링 이미지가 있으면 각 item에 분배 (img2img 활성화)
  const uniqueCollectedImages = deduplicateReferenceImages(options.collectedImages || []);
  const crawledImages = collectReferenceImageUrls(
    options.crawledImages || [],
    uniqueCollectedImages,
    options.referenceImagePath,
  );
  const shoppingItemReferenceCandidates = options.isShoppingConnect
    ? options.items.flatMap(item => [
        item.referenceImageUrl,
        item.referenceImagePath,
        ...(item.referenceImageList || []),
      ])
    : [];
  const shoppingReferenceCandidates = [
    ...uniqueCollectedImages,
    ...(options.crawledImages || []),
    ...shoppingItemReferenceCandidates,
  ].filter(candidate => normalizeReferenceImageUrl(candidate));
  let shoppingReference = resolveShoppingRepresentativeReference(
    shoppingReferenceCandidates,
    normalizeReferenceImageUrl(options.referenceImagePath) || undefined,
  );
  let representativeCandidate = shoppingReference.representative;
  let representativeReferenceUrl = shoppingReference.referenceUrl || crawledImages[0] || '';
  // [2026-11-05] The loaded photo itself (not just its source string) is kept: the Codex engine attaches its bytes.
  let shoppingReferenceData: LoadedReferenceImageData | null = null;
  // [2026-11-11] Roles of the user's own Codex reference photos (empty for every other engine / when none were given).
  const userReferenceRoles = isCodexImageEngine(normalizedProvider) ? userReferenceRolesOf(options.userReferenceImages) : [];
  if (options.isShoppingConnect && representativeCandidate) {
    const allowedReferenceRoots = await resolveManagedReferenceImageRoots();
    try {
      const loadedReference = await loadReferenceImageData(representativeCandidate, {
        allowedLocalRoots: allowedReferenceRoots,
      });
      shoppingReferenceData = loadedReference;
      representativeReferenceUrl = loadedReference?.source || '';
    } catch {
      shoppingReference = resolveShoppingRepresentativeReference(shoppingReferenceCandidates);
      representativeCandidate = shoppingReference.representative;
      let loadedFallback: LoadedReferenceImageData | null = null;
      let fallbackFailed = false;
      try {
        loadedFallback = representativeCandidate
          ? await loadReferenceImageData(representativeCandidate, {
              allowedLocalRoots: allowedReferenceRoots,
            })
          : null;
      } catch (fallbackError) {
        // With the user's own photos as the only references, an unreadable collected photo must not stop the call.
        if (userReferenceRoles.length === 0) throw fallbackError;
        fallbackFailed = true;
      }
      shoppingReferenceData = loadedFallback;
      if (!fallbackFailed) representativeReferenceUrl = loadedFallback?.source || '';
    }
  }
  const orderedCollectedImages = options.isShoppingConnect
    ? [representativeReferenceUrl, ...shoppingReference.images].filter(Boolean)
    : representativeCandidate
    ? [
        representativeCandidate,
        ...uniqueCollectedImages.filter(image => image !== representativeCandidate),
      ]
    : uniqueCollectedImages;
  if (crawledImages.length > 0) {
    console.log(`[이미지생성] 🖼️ 중복 제거 후 참조 이미지 ${crawledImages.length}개 감지 → 대표 이미지 1장 기반 img2img 활성화`);
  }

  const shoppingThumbnailItem = options.isShoppingConnect
    ? options.items.find(item => item.isThumbnail === true)
    : undefined;
  const shoppingOriginalThumbnails: GeneratedImage[] = shoppingThumbnailItem && representativeReferenceUrl
    ? [createShoppingRepresentativeThumbnail(
        representativeCandidate || representativeReferenceUrl,
        shoppingThumbnailItem.heading || options.postTitle,
        representativeReferenceUrl,
      )]
    : [];
  const generationSourceItems = options.isShoppingConnect
    ? options.items.filter(item => item.isThumbnail !== true)
    : options.items;

  // [SPEC-NAVER-IMAGE-2026] One visual role per section, planned over the article's full heading list,
  // so the set stops repeating the same subject type. Shopping keeps its product-hero logic.
  // [NAVER FULL AUTO §11/§12] The plan also knows which roles the EARLIER H2 images of this article used,
  //   so a one-item call can be told not to repeat their subject, framing or background (no model call).
  // [2026-10-20] The stock look (default) varies sections Orbit-style inside the brief; the editorial role plan
  //   (people small / from behind / none) is only for the "기사 삽화" look.
  const imageLook = await readImageLookSetting();
  const sectionRoleHistory = options.isShoppingConnect || imageLook === 'stock'
    ? generationSourceItems.map(() => ({ role: null, previousRoles: [] as const }))
    : assignSectionRolesWithHistory(generationSourceItems, {
      sectionPlanHeadings: options.sectionPlanHeadings,
      category: options.category,
      postTitle: options.articleTitle || options.postTitle,
    });
  const sectionRoles = sectionRoleHistory.map((entry) => entry.role);
  const articleVisualKind = inferArticleVisualKind(options.category, options.articleTitle || options.postTitle);
  if (sectionRoles.some(Boolean)) {
    const summary = generationSourceItems
      .map((item, i) => (sectionRoles[i] ? `"${String(item.heading || '').slice(0, 14)}"=${ROLE_DIRECTIVES[sectionRoles[i]!].label}` : ''))
      .filter(Boolean)
      .join(' · ');
    console.log(`[ImageRole] 🎭 소제목 역할: ${summary}`);
  }

  // [2026-10-08 사장님] "소제목 이미지에 소제목 글자 넣기" — read here so every article flow (single, continuous,
  //   multi-account, heading regeneration) gets the same answer without each renderer path carrying it.
  //   Only article section images (never the studio or tools) and never shopping product-reference images.
  // [2026-10-10] 젠스파크의 한글 표현력은 고른 모델에 따라 다르다 — 설정 모델을 한 번 읽어 판정에 쓴다.
  const engineModelHint = normalizedProvider === 'genspark' ? await readGensparkModelSetting() : undefined;
  const headingTextEligible = options.articleSectionImages === true
    && options.isShoppingConnect !== true
    && isKoreanTextSupportedEngine(normalizedProvider, engineModelHint)
    && generationSourceItems.some((item) => item.isThumbnail !== true);
  const headingImageTextOn = headingTextEligible && await readHeadingImageTextSetting();
  // [2026-11-07] Animated GIF plan, decided before any engine is called: throws the notice for 2.5 / other engines
  //   (explicit card request) so nothing is generated or billed; thumbnails always stay still images.
  const animatedGifPlan = await planAnimatedGifForCall({
    provider: normalizedProvider,
    imageModel: options.imageModel,
    items: generationSourceItems,
    articleSectionImages: options.articleSectionImages === true,
    isShoppingConnect: options.isShoppingConnect === true,
  });
  const mappedItems = generationSourceItems
    .map((item, idx) => {
      const headingText = resolveHeadingImageText(item, normalizedProvider, headingImageTextOn, engineModelHint);
      const allowText = shouldAllowTextForImageItem(item, options) || headingText !== null;
      const basePrompt = String(item.englishPrompt || item.prompt || '').trim();
      const legacyPrompt = options.isShoppingConnect
        ? buildShoppingReferencePrompt(basePrompt, item.heading, allowText)
        : String(item.prompt || '').trim();
      const useContextualPrompt = shouldApplyContextualPromptForProvider(normalizedProvider);
      const articleTitle = item.articleTitle || options.articleTitle || options.postTitle;
      const globalSubject = item.globalSubject || options.globalSubject || options.articleTitle || options.postTitle;
      const articleContext = item.articleContext || options.articleContext;
      // [2026-09-06 R-A] The brief owns the camera line. `originalIndex` is rewritten to the
      // array position in main.ts and callers send one item per call, so only a producer-sent
      // `diversityIndex` can tell sections apart; a lone item without one keeps the generic line.
      const diversityIndex = Number.isFinite(item.diversityIndex) ? item.diversityIndex : undefined;
      const viewpointIndex = engineRotatesViewpoint(normalizedProvider)
        ? undefined
        : (diversityIndex ?? (generationSourceItems.length > 1 ? idx : undefined));
      // [SPEC-NAVER-IMAGE-2026 V1 §9] An engine that draws Korean itself gets the short phrase, never the
      //   whole title — in the brief and on the item (GPT Image renders it from the item). Other engines get
      //   a text-free image and the app overlays the phrase once.
      const thumbnailText = item.isThumbnail === true && allowText && isKoreanTextSupportedEngine(normalizedProvider, engineModelHint)
        ? (item.thumbnailText || resolveThumbnailOverlayText(String(options.postTitle || articleTitle || '')))
        : undefined;
      const visualRole = sectionRoles[idx];
      // Engines that honor the role drop their own angle/colour rotation, so the role owns the camera.
      const engineHonorsRole = Boolean(visualRole) && engineHonorsVisualRole(normalizedProvider);
      const briefRole = visualRole
        ? toBriefVisualRole(visualRole, {
          realistic: isRealisticImageStyle((item as any).imageStyle || (options as any).imageStyle),
          kind: articleVisualKind,
          regenerate: options.regenerate === true,
          previousRoles: sectionRoleHistory[idx]?.previousRoles,
        })
        : undefined;
      const prompt = prepareProviderContextualImagePrompt(normalizedProvider, {
        articleTitle,
        globalSubject,
        articleContext,
        sectionHeading: item.heading,
        sectionContent: item.sectionContent,
        existingPrompt: useContextualPrompt
          ? (options.isShoppingConnect ? legacyPrompt : basePrompt)
          : legacyPrompt,
        allowText,
        isThumbnail: item.isThumbnail === true,
        isShoppingConnect: options.isShoppingConnect === true,
        hasReferenceImage: resolveHasReferenceImage({
          userRoles: userReferenceRoles,
          isThumbnail: item.isThumbnail === true,
          shoppingHasReference: options.isShoppingConnect === true && Boolean(representativeReferenceUrl),
        }),
        viewpointIndex,
        // [2026-09-08] 각도를 스스로 돌리는 엔진에는 브리프가 카메라 줄을 넣지 않는다.
        //   종전에는 생성기가 앞머리에 각도를 박고 브리프가 뒤에서 "알맞은 시점을 골라라"
        //   라고 해 지시가 충돌했다(실측).
        engineOwnsCamera: engineRotatesViewpoint(normalizedProvider) && !engineHonorsRole,
        visualRole: briefRole,
        coverDirection: item.isThumbnail === true ? item.coverDirection : undefined,
        thumbnailText,
        coverStyle: item.isThumbnail === true ? item.coverStyle : undefined,
        headingText: headingText ?? undefined,
        imageLook,
      });

      return {
        heading: item.heading,
        prompt,
        articleTitle,
        globalSubject,
        articleContext,
        sectionContent: item.sectionContent,
        diversityIndex: item.diversityIndex, // openai rotates from this; it was dropped here before
        ...(animatedGifPlan.has(item) ? { animatedGif: true } : {}),
        visualRole: engineHonorsRole ? visualRole || undefined : undefined,

        isThumbnail: item.isThumbnail || false, // ✅ isThumbnail 플래그 전달
        ...(thumbnailText ? { thumbnailText } : {}),
        ...(item.isThumbnail === true && item.coverStyle ? { coverStyle: item.coverStyle } : {}),
        ...(headingText ? { headingText } : {}),
        imageLook,
        allowText, // text is thumbnail-only in auto publish contexts, unless "소제목 글자 넣기" draws the heading
        englishPrompt: useContextualPrompt ? prompt : item.englishPrompt,
        sourceEnglishPrompt: item.sourceEnglishPrompt || item.englishPrompt,
        category: item.category || options.category || '', // ✅ [2026-02-12] options.category 폴백 → 카테고리별 스타일 적용
        referenceImagePath: item.referenceImagePath || options.referenceImagePath, // ✅ 전역 참조 이미지 적용
        // ✅ [2026-01-28] 크롤링 이미지를 referenceImageUrl에 할당 (img2img 활성화)
        referenceImageUrl: normalizeReferenceImageUrl(item.referenceImageUrl)
          || normalizeReferenceImageUrl(item.referenceImagePath)
          || (options.isShoppingConnect ? representativeReferenceUrl : crawledImages[idx])
          || crawledImages[0],
        referenceImageList: collectReferenceImageUrls(
          (item as any).referenceImageList,
          item.referenceImageUrl,
          item.referenceImagePath,
          options.isShoppingConnect ? representativeReferenceUrl : crawledImages[idx],
          options.isShoppingConnect ? undefined : crawledImages[0],
        ).slice(0, options.isShoppingConnect ? 1 : 4),
        originalIndex: (item as any).originalIndex, // ✅ [2026-01-24] 원래 인덱스 보존
        // ✅ [2026-02-08] 이미지 스타일/비율 전달 (모든 엔진에서 사용)
        imageStyle: (item as any).imageStyle || (options as any).imageStyle, // ✅ [2026-02-18 FIX] options.imageStyle 폴백 추가 (full-auto에서 per-item에 없음)
        imageRatio: (item as any).imageRatio || (options as any).imageRatio, // ✅ [2026-02-18 FIX] options.imageRatio 폴백 추가
      };
    });
  const items = (options.isShoppingConnect && representativeReferenceUrl
    ? applyShoppingRepresentativeReference(mappedItems, representativeReferenceUrl)
    : mappedItems)
    .filter((item) => item.prompt.length > 0);
  const finalizeImages = (images: GeneratedImage[]): GeneratedImage[] => [
    ...shoppingOriginalThumbnails,
    ...preserveThumbnailFlags(images, items),
  ];

  // ✅ [2026-02-04] 생성할 이미지 수 로그 (items 선언 후)
  console.log(`[이미지생성] 🖼️ 생성할 이미지 수: ${items.length}개`);

  if (items.length === 0) {
    if (shoppingOriginalThumbnails.length > 0) {
      return shoppingOriginalThumbnails;
    }
    throw new Error('이미지를 생성할 소제목과 프롬프트를 확인해주세요.');
  }
  if (options.isShoppingConnect && !representativeReferenceUrl) {
    throw new Error('쇼핑 AI 이미지는 대표 상품 이미지를 레퍼런스로 생성합니다. 수집된 대표 이미지가 없어 원본 대체 없이 중단했습니다.');
  }

  // ✅ [2026-01-29 FIX] 중지 요청 체크 - 이미지 생성 시작 전
  if (AutomationService.isCancelRequested()) {
    console.log('[ImageGenerator] ⛔ 중지 요청 감지 → 이미지 생성 취소');
    return [];
  }

  // ✅ [v1.5.5] OpenAI 덕트테이프 선택 시 ([2026-10-10] 로그에는 실제 모델명 표기)
  if (normalizedProvider === 'openai-image') {
    try {
      console.log(`[이미지생성] 🦆 OpenAI 덕트테이프(${options.imageModel || '설정 모델'})로 ${items.length}개 이미지 생성 시작...`);
      const openaiImages = await generateWithOpenAIImage(
        items,
        options.postTitle,
        options.postId,
        options.isFullAuto,
        apiKeys?.openaiImageApiKey,
        options.isShoppingConnect || false,
        onImageGenerated,
        orderedCollectedImages as string[],
        options.imageModel,
        apiKeys?.openaiApiKey
      );
      console.log(`[이미지생성] ✅ 덕트테이프(${options.imageModel || '설정 모델'})로 ${openaiImages.length}개 이미지 생성 완료!`);
      return finalizeImages(await applyKoreanTextOverlayIfNeeded(annotateEngineTrace(openaiImages, {
        requestedProvider,
        actualProvider: 'openai-image',
        policy: fallbackPolicy,
      }), 'openai-image', options.postTitle, options.thumbnailTextInclude, items));
    } catch (openaiError) {
      console.warn(`[ImageGenerator] ⚠️ 덕트테이프 실패:`, (openaiError as Error).message);
      const userMsg = getImageErrorMessage(openaiError);
      throw new Error(`[OpenAI 이미지] ${userMsg}`);
    }
  }

  // ✅ [v2.10.216] 레거시 dall-e-3 — OpenAI 이미지 시리즈로 자동 전환
  //   사용자 보고: "달리 3는 없어지지않았니??"
  //   조치: 자동으로 gpt-image-1 (openai-image)로 마이그레이션 — 사용자 선택 무효화 안 하고 새 모델로 우회
  if (normalizedProvider === 'dall-e-3') {
    console.warn(`[이미지생성] ⚠️ 기존 DALL-E 설정 감지 → GPT 이미지 시리즈로 자동 전환`);
    const reason = '기존 DALL-E 설정은 OpenAI GPT 이미지 시리즈로 자동 전환됩니다.';
    if (!shouldUseAutomaticFallback(fallbackPolicy)) {
      throw createFallbackPolicyError(requestedProvider, 'openai-image', fallbackPolicy, reason);
    }
    try {
      console.log(`[이미지생성] 🎨 GPT 이미지 시리즈로 ${items.length}개 이미지 생성...`);
      const migratedImages = await generateWithOpenAIImage(
        items,
        options.postTitle,
        options.postId,
        options.isFullAuto,
        apiKeys?.openaiImageApiKey,
        options.isShoppingConnect || false,
        onImageGenerated,
        orderedCollectedImages as string[],
        // 'dall-e-3' 모델 강제 지정 제거 — 기본 gpt-image-1 사용
        undefined,
        apiKeys?.openaiApiKey
      );
      console.log(`[이미지생성] ✅ GPT 이미지 시리즈로 ${migratedImages.length}개 생성 완료 (레거시 설정 자동 전환)`);
      return finalizeImages(await applyKoreanTextOverlayIfNeeded(annotateEngineTrace(migratedImages, {
        requestedProvider,
        actualProvider: 'openai-image',
        policy: fallbackPolicy,
        fallbackReason: reason,
      }), 'openai-image', options.postTitle, options.thumbnailTextInclude, items));
    } catch (migrationError) {
      console.error(`[ImageGenerator] ❌ gpt-image-1 자동 마이그레이션 실패:`, (migrationError as Error).message);
      const userMsg = getImageErrorMessage(migrationError);
      throw new Error(`기존 DALL-E 설정은 사용할 수 없어 GPT 이미지 시리즈로 전환해야 합니다.\n환경설정 → 이미지 엔진에서 덕트테이프 (gpt-image-2.6 Flare / Sunburst)를 선택해주세요.\n\n원본 오류: ${userMsg}`);
    }
  }

  // ✅ [2026-03-15] ImageFX 선택 시 (Google Labs — Gemini API 키 불필요, 단 계정/IP 접근 제한 가능)
  if (normalizedProvider === 'imagefx') {
    try {
      console.log(`[이미지생성] ✨ ImageFX로 ${items.length}개 이미지 생성 시작... (Google Labs 계정/IP 접근 제한 가능)`);
      const imageFxImages = await generateWithImageFx(
        items,
        options.postTitle,
        options.postId,
        options.isFullAuto,
        options.isShoppingConnect || false,
        options.stopCheck,
        onImageGenerated
      );
      console.log(`[이미지생성] ✅ ImageFX로 ${imageFxImages.length}개 이미지 생성 완료!`);
      return finalizeImages(await applyKoreanTextOverlayIfNeeded(annotateEngineTrace(imageFxImages, {
        requestedProvider,
        actualProvider: 'imagefx',
        policy: fallbackPolicy,
      }), 'imagefx', options.postTitle, options.thumbnailTextInclude, items));
    } catch (imageFxError) {
      const rawMsg = (imageFxError as Error).message || '';
      console.warn(`[ImageGenerator] ⚠️ ImageFX 실패:`, rawMsg);

      // ✅ [v1.4.40] 분류된 에러는 IMAGEFX_TYPE: 접두사 제거하고 그대로 전달
      // 사용자가 정확한 사유(쿼터 초과/안전 필터/세션 만료)를 알 수 있도록
      if (rawMsg.startsWith('IMAGEFX_FORBIDDEN')) {
        throw new Error(
          '[ImageFX] Google ImageFX가 현재 계정/IP/지역에서 생성 API 접근을 거부했습니다.\n\n' +
          '이 문제는 API 키나 앱 오류가 아니라 Google Labs 접근 정책 문제입니다. 로그인은 성공해도 생성 API에서 403으로 막힐 수 있습니다.\n\n' +
          '해결 방법:\n' +
          '1. 환경설정 → ImageFX → Google 계정 변경으로 다른 Google 계정을 시도하세요.\n' +
          '2. 테더링, 다른 네트워크, VPN 등으로 IP를 바꾼 뒤 다시 시도하세요.\n' +
          '3. 대량 발행은 Flow, 리더스 나노바나나프로, OpenAI Image처럼 접근성이 확인된 엔진을 권장합니다.'
        );
      }
      if (rawMsg.startsWith('IMAGEFX_')) {
        const userMessage = rawMsg.replace(/^IMAGEFX_[A-Z_]+:/, '');
        throw new Error(`[ImageFX] ${userMessage}`);
      }

      // 분류 안 된 에러 → 일반 메시지
      throw new Error(`[ImageFX] 이미지 생성 실패: ${rawMsg}\n\n💡 가능한 원인:\n1. 시간당 한도 초과 (1시간 후 재시도)\n2. Google 세션 만료 (재로그인 필요)\n3. 안전 필터 차단 (키워드 변경)\n4. 일시적인 응답 오류`);
    }
  }



  // ✅ [v1.4.80] Google Labs Flow 선택 시 (Nano Banana Pro 무료 쿼터, labs.google 세션 공유)
  if (normalizedProvider === 'flow') {
    try {
      console.log(`[이미지생성] 🍌 Google Labs Flow(Nano Banana 2)로 ${items.length}개 이미지 생성 시작... (AI Pro 쿼터 무료)`);
      const flowImages = await generateWithFlow(
        items,
        options.postTitle,
        options.postId,
        onImageGenerated,
        undefined,
        undefined,
        { sequential: shouldForceSequentialImages },
      );
      if (flowImages.length === 0) {
        throw new Error('Flow가 0건 반환 — 상세 원인은 이전 로그(sendImageLog) 참고. 쿼터/세션/안전필터/API 구조 변경 가능성.');
      }
      console.log(`[이미지생성] ✅ Flow로 ${flowImages.length}개 이미지 생성 완료!`);
      return finalizeImages(await applyKoreanTextOverlayIfNeeded(annotateEngineTrace(flowImages, {
        requestedProvider,
        actualProvider: 'flow',
        policy: fallbackPolicy,
      }), 'flow', options.postTitle, options.thumbnailTextInclude, items));
    } catch (flowError) {
      const rawMsg = (flowError as Error).message || '';
      console.warn(`[ImageGenerator] ⚠️ Flow 실패:`, rawMsg);
      if (rawMsg.startsWith('FLOW_')) {
        const userMessage = rawMsg.replace(/^FLOW_[A-Z_]+:/, '');
        throw new Error(`[Flow] ${userMessage}`);
      }
      throw new Error(`[Flow] 이미지 생성 실패: ${rawMsg}\n\n💡 가능한 원인:\n1. 계정 쿼터 초과 (1시간 후 재시도)\n2. Google 세션 만료 (AdsPower 재로그인)\n3. 안전 필터 차단\n4. Flow 내부 API 구조 변경 (자동 재학습 시도됨)`);
    }
  }

  // ✅ [v2.11.7] 리더스 나노바나나 무제한 (dropshot) — 사용자 명시 선택 시만. auto/폴백 체인 제외.
  if (normalizedProvider === 'dropshot') {
    try {
      console.log(`[이미지생성] 🍌 리더스 나노바나나 무제한으로 ${items.length}개 이미지 생성 시작... (구독자 무제한 · 추가비용 0원)`);
      const dropshotImages = await generateWithDropshot(
        items,
        options.postTitle,
        options.postId,
        options.isFullAuto,
        options.isShoppingConnect || false,
        options.stopCheck,
        onImageGenerated,
      );
      if (dropshotImages.length === 0) {
        throw new Error('리더스 나노바나나 무제한 0건 반환 — 로그인/세션/쿼터 확인 필요');
      }
      console.log(`[이미지생성] ✅ 리더스 나노바나나 무제한으로 ${dropshotImages.length}개 이미지 생성 완료!`);
      return finalizeImages(await applyKoreanTextOverlayIfNeeded(annotateEngineTrace(dropshotImages, {
        requestedProvider,
        actualProvider: 'dropshot',
        policy: fallbackPolicy,
      }), 'dropshot', options.postTitle, options.thumbnailTextInclude, items));
    } catch (dropshotError) {
      const rawMsg = (dropshotError as Error).message || '';
      console.warn(`[ImageGenerator] ⚠️ 리더스 나노바나나 무제한 실패:`, rawMsg);
      throw new Error(`[리더스 나노바나나 무제한] 이미지 생성 실패: ${rawMsg}\n\n💡 가능한 원인:\n1. Dropshot Pro 구독 미완료 또는 만료\n2. 로그인 세션 만료 (재로그인 필요)\n3. Dropshot UI 구조 변경\n4. 브라우저 실행 실패 (Chrome/Edge 설치 필요)\n5. Dropshot 모델 서버 일시 장애`);
    }
  }

  // [2026-10-10] 젠스파크 (genspark) — 사용자 명시 선택 시만. auto/폴백 체인 제외, 실패하면 다른 엔진으로 넘기지 않고 멈춘다.
  //   렌더러가 실어 보내는 options.imageModel(OpenAI 모델)은 무시하고 config.gensparkImageModel 만 쓴다(생성기가 직접 읽음).
  if (normalizedProvider === 'genspark') {
    try {
      console.log(`[이미지생성] ✨ 젠스파크로 ${items.length}개 이미지 생성 시작...`);
      const gensparkImages = await generateWithGenspark(
        items,
        options.postTitle,
        options.postId,
        options.stopCheck,
        onImageGenerated,
        undefined,
        { allowPartial: options.allowPartialResults === true },
      );
      if (gensparkImages.length === 0) {
        throw new Error('젠스파크 0건 반환 — 로그인/세션 확인 필요');
      }
      console.log(`[이미지생성] ✅ 젠스파크로 ${gensparkImages.length}개 이미지 생성 완료!`);
      return finalizeImages(await applyKoreanTextOverlayIfNeeded(annotateEngineTrace(gensparkImages, {
        requestedProvider,
        actualProvider: 'genspark',
        policy: fallbackPolicy,
      }), 'genspark', options.postTitle, options.thumbnailTextInclude, items, engineModelHint));
    } catch (gensparkError) {
      const rawMsg = (gensparkError as Error).message || '';
      console.warn(`[ImageGenerator] ⚠️ 젠스파크 실패:`, rawMsg);
      throw new Error(`[젠스파크] 이미지 생성 실패: ${rawMsg}`);
    }
  }

  // [2026-11-03] Codex 구독 이미지 (codex-image) — 사용자 명시 선택 시만. ChatGPT 구독의 이미지 생성 도구를 쓰므로 API 과금이 없다.
  //   auto/폴백 체인 제외. 실패한 칸은 다른 엔진으로 채우지 않고 명시 실패로 멈춘다. 렌더러가 실어 보내는 imageModel(OpenAI 모델)은 쓰지 않는다.
  if (isCodexImageEngine(normalizedProvider)) {
    try {
      const { generateWithCodexImage } = await import('./image/codex/codexImageGenerator.js');
      // [2026-11-05] Shopping: the representative product photo goes to every section session as the reference.
      //   A photo that cannot be loaded stops here (SHOPPING_REFERENCE_LOAD_FAILED) — never a reference-free image.
      // [2026-11-11] The user's own reference photos (max 3, person/product) win: when present they are the only
      //   references (never mixed with the shopping photo). Unreadable photos stop here (USER_REFERENCE_LOAD_FAILED).
      let userReferenceRoots: Promise<string[]> | undefined;
      const codexReferences = await (await import('./image/codex/codexUserReferences.js')).resolveCodexReferenceInputs({
        userReferenceImages: options.userReferenceImages,
        isShoppingConnect: Boolean(options.isShoppingConnect),
        hasItems: items.length > 0,
        shoppingBuffer: shoppingReferenceData?.buffer,
        loadUserReference: async (referencePath) => loadReferenceImageData(referencePath, {
          allowedLocalRoots: await (userReferenceRoots ??= resolveManagedReferenceImageRoots()),
        }),
      });
      const codexImages = await generateWithCodexImage(
        items,
        options.postTitle,
        options.postId,
        options.stopCheck,
        onImageGenerated,
        { allowPartial: options.allowPartialResults === true, ...codexReferences },
      );
      if (codexImages.length === 0) {
        if (options.stopCheck?.()) return [];
        throw new Error('Codex 구독 이미지 0건 반환 — Codex 연결/구독 한도 확인 필요');
      }
      console.log(`[이미지생성] ✅ Codex 구독 이미지로 ${codexImages.length}개 이미지 생성 완료!`);
      return finalizeImages(await applyKoreanTextOverlayIfNeeded(annotateEngineTrace(codexImages, {
        requestedProvider,
        actualProvider: 'codex-image',
        policy: fallbackPolicy,
      }), 'codex-image', options.postTitle, options.thumbnailTextInclude, items));
    } catch (codexError) {
      const rawMsg = (codexError as Error).message || '';
      console.warn(`[ImageGenerator] ⚠️ Codex 구독 이미지 실패:`, rawMsg);
      throw new Error(`[Codex 구독 이미지] 이미지 생성 실패: ${rawMsg}`);
    }
  }

  // [2026-11-17] Gemini 구독 이미지 (gemini-cli-image) — 사용자 명시 선택 시만. Gemini CLI(agy) 구독의 이미지 생성 도구를 쓰므로 API 과금이 없다.
  //   auto/폴백 체인 제외. 실패한 칸은 다른 엔진으로 채우지 않고 명시 실패로 멈춘다. 렌더러가 실어 보내는 imageModel(OpenAI 모델)은 쓰지 않는다.
  // [2026-11-21] 쇼핑: 대표 상품 사진 1장을 모든 소제목 세션에 참고로 붙인다. 불러오지 못하면 여기서 멈춘다
  //   (SHOPPING_REFERENCE_LOAD_FAILED) — 참고 없는 그림도, 다른 엔진도 없다. 사용자 참고 사진(최대 3장)은 Codex 전용이다.
  if (isGeminiCliImageEngine(normalizedProvider)) {
    try {
      const { generateWithGeminiCliImage } = await import('./image/geminiCli/geminiCliImageGenerator.js');
      const geminiCliReferences = await (await import('./image/geminiCli/geminiCliReferenceInput.js')).resolveGeminiCliReferenceInputs({
        isShoppingConnect: Boolean(options.isShoppingConnect),
        hasItems: items.length > 0,
        shoppingBuffer: shoppingReferenceData?.buffer,
      });
      const geminiCliImages = await generateWithGeminiCliImage(
        items,
        options.postTitle,
        options.postId,
        options.stopCheck,
        onImageGenerated,
        { allowPartial: options.allowPartialResults === true, ...geminiCliReferences },
      );
      if (geminiCliImages.length === 0) {
        if (options.stopCheck?.()) return [];
        throw new Error('Gemini 구독 이미지 0건 반환 — Gemini CLI 연결/구독 한도 확인 필요');
      }
      console.log(`[이미지생성] ✅ Gemini 구독 이미지로 ${geminiCliImages.length}개 이미지 생성 완료!`);
      return finalizeImages(await applyKoreanTextOverlayIfNeeded(annotateEngineTrace(geminiCliImages, {
        requestedProvider,
        actualProvider: 'gemini-cli-image',
        policy: fallbackPolicy,
      }), 'gemini-cli-image', options.postTitle, options.thumbnailTextInclude, items));
    } catch (geminiCliError) {
      const rawMsg = (geminiCliError as Error).message || '';
      console.warn(`[ImageGenerator] ⚠️ Gemini 구독 이미지 실패:`, rawMsg);
      throw new Error(`[Gemini 구독 이미지] 이미지 생성 실패: ${rawMsg}`);
    }
  }

  // Muse consumer web uses the existing paired Chrome session; never fall back to an API engine.
  if (normalizedProvider === 'muse-web-image') {
    try {
      const { generateWithMuseWebImage } = await import('./image/museWebImageGenerator.js');
      const museImages = await generateWithMuseWebImage(items, {
        postTitle: options.postTitle,
        postId: options.postId,
        stopCheck: options.stopCheck,
        onImage: onImageGenerated,
      });
      return finalizeImages(await applyKoreanTextOverlayIfNeeded(annotateEngineTrace(museImages, {
        requestedProvider,
        actualProvider: 'muse-web-image',
        policy: fallbackPolicy,
      }), 'muse-web-image', options.postTitle, options.thumbnailTextInclude, items));
    } catch (error) {
      throw asMuseWebFailure(error, 'result');
    }
  }

  // 네이버 선택 시
  if (normalizedProvider === 'naver') {
    return finalizeImages(annotateEngineTrace(await generateWithNaver(items, options.postTitle, options.postId, options.regenerate, options.sourceUrl, options.articleUrl), {
      requestedProvider,
      actualProvider: 'naver',
      policy: fallbackPolicy,
    }));
  }

  // ✅ [v1.4.80] 'local-folder'는 renderer에서 별도 처리되어야 하는 값
  //    이 경로로 도달 시 명확한 에러 throw (nano-banana-pro 폴백으로 오작동하는 것 방지)
  if (normalizedProvider === 'local-folder') {
    throw new Error('[local-folder] 내 폴더 이미지는 renderer의 localFolderImageLoader에서 처리해야 합니다. generateImages로 전달되면 안 됩니다.');
  }

  // ✅ [v2.10.335] 나노바나나 3종 (Gemini 기반) — 엔진 선택이 곧 모델
  if (normalizedProvider === 'nano-banana' || normalizedProvider === 'nano-banana-2' || normalizedProvider === 'nano-banana-pro') {
    // provider → nanoBananaProGenerator MODEL_MAP 키. forceModelKey로 config를 오버라이드해
    //   사용자가 그리드/드롭다운에서 고른 엔진이 정확히 그 모델로 호출되게 한다.
    const forceModelKey = NANO_PROVIDER_TO_MODEL_KEY[normalizedProvider];
    const modelLabel = providerDisplayNames[normalizedProvider] || normalizedProvider;
    console.log(`[이미지생성] 🍌 ${modelLabel}로 ${items.length}개 이미지 생성 시작...`);
    console.log(`[ImageGenerator] Gemini API 키: ${apiKeys?.geminiApiKey ? `*** (길이: ${apiKeys.geminiApiKey.length})` : '미설정'}`);

    try {
      const nanoBananaImages = await generateWithNanoBananaPro(
        items,
        options.postTitle,
        options.postId,
        options.isFullAuto,
        apiKeys?.geminiApiKey,
        options.isShoppingConnect,
        orderedCollectedImages as string[],
        options.stopCheck,
        onImageGenerated,
        (options as any).productData,
        forceModelKey, // v2.7.16: 모델 강제 지정
        shouldForceSequentialImages,
      );
      console.log(`[이미지생성] ✅ ${modelLabel} ${nanoBananaImages.length}개 이미지 생성 완료!`);
      return finalizeImages(annotateEngineTrace(markEngineDrawnThumbnailText(nanoBananaImages, normalizedProvider, items), {
        requestedProvider,
        actualProvider: normalizedProvider,
        policy: fallbackPolicy,
      }));
    } catch (geminiError: any) {
      if (options.isShoppingConnect) {
        throw new Error(
          `[${modelLabel}] 대표 상품 이미지 기반 AI 생성에 실패했습니다. `
          + `수집 원본은 대신 배치하지 않았습니다. 원본 오류: ${geminiError.message}`,
        );
      }
      throw geminiError;
    }
  }

  // ✅ [2026-03-17 FIX] 'saved', 'skip' 등 유효하지 않은 provider는 폴백 (2026-10-10: 나노바나나2로 변경)
  const unsupportedReason = `지원하지 않는 이미지 제공자입니다: ${normalizedProvider}`;
  if (!shouldUseAutomaticFallback(fallbackPolicy)) {
    throw createFallbackPolicyError(requestedProvider, 'nano-banana-2', fallbackPolicy, unsupportedReason);
  }
  console.warn(`[ImageGenerator] ⚠️ 지원하지 않는 제공자 "${normalizedProvider}" → nano-banana-2(Gemini)로 폴백 (결과 보장 모드)`);
  normalizedProvider = 'nano-banana-2';

  // nano-banana-2 폴백 실행 (Gemini API)
  try {
    console.log(`[이미지생성] 🍌 폴백: 나노바나나3(Gemini)로 ${items.length}개 이미지 생성 시작...`);
    const fallbackImages = await generateWithNanoBananaPro(
      items,
      options.postTitle,
      options.postId,
      options.isFullAuto,
      apiKeys?.geminiApiKey,
      options.isShoppingConnect,
      orderedCollectedImages as string[],
      options.stopCheck,
      onImageGenerated,
      (options as any).productData,
      NANO_PROVIDER_TO_MODEL_KEY['nano-banana-2'], // [2026-10-10] 폴백도 나노바나나2 모델로 고정
      shouldForceSequentialImages
    );
    console.log(`[이미지생성] ✅ 폴백 나노바나나3(Gemini)로 ${fallbackImages.length}개 이미지 생성 완료!`);
    return finalizeImages(annotateEngineTrace(fallbackImages, {
      requestedProvider,
      actualProvider: 'nano-banana-2',
      policy: fallbackPolicy,
      fallbackReason: unsupportedReason,
    }));
  } catch (fallbackError) {
    throw new Error(`이미지 생성 실패: 지원하지 않는 이미지 제공자(${options.provider}) 및 Gemini 폴백 실패 - ${(fallbackError as Error).message}`);
  }
  } finally {
    // ✅ [v2.7.27] Adaptive Limiter 슬롯 반환 (acquire/finally 짝)
    release();
  }
}
