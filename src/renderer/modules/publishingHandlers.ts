// ═══════════════════════════════════════════════════════════════════
// ✅ [2026-02-26 모듈화] 발행 핸들러 모듈
// renderer.ts에서 추출된 풀오토/세미오토/다중계정 발행 핸들러 함수들
// ═══════════════════════════════════════════════════════════════════

// ✅ renderer.ts의 전역 변수/함수 참조 (인라인 빌드에서 동일 스코프)
import { readManualCtaText, readManualCtaLink, captureRendererPublicationScope, resolveRendererPublicationScope, resolveRendererPreviousPostPayload } from '../utils/previousPostScope.js';
import { selectPreviousPost } from '../../shared/previousPostPolicy.js';
import { readSemiAutoEditorDraft } from './tailUIUtils.js';
import { describeAccountStop, extractAccountStopCode, requiresAccountStop, stopsAllAccounts } from '../../automation/publishFailureClassifier.js';
import { toCollectedImagePreviews } from './collectedImagePreview.js';
import {
  extractSemiAutoHeadingsFromBody,
  isNonBodyImageHeading,
  resolveSemiAutoPublishStructure,
} from '../utils/semiAutoHeadingExtractor.js';
import {
  createShoppingRepresentativeThumbnail,
  extractShoppingReferenceSource,
  resolveShoppingAiPublishImages,
  resolveShoppingCollectedImagePlacement,
  resolveShoppingImageGenerationPolicy,
  resolveShoppingRepresentativeReference,
  resolveUsableShoppingReferenceSource,
  selectShoppingBodyHeadingsForMode,
} from '../../image/shoppingReferenceGeneration.js';
import { normalizePublishImageSequence } from '../../image/publishImageSequence.js';
import { describeFullAutoImagePolicy } from '../../image/fullAuto/fullAutoImagePolicy.js';
import { describeFullAutoImageReview } from '../../image/fullAuto/fullAutoPublishDecision.js';
import { describeFullAutoImageStage } from '../../image/fullAuto/fullAutoImageSlots.js';
import { recheckFullAutoDecisionBeforePublish, runFullAutoImages } from '../../image/fullAuto/fullAutoImageRunner.js';
import { publishPreflightEnsureReady } from './publishStartPreflight.js';
import { todayHomeSearchWord } from './todayHomeTitle.js';
import { generationStopRunStage } from './generationStopGate.js';
import { fullAutoStopResumeBeginRun, fullAutoStopResumeContext, fullAutoStopResumeFinishRun, fullAutoStopResumeMarkPublished } from './fullAutoStopResume.js';
import { applyShoppingCollectedToContent, prepareShoppingCollectedImages } from '../utils/shoppingCollectToPool.js';

declare let currentStructuredContent: any;
declare let generatedImages: any[];
declare let currentPostId: string;
declare const ImageManager: any;
declare const toastManager: any;
declare const UnifiedDOMCache: any;
declare function appendLog(msg: string, ...args: any[]): void;
declare function normalizeHeadingKeyForVideoCache(title: string): string;
declare function escapeHtml(str: string): string;
declare function collectFormData(): any;
declare function collectUnifiedFormDataForPublish(): any;
declare function executeUnifiedAutomation(formData: any): Promise<any>;
declare function saveGeneratedPosts(posts: any[]): void;
declare function saveGeneratedPost(content: any, isUpdate?: boolean, opts?: any): string;
declare function loadGeneratedPosts(): any[];
declare function refreshGeneratedPostsList(): void;
declare function showFolderSelectionModal(options?: any): Promise<void>;
declare function syncGlobalImagesFromImageManager(): void;
declare function hydrateImageManagerFromImages(images: any, headings?: any): void;
declare function autoGenerateCTA(content?: any): void;
declare function updateRiskIndicators(content?: any): void;
declare function displayGeneratedImages(images: any[]): void;
declare function updatePromptItemsWithImages(images: any[]): void;
declare function executeBatchPublish(formData: any, batchTargets: any[]): Promise<void>;
declare function generateAIContentFromData(data: any): Promise<any>;
// ✅ [v2.10.84] openaiImageGuard.js가 빌드 시 같은 스코프에 inline됨 → declare로 호출
declare function runOpenAIImageGuard(imageSource: string): Promise<boolean>;
declare function executeFullAutoFlow(formData: any): Promise<void>;
declare function executeSemiAutoFlow(formData: any): Promise<void>;
declare function updateUnifiedPreview(content: any): void;
declare function isShoppingConnectModeActive(): boolean;
declare function readUnifiedCtasFromUi(): any[];
declare function getScheduleDateFromInput(inputId: string): string | undefined;
declare function generateAutoCTA(title: string, keywords?: string): any;
declare function resolveAffiliateLink(link1?: string, link2?: string): string | undefined;
declare function resolveSemiAutoAffiliatePublish(input: {
  typedAffiliateLink?: string; sourceUrl?: string; uiContentMode?: string; structuredContent?: unknown;
  savedPost?: { affiliateLink?: string; contentMode?: string } | null;
}): { affiliateLink?: string; contentMode: string; source: 'input' | 'post' | 'none'; blocked: boolean; plainContentMode: string };
declare function generateImagesForAutomation(imageSource: string, headings: any[], title: string, options?: any): Promise<any[]>;
declare function resolveImageProviderFallback(): string;
declare function resolvePipelineConfig(flow: 'full-auto' | 'continuous' | 'multi-account'): { flow: string; resolvedAt: number; image: { headingImageMode: string; thumbnailTextInclude: boolean; textOnlyPublish: boolean; imageSource: string; imageModel: string; imageStyle: string; imageRatio: string; thumbnailImageRatio: string; subheadingImageRatio: string; fallbackPolicy: string }; shopping: { subImageMode: 'ai' | 'collected'; aiImageEngine: string; aiImageModel: string; autoThumbnail: boolean }; disclosure: { enabledSetting: boolean | null; text: string; defaultText: string }; safety: { adbIpChangeEnabled: boolean; adbIpChangeEvery: number } };
declare function readRawPipelineSettings(): { headingImageMode: string | null; thumbnailTextInclude: string | null; textOnlyPublish: string | null; imageStyle: string | null; imageRatio: string | null; thumbnailImageRatio: string | null; subheadingImageRatio: string | null; fullAutoImageSource: string | null; globalImageSource: string | null; imageFallbackPolicy: string | null; scSubImageMode: string | null; scSubImageSource: string | null; scAIImageEngine: string | null; scAutoThumbnailSetting: string | null; ftcDisclosureEnabled: string | null; ftcDisclosureText: string | null; adbIpChangeEnabled: string | null; adbIpChangeEvery: string | null };
declare function parseLocalFolderImages(folderPath: string, headings: any[]): Promise<any[]>;
declare function isFullAutoStopRequested(modal: any): boolean;
declare function getProgressModal(): any;
declare function applyPresetThumbnailIfExists(...args: any[]): any;
declare function fillSemiAutoFields(content: any): void;
declare function getUnifiedUrls(): string[];
declare function generateContentFromUrl(url: string, title?: string, tone?: string, suppressModal?: boolean, contentMode?: string, articleType?: string, useUrlTabTitle?: boolean): Promise<void>;
declare function generateContentFromKeywords(title?: string, keywords?: string, tone?: string, suppressModal?: boolean): Promise<void>;
declare function setKeywordTitleOptionsFromItem(keyword: string, asTitle: boolean, prefix: boolean): void;
declare function saveCollectedShoppingImagesToLocal(images: any[], title: string, options?: any): Promise<{ images: any[]; savedCount: number; folderPath?: string }>;
// [NAVER FULL AUTO] Same inline bundle scope (pipelineConfig / imageGenStudioCore).
declare function resolveFullAutoImagePolicyFromPipeline(config: any, overrides?: any): any;
declare function studioEngineCostKrw(value: string): number | null;

const PUBLISH_HANDLER_FULL_AUTO_CONTENT_RETRY_CACHE_KEY = '__leaderFullAutoContentRetryCache';
const PUBLISH_HANDLER_FULL_AUTO_CONTENT_RETRY_MAX_AGE_MS = 6 * 60 * 60 * 1000;

function isConcreteNaverPostUrlLike(value: any): boolean {
  const url = String(value || '').trim();
  if (!url || !/blog\.naver\.com/i.test(url) || /PostWriteForm\.naver|Redirect=Write/i.test(url)) {
    return false;
  }

  if (/blog\.naver\.com\/[^/?#]+\/\d+/i.test(url)) {
    return true;
  }

  try {
    const parsed = new URL(url);
    return parsed.hostname.toLowerCase().includes('blog.naver.com') && /^\d+$/.test(parsed.searchParams.get('logNo') || '');
  } catch {
    return /[?&]logNo=\d+/i.test(url);
  }
}

function assertFullAutoAutomationResult(result: any, formData: any): any {
  if (!result) {
    throw new Error('발행 결과를 확인하지 못했습니다. 네이버 글쓰기 창에 작성중인 글이 남아 있을 수 있으니 앱이 완료로 처리하지 않고 중단합니다.');
  }

  if (result.success !== true) {
    const message = result.message || result.error || '자동화가 성공 결과를 반환하지 않았습니다.';
    throw new Error(message);
  }

  const publishMode = String(formData?.publishMode || 'publish');
  if (publishMode === 'publish') {
    const publishedUrl = String(result.url || result.postUrl || result.blogUrl || '').trim();
    if (!isConcreteNaverPostUrlLike(publishedUrl)) {
      throw new Error('발행은 끝났다고 응답했지만 실제 게시글 URL을 확인하지 못했습니다. 작성중인 글/임시저장/블로그홈 상태를 완료로 처리하지 않습니다.');
    }
  }

  return result;
}

function normalizePublishReuseString(value: any): string {
  return String(value ?? '').trim();
}

function normalizePublishReuseStringList(value: any): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => normalizePublishReuseString(item))
    .filter(Boolean)
    .sort();
}

function parsePublishHashtags(...sources: any[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  const visit = (value: any): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    String(value ?? '')
      .split(/[,\s#]+/)
      .map((tag) => tag.trim().replace(/^#+/, '').replace(/[^\p{L}\p{N}_-]/gu, ''))
      .filter(Boolean)
      .forEach((tag) => {
        const key = tag.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        result.push(tag);
      });
  };
  sources.forEach(visit);
  return result;
}

function parsePublishHashtagsWithManualPriority(manualSource: any, ...fallbackSources: any[]): string[] {
  const manualHashtags = parsePublishHashtags(manualSource);
  if (manualHashtags.length > 0) {
    return manualHashtags;
  }

  return parsePublishHashtags(...fallbackSources);
}

/** Same rule as readManualTitleOverrideForContent: fromUrlTab = the run is URL-based (urls typed on the URL tab). */
export function readManualTitleOverrideForPublish(contentMode?: string, fromUrlTab = false): string | undefined {
  const readsTitleField = fromUrlTab || String(contentMode || '').trim() === 'affiliate' || isShoppingConnectModeActive();
  const ids = readsTitleField
    ? ['shopping-connect-manual-title', 'unified-manual-title']
    : ['unified-manual-title'];

  for (const id of ids) {
    const value = (document.getElementById(id) as HTMLInputElement | null)?.value?.trim();
    if (value) return value.slice(0, 120);
  }
  return undefined;
}

function applyManualTitleOverrideForPublish(structuredContent: any, manualTitle?: string): void {
  const title = String(manualTitle || '').trim();
  if (!structuredContent || !title) return;
  structuredContent.title = title;
  structuredContent.selectedTitle = title;
  structuredContent.manualTitleLocked = true;
  structuredContent.manualTitleValue = title;
  structuredContent.titleAlternatives = [title];
  structuredContent.titleCandidates = [{ text: title, score: 100, reasoning: '사용자 지정 제목' }];
}

function readSelectedPreviousPostForPublish(contentMode?: string, _categoryName?: string): { title?: string; url?: string; selection?: 'auto' | 'manual'; requestedUrl?: string } {
  if (!['seo', 'homefeed', 'custom', 'business', 'affiliate', 'mate'].includes(String(contentMode || 'seo'))) return {};
  const selected = (window as any).selectedPreviousPost || {};
  const requestedUrl = String(selected.publishedUrl || selected.url || (window as any).previousPostUrl || '').trim();
  const selection = requestedUrl ? 'manual' : 'auto';
  try {
    const chosen = selectPreviousPost(loadGeneratedPosts() || [], resolveRendererPublicationScope(), {
      excludePostId: currentPostId || undefined,
      requestedUrl: requestedUrl || undefined,
    });
    return { selection, requestedUrl: requestedUrl || undefined, ...(chosen ? { title: chosen.title || '이전 글 보기', url: chosen.publishedUrl } : {}) };
  } catch (error) {
    console.warn('[PreviousPost] failed to load generated posts:', error);
    return { selection, requestedUrl: requestedUrl || undefined };
  }
}

function clonePublishRetryContent(content: any): any {
  try {
    return JSON.parse(JSON.stringify(content));
  } catch {
    return content;
  }
}

function hasPublishReusableContent(content: any): boolean {
  return !!content && (
    (Array.isArray(content.headings) && content.headings.length > 0) ||
    !!normalizePublishReuseString(content.bodyPlain || content.content || content.introduction)
  );
}

function buildPublishContentReuseKey(formData: any): string {
  return JSON.stringify({
    urls: normalizePublishReuseStringList(formData?.urls),
    keywords: normalizePublishReuseString(formData?.keywords),
    generator: normalizePublishReuseString(formData?.generator),
    toneStyle: normalizePublishReuseString(formData?.toneStyle),
    contentMode: normalizePublishReuseString(formData?.contentMode || formData?.styleOptions?.contentMode || ''),
    manualTitleOverride: normalizePublishReuseString(formData?.manualTitleOverride),
    keywordAsTitle: formData?.keywordAsTitle === true,
    keywordTitlePrefix: formData?.keywordTitlePrefix === true,
    ctaType: normalizePublishReuseString(formData?.ctaType),
    category: normalizePublishReuseString(formData?.category || formData?.categoryName),
    // [2026-08-05] 제휴 링크를 키에 포함한다.
    //   빠져 있어서 쇼핑 링크만 A→B로 바꾸면 나머지 필드가 전부 같아 캐시가
    //   적중했고, **옛 상품의 본문·수집 이미지가 그대로 재사용**됐다.
    //   캐시는 발행 성공 시에만 해제되고 TTL이 6시간이라, 실패 후 새 링크로
    //   재시도하는 상황에서 반드시 살아 있다.
    //   fullAutoFlow.buildFullAutoContentReuseKey와 구성이 동일해야 한다 —
    //   두 캐시를 OR로 읽으므로 한쪽만 바꾸면 다른 쪽이 옛 결과를 돌려준다.
    affiliateLink: normalizePublishReuseString(formData?.affiliateLink),
    // [2026-09-22 retry-cache key scope audit] 계정/날짜 없이 키를 구성하면
    //   다른 계정으로 전환하거나 날짜가 바뀐 뒤에도 어제(혹은 남의 계정) 콘텐츠가
    //   그대로 재사용된다 — fullAutoFlow.buildFullAutoContentReuseKey와
    //   반드시 동일한 필드 구성을 유지할 것 (두 캐시를 OR로 읽음).
    accountId: normalizePublishReuseString((window as any).currentNaverId || ''),
    // [2026-09-22 P1] LOCAL date (same expression as fullAutoFlow) — UTC put 00:00~09:00 KST in yesterday's bucket.
    dateBucket: `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(new Date().getDate()).padStart(2, '0')}`,
  });
}

function getPublishContentRetryCache(formData: any): any | null {
  try {
    const cache = (window as any)[PUBLISH_HANDLER_FULL_AUTO_CONTENT_RETRY_CACHE_KEY];
    if (!cache || !cache.imageRetryPending) return null;
    if (Date.now() - Number(cache.createdAt || 0) > PUBLISH_HANDLER_FULL_AUTO_CONTENT_RETRY_MAX_AGE_MS) {
      delete (window as any)[PUBLISH_HANDLER_FULL_AUTO_CONTENT_RETRY_CACHE_KEY];
      return null;
    }
    if (cache.key !== buildPublishContentReuseKey(formData)) return null;
    if (!hasPublishReusableContent(cache.structuredContent)) return null;
    return clonePublishRetryContent(cache.structuredContent);
  } catch {
    return null;
  }
}

function savePublishContentRetryCache(formData: any, structuredContent: any): void {
  if (!hasPublishReusableContent(structuredContent)) return;
  try {
    (window as any)[PUBLISH_HANDLER_FULL_AUTO_CONTENT_RETRY_CACHE_KEY] = {
      key: buildPublishContentReuseKey(formData),
      structuredContent: clonePublishRetryContent(structuredContent),
      createdAt: Date.now(),
      imageRetryPending: true,
    };
  } catch (error) {
    console.warn('[FullAutoPublish] content retry cache save failed:', error);
  }
}

function clearPublishContentRetryCache(): void {
  try {
    delete (window as any)[PUBLISH_HANDLER_FULL_AUTO_CONTENT_RETRY_CACHE_KEY];
  } catch {
    // ignore
  }
}

async function generateImagesForAutomationSafely(
  imageSource: string,
  headings: any[],
  title: string,
  options?: any,
): Promise<any[]> {
  try {
    // [Phase 7.1-a] Defaults come from the single resolver — callers may
    // override via options until full config threading lands (7.1-d).
    const resolvedOptions = {
      headingImageMode: resolvePipelineConfig('full-auto').image.headingImageMode,
      fallbackProvider: resolveImageProviderFallback(),
      ...(options || {}),
    };
    const images = await generateImagesForAutomation(imageSource, headings, title, resolvedOptions);
    return Array.isArray(images) ? images : [];
  } catch (error) {
    const message = (error as Error)?.message || '알 수 없는 이미지 생성 오류';
    console.warn('[FullAutoPublish] image generation failed:', message);
    appendLog(`⚠️ 이미지 생성 실패: ${message} — 발행을 중단하고 다음 실행 때 이미지 단계부터 다시 시도합니다.`);
    try {
      options?.onProgress?.(`⚠️ 이미지 생성 실패 — 발행 중단: ${message}`);
    } catch {
      // ignore progress callback errors
    }
    throw error;
  }
}

/**
 * [2026-11-25] Shopping AI image mode keeps collected photos out of the image tab, so the
 * representative product photo lived only inside the running publish data. A freeze/cancel
 * before the end lost it, and a later semi-auto re-publish used an AI image as the cover.
 * Register just that one photo (flagged isThumbnail) in the tab and persist it right away.
 */
function registerShoppingRepresentativeInImageTab(representative: any, structuredContent: any, title: string): void {
  try {
    if (!representative || typeof representative !== 'object') return;
    const heading = String(representative.heading || title || '').trim() || '🖼️ 썸네일';
    const thumbnailEntry = { ...representative, heading, isThumbnail: true };
    const existing = Array.isArray((window as any).imageManagementGeneratedImages)
      ? (window as any).imageManagementGeneratedImages
      : [];
    (window as any).imageManagementGeneratedImages = [
      thumbnailEntry,
      ...existing.filter((img: any) => img?.isThumbnail !== true),
    ];
    if (typeof ImageManager !== 'undefined') {
      ImageManager.addImage(heading, thumbnailEntry);
      try { syncGlobalImagesFromImageManager(); } catch { /* ignore */ }
    }
    try {
      displayGeneratedImages((window as any).imageManagementGeneratedImages);
    } catch (displayErr) {
      console.warn('[FullAutoPublish] 대표 사진 표시 실패 (무시):', (displayErr as Error).message);
    }
    if (structuredContent) saveGeneratedPost(structuredContent, true);
    appendLog('🖼️ 대표 사진(수집 상품 사진 1장)을 이미지 관리 탭에 등록했습니다.');
  } catch (error) {
    console.warn('[FullAutoPublish] 대표 사진 이미지 탭 등록 실패:', (error as Error)?.message || error);
  }
}

export async function handleFullAutoPublish(): Promise<void> {
  // ✅ 완전 자동 모드 설정
  (window as any).currentAutomationMode = 'full-auto';

  // ✅ 현재 계정 모드 확인 (1개 계정 / 다중계정)
  const accountMode = (window as any).getAccountMode?.() || 'single';

  if (accountMode === 'multi') {
    // 다중계정 모드: 순차 발행
    await handleMultiAccountPublish();
    return;
  }

  // 1개 계정 모드: 기존 로직
  // [Phase 7.1-a] Resolve pipeline settings ONCE at flow entry — all image
  // cluster reads below use this snapshot instead of scattered localStorage.
  const pipelineCfg = resolvePipelineConfig('full-auto');
  const urls = getUnifiedUrls();
  const title = (document.getElementById('unified-title') as HTMLInputElement)?.value?.trim();
  const typedKeywords = (document.getElementById('unified-keywords') as HTMLInputElement)?.value?.trim();
  // [2026-12-29] A title from 「오늘의 홈판」 stands in the keyword box: search, hashtags and records go by the word behind it.
  const titledWord = todayHomeSearchWord(typedKeywords || '');
  const keywords = titledWord || typedKeywords;

  // 입력 검증
  if (urls.length === 0 && !title && !keywords) {
    alert('풀오토 발행을 위해서는 URL, 제목, 키워드 중 최소 하나 이상을 입력해주세요.');
    return;
  }

  // ✅ [v2.11.141] 생성된 글 보호 잠금 (사용자 요청): 이미 글이 생성돼 있으면 풀오토
  // 발행은 그 글을 버리고 새 글을 처음부터 다시 생성한다 — 글 생성 + 이미지 세팅까지
  // 해둔 작업이 통째로 무의미해지는 사고 방지. 차단형 확인 + 명시 동의로만 진행.
  {
    const existingSc = (window as any).currentStructuredContent;
    const hasGeneratedContent = !!existingSc && (
      String(existingSc.bodyPlain || existingSc.content || '').trim().length >= 100
      || (Array.isArray(existingSc.headings) && existingSc.headings.length > 0)
    );
    if (hasGeneratedContent) {
      const existingTitle = String(existingSc.selectedTitle || existingSc.title || '(제목 없음)').trim();
      const proceed = confirm(
        `⚠️ 이미 생성된 글이 있습니다!\n\n` +
        `📝 "${existingTitle.substring(0, 40)}"\n\n` +
        `풀오토 발행은 이 글과 세팅한 이미지를 사용하지 않고\n` +
        `새 글을 처음부터 다시 생성합니다.\n\n` +
        `✅ 준비한 글을 발행하려면 → [취소] 후 "반자동 발행"을 사용하세요.\n` +
        `🔄 준비한 글을 버리고 새로 생성하려면 → [확인]`,
      );
      if (!proceed) {
        appendLog('⛔ 풀오토 발행 잠금 — 생성된 글이 있어 중단 (반자동 발행 사용 권장)');
        toastManager.info('생성된 글이 보호되었습니다. "반자동 발행"으로 준비한 글을 발행하세요.');
        return;
      }
      appendLog('⚠️ 사용자 확인 — 생성된 글을 버리고 풀오토 새 글 생성으로 진행합니다.');
      // [2026-08-05] 동의했으면 재사용 캐시도 함께 버린다.
      //   이전에는 캐시를 비우지 않아 아래에서 곧바로 옛 결과가 적중했고,
      //   "버리고 새로 생성"이라는 사용자의 명시 동의가 조용히 무시됐다.
      (window as any).clearFullAutoContentRetryCache?.();
      clearPublishContentRetryCache();
    }
  }

  // ✅ [v2.8.3] 이미지 엔진 사전 차단 가드 — 폴백 금지, 사용자 명시 동의 필요
  //   - dall-e-3: 2026-05-12 이후 차단, 이전 1회성 D-Day 안내
  //   - openai-image (덕트테이프): Org Verification 첫 사용 시 가이드 모달
  //   - imagefx: 로그인만 확인하지 않고 실제 1장 생성 프리플라이트로 403 접근 거부 차단
  // v2.10.84: dynamic import 제거 — 인라인 빌드에서 .js 파일 404 silent fail 방지.
  // 가드 실패 시 발행을 *중단*해야 silent 우회로 인한 과금 차단됨.
  try {
    const guardImageSource = UnifiedDOMCache.getImageSource();
    const skipImagesForGuard = pipelineCfg.image.textOnlyPublish
      || pipelineCfg.image.headingImageMode === 'none'
      || ((document.getElementById('unified-skip-images') as HTMLInputElement | null)?.checked === true);
    if (!skipImagesForGuard) {
      const passed = await runOpenAIImageGuard(guardImageSource);
      if (!passed) {
        appendLog('⛔ 이미지 엔진 사전 가드 차단 — 발행 중단');
        return;
      }
    }
  } catch (guardErr: any) {
    console.warn('[FullAuto] 이미지 엔진 가드 실행 실패 (계속 진행):', guardErr?.message);
  }

  // ✅ 진행상황 모달 표시
  const modal = getProgressModal();
  modal.show('🚀 풀오토 발행 진행 중', 'AI가 콘텐츠를 생성하고 있습니다...');
  modal.setStep(1, 'active', 'AI 콘텐츠 생성 중...');
  modal.setProgress(5, '콘텐츠 생성 준비 중...');
  modal.addLog('🚀 풀오토 발행 시작');

  appendLog('🚀 풀오토 발행 시작: 콘텐츠 생성 → 이미지 생성 → 자동 발행');

  // [2026-11-24] Saved-stop run of this publish (record id + finished image slots); this function owns it.
  let ownsFullAutoStopRun = false;
  try {
    if (isFullAutoStopRequested(modal)) {
      appendLog('⏹️ 사용자가 풀오토 발행을 중지했습니다.');
      return;
    }

    // 콘텐츠 생성
    modal.setProgress(10, '콘텐츠 생성 중...');
    const toneStyle = UnifiedDOMCache.getToneStyle();
    const faKeywordAsTitle = !titledWord && ((document.getElementById('fullauto-keyword-as-title') as HTMLInputElement)?.checked || false);
    const faKeywordTitlePrefix = (document.getElementById('fullauto-keyword-title-prefix') as HTMLInputElement)?.checked || false;
    const earlyAffiliateLink = resolveAffiliateLink(
      (document.getElementById('shopping-connect-affiliate-link') as HTMLInputElement)?.value?.trim() || (document.getElementById('batch-link-input') as HTMLInputElement)?.value?.trim() || undefined,
      (document.querySelector('.unified-url-input') as HTMLInputElement)?.value?.trim()
    );
    const selectedContentModeForPublish = String((document.getElementById('unified-content-mode') as HTMLInputElement)?.value || 'seo').trim() || 'seo';
    const resolvedContentModeForPublish = (earlyAffiliateLink || isShoppingConnectModeActive()) ? 'affiliate' : selectedContentModeForPublish;
    const manualTitleOverride = readManualTitleOverrideForPublish(resolvedContentModeForPublish, urls.length > 0);
    const contentReuseSeed = {
      urls,
      title,
      keywords,
      generator: UnifiedDOMCache.getGenerator(),
      toneStyle,
      contentMode: resolvedContentModeForPublish,
      manualTitleOverride,
      categoryName: UnifiedDOMCache.getRealCategoryName?.(),
      keywordAsTitle: faKeywordAsTitle,
      keywordTitlePrefix: faKeywordTitlePrefix,
      // [2026-08-05] 캐시 조회 시드에도 링크를 넣는다 — 키 빌더만 고치고
      //   시드에서 빠지면 항상 빈 링크로 조회돼 여전히 옛 결과가 적중한다.
      affiliateLink: earlyAffiliateLink,
    };
    ownsFullAutoStopRun = fullAutoStopResumeBeginRun({ ...contentReuseSeed, imageSource: UnifiedDOMCache.getImageSource() });
    const fullAutoStopLabel = String(keywords || title || urls[0] || '').slice(0, 40);

    let structuredContent: any =
      (window as any).getFullAutoContentRetryCache?.(contentReuseSeed) ||
      getPublishContentRetryCache(contentReuseSeed) ||
      null;
    if (structuredContent) {
      currentStructuredContent = structuredContent;
      (window as any).currentStructuredContent = structuredContent;
      appendLog('♻️ 이전 글 생성 결과를 재사용하고 이미지 생성만 다시 진행합니다.');
      modal.addLog('♻️ 글 생성 결과 재사용 — 이미지 생성만 다시 진행');
    } else {
      // ✅ [v2.11.49] 지연 경고 배너 제거 — 진행률 바가 이미 작동 상태를 보여주므로
      //   주황색 ⚠️ 배너는 에러처럼 보여 사용자 혼란. 조용한 로그만 남기고 임계값도 5분으로 상향(이미지 생성은 흔히 2분 초과).
      const contentTimeout = setTimeout(() => {
        appendLog('⏳ 생성이 조금 오래 걸리고 있어요 — 계속 진행 중입니다.');
      }, 300_000);

      try {
        // [2026-11-24] A writing stop (limit / login / model) opens the stop window: same engine, another engine, or stop here.
        const textEngineNow = (document.querySelector('input[name="primaryGeminiTextModel"]:checked') as HTMLInputElement | null)?.value || UnifiedDOMCache.getGenerator();
        await generationStopRunStage('text', textEngineNow, fullAutoStopResumeContext(fullAutoStopLabel), async () => {
          if (urls.length > 0) {
            appendLog(`🔄 ${urls.length}개 URL 기반 콘텐츠 생성 (첫 번째 URL 사용)`);
            modal.addLog(`📎 URL: ${urls[0].substring(0, 50)}...`);
            await generateContentFromUrl(urls[0], undefined, toneStyle, true, undefined, undefined, true);
          } else {
            appendLog('✏️ 키워드/제목 기반 콘텐츠 생성');
            modal.addLog(`📝 키워드: ${keywords || title}`);
            // ✅ [2026-02-13] 풀오토: 키워드 제목 옵션 적용
            setKeywordTitleOptionsFromItem(titledWord ? typedKeywords : (keywords || title), faKeywordAsTitle || !!titledWord, faKeywordTitlePrefix);
            await generateContentFromKeywords(title, keywords, toneStyle, true); // suppressModal: true
          }
        });
      } catch (contentError) {
        clearTimeout(contentTimeout);
        if ((contentError as any)?.name === 'GstopHaltedError') throw contentError;
        const errMsg = (contentError as Error).message || '알 수 없는 오류';
        appendLog(`❌ 콘텐츠 생성 실패: ${errMsg}`);
        modal.showError('❌ 콘텐츠 생성 실패', `AI 콘텐츠 생성 중 오류가 발생했습니다.\n\n원인: ${errMsg}`);
        return; // ✅ throw 대신 return으로 에러 모달 유지
      }
      clearTimeout(contentTimeout);
      structuredContent = (window as any).currentStructuredContent;
      if (typeof (window as any).saveFullAutoContentRetryCache === 'function') {
        (window as any).saveFullAutoContentRetryCache(contentReuseSeed, structuredContent);
      } else {
        savePublishContentRetryCache(contentReuseSeed, structuredContent);
      }
    }

    // 취소 확인
    if (isFullAutoStopRequested(modal)) {
      appendLog('❌ 사용자가 발행을 취소했습니다.');
      return;
    }

    // 생성된 콘텐츠 가져오기
    structuredContent = structuredContent || (window as any).currentStructuredContent;
    if (!structuredContent) {
      throw new Error('콘텐츠 생성에 실패했습니다.');
    }
    applyManualTitleOverrideForPublish(structuredContent, manualTitleOverride);

    // 풀오토 발행에서도 콘텐츠 미리보기 표시 (대기 시간 제거 - 속도 향상)
    updateUnifiedPreview(structuredContent);

    // ✅ 소제목 개수 확인 로깅
    const headingCount = structuredContent.headings?.length || 0;
    appendLog(`✅ 콘텐츠 생성 완료! ${headingCount}개 소제목으로 이미지 생성 진행...`);

    // ✅ [신규] 글 목록에 자동 저장 (어떤 모드로 발행해도 저장되도록)
    try {
      const savedPostId = saveGeneratedPost(structuredContent, false, { category: UnifiedDOMCache.getRealCategory() });
      if (savedPostId) {
        modal.addLog(`💾 글이 자동 저장되었습니다 (ID: ${savedPostId})`);
        appendLog(`💾 글이 자동 저장되었습니다`);
      }
    } catch (saveErr) {
      console.error('글 저장 실패:', saveErr);
    }

    // ✅ 진행상황 모달 업데이트 - 콘텐츠 생성 완료
    modal.setStep(1, 'completed', '완료');
    modal.setProgress(30, '이미지 생성 준비 중...');
    modal.addLog(`✅ 콘텐츠 생성 완료 (${headingCount}개 소제목)`);
    // [NAVER FULL AUTO] Quality checks and repairs ran inside generation; from here the title / H2 / body are
    //   final and the images are made from exactly this article.
    modal.addLog(`🧾 최종 글 확정: 제목 + 소제목 ${headingCount}개 + 본문 — 이 글 기준으로 이미지를 만듭니다`);

    // ✅ [2026-02-08] 쇼핑커넥트 모드: 항상 100점 SEO 제목 생성
    // 핵심: 제품명 + 네이버 자동완성 키워드 최소 3개 조합 = 상위노출 보장
    if (!manualTitleOverride && isShoppingConnectModeActive() && structuredContent) {
      // ✅ [2026-03-10 FIX] URL이 제목에 혼입되는 버그 방지
      // structuredContent.title은 원본 소스 제목(크롤링/RSS)으로, URL이 들어있을 수 있음
      const isUrl = (str: string) => /^https?:\/\//i.test(str.trim());
      const rawTitle = String(structuredContent.title || '').trim();
      const rawSelectedTitle = String(structuredContent.selectedTitle || '').trim();
      const hasEvidenceBoundTitle = rawSelectedTitle.length >= 3 && !isUrl(rawSelectedTitle);
      const productName = (!rawTitle || isUrl(rawTitle))
        ? (isUrl(rawSelectedTitle) ? '' : rawSelectedTitle)
        : rawTitle;
      if (!hasEvidenceBoundTitle && productName && productName.length >= 3) {
        try {
          modal.addLog(`📝 SEO 100점 제목 생성 중... (자동완성 키워드 3개 이상 조합)`);
          appendLog(`📝 SEO 제목 생성: 제품명="${productName}"`);
          const seoResult = await (window as any).api.generateSeoTitle(productName);
          if (seoResult?.success && seoResult.title && seoResult.title !== productName) {
            const originalTitle = structuredContent.selectedTitle || '';
            structuredContent.selectedTitle = seoResult.title;
            // ✅ [핵심] UI 필드도 동시 업데이트 — 발행 시 UI 필드를 최우선으로 읽으므로 여기서도 갱신 필수!
            try {
              const titleInput1 = document.getElementById('unified-generated-title') as HTMLInputElement;
              if (titleInput1) titleInput1.value = seoResult.title;
              const titleInput2 = document.getElementById('unified-title') as HTMLInputElement;
              if (titleInput2) titleInput2.value = seoResult.title;
            } catch { }
            modal.addLog(`✅ SEO 제목 완료: "${seoResult.title.substring(0, 35)}"`);
            appendLog(`✅ SEO 제목: "${originalTitle}" → "${seoResult.title}"`);
          } else {
            modal.addLog(`⚠️ SEO 제목 생성 실패, 원본 제목 사용`);
          }
        } catch (seoErr) {
          console.warn('[FullAuto] SEO 제목 생성 실패, 원본 사용:', seoErr);
          modal.addLog(`⚠️ SEO 제목 생성 실패, 원본 제목 사용`);
        }
      }
    }

    // ✅ [2026-01-28 FIX] 이미지 모달의 'textOnlyPublish' 설정 우선 적용
    const skipImagesFromStorage = pipelineCfg.image.textOnlyPublish;
    const skipImagesFromHeadingMode = pipelineCfg.image.headingImageMode === 'none';
    const skipImagesFromDom = (document.getElementById('unified-skip-images') as HTMLInputElement)?.checked || false;
    const skipImages = skipImagesFromStorage || skipImagesFromHeadingMode || skipImagesFromDom;

    // ✅ [2026-02-02 FIX] 콘텐츠 생성 완료 직후 이미지 미리보기 영역에 플레이스홀더 표시
    if (!skipImages && headingCount > 0 && structuredContent.headings) {
      const placeholderImages = structuredContent.headings.map((h: any, idx: number) => ({
        heading: String(h.title || h.text || `이미지 ${idx + 1}`).trim().substring(0, 15),
        url: '', // 플레이스홀더 (빈 URL)
        isPlaceholder: true
      }));
      modal?.showImages(placeholderImages, `🎨 이미지 준비 중... (${headingCount}개)`);
    }

    // 취소 확인
    if (modal.cancelled) {
      appendLog('❌ 사용자가 발행을 취소했습니다.');
      return;
    }

    // 발행 데이터 구성
    const imageSource = UnifiedDOMCache.getImageSource();
    // 🔍 [DIAGNOSTIC] imageSource 결정 직후 값 확인 — 이 로그를 보면 어디서 nano-banana-pro가 주입되는지 알 수 있음
    console.log(`[FullAutoPublish] 🔍🔍🔍 getImageSource() 결과 = "${imageSource}"`);
    console.log(`[FullAutoPublish] 🔍🔍🔍 localStorage.fullAutoImageSource = "${readRawPipelineSettings().fullAutoImageSource}"`);
    console.log(`[FullAutoPublish] 🔍🔍🔍 localStorage.globalImageSource = "${readRawPipelineSettings().globalImageSource}"`);
    // 선택된 이미지 소스 버튼 확인
    const selectedBtnDiag = document.querySelector('.unified-img-source-btn.selected') as HTMLElement;
    console.log(`[FullAutoPublish] 🔍🔍🔍 선택된 버튼 data-source = "${selectedBtnDiag?.dataset?.source || '(없음)'}"`);

    console.log(`[FullAutoPublish] 이미지 건너뛰기 설정 - Storage: ${skipImagesFromStorage}, HeadingModeNone: ${skipImagesFromHeadingMode}, DOM: ${skipImagesFromDom}, 최종: ${skipImages}`);
    // ✅ [2026-01-28] 사용자에게도 알림 - 이미지 건너뛰기 상태 명시
    if (skipImages) {
      appendLog(`⚠️ 이미지 없이 발행합니다 (이미지 없음 설정 활성화됨)`);
      modal.addLog(`⚠️ 이미지 생성 건너뛰기 (${skipImagesFromHeadingMode ? 'headingImageMode=none' : 'textOnlyPublish=true'})`);
    }

    let fullAutoImageRunId = 0;
    // [NAVER FULL AUTO] Result of the homefeed image run (slots + publish decision), when it ran.
    let fullAutoImageRun: any = null;
    if (!skipImages) {
      fullAutoImageRunId = (window as any).beginFullAutoImageRegenerationBatch?.(structuredContent, imageSource) || 0;
      appendLog('♻️ 이전 이미지 배치를 비우고 선택한 이미지 엔진으로 새로 생성합니다. 글 생성 결과는 재사용합니다.');
      modal.addLog('♻️ 이전 이미지 배치 제거 완료 — 새 이미지로 다시 배치합니다.');
      modal.showImages?.([], '♻️ 이미지 새로 생성 준비 중...');
    } else {
      (window as any).clearFullAutoGeneratedImageBatch?.(structuredContent, 'skip-images');
    }

    const ctasUi = readUnifiedCtasFromUi();
    const skipCtaCheckbox = document.getElementById('unified-skip-cta') as HTMLInputElement;
    const skipCta = skipCtaCheckbox?.checked || false; // ✅ CTA 없이 발행 체크박스
    // ✅ UI에서 발행 방식 읽기 (즉시/임시/예약) - 기존 하드코딩 버그 수정
    const publishModeInput = document.getElementById('unified-publish-mode') as HTMLInputElement;
    const publishMode = publishModeInput?.value || 'publish'; // ✅ [2026-03-10 FIX] 기본값을 즉시발행으로 변경
    console.log('[PublishingHandlers] 🔍 발행 모드 읽기 (handleFullAutoPublish):', publishMode);
    console.log(`[FullAutoPublish] 발행 방식: ${publishMode === 'draft' ? '임시저장' : publishMode === 'schedule' ? '예약발행' : '즉시발행'}`);

    // ✅ [2026-02-07 FIX] getScheduleDateFromInput 사용하여 datetime-local 값을 YYYY-MM-DD HH:mm 형식으로 변환
    // 기존: .value 직접 읽기 → 2026-02-07T22:50 형식(T 포함) → 검증 실패
    const scheduleDate = publishMode === 'schedule' ? getScheduleDateFromInput('unified-schedule-date') : undefined;
    const scheduleType = publishMode === 'schedule' ? ((document.getElementById('unified-schedule-type') as HTMLSelectElement)?.value as 'app-schedule' | 'naver-server' || 'naver-server') : undefined;

    // ✅ CTA 자동 생성 (skipCta가 false인 경우만)
    let finalCtaText = '';
    let finalCtaLink = '';
    let hasManualCta = false;

    if (!skipCta) {
      const generatedTitle = structuredContent.selectedTitle || title || '';
      const autoCTA = generateAutoCTA(generatedTitle, keywords);

      // 수동 입력된 CTA가 있으면 우선 사용
      const manualCtaText = ctasUi[0]?.text || readManualCtaText(document.getElementById('unified-cta-text') as HTMLInputElement | null, document.getElementById('unified-cta-link') as HTMLInputElement | null);
      const manualCtaLink = ctasUi[0]?.link || readManualCtaLink(document.getElementById('unified-cta-link') as HTMLInputElement | null);

      hasManualCta = Boolean(manualCtaLink);
      finalCtaText = manualCtaText || (autoCTA.ctaLink ? autoCTA.ctaText : '');
      finalCtaLink = manualCtaLink || autoCTA.ctaLink;

      if (finalCtaLink) {
        appendLog(`✅ CTA 자동 포함: "${finalCtaText}" → ${finalCtaLink.substring(0, 50)}...`);
      } else {
        appendLog(`⚠️ 연결할 이전 글이 없습니다. CTA 링크 없이 발행됩니다.`);
      }
    } else {
      appendLog(`🚫 CTA 없이 발행 옵션이 선택되었습니다.`);
    }

    // ✅ CTA 위치 고정
    const ctaPosition = (document.getElementById('unified-cta-position') as HTMLSelectElement | null)?.value || 'bottom';
    // [v2.11.206] 사진 모드에서 미리 확정해 둔 장소 (안 골랐으면 null)
    const pickedPlacesForPublish: Array<{ name: string; address?: string; position?: string }> =
    (window as any).readPickedPlaces?.() || [];
  const pickedPlaceForPublish = pickedPlacesForPublish[0] || null;
  /*
   * [2026-09-09] 장소가 몇 곳 실려 나가는지 로그 파일에 남긴다.
   *
   * 사장님 실측 "2번째 3번째 장소가 본문에 삽입이 안 됩니다" 를 볼 때, 발행 로그에는
   * 계획 결과("1곳 배치 계획")만 있고 picker 가 몇 곳을 넘겼는지는 흔적이 없었다.
   * picker 에서 사라진 것인지 애초에 한 곳만 담긴 것인지 구분할 방법이 없어 추측만 남는다.
   */
  appendLog(`🗺️ [장소 확인] 선택된 장소 ${pickedPlacesForPublish.length}곳${pickedPlacesForPublish.length > 0 ? `: ${pickedPlacesForPublish.map((p) => p.name).join(', ')}` : ''}`);
    const selectedPreviousPost = readSelectedPreviousPostForPublish(
      resolvedContentModeForPublish,
      UnifiedDOMCache.getRealCategoryName?.() || UnifiedDOMCache.getRealCategory?.()
    );
    const linkPreviousPostChecked = (document.getElementById('unified-link-previous-post') as HTMLInputElement | null)?.checked === true;
    const visibleHashtagsInput = (document.getElementById('unified-generated-hashtags') as HTMLInputElement | null)?.value;
    const publishHashtags = parsePublishHashtagsWithManualPriority(
      visibleHashtagsInput,
      structuredContent?.hashtags,
      keywords,
      title,
    );
    if (publishHashtags.length > 0) {
      structuredContent.hashtags = publishHashtags;
    }

    // ✅ [2026-03-10 CLEANUP] full-auto-thumbnail-text 유령 참조 제거 → localStorage 단일 소스
    const includeThumbnailText = pipelineCfg.image.thumbnailTextInclude; // [2026-11-03] one key (thumbnailTextInclude), no checkbox OR
    console.log(`[FullAutoPublish] 썸네일 텍스트 포함: ${includeThumbnailText}`);

    const selectedShoppingSubImageMode = pipelineCfg.shopping.subImageMode;
    const selectedUseAiImage = resolvedContentModeForPublish === 'affiliate'
      ? selectedShoppingSubImageMode === 'ai'
      : ((document.getElementById('unified-use-ai-image') as HTMLInputElement)?.checked ?? true);
    const formData = {
      ...captureRendererPublicationScope({}),
      mode: 'full-auto',
      generator: UnifiedDOMCache.getGenerator(), // ✅ [2026-02-22 FIX] perplexity 지원
      targetAge: 'all',
      toneStyle: (document.getElementById('unified-tone-style') as HTMLInputElement)?.value || 'friendly',
      imageSource,
      skipImages,
      publishMode,
      scheduleDate,
      scheduleType,
      structuredContent,
      urls: urls, // URL 배열 추가
      title: manualTitleOverride || title,
      manualTitleOverride,
      keywords: keywords,
      keywordAsTitle: faKeywordAsTitle,
      keywordTitlePrefix: faKeywordTitlePrefix,
      // ✅ CTA 설정
      ctaText: finalCtaText,
      ctaLink: finalCtaLink,
      ctas: skipCta ? [] : (ctasUi.length > 0 ? ctasUi : (finalCtaText ? [{ text: finalCtaText, link: finalCtaLink || undefined }] : [])),
      ctaPosition: ctaPosition, // ✅ CTA 위치 추가
      // ✅ [v2.11.206] 앱에서 미리 확정한 장소 — 안 골랐으면 전부 빈 값이라 삽입 자체가 없다.
      placeName: pickedPlaceForPublish?.name || '',
      placeAddress: pickedPlaceForPublish?.address || '',
      placePosition: pickedPlaceForPublish?.position || 'auto',
      places: pickedPlacesForPublish,
      ctaType: linkPreviousPostChecked ? 'previous-post' : (hasManualCta ? 'custom' : (selectedPreviousPost.url || selectedPreviousPost.requestedUrl ? 'previous-post' : undefined)),
      ctaUrl: selectedPreviousPost.url || finalCtaLink || undefined,
      previousPostSelection: selectedPreviousPost.selection,
    previousPostRequestedUrl: selectedPreviousPost.requestedUrl,
    previousPostTitle: selectedPreviousPost.title || undefined,
      previousPostUrl: selectedPreviousPost.url || undefined,
      hashtags: publishHashtags,
      generatedHashtags: publishHashtags.join(' '),
      skipCta: skipCta, // ✅ 체크박스 값 반영
      categoryName: UnifiedDOMCache.getRealCategoryName(), // ✅ [2026-02-11 FIX] 카테고리 이름(text) 전달
      useAiImage: selectedUseAiImage,
      includeThumbnailText, // ✅ 옵션 추가
      createProductThumbnail: (document.getElementById('unified-create-product-thumbnail') as HTMLInputElement)?.checked ?? false,
      // ✅ [2026-02-19] 제휴링크 자동 감지 (URL 필드에서 자동 감지)
      affiliateLink: earlyAffiliateLink,
      customBannerPath: (window as any).customBannerPath || undefined, // ✅ [2026-01-18] 커스텀 배너 경로 전달
      // ✅ [2026-02-19] 쇼핑커넥트 모드 자동 감지: affiliateLink가 있거나 URL이 제휴 URL이면 affiliate 모드
      contentMode: resolvedContentModeForPublish,
      // ✅ [2026-03-23 FIX] 이미지 설정 명시적 전달 (localStorage 폴백 의존 제거)
      // [Phase 7.1-a] 진입점 1회 해석 스냅샷 사용
      imageModel: pipelineCfg.image.imageModel,
      imageStyle: pipelineCfg.image.imageStyle,
      headingImageMode: pipelineCfg.image.headingImageMode,
      imageRatio: pipelineCfg.image.imageRatio,
      thumbnailImageRatio: pipelineCfg.image.thumbnailImageRatio,
      subheadingImageRatio: pipelineCfg.image.subheadingImageRatio,
      scSubImageMode: selectedShoppingSubImageMode,
      scAIImageEngine: pipelineCfg.shopping.aiImageEngine,
      scAIImageModel: pipelineCfg.shopping.aiImageModel,
    };

    const isShoppingAiImageMode = formData.contentMode === 'affiliate'
      && formData.scSubImageMode === 'ai';
    if (isShoppingAiImageMode && structuredContent) {
      const referencePool = resolveShoppingRepresentativeReference([
        ...(structuredContent.collectedImages || []),
        ...(structuredContent.images || []),
      ]).images;
      structuredContent.collectedImages = referencePool;
      structuredContent.images = [];
      (window as any).generatedImages = [];
      (window as any).imageManagementGeneratedImages = [];
      appendLog('🛒 쇼핑 AI 모드: 대표이미지 참조 풀과 최종 발행 이미지 배열을 분리했습니다.');
    }

    // ✅ [2026-02-16 DEBUG] categoryName 전달 상태 진단 (터미널에 출력)
    console.log(`[FullAutoPublish] 📂 categoryName 체크: "${formData.categoryName || '(없음)'}"`);
    if (formData.categoryName) {
      appendLog(`📂 발행 카테고리: "${formData.categoryName}"`);
    } else {
      console.warn('[FullAutoPublish] ⚠️ categoryName이 비어있습니다! 카테고리 분석을 먼저 실행했는지 확인하세요.');
      appendLog('⚠️ 카테고리 미선택 — 기본 카테고리로 발행됩니다.');
    }

    // ✅ 진행상황 모달 업데이트 - 이미지 생성 시작
    modal.setStep(2, 'active', skipImages ? '건너뛰기' : '이미지 생성 중...');
    modal.setProgress(40, skipImages ? '이미지 생성 건너뛰기...' : '이미지 생성 중...');

    // ✅ [2026-01-21] 쇼핑커넥트 모드일 때 제휴 링크에서 제품 이미지 자동 수집
    // ✅ [2026-02-01 FIX] sourceAssembler에서 이미 수집했으면 다시 크롤링하지 않음
    const alreadyCollected = (structuredContent?.collectedImages && structuredContent.collectedImages.length > 0) ||
      (structuredContent?.images && structuredContent.images.length > 0);

    // ✅ [DEBUG] 이미지 수집 조건 로깅
    console.log(`[FullAutoPublish] 🔍 이미지 수집 조건 체크:`, {
      contentMode: formData.contentMode,
      affiliateLink: formData.affiliateLink?.substring(0, 50),
      skipImages,
      alreadyCollected,
      collectedImagesLen: structuredContent?.collectedImages?.length || 0,
      imagesLen: structuredContent?.images?.length || 0
    });

    // ✅ [2026-02-02 NEW] 쇼핑커넥트 모드일 때 상품명과 이미지 정보 로그 표시
    if (formData.contentMode === 'affiliate') {
      const productTitle = structuredContent?.productInfo?.name ||
        structuredContent?.productInfo?.productName ||
        structuredContent?.productName ||
        structuredContent?.selectedTitle?.substring(0, 30) || '상품명 없음';
      const collectedImgCount = (structuredContent?.collectedImages?.length || 0) + (structuredContent?.images?.length || 0);

      modal.addLog(`🛒 쇼핑커넥트 모드`);
      modal.addLog(`📦 상품: ${productTitle}`);
      appendLog(`🛒 쇼핑커넥트 모드 - 상품: ${productTitle}`);

      if (alreadyCollected) {
        modal.addLog(`🖼️ 수집된 이미지: ${collectedImgCount}장`);
        appendLog(`✅ 수집된 이미지: ${collectedImgCount}장 (기존 수집 사용)`);

        // ✅ 모달에 이미지 그리드 표시
        const collectedImages = structuredContent?.collectedImages || structuredContent?.images || [];
        if (collectedImages.length > 0) {
          /*
           * [2026-09-02 사장님 화면] 수집 8장인데 모달은 "1개" + "Image preview unavailable".
           * 원소는 객체({url, filePath, …})인데 문자열로 취급해 { url: <객체> } 로 감쌌다 —
           * 주소가 전부 "[object Object]" 가 되어 중복 제거가 8→1 로 뭉갰다. 형태를 보고 감싼다.
           */
          const imageData = toCollectedImagePreviews(collectedImages, 10);
          modal?.showImages(imageData, `🛒 수집된 상품 이미지 (${collectedImages.length}장)`);
        }
      }
    }

    if (formData.contentMode === 'affiliate' && formData.affiliateLink && !skipImages && !alreadyCollected) {
      modal.addLog('🔄 제품 이미지 수집 시작...');
      appendLog(`🖼️ 제휴 링크에서 제품 이미지 수집 중: ${formData.affiliateLink.substring(0, 50)}...`);

      try {
        const collectResult = await (window as any).api.collectImagesFromShopping(formData.affiliateLink);

        if (collectResult?.success && collectResult.images && collectResult.images.length > 0) {
          modal.addLog(`✅ 제품 이미지 ${collectResult.images.length}개 수집 완료!`);
          appendLog(`✅ 제품 이미지 ${collectResult.images.length}개 수집 완료`);

          // 수집된 이미지를 전역 변수에 저장 (generateImagesForAutomation에서 사용)
          // [2026-11-11] 대표 표시(0번) + 로컬 저장은 이미지 탭 URL 수집과 공용 (shoppingCollectToPool)
          const preparedCollected = await prepareShoppingCollectedImages(
            collectResult.images,
            collectResult.productInfo?.name || structuredContent?.selectedTitle || (formData as any).postTitle || formData.title || 'shopping-connect-images'
          );
          const collectedImages = preparedCollected.images;
          if (preparedCollected.folderPath) {
            modal.addLog(`📁 수집 이미지 저장 위치: ${preparedCollected.folderPath}`);
            appendLog(`📁 수집 이미지 저장 위치: ${preparedCollected.folderPath}`);
          }

          const existing = (window as any).imageManagementGeneratedImages || [];
          if (!isShoppingAiImageMode) {
            (window as any).imageManagementGeneratedImages = [...collectedImages, ...existing];
          }
          console.log('[FullAutoPublish] 제품 이미지 수집 완료:', collectedImages.length);

          // ✅ [2026-02-27 FIX] 수집된 이미지를 이미지 관리탭에 즈시 표시
          if (!isShoppingAiImageMode) {
            try {
              displayGeneratedImages([...collectedImages, ...existing]);
              updatePromptItemsWithImages([...collectedImages, ...existing]);
            } catch (displayErr) {
              console.warn('[FullAutoPublish] 이미지 표시 실패 (무시):', (displayErr as Error).message);
            }
          }

          // ✅ [2026-01-21 FIX] currentStructuredContent.images에도 저장 (generateImagesWithCostSafety에서 참조)
          if (structuredContent) {
            // images: shopping AI mode empties it, otherwise collected first (policy 'clear' / 'prepend').
            // ✅ [2026-02-01 FIX] collectedImages에도 저장하여 generateAIImagesForHeadings에서 중복 크롤링 방지
            //   (dedupe + representative first — shared with the image tab URL collect)
            applyShoppingCollectedToContent(structuredContent, collectedImages, isShoppingAiImageMode ? 'clear' : 'prepend');
            currentStructuredContent = structuredContent;
            (window as any).currentStructuredContent = structuredContent;
            console.log('[FullAutoPublish] structuredContent.images/collectedImages에 수집 이미지 동기화:', structuredContent.images.length);
          }

          // 제품 정보가 있으면 콘텐츠 보완에 활용
          if (collectResult.productInfo) {
            modal.addLog(`📦 제품명: ${collectResult.productInfo.name || '알 수 없음'}`);
            // ✅ [2026-02-23 FIX] 제품 정보(가격 포함)를 structuredContent에 저장 → 스펙 표 생성 시 활용
            if (structuredContent) {
              (structuredContent as any).productInfo = collectResult.productInfo;
            }
            (window as any).crawledProductInfo = collectResult.productInfo;
            console.log('[FullAutoPublish] 제품 정보 저장:', JSON.stringify({
              name: collectResult.productInfo.name,
              price: collectResult.productInfo.price || collectResult.productInfo.lprice,
            }));
          }
        } else {
          modal.addLog(isShoppingAiImageMode
            ? '⚠️ 제품 이미지 수집 실패 - 대표 이미지가 없어 쇼핑 AI 생성을 중단합니다'
            : '⚠️ 제품 이미지 수집 실패 - 수집 이미지 모드이므로 AI로 대체하지 않습니다');
          appendLog('⚠️ 제품 이미지 수집 실패 - 다른 이미지 엔진으로 대체하지 않습니다');
          if (collectResult?.requiresCoupangApi && collectResult.message) modal.addLog(`ℹ️ ${collectResult.message}`);
        }
      } catch (collectError) {
        console.error('[FullAutoPublish] 제품 이미지 수집 오류:', collectError);
        modal.addLog(`⚠️ 이미지 수집 오류: ${(collectError as Error).message?.substring(0, 50)}`);
        appendLog('⚠️ 제품 이미지 수집 중 오류 발생 - 다른 이미지 엔진으로 대체하지 않습니다');
      }
    }

    // ✅ [2026-01-31 FIX] 쇼핑커넥트 모드: 소스 URL(콘텐츠 URL)에서도 이미지 추가 수집
    // ✅ [2026-02-01 FIX] 이미 수집된 이미지가 있으면 건너뛰기 (중복 크롤링 방지)
    const hasExistingImages = alreadyCollected ||
      ((window as any).imageManagementGeneratedImages?.length > 0) ||
      (structuredContent?.images?.length > 0);

    if (formData.contentMode === 'affiliate' && formData.urls && formData.urls.length > 0 && !skipImages && !hasExistingImages) {
      const sourceUrl = formData.urls[0];
      if (sourceUrl && sourceUrl !== formData.affiliateLink) {
        modal.addLog(`📰 콘텐츠 URL에서 추가 이미지 수집 중: ${sourceUrl.substring(0, 40)}...`);
        try {
          // URL 유형에 따라 다른 수집기 사용
          const isShoppingUrl = /smartstore\.naver\.com|brand\.naver\.com|coupa\.ng|coupang\.com|11st\.co\.kr|gmarket\.co\.kr/i.test(sourceUrl);

          let sourceImages: string[] = [];
          if (isShoppingUrl) {
            const result = await (window as any).api.collectImagesFromShopping(sourceUrl);
            sourceImages = result?.images || [];
          } else {
            // 일반 URL (블로그, 뉴스 등)에서 이미지 크롤링
            const result = await (window as any).api.crawlImagesFromUrl(sourceUrl);
            sourceImages = result?.images || [];
          }

          if (sourceImages.length > 0) {
            modal.addLog(`✅ 소스 URL에서 추가 ${sourceImages.length}개 이미지 수집!`);

            // 기존 수집 이미지와 병합 (중복 제거)
            const existing = (window as any).imageManagementGeneratedImages || [];
            const existingUrls = new Set(existing.map((img: any) => img.url || img.filePath));

            const newImages = sourceImages
              .filter((imgUrl: string) => !existingUrls.has(imgUrl))
              .map((imgUrl: string, idx: number) => ({
                url: imgUrl,
                filePath: imgUrl,
                heading: `소스 이미지 ${idx + 1}`,
                provider: 'collected'
              }));

            const localSourceSaveResult = await saveCollectedShoppingImagesToLocal(
              newImages,
              structuredContent?.selectedTitle || (formData as any).postTitle || formData.title || 'shopping-connect-source-images',
              { headingPrefix: 'source image' }
            );
            if (localSourceSaveResult.images.length > 0) {
              newImages.splice(0, newImages.length, ...localSourceSaveResult.images);
            }
            if (localSourceSaveResult.folderPath) {
              modal.addLog(`📁 추가 수집 이미지 저장 위치: ${localSourceSaveResult.folderPath}`);
            }

            if (!isShoppingAiImageMode) {
              (window as any).imageManagementGeneratedImages = [...existing, ...newImages];
            }
            console.log(`[FullAutoPublish] 소스 URL 이미지 ${newImages.length}개 추가 (총 ${(window as any).imageManagementGeneratedImages.length}개)`);

            // structuredContent에도 동기화
            if (structuredContent) {
              structuredContent.images = isShoppingAiImageMode
                ? []
                : [...(structuredContent.images || []), ...newImages];
              // ✅ [2026-02-01 FIX] collectedImages에도 동기화
              structuredContent.collectedImages = resolveShoppingRepresentativeReference([
                ...(structuredContent.collectedImages || []),
                ...newImages,
              ]).images;
              (window as any).currentStructuredContent = structuredContent;
            }

            // ✅ [2026-02-27 FIX] 추가 수집 이미지도 이미지 관리탭에 표시
            if (!isShoppingAiImageMode) {
              try {
                displayGeneratedImages((window as any).imageManagementGeneratedImages);
                updatePromptItemsWithImages((window as any).imageManagementGeneratedImages);
              } catch (displayErr) {
                console.warn('[FullAutoPublish] 이미지 표시 실패 (무시):', (displayErr as Error).message);
              }
            }
          } else {
            modal.addLog('ℹ️ 소스 URL에서 추가 이미지 없음');
          }
        } catch (sourceErr) {
          console.warn('[FullAutoPublish] 소스 URL 이미지 수집 실패:', sourceErr);
          modal.addLog(`⚠️ 소스 URL 이미지 수집 실패: ${(sourceErr as Error).message?.substring(0, 30)}`);
        }
      }
    }
    if (!skipImages && formData.contentMode === 'affiliate' && formData.scSubImageMode === 'collected') {
      const collectedPool = structuredContent?.collectedImages || structuredContent?.images || [];
      if (collectedPool.length === 0) {
        throw new Error('SHOPPING_COLLECTED_IMAGES_REQUIRED: 수집된 상품 이미지가 없어 발행을 중단합니다. 수집 이미지 모드에서는 AI 이미지로 대체하지 않습니다.');
      }
    }

    // ✅ 이미지 생성 및 소분류 매칭
    if (!skipImages) {
      modal.addLog('🎨 이미지 처리 시작...');
      try {
        // ✅ [2026-02-02 FIX] collectedImgs 소스 우선순위 수정
        // 1순위: structuredContent.collectedImages (쇼핑 크롤링 이미지)
        // 2순위: window.imageManagementGeneratedImages
        // 3순위: window.generatedImages
        const structCollected = structuredContent?.collectedImages || [];
        const windowImgs = (window as any).imageManagementGeneratedImages || (window as any).generatedImages || [];
        const collectedImgs = structCollected.length > 0 ? structCollected : windowImgs;
        console.log(`[FullAutoPublish] 🖼️ 이미지 소스: structCollected=${structCollected.length}, windowImgs=${windowImgs.length}, 최종=${collectedImgs.length}`);
        let referenceImagePath = '';

        // 1. 수집된 이미지와 소제목 매칭 (지능형 매칭)
        // ✅ [2026-02-07 FIX] AI 이미지 생성 모드에서는 수집 이미지 매칭 스킵!
        // → AI 이미지 생성을 선택한 경우 수집 이미지 매칭은 불필요하고 혼란만 줌
        // ✅ [2026-05-18] getSubImageMode가 엔진명을 'ai'로 정규화
        const scSubImageModePre = pipelineCfg.shopping.subImageMode;
        // [2026-08-06] 쇼핑 모드도 매칭한다 — 사용자 지시 "소제목과 맞는 이미지를 배치".
        //   기존에는 affiliate 를 제외해 순차 할당만 했다(1번 소제목=1번 이미지).
        //   AI 이미지 생성 모드는 수집 이미지를 쓰지 않으므로 계속 스킵.
        const shouldMatchCollected = !formData.useAiImage;

        if (shouldMatchCollected && collectedImgs.length > 0 && (structuredContent.headings || []).length > 0) {
          modal.addLog('🤖 수집 이미지를 소제목에 매칭 중...');
          try {
            const matchResult = await (window as any).api.matchImages({
              headings: structuredContent.headings || [],
              collectedImages: collectedImgs,
              // ✅ [2026-05-18] 정규화된 mode만 main 프로세스로 전송 ('ai'|'collected')
              scSubImageSource: pipelineCfg.shopping.subImageMode
            });
            if (matchResult.success && matchResult.assignments) {
              matchResult.assignments.forEach((assignment: any) => {
                const headIdx = assignment.headingIndex;
                const targetHeading = (structuredContent.headings || [])[headIdx];
                if (targetHeading) {
                  // ✅ [2026-01-28] 메인 프로세스 반환 구조에 맞게 수정
                  // main.ts에서 imageUrl, imagePath 직접 반환함
                  targetHeading.referenceImagePath = assignment.imageUrl || assignment.imagePath;
                  modal.addLog(`   🔗 "${targetHeading.title.substring(0, 15)}..." → 이미지 배치 완료 (${assignment.source || 'collected'})`);
                }
              });
              modal.addLog(`✅ 총 ${matchResult.assignments.length}개 소제목에 이미지 배치 완료`);
            }
          } catch (e) {
            console.error('이미지 매칭 실패:', e);
          }

          // 전역 폴백용 첫 번째 이미지
          const first = collectedImgs[0];
          referenceImagePath = first.filePath || first.url;
        } else if (formData.useAiImage && collectedImgs.length > 0) {
          console.log(`[FullAutoPublish] 🎨 AI 이미지 생성 모드 → 수집 이미지 매칭 스킵 (${collectedImgs.length}개 수집 이미지 무시)`);
        }

        let generatedImgs: any[] = [];

        // ✅ [2026-01-31 FIX] 쇼핑커넥트 모드에서 "수집 이미지 사용" 설정 확인
        // ✅ [2026-05-18] getSubImageMode가 엔진명을 'ai'로 정규화
        const scSubImageMode = pipelineCfg.shopping.subImageMode;
        const shoppingImagePolicy = resolveShoppingImageGenerationPolicy({
          isShoppingConnect: formData.contentMode === 'affiliate',
          useAiImage: Boolean(formData.useAiImage),
          subImageMode: scSubImageMode,
          referenceCount: collectedImgs.length,
        });
        const { isShoppingConnectCollected } = shoppingImagePolicy;

        if (isShoppingConnectCollected) {
          console.log('[FullAutoPublish] 🛒 쇼핑커넥트 수집 이미지 모드 → AI 생성 스킵');
        }

        if (shoppingImagePolicy.shouldGenerateAi) {
          // ✅ A. AI 이미지 생성 모드
          // ✅ [2026-02-02 FIX] 쇼핑커넥트 모드에서도 썸네일/1번 소제목 중복 방지!
          // 썸네일은 collectedImgs[0] 사용, AI 생성은 나머지 소제목에만 적용
          if (shoppingImagePolicy.shouldUseShoppingReferenceAi) {
            // ✅ 쇼핑커넥트 AI 모드: 썸네일은 수집 이미지, 나머지는 AI 생성
            modal.addLog('🛒 쇼핑커넥트 AI 모드: 썸네일=수집이미지, 소제목=AI');

            const shoppingReference = resolveShoppingRepresentativeReference(collectedImgs);
            const thumbnailImg = shoppingReference.representative;
            const thumbnailPath = await resolveUsableShoppingReferenceSource(
              thumbnailImg,
              window.api.checkFileExists,
            );
            if (!thumbnailImg || !thumbnailPath) {
              throw new Error('쇼핑커넥트 대표 상품 이미지가 없어 원본 썸네일과 소제목 AI 이미지를 만들 수 없습니다.');
            }
            console.log('[쇼핑커넥트 AI 모드] 썸네일 경로:', thumbnailPath?.substring(0, 50));

            if (thumbnailPath) {
              if (formData.includeThumbnailText && formData.contentMode !== 'affiliate') {
                modal.addLog('🎨 수집 이미지에 텍스트 오버레이 중...');
                try {
                  // ✅ [2026-02-04 FIX] 수집 이미지 URL에 직접 텍스트 오버레이
                  // generateImagesForAutomation은 AI 이미지 생성 함수이므로 부적합
                  // 대신 thumbnailService.createProductThumbnail을 직접 호출
                  const overlayResult = await window.api.createProductThumbnail(
                    thumbnailPath,  // 수집 이미지 URL
                    structuredContent.selectedTitle || title,  // 오버레이할 텍스트
                    {
                      position: 'bottom',
                      fontSize: 28,
                      textColor: '#ffffff',
                      opacity: 0.8
                    }
                  );

                  if (overlayResult && overlayResult.success && overlayResult.outputPath) {
                    generatedImgs.push({
                      heading: structuredContent.selectedTitle || title,
                      filePath: overlayResult.outputPath,
                      provider: 'collected-overlay',
                      savedToLocal: overlayResult.outputPath,
                      previewDataUrl: overlayResult.previewDataUrl,
                      isThumbnail: true
                    });
                    modal.addLog(`✅ 썸네일 텍스트 오버레이 완료`);
                  } else {
                    // 오버레이 실패 시 원본 이미지 사용
                    modal.addLog(`⚠️ 텍스트 오버레이 실패 → 원본 이미지 사용`);
                    generatedImgs.push({
                      heading: structuredContent.selectedTitle || title,
                      filePath: thumbnailPath,
                      provider: 'collected',
                      savedToLocal: thumbnailPath,
                      isThumbnail: true
                    });
                  }
                } catch (err) {
                  console.error('[FullAutoPublish] 썸네일 오버레이 오류:', err);
                  modal.addLog(`⚠️ 오버레이 오류 → 원본 이미지 사용`);
                  generatedImgs.push({
                    heading: structuredContent.selectedTitle || title,
                    filePath: thumbnailPath,
                    provider: 'collected',
                    savedToLocal: thumbnailPath,
                    isThumbnail: true
                  });
                }
              } else {
                generatedImgs.push({
                  heading: structuredContent.selectedTitle || title,
                  filePath: thumbnailPath,
                  provider: 'collected',
                  savedToLocal: thumbnailPath,
                  isThumbnail: true
                });
                modal.addLog(`📷 썸네일 이미지 배치 완료 (수집 이미지)`);
              }
            }

            // 2. 나머지 소제목은 AI 이미지 생성 (1번 소제목부터)
            if (thumbnailPath && generatedImgs.length > 0) {
              generatedImgs[0] = createShoppingRepresentativeThumbnail(
                thumbnailImg,
                structuredContent.selectedTitle || title,
                thumbnailPath,
              );
              registerShoppingRepresentativeInImageTab(generatedImgs[0], structuredContent, structuredContent.selectedTitle || title);
            }

            const headingsForAI = selectShoppingBodyHeadingsForMode(
              structuredContent.headings || [],
              formData.headingImageMode,
            );
            if (headingsForAI.length > 0) {
              const representativeImagePath = thumbnailPath;
              modal.addLog(`🎨 ${headingsForAI.length}개 소제목 AI 이미지 생성 시작...`);
              const aiImgs = await generateImagesForAutomationSafely(
                pipelineCfg.shopping.aiImageEngine,
                headingsForAI,
                structuredContent.selectedTitle || title,
                {
                  imageModel: formData.scAIImageModel || formData.imageModel,
                  stopCheck: () => isFullAutoStopRequested(modal),
                  onProgress: (msg: any) => modal.addLog(msg),
                  allowThumbnailText: false, // 소제목에는 텍스트 합성 안 함
                  thumbnailTextInclude: false,
                  isShoppingConnect: true,
                  stopContext: fullAutoStopResumeContext(fullAutoStopLabel, { shopping: true, article: () => structuredContent }),
                  headingImageMode: 'all',
                  referenceImagePath: representativeImagePath,
                  collectedImages: shoppingReference.images,
                }
              );
              generatedImgs.push(...aiImgs);
            }
          } else {
            // ✅ 일반 SEO 모드
            // ✅ [2026-02-24 FIX] 서론이 있으면 썸네일 섹션을 맨 앞에 별도 추가
            const seoHeadings = structuredContent.introduction
              ? [{ title: structuredContent.selectedTitle || '🖼️ 썸네일', content: structuredContent.introduction, isThumbnail: true, isIntro: true }, ...(structuredContent.headings || [])]
              : (structuredContent.headings || []);

            // ✅ [2026-03-23 REFACTOR] local-folder 모드: 공통 함수로 통합
            if (imageSource === 'local-folder') {
              // ✅ [2026-03-23 FIX] 동적 import → window 전역 호출 (require is not defined 에러 수정)
              const loadLocalFolderWithFallback = (window as any).loadLocalFolderWithFallback;
              if (!loadLocalFolderWithFallback) throw new Error('loadLocalFolderWithFallback 함수가 아직 로드되지 않았습니다');
              const lfResult = await loadLocalFolderWithFallback({
                headings: seoHeadings,
                postTitle: structuredContent.selectedTitle || title,
                onLog: (msg: string, level?: string) => {
                  modal.addLog(msg);
                  appendLog(msg);
                },
                aiFallbackFn: generateImagesForAutomationSafely,
                aiOptions: {
                  stopContext: fullAutoStopResumeContext(fullAutoStopLabel, { article: () => structuredContent }),
                  stopCheck: () => isFullAutoStopRequested(modal),
                  onProgress: (msg: any) => modal.addLog(msg),
                  allowThumbnailText: formData.includeThumbnailText,
                  thumbnailTextInclude: formData.includeThumbnailText,
                },
              });
              generatedImgs = lfResult.images;
            } else {
              // [NAVER FULL AUTO] Homefeed image strategy (independent of the writing mode) over the FINAL
              //   article: thumbnail always + one image per H2 in scope, per-slot results, and a publish
              //   decision — a failed slot holds the post for review instead of aborting or publishing.
              const fullAutoImagePolicy = resolveFullAutoImagePolicyFromPipeline(pipelineCfg, { skipImages });
              modal.addLog(`🖼️ 이미지 전략: ${describeFullAutoImagePolicy(fullAutoImagePolicy)} (글쓰기 모드: ${resolvedContentModeForPublish})`);
              modal.addLog('🔎 실제 이미지 확인: 사용자가 넣은 사진이 없으면 실제 인물 닮은꼴 없이 상황·사물로 만듭니다.');
              const imageRun = await runFullAutoImages({
                article: structuredContent,
                fallbackTitle: title,
                provider: imageSource,
                policy: fullAutoImagePolicy,
                costPerImageKrw: studioEngineCostKrw(imageSource),
                onStage: (stage: any) => {
                  const label = describeFullAutoImageStage(stage);
                  const ratio = Number(stage?.total) > 0 ? Number(stage.index) / Number(stage.total) : 0;
                  modal.setProgress(40 + Math.round(35 * ratio), label);
                  modal.addLog(label);
                },
                baseOptions: {
                  stopContext: fullAutoStopResumeContext(fullAutoStopLabel, { article: () => structuredContent }),
                  stopCheck: () => isFullAutoStopRequested(modal),
                  onProgress: (msg: any) => modal.addLog(msg),
                  referenceImagePath,
                  collectedImages: collectedImgs,
                },
              }, generateImagesForAutomationSafely);
              generatedImgs = imageRun.images;
              fullAutoImageRun = imageRun;
              modal.addLog(`💰 ${imageRun.costLine}`);
              modal.addLog(`🧩 이미지 매핑: ${imageRun.readiness.summary.label} (실패 ${imageRun.readiness.summary.failed} · 설정상 제외 ${imageRun.readiness.summary.skipped})`);
            }
          }
        } else if (isShoppingConnectCollected || collectedImgs.length > 0) {
          // ✅ B. 수집 이미지 그대로 사용 모드 (통일된 로직)
          modal.addLog('📷 AI 생성 대신 수집된 이미지를 그대로 사용합니다.');

          // ✅ [2026-02-02 FIX] 썸네일 전용 이미지 별도 예약! 1번 소제목은 다른 이미지 사용
          // collectedImgs[0] = 썸네일 전용
          // collectedImgs[1+] = 소제목용 이미지
          // includeThumbnailText가 켜져 있으면 썸네일 이미지에만 텍스트 합성
          const usedImagePaths = new Set<string>();
          const headingsArray = structuredContent.headings || [];
          const directShoppingReference = resolveShoppingRepresentativeReference(collectedImgs);
          const directShoppingPlacement = resolveShoppingCollectedImagePlacement(collectedImgs);
          const directShoppingImages = formData.contentMode === 'affiliate'
            ? directShoppingPlacement.images
            : collectedImgs;

          // ✅ 썸네일 이미지 처리 (collectedImgs[0])
          const thumbnailImg = formData.contentMode === 'affiliate'
            ? directShoppingReference.representative
            : collectedImgs[0];
          // ✅ [2026-02-02 FIX] 문자열 URL이든 객체든 모두 처리
          const thumbnailPath = formData.contentMode === 'affiliate'
            ? await resolveUsableShoppingReferenceSource(
                thumbnailImg,
                window.api.checkFileExists,
              )
            : (typeof thumbnailImg === 'string'
                ? thumbnailImg
                : (thumbnailImg?.filePath || thumbnailImg?.url || ''));
          if (formData.contentMode === 'affiliate' && !thumbnailPath) {
            throw new Error('SHOPPING_REPRESENTATIVE_THUMBNAIL_REQUIRED: 대표 상품 이미지 원본을 찾을 수 없어 발행을 중단했습니다.');
          }
          if (thumbnailPath) {
            usedImagePaths.add(thumbnailPath);

            // ✅ [2026-03-16 FIX] 수집 이미지 모드(B 경로)에서도 텍스트 오버레이 적용!
            // 기존: "향후 처리"로 방치 → 텍스트 오버레이 누락 버그
            // 수정: A 경로(line 587-635)와 동일하게 createProductThumbnail IPC 호출
            if (formData.includeThumbnailText && formData.contentMode !== 'affiliate') {
              modal.addLog('🎨 [B경로] 수집 이미지에 텍스트 오버레이 중...');
              try {
                const overlayResult = await window.api.createProductThumbnail(
                  thumbnailPath,
                  structuredContent.selectedTitle || title,
                  {
                    position: 'bottom',
                    fontSize: 28,
                    textColor: '#ffffff',
                    opacity: 0.8
                  }
                );

                if (overlayResult && overlayResult.success && overlayResult.outputPath) {
                  generatedImgs.push({
                    heading: structuredContent.selectedTitle || title,
                    filePath: overlayResult.outputPath,
                    provider: 'collected-overlay',
                    savedToLocal: overlayResult.outputPath,
                    previewDataUrl: overlayResult.previewDataUrl,
                    isThumbnail: true
                  });
                  modal.addLog(`✅ [B경로] 썸네일 텍스트 오버레이 완료`);
                } else {
                  // 오버레이 실패 시 원본 이미지 사용
                  modal.addLog(`⚠️ [B경로] 텍스트 오버레이 실패 → 원본 이미지 사용`);
                  generatedImgs.push({
                    heading: structuredContent.selectedTitle || title,
                    filePath: thumbnailPath,
                    provider: 'collected',
                    savedToLocal: thumbnailPath,
                    isThumbnail: true
                  });
                }
              } catch (err) {
                console.error('[FullAutoPublish] [B경로] 썸네일 오버레이 오류:', err);
                modal.addLog(`⚠️ [B경로] 오버레이 오류 → 원본 이미지 사용`);
                generatedImgs.push({
                  heading: structuredContent.selectedTitle || title,
                  filePath: thumbnailPath,
                  provider: 'collected',
                  savedToLocal: thumbnailPath,
                  isThumbnail: true
                });
              }
            } else {
              generatedImgs.push({
                heading: structuredContent.selectedTitle || title,
                filePath: thumbnailPath,
                provider: 'collected',
                savedToLocal: thumbnailPath,
                isThumbnail: true
              });
              modal.addLog(`✅ [쇼핑제휴] 썸네일 이미지 설정: ${thumbnailPath.substring(0, 60)}...`);
            }
          }

          // ✅ 소제목용 이미지는 collectedImgs[1]부터 시작 (썸네일과 중복 방지!)
          if (formData.contentMode === 'affiliate' && thumbnailPath && generatedImgs.length > 0) {
            generatedImgs[0] = createShoppingRepresentativeThumbnail(
              thumbnailImg,
              structuredContent.selectedTitle || title,
              thumbnailPath,
            );
          }

          const headingImages = formData.contentMode === 'affiliate'
            ? directShoppingPlacement.subheadingImages
            : directShoppingImages.slice(1);
          let headingImgIdx = 0;

          for (let idx = 0; idx < headingsArray.length; idx++) {
            const h = headingsArray[idx];
            // 1. 매칭 결과(referenceImagePath)가 있으면 우선 사용 — 전 모드 공통.
            //    [2026-08-06] 쇼핑도 매칭을 켰으므로 그 결과를 버리지 않는다. 매칭이
            //    없으면 아래 순차 할당이 기존대로 채운다.
            let path = h.referenceImagePath || '';

            // 2. 매핑된 경로가 없으면 headingImages (collectedImgs[1+])에서 순차 할당
            // ✅ [2026-02-23 FIX] 중복 이미지 발견 시 headingImgIdx를 증가시켜 다음 이미지 시도
            // 이전: 중복 발견 시 headingImgIdx가 그대로여서 무한 정체 → 1번 소제목 공란 버그
            while (!path && headingImgIdx < headingImages.length) {
              const candidate = headingImages[headingImgIdx];
              // ✅ [2026-02-02 FIX] 문자열 URL도 처리
              const candidatePath = formData.contentMode === 'affiliate'
                ? await resolveUsableShoppingReferenceSource(candidate, window.api.checkFileExists)
                : (typeof candidate === 'string'
                    ? candidate
                    : extractShoppingReferenceSource(candidate));
              headingImgIdx++; // ✅ 항상 증가 (중복이든 아니든 다음 이미지로 이동)
              if (candidatePath && !usedImagePaths.has(candidatePath)) {
                path = candidatePath;
                break;
              } else if (candidatePath) {
                console.log(`[쇼핑제휴] ⏭️ 중복 이미지 스킵하고 다음 시도: ${candidatePath.substring(0, 40)}...`);
              }
            }

            // 3. 이미 사용된 이미지는 스킵
            if (path && usedImagePaths.has(path)) {
              modal.addLog(`⏭️ "${h.title?.substring(0, 15)}..." 중복 이미지 스킵`);
              continue;
            }

            if (path) {
              usedImagePaths.add(path);

              // ✅ [2026-02-02 FIX] 소제목 이미지는 모두 동일하게 처리 (썸네일은 위에서 별도 처리됨)
              generatedImgs.push({
                heading: h.title || h.heading || '',
                filePath: path,
                provider: 'manual',
                // [2026-08-17] 쇼핑 수집 이미지 — AI 마크 판정이 실사진으로 확정하도록 명시
                isCollected: true,
                source: 'shopping-direct',
                savedToLocal: path,
                isThumbnail: false // 소제목 이미지는 썸네일이 아님
              });
              modal.addLog(`📷 ${idx + 1}번 소제목 이미지 배치: "${h.title?.substring(0, 15)}..."`);
            } else {
              // 이미지가 부족하면 해당 소제목은 이미지 없이 처리
              modal.addLog(`⚠️ "${h.title?.substring(0, 15)}..." 이미지 부족 - 건너뛰기`);
            }
          }

          // [2026-06-12] 갤러리 전량 배치 — 소제목당 1장 배치 후 남은 갤러리
          // 이미지(리뷰 사진 제외)를 소제목들에 라운드로빈으로 추가 배치한다.
          // 에디터 삽입부(insertImagesAtCurrentCursor)는 소제목당 다중 이미지를
          // 이미 지원함. 리뷰 사진은 갤러리 부족분 채움 용도라 추가 배치 제외.
          const isReviewPic = (u: string) => /image\.nmv|checkout\.phinf/.test(u);
          const leftoverGallery = headingImages
            .map((c: any) => typeof c === 'string' ? c : (c?.filePath || c?.url || ''))
            .filter((p: string) => p && !usedImagePaths.has(p) && !isReviewPic(p))
            .slice(0, headingsArray.length * 2); // 소제목당 추가 2장 상한 (이미지 폭주 방지)
          if (headingsArray.length > 0 && leftoverGallery.length > 0) {
            leftoverGallery.forEach((path: string, i: number) => {
              const h = headingsArray[i % headingsArray.length];
              usedImagePaths.add(path);
              generatedImgs.push({
                heading: h.title || h.heading || '',
                filePath: path,
                provider: 'manual',
                // [2026-08-17] 갤러리 수집 이미지 — AI 마크 판정용 provenance 명시
                isCollected: true,
                source: 'shopping-direct',
                savedToLocal: path,
                isThumbnail: false
              });
            });
            modal.addLog(`📚 남은 갤러리 ${leftoverGallery.length}장 추가 배치 (소제목당 최대 3장)`);
          }
        }

        if (isFullAutoStopRequested(modal)) {
          appendLog('⏹️ 사용자가 풀오토 발행을 중지했습니다.');
          return;
        }

        // 전역 변수 설정 (executeUnifiedAutomation에서 사용)
        if (!(window as any).isFullAutoImageRunCurrent?.(fullAutoImageRunId, imageSource)) {
          appendLog('♻️ 이전 이미지 엔진의 늦은 결과를 폐기했습니다. 새 이미지 생성 결과만 사용합니다.');
          return;
        }

        if (isShoppingAiImageMode) {
          const representativeThumbnail = generatedImgs.find((img: any) => img?.isShoppingRepresentativeThumbnail === true)
            || generatedImgs.find((img: any) => img?.isThumbnail === true);
          if (!representativeThumbnail) {
            throw new Error('SHOPPING_REPRESENTATIVE_THUMBNAIL_REQUIRED: 쇼핑 AI 결과에 대표 원본 썸네일이 없습니다.');
          }
          const safeShoppingImages = resolveShoppingAiPublishImages(
            representativeThumbnail,
            generatedImgs.filter((img: any) => img !== representativeThumbnail),
            structuredContent?.collectedImages || [],
          );
          const headingMode = String(formData.headingImageMode || 'all');
          const expectedBodyCount = selectShoppingBodyHeadingsForMode(
            structuredContent?.headings || [],
            headingMode,
          ).length;
          const actualBodyCount = safeShoppingImages.images.length - 1;
          if (actualBodyCount !== expectedBodyCount) {
            throw new Error(
              `SHOPPING_AI_IMAGE_BATCH_INCOMPLETE: AI 소제목 이미지 ${actualBodyCount}/${expectedBodyCount}개만 고유 결과로 확인되었습니다. `
              + `수집 원본 ${safeShoppingImages.removedCollectedCount}개, 중복 ${safeShoppingImages.removedDuplicateCount}개를 차단했습니다.`,
            );
          }
          generatedImgs = safeShoppingImages.images;
          modal.addLog(`✅ 대표이미지 원본 1장 + AI 소제목 ${actualBodyCount}장 최종 검증 완료`);
        }

        (window as any).generatedImages = generatedImgs;

        // ✅ [v1.6.5 CRITICAL] formData.imageManagementImages에 주입 → executeFullAutoFlow 재생성 차단
        //   기존 버그: handleFullAutoPublish가 이미지 생성 후 executeUnifiedAutomation → executeFullAutoFlow 호출
        //              → executeFullAutoFlow가 L1943 generateImagesForContent 조건 없이 호출 → 이미지 배치 2회 생성
        //   수정: formData에 주입해두면 executeFullAutoFlow의 재생성 guard가 스킵 판정
        (formData as any).imageManagementImages = generatedImgs;
        // 콘텐츠 재생성도 방지 — structuredContent가 이미 있음을 명시
        if (structuredContent) {
          (formData as any).structuredContent = structuredContent;
          (formData as any)._contentAlreadyGenerated = true;
        }
        console.log(`[FullAutoPublish] 🔒 formData.imageManagementImages ${generatedImgs.length}장 주입 — executeFullAutoFlow 재생성 차단`);

        // ✅ [2026-02-12 P1 FIX #23] ImageManager 동기화 → syncGlobal 호출
        if (typeof ImageManager !== 'undefined') {
          ImageManager.clear();
          if (generatedImgs && generatedImgs.length > 0) {
            generatedImgs.forEach((img: any) => {
              const h = img.heading || structuredContent.selectedTitle;
              if (h) ImageManager.addImage(h, img);
            });
          }
          try { syncGlobalImagesFromImageManager(); } catch { /* ignore */ }
        }

        if (generatedImgs.length > 0) {
          modal.addLog(`✅ 이미지 처리 완료 (${generatedImgs.length}장)`);

          // ✅ [신규] 생성된 이미지를 structuredContent에 저장하고 글 목록 업데이트
          structuredContent.images = generatedImgs;
          saveGeneratedPost(structuredContent, true); // isUpdate=true로 업데이트
          (window as any).isGeneratingImages = false;
          modal.addLog(`💾 이미지 포함하여 글 목록에 저장 완료`);
        } else if (fullAutoImageRun?.decision?.decision === 'IMAGE_REVIEW_REQUIRED') {
          // [NAVER FULL AUTO] Every slot failed: the review hold below explains which and why.
          (window as any).isGeneratingImages = false;
        } else {
          modal.addLog('⚠️ 이미지 생성 결과가 비어 있어 발행을 중단합니다.');
          modal.addLog('♻️ 글 생성 결과는 저장되어 있어, 이미지 엔진 변경 후 다시 실행하면 글 재생성 없이 이미지부터 재시도합니다.');
          appendLog('⚠️ 이미지 생성 결과가 비어 있어 발행을 중단합니다.');
          appendLog('♻️ 글 생성 결과 재사용 가능 — 이미지 엔진 변경 후 재실행하면 이미지 단계부터 복구합니다.');
          throw new Error('이미지 생성 결과가 비어있습니다. 이미지 없이 발행하지 않고 중단합니다.');
          // ✅ [2026-03-23 FIX] local-folder + skip 모드: 이미지 없이 발행 가능
          const legacyLocalFolderSkip = false;
          if (legacyLocalFolderSkip) {
            modal.addLog('📂 로컬 폴더 이미지 없음');
            appendLog('📂 로컬 폴더에 이미지가 없습니다.');
          } else {
            modal.addLog('⚠️ 이미지가 생성되지 않았습니다.');
            modal.addLog('♻️ 글 생성 결과는 저장되어 있어, 이미지 엔진 변경 후 다시 실행하면 글 재생성 없이 이미지부터 재시도합니다.');
            appendLog('⚠️ 이미지 생성 결과가 비어 있습니다.');
            appendLog('♻️ 글 생성 결과 재사용 가능 — 이미지 엔진 변경 후 재실행 시 이미지 단계부터 복구합니다.');
            // Do not mark skipImages here. Image failure must stop publishing.
            (formData as any).imageManagementImages = [];
          }
        }

      } catch (imgErr) {
        const errMsg = (imgErr as Error).message || '알 수 없는 이미지 처리 오류';
        console.warn('이미지 처리 실패 — 발행 중단:', errMsg);
        modal.addLog(`⚠️ 이미지 처리 오류: ${errMsg}`);
        modal.addLog('♻️ 글 생성 결과는 유지됩니다. 이미지 엔진을 바꿔 다시 실행하면 이미지 단계부터 재시도합니다.');
        appendLog(`⚠️ 이미지 처리 실패 — 발행 중단: ${errMsg}`);
        appendLog('♻️ 글 생성 결과 재사용 가능 — 이미지 엔진 변경 후 재실행하면 이미지 단계부터 복구합니다.');
        (window as any).isGeneratingImages = false;
        if ((window as any).isFullAutoImageRunCurrent?.(fullAutoImageRunId, imageSource)) {
          (window as any).clearFullAutoGeneratedImageBatch?.(structuredContent, 'image-error');
          modal.showImages?.([], '⚠️ 이미지 실패 — 이전 이미지 배치 제거 완료');
        }
        (window as any).generatedImages = [];
        // Do not mark skipImages here. Image failure must stop publishing.
        (formData as any).imageManagementImages = [];
        throw imgErr;
      }
    } else {
      modal.addLog('⏭️ 이미지 삽입 건너뛰기 (설정)');
    }

    // [NAVER FULL AUTO] Publish decision: CONTENT_READY + IMAGE_READY = AUTO_PUBLISH. A missing thumbnail or
    //   a missing H2 image (within the chosen scope) holds the post — article and good images stay put so
    //   only the empty slots need redoing. Semi-auto publishing (the owner curating live) never gets here.
    if (fullAutoImageRun) {
      const finalDecision = recheckFullAutoDecisionBeforePublish(fullAutoImageRun, structuredContent);
      modal.addLog(`✅ 발행 검사: ${finalDecision.decision === 'AUTO_PUBLISH' ? '자동 발행 가능' : '이미지 검토 필요'}`);
      if (finalDecision.decision !== 'AUTO_PUBLISH') {
        const reviewMessage = describeFullAutoImageReview(finalDecision);
        appendLog(`🖼️ ${reviewMessage.replace(/\n/g, ' ')}`);
        (window as any).__lastFullAutoImageReview = {
          at: Date.now(),
          title: structuredContent?.selectedTitle || title,
          reasons: [...finalDecision.reasons],
          slots: fullAutoImageRun.slots,
        };
        modal.showError('🖼️ 이미지 검토 필요', reviewMessage);
        // The held article stays in the editor fields and the post list. Drop the "reuse this article"
        //   caches so a later one-click run cannot silently republish it after the owner published it by hand.
        (window as any).clearFullAutoContentRetryCache?.();
        clearPublishContentRetryCache();
        try {
          (window as any).resetPublishing?.();
        } catch { /* ignore */ }
        return;
      }
    }

    // ✅ [2026-03-11] 발행 직전 ADB IP 변경 (단일 풀오토)
    try {
      const adbEnabled = pipelineCfg.safety.adbIpChangeEnabled;
      if (adbEnabled) {
        modal.addLog('📱 ADB 비행기모드 IP 변경 중...');
        modal.setProgress(90, '📱 IP 변경 중...');
        appendLog('📱 ADB IP 변경 시작 (단일 풀오토 발행 전)...');
        const adbResult = await (window as any).api.adbChangeIp(5);
        if (adbResult.success) {
          modal.addLog(`✅ IP 변경 성공: ${adbResult.oldIp} → ${adbResult.newIp}`);
          appendLog(`✅ IP 변경 완료: ${adbResult.oldIp} → ${adbResult.newIp}`);
        } else {
          modal.addLog(`⚠️ IP 변경 실패: ${adbResult.message}`);
          appendLog(`⚠️ IP 변경 실패: ${adbResult.message}`);
        }
      }
    } catch (adbErr) {
      console.error('[FullAutoPublish] ADB IP 변경 오류:', adbErr);
      modal.addLog(`⚠️ IP 변경 오류: ${(adbErr as Error).message}`);
      appendLog(`⚠️ ADB IP 변경 오류: ${(adbErr as Error).message}`);
      // IP 변경 실패해도 발행은 계속 진행
    }

    // 자동화 실행 (이미지 생성 + 로그인 + 발행 포함)
    // executeUnifiedAutomation 내부에서 진행상황 업데이트를 위해 modal 전달
    (window as any).currentProgressModal = modal;
    const automationResult = await executeUnifiedAutomation(formData);
    // ✅ [SPEC-DEFAMATION-2026 P1] 법적위험 게이트에서 사용자가 취소한 경우 — '발행 실패'로 오인 금지.
    //   게이트 취소는 정상 중단이므로 assert(false 실패 throw) 전에 분기해 취소로 명확히 안내한다.
    if ((window as any)._publishGateCancelled) {
      (window as any)._publishGateCancelled = false;
      appendLog('🛑 법적위험 확인 후 발행을 취소했습니다.');
      modal.showError('발행 취소', '법적 위험을 확인하고 발행을 취소했습니다.');
      if (typeof (window as any).resetPublishing === 'function') (window as any).resetPublishing();
      return;
    }
    assertFullAutoAutomationResult(automationResult, formData);

    if (isFullAutoStopRequested(modal)) {
      appendLog('⏹️ 사용자가 풀오토 발행을 중지했습니다.');
      modal.showError('⏹️ 발행 중지', '사용자가 발행을 중지했습니다.');
      return;
    }

    // ✅ 발행 성공
    modal.showSuccess('🎉 발행 완료!', '블로그 글이 성공적으로 발행되었습니다.');
    fullAutoStopResumeMarkPublished();
    (window as any).clearFullAutoContentRetryCache?.();
    clearPublishContentRetryCache();

    /*
     * [2026-09-09 사장님] "어떤 모드든지 글 발행이 완료되면 다음 글을 발행할 수 있도록
     * 초기화가 되어야 합니다."
     *
     * 풀오토·반자동 흐름은 발행 뒤 resetAllFields 를 부르는데 이 경로만 빠져 있었다.
     * 성공 모달을 볼 시간을 준 뒤(3초, 다른 경로와 같은 간격) 같은 초기화를 태운다.
     */
    setTimeout(() => {
      try {
        (window as any).resetAllFields?.();
      } catch (resetError) {
        console.warn('[handleFullAutoPublish] 필드 초기화 오류:', (resetError as Error)?.message);
      }
    }, 3000);

  } catch (error) {
    if ((error as any)?.name === 'GstopHaltedError') {
      // [2026-11-24] The owner chose "stop here" in the stop window: the record is kept for [이어서 발행].
      const haltNotice = '⏸️ 여기서 멈췄습니다. 앱을 다시 열어도 [이어서 발행]으로 이어 갈 수 있습니다.';
      appendLog(haltNotice);
      modal.addLog?.(haltNotice);
      modal.hide?.();
      toastManager.info(haltNotice);
      return;
    }
    appendLog(`❌ 풀오토 발행 실패: ${(error as Error).message}`);
    // ✅ 진행상황 모달 에러 표시 (8초 후 자동 닫기 + 확인 버튼)
    modal.showError('❌ 발행 실패', (error as Error).message);

    // ✅ [2026-03-22 FIX] 실패 시 발행 상태 리셋 (재시도 가능하도록)
    try {
      if (typeof (window as any).resetPublishing === 'function') {
        (window as any).resetPublishing();
      }
    } catch (e) {
      console.warn('[handleFullAutoPublish] resetPublishing 오류:', e);
    }
    // ✅ [2026-03-22 FIX] throw 제거 — showError가 UX 전담, throw 시 호출자 중복 에러 핸들링 위험
  } finally {
    if (ownsFullAutoStopRun) void fullAutoStopResumeFinishRun();
  }
}

const SEQUENTIAL_MULTI_ACCOUNT_SAFE_MIN_INTERVAL_SEC = 300;
const SEQUENTIAL_MULTI_ACCOUNT_SAFE_10_PLUS_INTERVAL_SEC = 420;
const SEQUENTIAL_MULTI_ACCOUNT_SAFE_50_PLUS_INTERVAL_SEC = 600;
const SEQUENTIAL_MULTI_ACCOUNT_UI_IMAGE_MIN_INTERVAL_SEC = 480;
const SEQUENTIAL_MULTI_ACCOUNT_SLOW_IMAGE_MIN_INTERVAL_SEC = 420;
const SEQUENTIAL_MULTI_ACCOUNT_UI_IMAGE_SOURCES = new Set(['dropshot', 'flow', 'imagefx', 'genspark']);
const SEQUENTIAL_MULTI_ACCOUNT_SLOW_IMAGE_SOURCES = new Set(['nano-banana-pro', 'nano-banana-2', 'openai-image']);

function formatPublishInterval(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  if (safe >= 3600) {
    const hours = Math.floor(safe / 3600);
    const minutes = Math.floor((safe % 3600) / 60);
    return `${hours}시간${minutes > 0 ? ` ${minutes}분` : ''}`;
  }
  if (safe >= 60) {
    const minutes = Math.floor(safe / 60);
    const rest = safe % 60;
    return `${minutes}분${rest > 0 ? ` ${rest}초` : ''}`;
  }
  return `${safe}초`;
}

function getSafeSequentialMultiAccountInterval(
  requestedSeconds: number,
  totalAccounts: number,
  imageSource?: string,
): { requested: number; safe: number; adjusted: boolean; reason: string } {
  const requested = Number.isFinite(requestedSeconds) ? Math.max(0, Math.floor(requestedSeconds)) : 0;
  let minimum = SEQUENTIAL_MULTI_ACCOUNT_SAFE_MIN_INTERVAL_SEC;

  if (totalAccounts >= 50) {
    minimum = SEQUENTIAL_MULTI_ACCOUNT_SAFE_50_PLUS_INTERVAL_SEC;
  } else if (totalAccounts >= 10) {
    minimum = SEQUENTIAL_MULTI_ACCOUNT_SAFE_10_PLUS_INTERVAL_SEC;
  }
  const normalizedImageSource = String(imageSource || '').trim();
  if (SEQUENTIAL_MULTI_ACCOUNT_UI_IMAGE_SOURCES.has(normalizedImageSource)) {
    minimum = Math.max(minimum, SEQUENTIAL_MULTI_ACCOUNT_UI_IMAGE_MIN_INTERVAL_SEC);
  } else if (SEQUENTIAL_MULTI_ACCOUNT_SLOW_IMAGE_SOURCES.has(normalizedImageSource)) {
    minimum = Math.max(minimum, SEQUENTIAL_MULTI_ACCOUNT_SLOW_IMAGE_MIN_INTERVAL_SEC);
  }

  const safe = Math.min(86400, Math.max(requested, minimum));
  const reason = SEQUENTIAL_MULTI_ACCOUNT_UI_IMAGE_SOURCES.has(normalizedImageSource)
    ? '브라우저 이미지 엔진 안정화 보호'
    : SEQUENTIAL_MULTI_ACCOUNT_SLOW_IMAGE_SOURCES.has(normalizedImageSource)
      ? '이미지 생성 엔진 안정화 보호'
      : totalAccounts >= 50
        ? '50개 이상 대량 발행 보호'
        : totalAccounts >= 10
          ? '10개 이상 장기 발행 보호'
          : '다중계정 기본 보호';

  return { requested, safe, adjusted: safe !== requested, reason };
}

function applySequentialMultiAccountJitter(intervalSeconds: number, floorSeconds: number): number {
  if (!Number.isFinite(intervalSeconds) || intervalSeconds <= 0) return intervalSeconds;
  const jitterFactor = 1 + (Math.random() * 2 - 1) * 0.25;
  const jittered = Math.round(intervalSeconds * jitterFactor);
  return Math.min(86400, Math.max(floorSeconds, jittered));
}

// 다중계정 순차 발행 처리
export async function handleMultiAccountPublish(): Promise<void> {
  // [Phase 7.1-e] Settings snapshot for the multi-account main collection —
  // resolved once at flow entry (per-item snapshots live in the queue loop).
  const maPipelineCfg = resolvePipelineConfig('multi-account');
  const selectedAccountIds = (window as any).getInlineSelectedAccounts?.() || [];
  const requestedIntervalSeconds = (window as any).getInlineInterval?.() || 30;

  // ✅ [2026-03-11 FIX] 연속발행 모드가 아닐 때만 중지 플래그 리셋
  // 연속발행 중에는 중지 버튼이 무효화되지 않도록 보호
  if (!(window as any).isContinuousMode) {
    (window as any).stopFullAutoPublish = false;
  }

  if (selectedAccountIds.length === 0) {
    alert('발행할 계정을 선택해주세요. (다중계정 탭에서 계정 선택)');
    return;
  }
  // ✅ [2026-02-16 FIX] 다중계정 발행 전 API 키 체크 — 이미 로드된 이미지가 있으면 건너뛰기
  const firstSelectedBtn = (document.querySelector('.image-source-btn.selected') || document.querySelector('.unified-img-source-btn.selected')) as HTMLButtonElement;
  const commonImageSource = firstSelectedBtn?.dataset.source || 'openai-image'; // [2026-10-10] 저장값 없음 기본 = 덕트테이프
  const intervalPolicy = getSafeSequentialMultiAccountInterval(requestedIntervalSeconds, selectedAccountIds.length, commonImageSource);
  const maPreloadedImages = ImageManager.getAllImages();
  const maHasPreloadedImages = maPreloadedImages && maPreloadedImages.length > 0;

  // [2026-11-07] Readiness check before the run: a missing agent CLI / expired login (text engine, or the Codex image
  //   engine) used to fail every account one by one. Not ready -> do not start; a short window offers "연결하기".
  if (!(await publishPreflightEnsureReady({
    generator: UnifiedDOMCache.getGenerator(),
    imageSources: maHasPreloadedImages || maPipelineCfg.image.textOnlyPublish ? [] : [UnifiedDOMCache.getImageSource() || commonImageSource],
  }))) {
    appendLog('⛔ 글·이미지 엔진 연결이 필요해 다중계정 발행을 시작하지 않았습니다.');
    return;
  }

  if (!maHasPreloadedImages && commonImageSource === 'openai-image') {
    const config = await window.api.getConfig();
    if (commonImageSource === 'openai-image' && !((config as any)?.openaiImageApiKey || (config as any)?.openaiApiKey)) {
      alert('OpenAI Image API 키가 설정되지 않았습니다. 환경설정에서 API 키를 입력해주세요.');
      return;
    }

  }

  // ✅ [v2.8.3] 이미지 엔진 사전 차단 가드 — 다계정도 동일 정책 (폴백 금지)
  // v2.10.84: dynamic import 제거 — 인라인 빌드에서 silent fail 방지.
  if (!maHasPreloadedImages) {
    try {
      const passed = await runOpenAIImageGuard(commonImageSource);
      if (!passed) {
        appendLog('⛔ 이미지 엔진 사전 가드 차단 — 다계정 발행 중단');
        return;
      }
    } catch (guardErr: any) {
      console.warn('[MultiAccount] 이미지 엔진 가드 실행 실패 (계속 진행):', guardErr?.message);
    }
  }

  // 진행 상태 표시
  const modal = getProgressModal();
  modal.show('다중 계정 순차 발행 중...', `총 ${selectedAccountIds.length}개 계정 진행`);

  appendLog(`🚀 다중계정 순차 발행 시작: ${selectedAccountIds.length}개 계정`);
  if (intervalPolicy.adjusted) {
    appendLog(`🛡️ 안전 발행 간격 자동 조정: ${formatPublishInterval(intervalPolicy.requested)} → ${formatPublishInterval(intervalPolicy.safe)} (${intervalPolicy.reason})`);
  }

  // ✅ [2026-01-20] 다중계정 발행 프리셋 썸네일 적용
  const maPreset = applyPresetThumbnailIfExists('ma-semi-auto') || applyPresetThumbnailIfExists('ma-full-auto');
  if (maPreset && maPreset.applied) {
    // 전역 변수에 프리셋 썸네일 저장 (발행 시 사용)
    (window as any).maPresetThumbnail = maPreset.forHeading;
    (window as any).maPresetThumbnailPath = maPreset.forThumbnail;
    appendLog('🎨 미리 세팅된 썸네일이 다중계정 발행에 적용됩니다!');
  }

  // 메인 화면의 현재 세팅 수집
  const mainSettings = {
    title: (document.getElementById('unified-title') as HTMLInputElement)?.value || '',
    // [2026-12-29] A title from 「오늘의 홈판」 may stand in the box: hashtags and keywords go by the search word behind it.
    keywords: todayHomeSearchWord((document.getElementById('unified-keywords') as HTMLInputElement)?.value || '') || (document.getElementById('unified-keywords') as HTMLInputElement)?.value || '',
    url: (document.querySelector('.unified-url-input') as HTMLInputElement)?.value || '',
    generator: UnifiedDOMCache.getGenerator(),
    imageSource: UnifiedDOMCache.getImageSource() || 'openai-image',
    toneStyle: (document.getElementById('unified-tone-style') as HTMLInputElement)?.value || 'friendly',
    useAiImage: (document.getElementById('unified-use-ai-image') as HTMLInputElement)?.checked ?? true,
    createProductThumbnail: (document.getElementById('unified-create-product-thumbnail') as HTMLInputElement)?.checked ?? false,
    contentMode: (document.getElementById('unified-content-mode') as HTMLInputElement)?.value || 'seo',
    // ✅ [2026-02-19] 다중계정: 제휴링크 자동 감지
    affiliateLink: resolveAffiliateLink(
      (document.getElementById('shopping-connect-affiliate-link') as HTMLInputElement)?.value?.trim() || (document.getElementById('batch-link-input') as HTMLInputElement)?.value?.trim() || undefined,
      (document.querySelector('.unified-url-input') as HTMLInputElement)?.value?.trim()
    ) || '',
    customBannerPath: (window as any).customBannerPath || undefined, // ✅ [2026-01-18] 커스텀 배너 경로 전달
    // ✅ UI에서 발행 방식 읽기 (즉시/임시/예약) - 동기화 수정
    publishMode: (document.getElementById('unified-publish-mode') as HTMLInputElement)?.value || 'publish',
    generatedTitle: (document.getElementById('unified-generated-title') as HTMLInputElement)?.value || '',
    generatedContent: (document.getElementById('unified-generated-content') as HTMLTextAreaElement)?.value || '',
    generatedHashtags: (document.getElementById('unified-generated-hashtags') as HTMLInputElement)?.value || '',
    category: UnifiedDOMCache.getRealCategory() || undefined, // ✅ 카테고리 추가
    // ✅ [2026-01-28] 이미지 설정 전역 적용 (연속발행/다중계정에도 적용)
    // ✅ [2026-05-18] 정규화된 mode만 전송 — main 프로세스 분기 조건은 'ai'|'collected'만 처리
    scSubImageSource: maPipelineCfg.shopping.subImageMode,  // 수집 이미지 직접 사용 여부
    // [Phase 7.1-e] 진입점 1회 해석 스냅샷 사용
    thumbnailImageRatio: maPipelineCfg.image.thumbnailImageRatio,  // 썸네일 비율
    subheadingImageRatio: maPipelineCfg.image.subheadingImageRatio,  // 소제목 비율
    thumbnailTextInclude: maPipelineCfg.image.thumbnailTextInclude,  // 썸네일 텍스트
    scAutoThumbnailSetting: maPipelineCfg.shopping.autoThumbnail,  // 자동 썸네일 (sc 클러스터 — 7.1-g)
  };

  // ✅ [2026-03-11 FIX] datetime-local 값에서 날짜+시간 모두 추출 (기존: 날짜만 추출하여 시간 손실)
  const rawScheduleDate = mainSettings.publishMode === 'schedule' ? (document.getElementById('unified-schedule-date') as HTMLInputElement)?.value : undefined;
  let scheduleDate: string | undefined;
  let scheduleTimeFromInput: string | undefined;
  if (rawScheduleDate) {
    if (rawScheduleDate.includes('T')) {
      const parts = rawScheduleDate.split('T');
      scheduleDate = parts[0]; // YYYY-MM-DD
      scheduleTimeFromInput = parts[1]?.substring(0, 5); // HH:mm
    } else if (rawScheduleDate.includes(' ')) {
      const parts = rawScheduleDate.split(' ');
      scheduleDate = parts[0];
      scheduleTimeFromInput = parts[1]?.substring(0, 5);
    } else {
      scheduleDate = rawScheduleDate; // 날짜만 있는 경우
    }
  }
  console.log(`[다중계정] datetime-local 파싱: scheduleDate=${scheduleDate}, scheduleTimeFromInput=${scheduleTimeFromInput}`);
  const scheduleType = mainSettings.publishMode === 'schedule' ? ((document.getElementById('unified-schedule-type') as HTMLSelectElement)?.value as 'app-schedule' | 'naver-server' || 'naver-server') : undefined;

  const ctasUi = readUnifiedCtasFromUi();
  const skipCta = (document.getElementById('unified-skip-cta') as HTMLInputElement)?.checked || false;
  const ctaPosition = (document.getElementById('unified-cta-position') as HTMLSelectElement | null)?.value || 'bottom';
  const preferredTitle = String(mainSettings.generatedTitle || mainSettings.title || '').trim();

  // 콘텐츠 소스 확인
  if (!mainSettings.title && !mainSettings.keywords && !mainSettings.url && !mainSettings.generatedContent) {
    alert('메인 화면에서 키워드, URL 또는 생성된 콘텐츠를 먼저 설정해주세요.');
    return;
  }

  let successCount = 0;
  let failCount = 0;

  const waitInterruptible = async (seconds: number) => {
    const ms = Math.max(0, Math.floor(seconds * 1000));
    const start = Date.now();
    while (Date.now() - start < ms) {
      if ((window as any).stopFullAutoPublish === true) return false;
      await new Promise((r) => setTimeout(r, 200));
    }
    return true;
  };

  for (let i = 0; i < selectedAccountIds.length; i++) {
    // [2026-08-05] 무료 한도 소진 시 즉시 중단 (남은 계정을 헛돌지 않는다)
    if ((window as any).isPaywallActive?.() === true) {
      appendLog('⛔ 오늘 무료 발행 횟수를 모두 사용해 남은 계정을 중단합니다. Pro로 전환하면 제한 없이 이어서 발행할 수 있어요.');
      return;
    }
    if ((window as any).stopFullAutoPublish === true) {
      appendLog('⏹️ 사용자가 다중계정 발행을 중지했습니다.');
      return;
    }
    const accountId = selectedAccountIds[i];

    try {
      // 계정 정보 가져오기
      const allAccounts = await window.api.getAllBlogAccounts();
      const account = allAccounts.accounts?.find((a: any) => a.id === accountId);

      if (!account) {
        appendLog(`❌ [${i + 1}/${selectedAccountIds.length}] 계정을 찾을 수 없습니다.`);
        failCount++;
        continue;
      }

      appendLog(`📝 [${i + 1}/${selectedAccountIds.length}] ${account.name} 계정 발행 시작...`);

      // 계정 자격 증명 가져오기
      const credResult = await window.api.getAccountCredentials(accountId);
      if (!credResult.success || !credResult.credentials) {
        appendLog(`❌ [${i + 1}/${selectedAccountIds.length}] ${account.name}: 계정의 네이버 아이디를 찾을 수 없습니다.`);
        failCount++;
        continue;
      }

      // 발행 옵션 구성
      // ✅ [2026-01-20] scheduleInterval, scheduleTime 추가 - 순차 예약 지원
      // 다중계정 전용 UI 또는 연속 발행 일괄 예약 설정 UI 참조
      const intervalEl = document.getElementById('unified-schedule-interval') ||
        document.getElementById('continuous-modal-schedule-interval');
      const intervalUnitEl = document.getElementById('unified-schedule-interval-unit') ||
        document.getElementById('continuous-modal-schedule-interval-unit');
      const timeEl = document.getElementById('unified-schedule-time') ||
        document.getElementById('continuous-modal-schedule-time');

      const intervalValue = parseInt((intervalEl as HTMLInputElement)?.value || '1');
      const intervalUnit = parseInt((intervalUnitEl as HTMLSelectElement)?.value || '360');  // 기본 6시간
      const scheduleIntervalValue = intervalValue * intervalUnit;
      // ✅ [2026-03-11 FIX] datetime-local에서 추출된 시간 → 별도 시간 DOM → 09:00 폴백 순으로 우선
      const scheduleTimeValue = scheduleTimeFromInput || (timeEl as HTMLInputElement)?.value || '09:00';

      // ✅ [2026-01-20] 랜덤 편차 On/Off 옵션 (체크박스 또는 기본값 true)
      const randomOffsetEl = document.getElementById('unified-schedule-random-offset') ||
        document.getElementById('continuous-modal-schedule-random-offset');
      const useRandomOffset = (randomOffsetEl as HTMLInputElement)?.checked ?? true;  // 기본값: 랜덤 사용

      console.log(`[다중계정] 순차 예약 간격: ${scheduleIntervalValue}분, 시작 시간: ${scheduleTimeValue}, 랜덤: ${useRandomOffset}`);

      // ✅ [2026-03-18 FIX] renderer에서 이미 생성된 이미지를 publishOptions에 포함
      // main.ts L5958 (직접 경로) + L5972 (preGeneratedContent 내부 경로) 양쪽 활성화
      const maImages = ImageManager.getAllImages();
      const normalizedImagesForMultiAccount = normalizePublishImageSequence(
        (window as any).currentStructuredContent,
        Array.isArray(maImages) ? maImages : [],
      )
        .map((img: any) => ({
          ...img,
          filePath: img?.filePath || img?.url || img?.previewDataUrl,
        }))
        .filter((img: any) => Boolean(img?.filePath));
      const selectedPreviousPost = readSelectedPreviousPostForPublish(
        mainSettings.contentMode,
        mainSettings.category || UnifiedDOMCache.getRealCategoryName?.() || UnifiedDOMCache.getRealCategory?.()
      );
      const multiPublishHashtags = parsePublishHashtagsWithManualPriority(
        mainSettings.generatedHashtags,
        (window as any).currentStructuredContent?.hashtags,
        mainSettings.keywords,
        preferredTitle,
      );

      const publishOptions = {
        blogId: account.blogId,
        categoryId: undefined,
        categoryName: account.settings?.category,
        postId: currentPostId || undefined,
        naverId: credResult.credentials.naverId,
        naverPassword: credResult.credentials.naverPassword,
        url: mainSettings.url,
        keywords: mainSettings.keywords,
        contentPolicyContext: (window as any).currentStructuredContent?.contentPolicyContext,
        title: preferredTitle || undefined,
        generator: mainSettings.generator,
        imageSource: mainSettings.imageSource,
        toneStyle: mainSettings.toneStyle,
        publishMode: mainSettings.publishMode,
        scheduleDate,
        scheduleTime: scheduleTimeValue,  // ✅ 예약 시간
        scheduleInterval: scheduleIntervalValue,  // ✅ 순차 예약 간격 (분)
        scheduleRandomOffset: useRandomOffset,  // ✅ 랜덤 편차 On/Off
        scheduleType,
        category: mainSettings.category, // ✅ 카테고리 전달
        useAiImage: mainSettings.useAiImage,
        createProductThumbnail: mainSettings.createProductThumbnail,
        contentMode: mainSettings.contentMode,
        affiliateLink: mainSettings.affiliateLink,
        // ✅ CTA 설정 (main 프로세스 경로에서도 동일하게 전달)
        skipCta,
        ctaPosition,
        ctas: skipCta ? [] : ctasUi,
        ctaText: skipCta ? '' : (ctasUi[0]?.text || ''),
        ctaLink: skipCta ? '' : (ctasUi[0]?.link || ''),
        ctaType: skipCta ? 'none' : (ctasUi.length > 0 ? 'custom' : (selectedPreviousPost.url || selectedPreviousPost.requestedUrl ? 'previous-post' : undefined)),
        ctaUrl: selectedPreviousPost.url || (skipCta ? '' : (ctasUi[0]?.link || '')),
        previousPostSelection: selectedPreviousPost.selection,
        previousPostRequestedUrl: selectedPreviousPost.requestedUrl,
        previousPostTitle: selectedPreviousPost.title || undefined,
        previousPostUrl: selectedPreviousPost.url || undefined,
        hashtags: multiPublishHashtags,
        preGeneratedContent: mainSettings.generatedContent ? {
          title: preferredTitle,
          content: mainSettings.generatedContent,
          hashtags: multiPublishHashtags.join(' ') || mainSettings.generatedHashtags,
          // ✅ [2026-02-21 FIX] structuredContent 포함하여 main.ts에서 selectedTitle 참조 가능
          structuredContent: (window as any).currentStructuredContent
            ? { ...(window as any).currentStructuredContent, hashtags: multiPublishHashtags }
            : undefined,
          // ✅ [2026-03-18 FIX] generatedImages를 preGeneratedContent 내부에도 포함
          // main.ts L5972: generatedImages = preGenerated.generatedImages || generatedImages
          generatedImages: normalizedImagesForMultiAccount.length > 0 ? normalizedImagesForMultiAccount : undefined,
        } : null,
        // ✅ [2026-03-18 FIX] 최상위에도 generatedImages 포함 (main.ts L5958 직접 경로)
        generatedImages: normalizedImagesForMultiAccount.length > 0 ? normalizedImagesForMultiAccount : undefined,
        // ✅ [2026-01-20] 프리셋 썸네일 정보 전달
        presetThumbnail: (window as any).maPresetThumbnail || undefined,
        presetThumbnailPath: (window as any).maPresetThumbnailPath || undefined,
        // ✅ [2026-03-18 FIX] BlogExecutor에서 payload.thumbnailPath를 참조하므로 직접 매핑
        thumbnailPath: (window as any).maPresetThumbnailPath || undefined,
      };

      // 발행 실행
      const result = await window.api.multiAccountPublish([accountId], resolveRendererPreviousPostPayload(publishOptions, () => loadGeneratedPosts()));

      if ((window as any).stopFullAutoPublish === true) {
        appendLog('⏹️ 사용자가 다중계정 발행을 중지했습니다.');
        return;
      }

      // The IPC reports the run (success: true) separately from this account's result (results[0]); reading only the
      // run flag logged every failed account as "발행 성공" and never reached the stop below.
      const accountResult = (result as { results?: Array<{ success?: boolean; message?: string; failureCode?: string; refusedBeforeStart?: boolean }> }).results?.[0];
      const accountMessage = accountResult?.message || result.message;
      if (result.success && accountResult?.success === true) {
        appendLog(`✅ [${i + 1}/${selectedAccountIds.length}] ${account.name}: 발행 성공!`);
        successCount++;
      } else {
        appendLog(`❌ [${i + 1}/${selectedAccountIds.length}] ${account.name}: ${accountMessage || '발행 실패'}`);
        failCount++;
        // Same rule as the main multi-account loop: a challenge or protection notice means this PC/IP is flagged and
        // stops the run; any other stop (login, connection, wrong account, unknown outcome) only skips this account.
        const accountStop = { code: accountResult?.failureCode, message: accountMessage };
        if (stopsAllAccounts(accountStop)) {
          appendLog('⏹️ 보호조치·본인확인이 감지되어 다중계정 발행을 멈춥니다. 계정 관리에서 확인한 뒤 다시 시작하세요.');
          break;
        }
        if (requiresAccountStop(accountStop)) {
          appendLog(`⏭️ ${describeAccountStop(extractAccountStopCode(accountStop)!, account.name)} 이 계정은 건너뛰고 다음 계정으로 이어갑니다.`);
          // Main refused the job before any browser opened: nothing touched Naver, so no interval is needed.
          if (accountResult?.refusedBeforeStart === true) continue;
        }
      }

      // 다음 계정 발행 전 대기 (마지막 계정 제외)
      if (i < selectedAccountIds.length - 1) {
        const waitSeconds = applySequentialMultiAccountJitter(intervalPolicy.safe, intervalPolicy.safe);
        appendLog(`⏳ 다음 계정까지 ${formatPublishInterval(waitSeconds)} 대기 중...`);
        const ok = await waitInterruptible(waitSeconds);
        if (!ok) {
          appendLog('⏹️ 사용자가 다중계정 발행을 중지했습니다.');
          return;
        }
      }

    } catch (error) {
      appendLog(`❌ [${i + 1}/${selectedAccountIds.length}] 오류: ${(error as Error).message}`);
      failCount++;
      if (stopsAllAccounts(error)) {
        appendLog('⏹️ 보호조치·본인확인이 감지되어 다중계정 발행을 멈춥니다. 계정 관리에서 확인한 뒤 다시 시작하세요.');
        break;
      }
      // An error is not a reason to open the next account immediately: keep the same interval as after a result.
      if (i < selectedAccountIds.length - 1) {
        const waitSeconds = applySequentialMultiAccountJitter(intervalPolicy.safe, intervalPolicy.safe);
        appendLog(`⏳ 다음 계정까지 ${formatPublishInterval(waitSeconds)} 대기 중...`);
        if (!(await waitInterruptible(waitSeconds))) {
          appendLog('⏹️ 사용자가 다중계정 발행을 중지했습니다.');
          return;
        }
      }
    }
  }

  appendLog(`🏁 다중계정 발행 완료: 성공 ${successCount}개, 실패 ${failCount}개`);

  // ✅ 다중계정 발행 완료 UI 업데이트
  modal.setProgress(100, '발행 완료');
  modal.addLog(`✨ 모든 작업이 완료되었습니다! (성공: ${successCount}, 실패: ${failCount})`);

  toastManager.success(`✅ 다중 계정 발행 완료! (성공: ${successCount}, 실패: ${failCount})`);

  // 성공 시 3초 후 모달 자동 닫기
  if (failCount === 0) {
    setTimeout(() => {
      modal.hide();
    }, 3000);
  }
}

// 반자동 발행 처리
function normalizeSemiAutoHeadingTitleLegacy(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/^\s{0,3}#{1,4}\s+/, '')
    .replace(/^\s*(?:소제목|제목|heading|section)\s*\d*\s*[:：.\-]\s*/i, '')
    .replace(/^\s*[\[(【]\s*(?:소제목|제목|heading|section)\s*\d*\s*[\])】]\s*/i, '')
    .replace(/^\s*\d{1,2}\s*[\).:：\-]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isSemiAutoHeadingCandidateLegacy(lines: string[], index: number): boolean {
  const raw = String(lines[index] || '').trim();
  if (!raw) return false;
  if (/^(?:#\S+\s*){2,}$/u.test(raw)) return false;
  if (/^(?:A|Q)\d?\s*[:：.]/i.test(raw)) return false;
  if (/^[-*•]\s+/.test(raw)) return false;

  const title = normalizeSemiAutoHeadingTitleLegacy(raw);
  if (title.length < 3 || title.length > 80) return false;
  if (/^(?:본문|해시태그|태그|요약|마무리)$/u.test(title)) return false;

  if (/^\s{0,3}#{1,4}\s+/.test(raw)) return true;
  if (/^\s*(?:소제목|제목|heading|section)\s*\d*\s*[:：.\-]/i.test(raw)) return true;
  if (/^\s*[\[(【]\s*(?:소제목|제목|heading|section)/i.test(raw)) return true;
  if (/^\s*\d{1,2}\s*[\).:：\-]\s+\S/.test(raw) && !/[.!。]\s*$/.test(title)) return true;

  const prevBlank = index === 0 || String(lines[index - 1] || '').trim().length === 0;
  const nextNonEmpty = lines.slice(index + 1).find((line) => String(line || '').trim().length > 0)?.trim() || '';
  const sentenceLike = /(?:습니다|합니다|했어요|돼요|입니다|이에요|예요|했다|였다|된다|이다|다)\.?$/u.test(title) || /[.!?。？！]\s*$/u.test(title);
  const startsLikeQuote = /^[“"'‘’]/u.test(title);
  const hasHeadingKeyword = /(?:이유|지점|부분|질문|핵심|무엇인가|방법|정리|비교|분석|후기|반응|오해|결론|포인트|순서|기준|원인|진짜|체크리스트|루틴)$/u.test(title);
  return prevBlank && nextNonEmpty.length > 0 && !sentenceLike && !startsLikeQuote && (title.length <= 34 || hasHeadingKeyword);
}

function extractSemiAutoHeadingsFromBodyLegacy(body: string): any[] {
  const lines = String(body || '').split(/\r?\n/);
  const matches: Array<{ lineIndex: number; title: string }> = [];
  const seen = new Set<string>();

  lines.forEach((line, index) => {
    if (!isSemiAutoHeadingCandidateLegacy(lines, index)) return;
    const title = normalizeSemiAutoHeadingTitleLegacy(line);
    const key = title.toLowerCase();
    if (!title || seen.has(key)) return;
    seen.add(key);
    matches.push({ lineIndex: index, title });
  });

  return matches.map((match, index) => {
    const next = matches[index + 1]?.lineIndex ?? lines.length;
    const content = lines
      .slice(match.lineIndex + 1, next)
      .join('\n')
      .trim();
    return {
      title: match.title,
      content,
      prompt: match.title,
      source: 'semi-auto:manual-body-heading',
    };
  });
}

/**
 * ✅ [2026-02-27 FIX] 편집된 본문에서 각 heading의 content를 재파싱
 * resolveRunOptions에서 structuredContent.bodyPlain이 payload.content보다 우선하므로
 * headings[].content도 편집된 본문과 동기화 필수
 */
function _reSyncHeadingsContentLegacy(headings: any[], editedBody: string): any[] {
  const canonical = resolveSemiAutoPublishStructure(editedBody, headings || [], {
    bodyIsAuthoritative: true,
  });
  if (canonical.orderLocked) return canonical.headings;

  if (!headings || !headings.length || !editedBody) return headings || [];

  // ✅ [2026-03-26 FIX] 1단계: heading title 위치 기반 재분할 시도
  const results = headings.map((h: any, i: number) => {
    if (!h?.title) return { ...h, _matched: false };
    const escaped = h.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = editedBody.match(new RegExp(escaped, 'i'));
    if (!match || match.index === undefined) {
      console.log(`[reSyncHeadingsContent] ⚠️ 소제목 매칭 실패: "${h.title.substring(0, 20)}..." → 원본 content 유지 위험!`);
      return { ...h, _matched: false };
    }
    const startIdx = match.index + match[0].length;
    let endIdx = editedBody.length;
    for (let j = i + 1; j < headings.length; j++) {
      if (!headings[j]?.title) continue;
      const nextEsc = headings[j].title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const nextMatch = editedBody.substring(startIdx).match(new RegExp(nextEsc, 'i'));
      if (nextMatch?.index !== undefined) { endIdx = startIdx + nextMatch.index; break; }
    }
    const newContent = editedBody.substring(startIdx, endIdx).trim();
    return { ...h, content: newContent, _matched: true };
  });

  // ✅ [2026-03-26 FIX] 2단계: 매칭 실패한 heading이 있으면 균등 분배 폴백
  const unmatchedCount = results.filter((r: any) => !r._matched && r.title).length;
  if (unmatchedCount > 0 && unmatchedCount === results.filter((r: any) => r.title).length) {
    const allHeadingsHaveContent = results
      .filter((r: any) => r.title)
      .every((r: any) => String(r?.content || '').trim().length > 0);

    if (allHeadingsHaveContent) {
      // 붙여넣기 분석에서 이미 소제목별 본문이 잡힌 경우, 표시용 소제목과
      // 원문 소제목이 달라져도 균등분할로 덮어쓰면 문단 순서가 섞인다.
      console.log(`[reSyncHeadingsContent] ✅ 모든 소제목 매칭 실패 - 기존 heading.content 보존 (${unmatchedCount}개)`);
      return results.map((r: any) => {
        const { _matched, ...rest } = r;
        return rest;
      });
    }

    // 모든 heading이 매칭 실패 → editedBody를 균등 분배
    console.log(`[reSyncHeadingsContent] ⚠️ 모든 소제목 매칭 실패 (${unmatchedCount}개) → 균등 분배 폴백`);
    const lines = editedBody.split('\n').filter((l: string) => l.trim().length > 0);
    const linesPerHeading = Math.max(1, Math.ceil(lines.length / headings.length));
    return results.map((r: any, i: number) => {
      if (!r.title) return r;
      const startLine = i * linesPerHeading;
      const endLine = Math.min(startLine + linesPerHeading, lines.length);
      const chunk = lines.slice(startLine, endLine).join('\n').trim();
      const { _matched, ...rest } = r;
      return { ...rest, content: chunk.length > 0 ? chunk : r.content };
    });
  }

  // _matched 내부 플래그 제거 후 반환
  return results.map((r: any) => {
    const { _matched, ...rest } = r;
    return rest;
  });
}

// [2026-11-11] Same bundle scope (codexReferenceImageList.ts): a re-created copy of the SAME post keeps the Codex reference photos.
declare function inheritCodexReferenceKey(previous: unknown, next: unknown): string;

// [2026-10-21] options.ldbAutoDraft: LDB 자동 임시저장(무인). 확인창·알림 대신 오류로 멈추고, 임시저장 외 모드는 거부한다.
export async function handleSemiAutoPublish(options: { ldbAutoDraft?: boolean } = {}): Promise<any> {
  const { title, content, ready } = readSemiAutoEditorDraft();
  if (!ready && options.ldbAutoDraft) throw new Error('제목과 본문이 비어 있어 자동 임시저장을 하지 않았습니다.');
  if (!ready) {
    (window as any).updatePublishButtonVisibility?.();
    alert('제목과 본문을 모두 입력해주세요.');
    return;
  }

  (window as any).currentAutomationMode = 'semi-auto';
  (window as any).__semiAutoPasteRevision = Number((window as any).__semiAutoPasteRevision || 0) + 1;
  const semiPipelineCfg = resolvePipelineConfig('full-auto');
  const hashtagsStr = (document.getElementById('unified-generated-hashtags') as HTMLInputElement)?.value?.trim();
  let structuredContent = (window as any).currentStructuredContent;
  if (!structuredContent) {
    structuredContent = {
      selectedTitle: title,
      bodyPlain: content,
      content,
      hashtags: parsePublishHashtags(hashtagsStr),
      headings: extractSemiAutoHeadingsFromBody(content),
      toneStyle: (document.getElementById('unified-tone-style') as HTMLInputElement)?.value || 'friendly'
    };
    (window as any).currentStructuredContent = structuredContent;
    currentStructuredContent = structuredContent;
    const postId = saveGeneratedPost(structuredContent, false, { category: UnifiedDOMCache.getRealCategory() });
    if (postId) {
      currentPostId = postId;
      appendLog('💾 직접 입력한 원고가 자동으로 저장되었습니다.');
    }
  }

  // ✅ [2026-02-27 FIX] 수정된 콘텐츠로 structuredContent 업데이트
  // Smoking Gun: resolveRunOptions에서 structured?.bodyPlain이 payload.content보다 우선
  // 따라서 여기서 bodyPlain을 반드시 최신 편집 내용으로 업데이트해야 함
  const visibleSemiAutoHashtags = (document.getElementById('unified-generated-hashtags') as HTMLInputElement | null)?.value;
  const publishHashtags = parsePublishHashtagsWithManualPriority(
    visibleSemiAutoHashtags || hashtagsStr,
    structuredContent?.hashtags,
  );

  const existingSemiAutoHeadings = Array.isArray(structuredContent.headings) ? structuredContent.headings : [];
  // [2026-08-23] 이미지가 걸린 소제목을 구조 복구의 마지막 근거로 넘긴다.
  //   실측 사고: 이미지 3장을 만들어 붙였는데 소제목 추출이 0개가 되면서 본문이 통짜로 들어갔고,
  //   에디터 이미지 컴포넌트가 0개인 채 발행됐다.
  //
  // [2026-08-30] 썸네일은 소제목이 아니라 "제목"과 매칭된다.
  //   실제 코드(main.ts): 전용 썸네일은 `heading: title || '🖼️ 썸네일'` 로 만들어진다.
  //   즉 썸네일의 heading 은 보통 글 제목이고 '🖼️ 썸네일' 은 제목이 없을 때의 폴백이다.
  //   그래서 본문 앵커에서 빼야 할 것은 "이름이 썸네일류" + "글 제목과 같은 것" 두 가지다.
  //   반대로 isThumbnail 플래그만 보고 빼면 안 된다 — 사용자가 본문 소제목 이미지를 대표
  //   이미지로 고르면 그 이미지에도 플래그가 붙어(normalizePublishImageSequence) 멀쩡한
  //   본문 앵커를 잃는다. 플래그는 "자리가 필요한 이미지 수"를 셀 때만 쓴다.
  const postTitleForImages = String(title || '').trim();
  const isThumbnailHeading = (name: string): boolean =>
    isNonBodyImageHeading(name) || (postTitleForImages.length > 0 && name === postTitleForImages);

  const semiAutoImageTitles = (() => {
    try {
      const all = typeof ImageManager !== 'undefined' ? ImageManager.getAllImages() : [];
      const anchors: string[] = [];
      const seen = new Set<string>();
      let bodySlotImages = 0;
      for (const image of Array.isArray(all) ? all : []) {
        const name = String(image?.heading || '').trim();
        if (!name) continue;
        const thumbnailLike = isThumbnailHeading(name);
        if (!thumbnailLike && image?.isThumbnail !== true) bodySlotImages += 1;
        if (thumbnailLike || seen.has(name)) continue;
        seen.add(name);
        anchors.push(name);
      }
      return { anchors, bodySlotImages };
    } catch {
      return { anchors: [] as string[], bodySlotImages: 0 };
    }
  })();
  const imageHeadingTitles: string[] = semiAutoImageTitles.anchors;
  const bodySlotImageCount = semiAutoImageTitles.bodySlotImages;
  const semiAutoPublishStructure = resolveSemiAutoPublishStructure(content, existingSemiAutoHeadings, {
    bodyIsAuthoritative: true,
    // 이미지 관리와 같은 소제목을 유지하고 일반 본문을 발행 시 새 소제목으로 승격하지 않는다.
    preferKnownHeadings: true,
    existingIntroduction: structuredContent.introduction || '',
    imageHeadingTitles,
    // [2026-09-10] 소제목 패널에서 직접 지정했으면 본문 표기가 이긴다 — 복구 사다리가 옛 제목으로 되돌리지 못한다.
    bodyMarkupIsAuthoritative: structuredContent.headingsLockedByUser === true,
  });
  const resolvedSemiAutoHeadings = semiAutoPublishStructure.headings;
  appendLog(
    `🧾 발행 구조: 소제목 ${resolvedSemiAutoHeadings.length}개 (${semiAutoPublishStructure.strategy})`
    + ` · 준비된 이미지 소제목 ${imageHeadingTitles.length}개 (본문 자리 필요 ${bodySlotImageCount}개)`,
  );

  // 이미지를 만들어 뒀는데 넣을 자리가 하나도 없으면 조용히 텍스트만 내보내지 않는다.
  // 사용자가 이미 비용과 시간을 쓴 결과물이 사라지는 경우라, 발행 여부는 사용자가 정한다.
  if (resolvedSemiAutoHeadings.length === 0 && bodySlotImageCount > 0 && options.ldbAutoDraft) {
    throw new Error(`이미지 ${bodySlotImageCount}개를 넣을 소제목을 찾지 못해 자동 임시저장을 멈췄습니다. 앱에서 확인 후 직접 저장해 주세요.`);
  }
  if (resolvedSemiAutoHeadings.length === 0 && bodySlotImageCount > 0) {
    const proceed = window.confirm(
      `⚠️ 이미지 ${bodySlotImageCount}개가 준비돼 있는데, 본문에서 넣을 자리(소제목)를 찾지 못했습니다.\n\n`
      + '이대로 발행하면 이미지 없이 글만 올라갑니다.\n\n'
      + '확인 = 이미지 없이 그대로 발행 / 취소 = 발행 중단',
    );
    if (!proceed) {
      appendLog('🛑 발행 중단: 이미지를 넣을 소제목을 찾지 못했습니다. 본문의 소제목 줄을 확인해주세요.');
      return;
    }
    appendLog('⚠️ 사용자 확인 후 이미지 없이 발행을 계속합니다.');
  }

  const updatedStructuredContent = {
    ...structuredContent,
    selectedTitle: title,
    bodyPlain: content,
    content: content,
    hashtags: publishHashtags,
    // ✅ [2026-02-27 FIX] 소제목 content를 편집된 본문에서 재파싱 (이미지-소제목 매칭 정확도)
    headings: resolvedSemiAutoHeadings,
    introduction: semiAutoPublishStructure.introduction,
    conclusion: '',
    // ✅ [2026-03-26 FIX] 사용자 수정 플래그 명시적 설정 — spread에만 의존 금지
    // applyStructuredContent에서 이 플래그로 heading.content 직접 사용 분기가 결정됨
    _bodyManuallyEdited: true,
    _manualSectionOrderLocked: semiAutoPublishStructure.orderLocked,
    _manualStructureStrategy: semiAutoPublishStructure.strategy,
  };

  // ✅ [2026-03-26 DEBUG] 반자동 발행 데이터 무결성 검증 로그
  console.log('[handleSemiAutoPublish] ✅ DOM 수정 내용 반영 확인:', {
    domTitle: title?.substring(0, 30),
    domContentLen: content?.length,
    domContentStart: content?.substring(0, 50),
    structuredTitle: updatedStructuredContent.selectedTitle?.substring(0, 30),
    structuredBodyPlainLen: updatedStructuredContent.bodyPlain?.length,
    _bodyManuallyEdited: updatedStructuredContent._bodyManuallyEdited,
    headingsCount: updatedStructuredContent.headings?.length,
    headingsContentLens: updatedStructuredContent.headings?.map((h: any) => ({ t: h.title?.substring(0, 15), len: h.content?.length || 0 })),
  });

  // ✅ [2026-02-27 FIX] 전역 변수 즉시 업데이트 (핵심!)
  // 다중계정 발행 시 handleMultiAccountPublish가 (window).currentStructuredContent를 읽으므로
  // 여기서 업데이트하지 않으면 stale bodyPlain이 resolveRunOptions에서 우선 적용됨
  // The edited copy is the same article: it keeps the identity (and so the Codex reference photos) of the one it was made from.
  if (typeof inheritCodexReferenceKey === 'function') inheritCodexReferenceKey(structuredContent, updatedStructuredContent);
  (window as any).currentStructuredContent = updatedStructuredContent;
  currentStructuredContent = updatedStructuredContent;

  // ✅ 업데이트된 콘텐츠 다시 저장
  saveGeneratedPost(updatedStructuredContent, true);

  if (updatedStructuredContent.headings && updatedStructuredContent.headings.length > 0) {
    appendLog(`📑 소제목 ${updatedStructuredContent.headings.length}개가 포함되어 있습니다.`);
  }

  appendLog('🔧 반자동 발행 시작: 수정된 콘텐츠로 발행');

  // ✅ 이미지 가져오기 (우선순위: ImageManager > 전역 변수 generatedImages > window.imageManagementGeneratedImages)
  let imageManagementImages: any[] = [];

  // ✅ 디버깅: 이미지 소스 상태 확인
  console.log('[SemiAuto] ImageManager.imageMap 크기:', ImageManager.imageMap.size);
  console.log('[SemiAuto] ImageManager.getAllImages():', ImageManager.getAllImages());
  console.log('[SemiAuto] 전역 generatedImages:', generatedImages?.length);
  console.log('[SemiAuto] window.imageManagementGeneratedImages:', (window as any).imageManagementGeneratedImages?.length);

  // 1. ImageManager에서 이미지 가져오기 (가장 우선)
  const imageManagerImages = ImageManager.getAllImages();
  if (imageManagerImages && imageManagerImages.length > 0) {
    imageManagementImages = [...imageManagerImages]; // 복사본 사용
    appendLog(`🖼️ ImageManager에서 ${imageManagementImages.length}개의 이미지를 가져왔습니다.`);
    imageManagementImages.forEach((img, i) => {
      console.log(`[SemiAuto] ImageManager 이미지 ${i}:`, img.heading, img.filePath?.substring(0, 50));
    });
  }

  // 2. 전역 변수 generatedImages에서 가져오기
  if (imageManagementImages.length === 0 && generatedImages && generatedImages.length > 0) {
    imageManagementImages = [...generatedImages]; // 복사본 사용
    appendLog(`🖼️ 전역 generatedImages에서 ${imageManagementImages.length}개의 이미지를 가져왔습니다.`);
  }

  // 3. window.imageManagementGeneratedImages에서 가져오기
  if (imageManagementImages.length === 0 && (window as any).imageManagementGeneratedImages && (window as any).imageManagementGeneratedImages.length > 0) {
    imageManagementImages = [...(window as any).imageManagementGeneratedImages]; // 복사본 사용
    appendLog(`🖼️ window.imageManagementGeneratedImages에서 ${imageManagementImages.length}개의 이미지를 가져왔습니다.`);
  }

  if (imageManagementImages.length > 0) {
    appendLog(`✅ 총 ${imageManagementImages.length}개의 이미지를 발행에 사용합니다.`);
    appendLog(`📋 이미지 목록:`);
    imageManagementImages.forEach((img: any, idx: number) => {
      const provider = img.provider || 'unknown';
      const heading = img.heading || '제목 없음';
      const filePath = img.filePath || img.url || 'N/A';
      appendLog(`   [${idx + 1}] ${heading} (${provider}) - ${filePath.substring(0, 60)}...`);
    });

    // ✅ [2026-02-12 P1 FIX #22] 발행 직전 sync → syncGlobalImagesFromImageManager 통합
    // ImageManager에도 동기화 (ImageManager가 비어있는 경우에만)
    // ✅ [2026-02-24 FIX] ImageManager가 비어있든 아니든 항상 최신 상태로 동기화
    // 사용자가 이미지를 수정했을 수 있으므로 항상 덮어쓰기
    //
    // ✅ [2026-04-18 FIX] 썸네일 누락 버그 수정
    //    이전 버그: setImage는 index 0만 교체하는 API — 같은 heading에 여러 이미지가 있으면
    //    두 번째 setImage 호출이 index 0(=썸네일)을 덮어써서 썸네일 소실
    //    (hydrateImageManager가 썸네일을 첫 소제목으로 remap한 뒤 이 루프가 실행되면 발생)
    //    예: [남.png(썸네일), 남1.png(heading1)] → setImage(남.png) → setImage(남1.png)
    //        → imageMap = [남1.png, 남1.png] 썸네일 사라짐
    //    수정: heading별로 그룹핑 후 list 전체를 atomic하게 교체
    {
      const byHeading = new Map<string, any[]>();
      imageManagementImages.forEach((img: any) => {
        const heading = img.heading || img.title || '';
        if (!heading) return;
        const list = byHeading.get(heading) || [];
        list.push(img);
        byHeading.set(heading, list);
      });
      // [SPEC-STABILITY-2026 R4-2] 4.4: a heading that matches nothing in the
      // current document must NOT be force-set under a guessed key — that is
      // how a stale image lands on the wrong heading. Skip it loudly.
      const currentHeadingNorms = new Set<string>(
        (Array.isArray(ImageManager.headings) ? ImageManager.headings : []).map((h: any) => {
          const t = typeof h === 'string' ? h : (h?.title || '');
          return normalizeHeadingKeyForVideoCache(String(t).trim());
        }).filter(Boolean)
      );
      byHeading.forEach((imgs, heading) => {
        const titleKey = ImageManager.resolveHeadingKey(heading);
        const isThumb = titleKey === '🖼️ 썸네일' || titleKey === '썸네일'
          || imgs.some((img: any) => img?.isThumbnail === true);
        const titleNorm = normalizeHeadingKeyForVideoCache(String(titleKey).trim());
        const matched = isThumb
          || ImageManager.imageMap.has(titleKey)
          || (titleNorm && currentHeadingNorms.has(titleNorm));
        if (!matched) {
          appendLog(`⚠️ [R4] "${String(heading).substring(0, 30)}" — 현재 소제목과 매칭 실패, 발행 동기화에서 제외 (오배정 방지)`);
          return;
        }
        const normalized = imgs.map((img: any) => ({
          ...img,
          heading: titleKey,
          timestamp: typeof img?.timestamp === 'number' ? img.timestamp : Date.now(),
        }));
        ImageManager.imageMap.set(titleKey, normalized);
        ImageManager.unsetHeadings.delete(titleKey);
      });
      try { ImageManager.syncGeneratedImagesArray(); } catch { /* ignore */ }
      appendLog(`🔗 ImageManager에 ${imageManagementImages.length}개 이미지 동기화 완료 (heading별 atomic 교체)`);
    }
    try { syncGlobalImagesFromImageManager(); } catch { /* ignore */ }
  } else {
    appendLog(`ℹ️ 이미지가 없습니다. 반자동 발행은 이미지 없이 진행할 수 있습니다.`);
  }

  // 발행 데이터 구성
  const imageSource = UnifiedDOMCache.getImageSource();
  // ✅ [2026-04-18 FIX] SSOT 헬퍼 사용 — DOM 체크박스 + localStorage.textOnlyPublish + headingImageMode=none 통합 체크
  //    이전 버그: DOM만 읽어서 모달 "텍스트만 발행" 체크만 했을 때 formData.skipImages=false → nano-banana 실행 → 650원 과금
  let skipImages = (window as any).isImageSkipEnabled?.() === true
    || (document.getElementById('unified-skip-images') as HTMLInputElement)?.checked || false;

  const ctasUi = readUnifiedCtasFromUi();
  const skipCtaCheckbox = document.getElementById('unified-skip-cta') as HTMLInputElement;
  const skipCta = skipCtaCheckbox?.checked || false; // ✅ CTA 없이 발행 체크박스
  const publishMode = (document.getElementById('unified-publish-mode') as HTMLInputElement)?.value || 'publish';
  console.log('[PublishingHandlers] 🔍 발행 모드 읽기 (semiAuto):', publishMode);
  // 자동 임시저장은 실행 직전에도 임시저장 모드여야 한다(fail closed).
  if (options.ldbAutoDraft && publishMode !== 'draft') throw new Error('발행 방식이 임시저장이 아니어서 자동 저장을 멈췄습니다.');
  const scheduleDate = publishMode === 'schedule' ? getScheduleDateFromInput('unified-schedule-date') : undefined;
  // ✅ [2026-03-17 FIX] scheduleTime 명시적 추출 (datetime-local에서 시간 부분)
  let scheduleTime: string | undefined;
  if (publishMode === 'schedule') {
    const rawVal = (document.getElementById('unified-schedule-date') as HTMLInputElement)?.value;
    if (rawVal?.includes('T')) {
      scheduleTime = rawVal.split('T')[1]?.substring(0, 5);
    }
  }
  // [2026-07-30] 예약 시간 미입력 사전 차단 — 없으면 발행 파이프라인 끝까지 간 뒤
  // 정책 게이트에서 BLOCK_INVALID_SCHEDULE_DATE로 죽는다. 여기서 바로 알려준다.
  if (publishMode === 'schedule' && !scheduleDate) {
    alert('⏰ 예약발행을 선택했지만 예약 시간이 비어 있습니다.\n\n"예약 시간 설정"에서 날짜와 시간을 먼저 입력해주세요.');
    return;
  }
  const scheduleType = publishMode === 'schedule' ? ((document.getElementById('unified-schedule-type') as HTMLSelectElement)?.value as 'app-schedule' | 'naver-server' || 'naver-server') : undefined;

  // ✅ 디버깅: 이미지 관리 이미지 확인
  console.log('[handleSemiAutoPublish] generatedImages:', generatedImages);
  console.log('[handleSemiAutoPublish] imageManagementImages:', imageManagementImages);
  console.log('[handleSemiAutoPublish] imageManagementImages.length:', imageManagementImages.length);

  // ✅ CTA 자동 생성 (skipCta가 false인 경우만)
  let finalCtaText = '';
  let finalCtaLink = '';
  let hasManualCta = false;

  if (!skipCta) {
    const autoCTA = generateAutoCTA(title, '');

    // 수동 입력된 CTA가 있으면 우선 사용
    const manualCtaText = ctasUi[0]?.text || readManualCtaText(document.getElementById('unified-cta-text') as HTMLInputElement | null, document.getElementById('unified-cta-link') as HTMLInputElement | null);
    const manualCtaLink = ctasUi[0]?.link || readManualCtaLink(document.getElementById('unified-cta-link') as HTMLInputElement | null);

    hasManualCta = Boolean(manualCtaLink);
    finalCtaText = manualCtaText || (autoCTA.ctaLink ? autoCTA.ctaText : '');
    finalCtaLink = manualCtaLink || autoCTA.ctaLink;

    if (finalCtaLink) {
      appendLog(`✅ CTA 자동 포함: "${finalCtaText}" → ${finalCtaLink.substring(0, 50)}...`);
    } else {
      appendLog(`ℹ️ 자동으로 연결할 이전 글이 없습니다. 직접 입력한 CTA가 있으면 그대로 포함합니다.`);
    }
  } else {
    appendLog(`🚫 CTA 없이 발행 옵션이 선택되었습니다.`);
  }

  // ✅ CTA 위치 고정
  const ctaPosition = (document.getElementById('unified-cta-position') as HTMLSelectElement | null)?.value || 'bottom';
  // [v2.11.206] 사진 모드에서 미리 확정해 둔 장소 (안 골랐으면 null)
  const pickedPlacesForPublish: Array<{ name: string; address?: string; position?: string }> =
    (window as any).readPickedPlaces?.() || [];
  const pickedPlaceForPublish = pickedPlacesForPublish[0] || null;
  /*
   * [2026-09-09] 장소가 몇 곳 실려 나가는지 로그 파일에 남긴다.
   *
   * 사장님 실측 "2번째 3번째 장소가 본문에 삽입이 안 됩니다" 를 볼 때, 발행 로그에는
   * 계획 결과("1곳 배치 계획")만 있고 picker 가 몇 곳을 넘겼는지는 흔적이 없었다.
   * picker 에서 사라진 것인지 애초에 한 곳만 담긴 것인지 구분할 방법이 없어 추측만 남는다.
   */
  appendLog(`🗺️ [장소 확인] 선택된 장소 ${pickedPlacesForPublish.length}곳${pickedPlacesForPublish.length > 0 ? `: ${pickedPlacesForPublish.map((p) => p.name).join(', ')}` : ''}`);
  // [2026-11-25] Fields are empty after an app restart — fall back to the link the article carries,
  //   and stop (never silently go SEO) when a shopping-connect article has no link anywhere.
  const semiAutoSavedPost = (() => {
    try {
      const postId = currentPostId || updatedStructuredContent?._postId;
      return postId ? (loadGeneratedPosts() || []).find((p: any) => p?.id === postId) || null : null;
    } catch {
      return null;
    }
  })();
  const semiAutoAffiliateDecision = resolveSemiAutoAffiliatePublish({
    typedAffiliateLink: (document.getElementById('shopping-connect-affiliate-link') as HTMLInputElement)?.value,
    sourceUrl: (document.querySelector('.unified-url-input') as HTMLInputElement)?.value,
    uiContentMode: (document.getElementById('unified-content-mode') as HTMLInputElement)?.value,
    structuredContent: updatedStructuredContent,
    savedPost: semiAutoSavedPost,
  });
  if (semiAutoAffiliateDecision.source === 'post') {
    appendLog(`🔗 글에 저장된 제휴 링크로 발행합니다: ${String(semiAutoAffiliateDecision.affiliateLink).substring(0, 50)}...`);
  }
  if (semiAutoAffiliateDecision.blocked) {
    if (options.ldbAutoDraft) throw new Error('쇼핑커넥트 글인데 제휴 링크가 없어 자동 임시저장을 멈췄습니다.');
    const publishWithoutLink = window.confirm(
      '⚠️ 이 글은 쇼핑커넥트(제휴) 모드로 만들어졌는데, 쓸 제휴 링크가 없습니다.\n\n'
      + '이대로 발행하면 제휴 링크 없이 일반 글로 올라갑니다.\n\n'
      + '확인 = 링크 없이 일반 글로 발행 / 취소 = 발행 중단 (제휴 링크 칸에 링크를 넣고 다시 발행)',
    );
    if (!publishWithoutLink) {
      appendLog('🛑 발행 중단: 쇼핑커넥트 글인데 제휴 링크가 없습니다. 제휴 링크 칸에 링크를 넣고 다시 발행해주세요.');
      return;
    }
    appendLog('⚠️ 사용자 확인 후 제휴 링크 없이 일반 글로 발행합니다.');
  }
  const semiAutoAffiliateLink = semiAutoAffiliateDecision.affiliateLink;
  const semiAutoContentMode = semiAutoAffiliateDecision.blocked
    ? semiAutoAffiliateDecision.plainContentMode
    : semiAutoAffiliateDecision.contentMode;
  const selectedPreviousPost = readSelectedPreviousPostForPublish(
    semiAutoContentMode,
    UnifiedDOMCache.getRealCategoryName?.() || UnifiedDOMCache.getRealCategory?.()
  );
  const linkPreviousPostChecked = (document.getElementById('unified-link-previous-post') as HTMLInputElement | null)?.checked === true;

  // ✅ 이미지 객체 정규화: main 프로세스에서 filePath가 없으면 드랍될 수 있어서 여기서 보강
  const normalizedImagesForPublish = normalizePublishImageSequence(
    updatedStructuredContent,
    Array.isArray(imageManagementImages) ? imageManagementImages : [],
  )
    .map((img: any) => {
      const filePath = img?.filePath || img?.url || img?.previewDataUrl;
      return {
        ...img,
        filePath,
      };
    })
    .filter((img: any) => Boolean(img?.filePath));

  if (!skipImages && normalizedImagesForPublish.length === 0) {
    skipImages = true;
    appendLog('ℹ️ 반자동 발행: 준비된 이미지가 없어 이미지 없이 발행합니다. [semi-auto:text-only-when-no-images]');
  }

  const formData: any = {
    ...captureRendererPublicationScope({}),
    mode: 'semi-auto',
    generator: UnifiedDOMCache.getGenerator(), // ✅ [2026-02-22 FIX] perplexity 지원
    targetAge: 'all',
    toneStyle: (document.getElementById('unified-tone-style') as HTMLInputElement)?.value || 'friendly',
    imageSource,
    skipImages,
    publishMode,
    scheduleDate,
    scheduleTime,
    scheduleType,
    structuredContent: updatedStructuredContent,
    // ✅ [2026-03-26 FIX] 최상위 title/content redundancy — structuredContent 파싱 실패 시 폴백
    title: title,
    content: content,
    // ✅ 이미지 전달 (호환)
    imageManagementImages: normalizedImagesForPublish,
    generatedImages: normalizedImagesForPublish,
    // ✅ CTA 설정
    ctaText: finalCtaText,
    ctaLink: finalCtaLink,
    ctas: skipCta ? [] : (ctasUi.length > 0 ? ctasUi : (finalCtaText ? [{ text: finalCtaText, link: finalCtaLink || undefined }] : [])),
    ctaPosition: ctaPosition, // ✅ CTA 위치 추가
    // ✅ [v2.11.206] 앱에서 미리 확정한 장소 — 안 골랐으면 전부 빈 값이라 삽입 자체가 없다.
    placeName: pickedPlaceForPublish?.name || '',
    placeAddress: pickedPlaceForPublish?.address || '',
    placePosition: pickedPlaceForPublish?.position || 'auto',
    places: pickedPlacesForPublish,
    ctaType: linkPreviousPostChecked ? 'previous-post' : (hasManualCta ? 'custom' : (selectedPreviousPost.url || selectedPreviousPost.requestedUrl ? 'previous-post' : undefined)),
    ctaUrl: selectedPreviousPost.url || finalCtaLink || undefined,
    previousPostSelection: selectedPreviousPost.selection,
    previousPostRequestedUrl: selectedPreviousPost.requestedUrl,
    previousPostTitle: selectedPreviousPost.title || undefined,
    previousPostUrl: selectedPreviousPost.url || undefined,
    hashtags: publishHashtags,
    generatedHashtags: publishHashtags.join(' '),
    skipCta: skipCta, // ✅ 체크박스 값 반영
    categoryName: UnifiedDOMCache.getRealCategoryName(), // ✅ [2026-02-11 FIX] 카테고리 이름(text) 전달
    // ✅ [2026-02-19] 반자동: 제휴링크 자동 감지 (URL 필드에서 자동 감지)
    affiliateLink: semiAutoAffiliateLink || '',
    // [2026-11-25] Same "thumbnail copy" setting full-auto reads (pipelineCfg.image.thumbnailTextInclude).
    includeThumbnailText: semiPipelineCfg.image.thumbnailTextInclude,
    contentMode: semiAutoContentMode
  };

  console.log('[handleSemiAutoPublish] formData.imageManagementImages:', formData.imageManagementImages);
  console.log('[handleSemiAutoPublish] formData.imageManagementImages.length:', formData.imageManagementImages?.length);

  // ✅ [2026-02-16 FIX] 이미 로드된 이미지가 있으면 API 키 체크 불필요 (저장된 이미지 사용)
  const currentImageSource = formData.imageSource;
  const hasPreloadedImages = normalizedImagesForPublish.length > 0;
  if (!skipImages && !hasPreloadedImages && currentImageSource !== 'saved' && currentImageSource !== 'collected') {
    if (currentImageSource === 'openai-image') {
      const config = await window.api.getConfig();
      if (!((config as any)?.openaiImageApiKey || (config as any)?.openaiApiKey)) {
        alert('OpenAI Image API 키가 설정되지 않았습니다. 환경설정에서 API 키를 입력해주세요.');
        return;
      }
    }
  }

  // ✅ [2026-03-11] 발행 직전 ADB IP 변경 (반자동)
  try {
    const adbEnabled = semiPipelineCfg.safety.adbIpChangeEnabled;
    if (adbEnabled) {
      appendLog('📱 ADB 비행기모드 IP 변경 중...');
      const adbResult = await (window as any).api.adbChangeIp(5);
      if (adbResult.success) {
        appendLog(`✅ IP 변경 완료: ${adbResult.oldIp} → ${adbResult.newIp}`);
      } else {
        appendLog(`⚠️ IP 변경 실패: ${adbResult.message}`);
      }
    }
  } catch (adbErr) {
    console.error('[SemiAutoPublish] ADB IP 변경 오류:', adbErr);
    appendLog(`⚠️ ADB IP 변경 오류: ${(adbErr as Error).message}`);
    // IP 변경 실패해도 발행은 계속 진행
  }

  // 자동화 실행
  // ✅ [2026-04-18 FIX] 결과 반환 (배치 multi-account publish가 await로 결과 받도록)
  return await executeUnifiedAutomation(formData);
}
