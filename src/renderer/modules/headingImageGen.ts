// ============================================
// 소제목 이미지 생성 모듈 (Heading Image Generation)
// modules/headingImageGen.ts
// ============================================
import { imgSyncBlockLocalFolderGeneration } from './imageSettingsSyncUi.js';
import { resolveSectionContentForImage } from '../../image/contextualImagePrompt.js';
import { buildHeadingImageContext, looksLikeUntranslatedPrompt } from './headingImageContext.js';
import { createShoppingCollectedPublishImages } from '../../image/shoppingReferenceGeneration.js';
import { getSubImageMode } from '../utils/subImageMode.js';
import { collectImageTabUrlImages } from '../utils/shoppingCollectToPool.js';
import { beginImagePreviewBatch, endImagePreviewBatch, setImagePreviewBatchSlot } from './imagePreviewBatch.js';
import { hideAppProgressModal, showAppProgressModal } from '../utils/appProgressModal.js';
import { extractSemiAutoDocumentFromBody } from '../utils/semiAutoHeadingExtractor.js';
import { attachImagePickerPreview } from './imagePickerPreview.js';
import { gsPrefetchBatchProvider, gsPrefetchBodyIndexes, gsPrefetchLabel, gsPrefetchMatchImages } from '../../image/fullAuto/gensparkBodyPrefetch.js';
import { COLLECT_JOB_TIMEOUT_MS } from '../../image/fullAuto/collectPhotosJob.js';
import { codexUserReferenceOptions, describeCodexReferenceReflectionNow } from '../utils/codexReferenceImageList.js';
import { refreshCodexReferenceImages, reportCodexReferenceFailure } from './codexReferenceImages.js';
import { photoCheckRetryLoop } from './photoCheckChoice.js';
import { generationStopIsEngineLevelError, generationStopRememberMuseImage } from './generationStopImages.js';
 

// --- Global declarations (exposed by renderer.ts via window) ---
declare const toastManager: { success: (msg: string) => void; error: (msg: string) => void; warning: (msg: string) => void; info: (msg: string) => void };
declare const ImageManager: {
  getAll: () => any[];
  getAllImages: () => any[];
  setAll: (imgs: any[]) => void;
  add: (img: any) => void;
  addImage: (key: string, img: any) => void;
  clear: () => void;
  count: () => number;
  headings: any[];
  setImage: (key: string | number, img: any) => void;
  getImage: (key: string | number) => any;
  getImages: (key: string) => any[];
  hasImage: (key: string | number) => boolean;
  removeImage: (key: string) => void;
  removeImageAtIndex: (key: string, index: number) => void;
  setHeadings: (headings: any[]) => void;
  resolveHeadingKey: (title: string) => string;
  syncAllPreviews: () => void;
  syncGeneratedImagesArray: () => void;
  setPrimaryImageByKey: (headingTitle: string, imageKey: string) => void;
  getAiMarkOverride: (headingTitle: string) => string;
  setAiMarkOverride: (headingTitle: string, override: string) => void;
  imageMap: Map<string, any[]>;
  unsetHeadings: Set<string>;
};
declare const appendLog: (msg: string, target?: string) => void;
// [v2.11.140] 이미지관리탭 Flow 구독 사전 가드 (openaiImageGuard.ts — 인라인 번들 동일 스코프)
declare function checkFlowSubscription(imageSource: string): Promise<{ block: boolean; reason?: string }>;
// [이슈 끝판왕 수집] issueCollectMode.ts — 인라인 번들 동일 스코프
declare function imageSlotPutGenerated(manager: any, heading: string, image: any): void;
declare function runIssueEndgameCollect(searchKeyword: string, appendLogFn: (msg: string) => void, opts?: { onlyEmptyHeadings?: boolean }): Promise<number>;
// [공식문서 캡처] docCaptureMode.ts — 인라인 번들 동일 스코프
declare function injectDocCaptureModeUI(): void;
declare function isDocCaptureModeEnabled(): boolean;
declare function runDocCaptureCollect(searchKeyword: string, appendLogFn: (msg: string) => void): Promise<number>;
declare let generatedImages: any[];
declare let currentStructuredContent: any;
declare let currentPostId: string | null;
declare let thumbnailGenerator: any;
declare const ThumbnailGenerator: new () => any;
declare const EnhancedApiClient: { getInstance: () => any };
declare const UnifiedDOMCache: { getGenerator: () => any };
declare const escapeHtml: (str: string) => string;
declare const toFileUrlMaybe: (url: string) => string;
declare function generateEnglishPromptForHeading(title: string, subtitle?: string, style?: string, context?: string): Promise<string>;
declare function getManualEnglishPromptOverrideForHeading(heading: string): string;
declare function clearManualEnglishPromptOverrideForHeading(heading: string): void;
declare function generateImagesWithCostSafety(options: any): Promise<any>;
// [2026-11-11] Same bundle scope (codexReferenceImageList.ts): a re-created copy of the SAME post keeps the Codex reference photos.
declare function inheritCodexReferenceKey(previous: unknown, next: unknown): string;
declare function readSelectedImageSource(): string;
declare function resolveImageRegenerateRoute(source: unknown): { kind: 'generate'; provider: string } | { kind: 'blocked'; message: string };
declare function buildImageRegenerateRequest(heading: string, prompt: string, stored?: any): { items: any[]; postTitle: string; isFullAuto: true; thumbnailTextInclude?: boolean; missingEnglishPrompt: boolean };
declare function takeThumbnailDirectorMeta(heading: string, imageUrl: string): Record<string, unknown>;
declare function readRawPipelineSettings(): { headingImageMode: string | null; thumbnailTextInclude: string | null; textOnlyPublish: string | null; imageStyle: string | null; imageRatio: string | null; thumbnailImageRatio: string | null; subheadingImageRatio: string | null; fullAutoImageSource: string | null; globalImageSource: string | null; imageFallbackPolicy: string | null; openaiImageModel: string | null };
declare function generateNanoBananaProImage(prompt: string): Promise<string>;
declare function isShoppingConnectModeActive(): boolean;
// Shared helpers live in renderer/utils/shoppingConnectUtils.ts and are
// exposed globally at module load time. See that file for the rationale
// behind the data-based detection and the nano-banana-pro whitelist.
declare function shouldBlockEngineForShoppingConnect(engine: string): boolean;
declare function getShoppingConnectImagePool(): any[];
declare function isShoppingConnectForCurrentPost(): boolean;
declare function searchNaverImage(query: string): Promise<string>;
declare function showImagesProgress(progress: number, title: string, subtitle: string): void;
declare function displayGeneratedImages(images: any[]): void;
declare function updatePromptItemsWithImages(images: any[]): void;
declare function updateUnifiedImagePreview(headings: any[], images: any[]): void;
declare function syncGlobalImagesFromImageManager(): void;
declare function resolveReferenceImageForHeading(title: string): any;
declare function resolveFirstHeadingTitleForThumbnail(): string;
declare function isCostRiskImageProvider(provider: string): boolean;
declare function getCostRiskProviderLabel(provider: string): string;
declare function getReviewProductAnchor(): string;
declare function decomposeKoreanCompound(text: string, dict?: any): any;
declare function getStableImageKey(img: any): string;
declare function showSavedImagesForReplace(target: number | 'thumbnail' | { title?: string; isThumbnail?: boolean }): void;
declare function showImageModal(imgSrc: string): void;
declare function ensurePromptCardRemoveButtons(): void;
declare function ensurePromptCardRemoveHandler(): void;
declare function getRequiredImageBasePath(): Promise<string>;
declare function pushImageHistorySnapshot(label: string): void;
declare function getGlobalImageSettings(): any;
declare function removeHeadingVideoByTitle(title: string): Promise<void>;
declare function regenerateHeadingVideoByTitle(title: string): Promise<void>;
declare function generateHeadingVideoForPrompt(headingIndex: number, headingTitle: string): void;
declare const aiProgressModal: {
  show: (title: string, options?: any) => void;
  update: (progress: number, title: string) => void;
  addLog: (msg: string) => void;
  complete: (success: boolean, options?: any) => void;
};
declare function getHeadingTitleByIndex(index: number): string;

/**
 * Explicit body headings take precedence over an older analysis. Preserve image metadata
 * by title and publish the new object so prompt write-back targets the active article.
 */
function resolveStructuredContentForHeadingAnalysis(): any | null {
  const live = (window as any).currentStructuredContent;
  const existing = Array.isArray(live?.headings) ? live.headings : [];
  const bodyEl = document.getElementById('unified-generated-content') as HTMLTextAreaElement | null;
  const body = String(bodyEl?.value || '').trim();
  if (!body) return existing.length > 0 ? live : null;
  const marked = extractSemiAutoDocumentFromBody(body, { markedOnly: true });
  const useMarked = live?.headingsLockedByUser === true || marked.headings.length > 0;
  // Plain-text detection is heuristic; do not discard known generated sections.
  if (!useMarked && existing.length > 0) return live;
  const extracted = useMarked ? marked : extractSemiAutoDocumentFromBody(body);
  if (extracted.headings.length === 0 && !useMarked) return null;

  const titleEl = document.getElementById('unified-generated-title') as HTMLInputElement | null;
  const target = {
    ...(live && typeof live === 'object' ? live : {}),
    selectedTitle: live?.selectedTitle || String(titleEl?.value || '').trim(),
    bodyPlain: body,
    introduction: extracted.introduction,
    conclusion: '',
    headings: extracted.headings.map((heading) => {
      const previous = existing.find((item: any) => item?.title === heading.title);
      return { ...previous, ...heading, prompt: previous?.prompt || heading.prompt || heading.title, source: 'image-tab:body-heading' };
    }),
  };
  // `target` is the same article re-analysed as a new object: it carries the identity of the live one (reference photos stay).
  if (typeof inheritCodexReferenceKey === 'function') inheritCodexReferenceKey(live, target);
  currentStructuredContent = target;
  (window as any).currentStructuredContent = target;
  return target;
}

export function initHeadingImageGeneration(): void {
  const analyzeBtn = document.getElementById('analyze-headings-btn') as HTMLButtonElement;
  const headingsSelectionContainer = document.getElementById('headings-selection-container') as HTMLDivElement;
  const headingsCheckboxList = document.getElementById('headings-checkbox-list') as HTMLDivElement;
  const generateImagesBtn = document.getElementById('generate-heading-images-btn') as HTMLButtonElement;
  const imageGeneratorProvider = document.getElementById('image-generator-provider') as HTMLSelectElement;
  const generatedImagesPreview = document.getElementById('generated-images-preview') as HTMLDivElement;
  const generatedImagesGrid = document.getElementById('generated-images-grid') as HTMLDivElement;

  let analyzedHeadings: Array<{ title: string; imagePrompt: string; referenceImagePath?: string; referenceImageUrl?: string }> = [];

  // 소제목 분석 버튼
  // [2026-08-23] 이전 핸들러는 index.html 에 존재하지 않는 #heading-analysis-content 를
  //   함께 요구해서 리스너가 아예 배선되지 않았다 — 버튼을 눌러도 아무 일도 일어나지 않았다
  //   (사용자 보고). 지금은 화면에 올라와 있는 글의 소제목을 그대로 분석하고, 오래 걸리는
  //   동안 진행 모달을 띄운다.
  if (analyzeBtn) {
    analyzeBtn.addEventListener('click', async () => {
      if (analyzeBtn.disabled) return;
      const structuredContent = resolveStructuredContentForHeadingAnalysis();
      if (!structuredContent) {
        alert('분석할 소제목을 찾지 못했습니다.\n\n먼저 글을 생성하거나 글 목록에서 불러온 뒤 다시 눌러주세요.');
        return;
      }

      const originalLabel = analyzeBtn.innerHTML;
      analyzeBtn.disabled = true;
      analyzeBtn.textContent = '분석 중...';
      appendLog('🔍 소제목 분석 중...');
      showAppProgressModal('🔍 소제목 분석 중...', '소제목별 이미지 프롬프트를 만드는 중입니다', 3);

      try {
        await autoAnalyzeHeadings(structuredContent, {
          onProgress: (done, total) => {
            const percent = total > 0 ? 3 + Math.round((done / total) * 94) : 3;
            showAppProgressModal(
              '🔍 소제목 분석 중...',
              `${done}/${total} 섹션 완료 — 소제목별 이미지 프롬프트 생성 중`,
              percent,
            );
          },
        });
        showAppProgressModal('✅ 소제목 분석 완료', '이미지 생성 준비가 끝났습니다', 100);
        toastManager.success('✅ 소제목 분석 완료! 이미지 생성을 진행할 수 있습니다.');
      } catch (error) {
        const message = (error as Error)?.message || '알 수 없는 오류';
        appendLog(`❌ 소제목 분석 실패: ${message}`);
        alert(`❌ 소제목 분석 실패: ${message}`);
      } finally {
        hideAppProgressModal();
        analyzeBtn.disabled = false;
        analyzeBtn.innerHTML = originalLabel;
      }
    });
  }

  // 이미지 생성 버튼
  if (generateImagesBtn && imageGeneratorProvider) {
    generateImagesBtn.addEventListener('click', async () => {
      const selectedCheckboxes = headingsCheckboxList.querySelectorAll('.heading-checkbox:checked');
      if (selectedCheckboxes.length === 0) {
        alert('생성할 소제목을 최소 1개 이상 선택해주세요.');
        return;
      }

      if (selectedCheckboxes.length > 10) {
        alert('최대 10개까지만 선택할 수 있습니다.');
        return;
      }

      generateImagesBtn.disabled = true;
      generateImagesBtn.textContent = '이미지 생성 중...';

      try {
        const selectedIndices = Array.from(selectedCheckboxes).map(checkbox =>
          parseInt((checkbox as HTMLInputElement).getAttribute('data-heading-index') || '0')
        );

        const selectedHeadings = selectedIndices.map(index => analyzedHeadings[index]);

        // ✅ 이미 이미지가 있는 소제목 필터링
        const existingImageHeadings = new Set(generatedImages.map(img => img.heading));
        const headingsToGenerate = selectedHeadings.filter(h => !existingImageHeadings.has(h.title));

        if (headingsToGenerate.length === 0) {
          alert(`선택한 모든 소제목(${selectedHeadings.length}개)에 이미 이미지가 있습니다!\n\n💡 이미지를 변경하려면 미리보기에서 ❌ 제거 버튼을 먼저 눌러주세요.`);
          appendLog(`⚠️ 선택한 소제목에 이미 이미지가 모두 있습니다.`);
          generateImagesBtn.disabled = false;
          generateImagesBtn.textContent = '선택한 소제목 이미지 생성하기';
          return;
        }

        // 건너뛴 소제목 로그
        const skippedHeadings = selectedHeadings.filter(h => existingImageHeadings.has(h.title));
        if (skippedHeadings.length > 0) {
          appendLog(`⏭️ 이미 이미지가 있는 소제목 ${skippedHeadings.length}개는 건너뜁니다:`);
          skippedHeadings.forEach(h => {
            appendLog(`   - "${h.title}"`);
          });
        }

        appendLog(`🎨 ${headingsToGenerate.length}개 소제목의 이미지 생성 시작... (전체 ${selectedHeadings.length}개 중)`);

        const selectedBtn = (document.querySelector('.image-source-btn.selected') || document.querySelector('.unified-img-source-btn.selected')) as HTMLButtonElement;
        const provider = (selectedBtn?.dataset.source || 'nano-banana-2') as 'nano-banana-2' | 'nano-banana-pro' | 'pollinations';

        // ✅ [2026-03-03 FIX v2] 옵션 A+B 강화: imagePrompt 영문/한국어/없음 모두 처리
        // ✅ [v2.10.33] 무제한 Promise.all → batch=3 (외부 AI 번역 호출 동시성 제한)
        //   기존: 30개 헤딩 × generateEnglishPromptForHeading 동시 호출 → API rate limit 위험 + 메모리
        //   수정: 3개씩 동시 + 청크 간 순차 (인덱스/순서 보존)
        const buildItemForHeading = async (h: any) => {
          const existingImagePrompt = h.imagePrompt?.trim();
          const titleTrimmed = h.title?.trim();
          const isPromptDifferentFromTitle = existingImagePrompt && existingImagePrompt !== titleTrimmed;
          const sectionContent = resolveSectionContentForImage({
            heading: h,
            headings: currentStructuredContent?.headings || headingsToGenerate,
            bodyPlain: currentStructuredContent?.bodyPlain,
            maxChars: 900,
          });
          const articleTitle = String(currentStructuredContent?.selectedTitle || currentStructuredContent?.title || '').trim();
          const globalSubject = Array.isArray(currentStructuredContent?.keywords)
            ? currentStructuredContent.keywords.join(', ')
            : String(currentStructuredContent?.keywords || articleTitle).trim();
          const articleContext = String(
            currentStructuredContent?.introduction
            || currentStructuredContent?.summary
            || currentStructuredContent?.description
            || ''
          ).trim();

          let aiPrompt: string;

          if (isPromptDifferentFromTitle && /[a-zA-Z]/.test(existingImagePrompt) && !/[가-힣]/.test(existingImagePrompt)) {
            // Case 1: 영문 imagePrompt가 이미 존재 → 그대로 사용 (API 호출 절약)
            aiPrompt = existingImagePrompt;
            console.log(`[HeadingImageGen] ✅ 영문 imagePrompt 재사용: "${h.title}" → "${aiPrompt.substring(0, 60)}..."`);
          } else if (isPromptDifferentFromTitle && /[가-힣]/.test(existingImagePrompt)) {
            // Case 2: 한국어 imagePrompt 존재 → imagePrompt를 context로 전달하여 번역+활용
            const contextForTranslation = `${existingImagePrompt}. ${sectionContent}`;
            aiPrompt = await generateEnglishPromptForHeading(h.title || '', globalSubject, undefined, contextForTranslation);
            console.log(`[HeadingImageGen] 🔄 한국어 imagePrompt 번역: "${existingImagePrompt.substring(0, 30)}" → "${aiPrompt.substring(0, 60)}..."`);
          } else {
            // Case 3: imagePrompt 없음/소제목과 동일 → 본문 맥락으로 추론 (옵션 B)
            aiPrompt = await generateEnglishPromptForHeading(h.title || '', globalSubject, undefined, sectionContent);
          }
          return {
            heading: h.title,
            prompt: aiPrompt,
            englishPrompt: aiPrompt,
            articleTitle,
            globalSubject,
            articleContext,
            sectionContent,
            referenceImagePath: h.referenceImagePath, // ✅ 참조 이미지 경로 전달
            referenceImageUrl: h.referenceImageUrl,   // ✅ 참조 이미지 URL 전달
          };
        };
        const PROMPT_BATCH = 3;
        const itemsWithPrompts: any[] = new Array(headingsToGenerate.length);
        for (let s = 0; s < headingsToGenerate.length; s += PROMPT_BATCH) {
          const e = Math.min(s + PROMPT_BATCH, headingsToGenerate.length);
          const tasks: Array<Promise<void>> = [];
          for (let i = s; i < e; i++) {
            tasks.push(buildItemForHeading(headingsToGenerate[i]).then((r) => { itemsWithPrompts[i] = r; }));
          }
          await Promise.all(tasks);
        }

        const result = await generateImagesWithCostSafety({
          provider,
          items: itemsWithPrompts,
          ...codexUserReferenceOptions(provider),
          postTitle: currentStructuredContent?.selectedTitle,
          postId: currentPostId || undefined,
          isFullAuto: true
        });

        if (result.success && result.images && result.images.length > 0) {
          // 생성된 이미지 목록에 추가
          result.images.forEach((img: any) => {
            generatedImages.push({
              heading: img.heading,
              filePath: img.filePath,
              previewDataUrl: img.previewDataUrl,
              provider: img.provider,
            });
          });

          // 이미지 그리드 표시 (✅ HTML 이스케이프 적용)
          generatedImagesGrid.innerHTML = result.images.filter((img: any) => img).map((img: any) => {
            const safeHeading = escapeHtml(img.heading || '');
            const safeFilePath = escapeHtml(img.filePath || '');
            const imageUrl = img.previewDataUrl || img.filePath || (img as any).url || '';
            return `
              <div class="image-item" data-image-id="${safeFilePath}">
                <img src="${imageUrl}" alt="${safeHeading}" loading="lazy" style="width: 100%; height: 200px; object-fit: cover; border-radius: var(--radius-md);">
                <div style="padding: 0.5rem; font-size: 0.875rem; font-weight: 600;">${safeHeading}</div>
              </div>
            `;
          }).join('');

          generatedImagesPreview.style.display = 'block';

          // ✅ 전체 이미지 수 표시
          const totalImages = generatedImages.length;
          const totalHeadings = analyzedHeadings.length;
          const remainingHeadings = totalHeadings - totalImages;

          appendLog(`✅ ${result.images.length}개의 이미지가 새로 생성되었습니다.`);
          appendLog(`📊 전체 진행 상황: ${totalImages}/${totalHeadings}개 완료 (남은 소제목: ${remainingHeadings}개)`);

          if (remainingHeadings > 0) {
            alert(`✅ ${result.images.length}개의 이미지가 생성되었습니다!\n\n📊 전체 진행 상황:\n- 완료: ${totalImages}/${totalHeadings}개\n- 남은 소제목: ${remainingHeadings}개\n\n💡 나머지 소제목을 선택하고 다시 생성 버튼을 누르면 됩니다!`);
          } else {
            alert(`🎉 모든 소제목(${totalImages}/${totalHeadings}개)의 이미지 생성 완료!\n\n이제 반자동 발행을 진행하세요!`);
          }
        } else {
          appendLog(`❌ 이미지 생성 실패: ${result.message || '알 수 없는 오류'}`);
          alert(`❌ 이미지 생성 실패: ${result.message || '알 수 없는 오류'}`);
        }
      } catch (error) {
        appendLog(`❌ 이미지 생성 오류: ${(error as Error).message}`);
        alert(`❌ 오류: ${(error as Error).message}`);
      } finally {
        generateImagesBtn.disabled = false;
        generateImagesBtn.textContent = '선택한 소제목 이미지 생성하기';
      }
    });
  }

  // ✅ 프롬프트 새로고침 버튼 이벤트
  const refreshPromptsBtn = document.getElementById('refresh-prompts-btn') as HTMLButtonElement;
  const setFirstHeadingThumbnailBtn = document.getElementById('set-first-heading-thumbnail-btn') as HTMLButtonElement;

  if (refreshPromptsBtn) {
    refreshPromptsBtn.addEventListener('click', async () => {
      const headings = getCurrentImageHeadings();
      if (headings.length === 0) {
        alert('새로고침할 소제목이 없습니다.');
        return;
      }

      if (!confirm(`영어 프롬프트를 새로 생성하시겠습니까?\n\n현재 ${headings.length}개의 프롬프트가 다시 생성됩니다.`)) {
        return;
      }

      try {
        refreshPromptsBtn.disabled = true;
        refreshPromptsBtn.innerHTML = '<span>🔄</span><span>생성 중...</span>';

        appendLog(`🔄 ${headings.length}개 소제목의 영어 프롬프트를 새로 생성합니다...`, 'images-log-output');

        // ✅ [2026-03-03 FIX] AI 기반 프롬프트 재생성 — 본문 맥락 전달로 품질 향상
        // ✅ [v2.10.33] 무제한 Promise.all → batch=3 (rate limit + 메모리 보호)
        const refreshOne = async (h: any) => {
          const title = String(h.title || h.text || (typeof h === 'string' ? h : '')).trim();
          const aiPrompt = await generateEnglishPromptForHeading(title || 'Abstract Subject', undefined, undefined, h.content);
          return { title: title || '소제목', prompt: aiPrompt };
        };
        const REFRESH_BATCH = 3;
        const refreshedHeadings: any[] = new Array(headings.length);
        for (let s = 0; s < headings.length; s += REFRESH_BATCH) {
          const e = Math.min(s + REFRESH_BATCH, headings.length);
          const tasks: Array<Promise<void>> = [];
          for (let i = s; i < e; i++) {
            tasks.push(refreshOne(headings[i]).then((r) => { refreshedHeadings[i] = r; }));
          }
          await Promise.all(tasks);
        }

        displayImageHeadingsWithPrompts(refreshedHeadings);

        appendLog(`✅ ${refreshedHeadings.length}개 프롬프트가 새로고침되었습니다!`, 'images-log-output');
        toastManager.success(`✅ ${refreshedHeadings.length}개 프롬프트 새로고침 완료!`);
      } catch (error) {
        appendLog(`❌ 프롬프트 새로고침 실패: ${(error as Error).message}`, 'images-log-output');
        alert(`❌ 오류: ${(error as Error).message}`);
      } finally {
        refreshPromptsBtn.disabled = false;
        refreshPromptsBtn.innerHTML = '<span>🔄</span><span>새로고침</span>';
      }
    });
  }

  if (setFirstHeadingThumbnailBtn && !setFirstHeadingThumbnailBtn.hasAttribute('data-listener-added')) {
    setFirstHeadingThumbnailBtn.setAttribute('data-listener-added', 'true');
    setFirstHeadingThumbnailBtn.addEventListener('click', async () => {
      try {
        // ✅ 1번 소제목은 DOM 의존하지 않고 structuredContent/ImageManager에서 우선 찾기
        const structured = (window as any).currentStructuredContent as any;
        const firstHeading = structured?.headings?.[0] ?? ImageManager.headings?.[0] ?? null;
        let firstHeadingTitle = '';
        if (typeof firstHeading === 'string') firstHeadingTitle = firstHeading;
        else if (firstHeading && typeof firstHeading === 'object') firstHeadingTitle = firstHeading.title || '';

        if (!firstHeadingTitle) {
          const firstPromptItem = document.querySelector('#prompts-container .prompt-item[data-index="1"]') as HTMLElement | null;
          // ✅ [2026-03-16 FIX] data-heading-title 우선 사용 (배지 오염 방지)
          const dataTitle = firstPromptItem?.getAttribute('data-heading-title')?.trim();
          const pureTitle = (firstPromptItem?.querySelector('.heading-title-pure') as HTMLElement | null)?.textContent?.trim();
          firstHeadingTitle = dataTitle || pureTitle || (firstPromptItem?.querySelector('.heading-title-text')?.textContent || '').trim();
        }

        if (!firstHeadingTitle) {
          toastManager.warning('1번 소제목을 찾을 수 없습니다. 먼저 소제목 분석을 해주세요.');
          return;
        }

        const ensureFileUrl = (p: string): string => {
          if (!p) return '';
          const s = String(p).trim();
          if (!s) return '';
          if (/^https?:\/\//i.test(s) || /^data:/i.test(s) || /^file:\/\//i.test(s)) return s;
          const normalized = s.replace(/^\/+/, '').replace(/\\/g, '/');
          return `file:///${normalized}`;
        };

        // 1) ✅ 생성/배치 데이터 기반 우선순위 매칭: isThumbnail 또는 headingIndex===0
        const allImages = ImageManager.getAllImages();
        let firstImage: any | null =
          allImages.find((img: any) => img?.isThumbnail === true) ||
          allImages.find((img: any) => img?.headingIndex === 0) ||
          null;

        // 2) ImageManager 매핑(타이틀)로 찾기
        if (!firstImage) {
          firstImage = ImageManager.getImage(firstHeadingTitle);
        }

        // 3) 전체 이미지에서 heading 텍스트로 매칭
        if (!firstImage) {
          firstImage = allImages.find((img: any) => (img.heading || '').trim() === firstHeadingTitle.trim()) || null;
        }

        // 4) 최후 폴백: 첫 이미지
        if (!firstImage && allImages.length > 0) {
          firstImage = allImages[0];
        }

        const imageUrl = ensureFileUrl(firstImage?.previewDataUrl || firstImage?.url || firstImage?.filePath || '');
        if (!imageUrl) {
          toastManager.warning('1번 소제목 이미지가 없습니다. 먼저 이미지 생성/수집 후 다시 시도하세요.');
          return;
        }

        const imageToolsTab = document.querySelector('[data-tab="image-tools"]') as HTMLElement | null;
        imageToolsTab?.click();

        const thumbnailSubtabBtn = document.querySelector('.image-tools-subtab[data-subtab="thumbnail"]') as HTMLElement | null;
        thumbnailSubtabBtn?.click();

        setTimeout(async () => {
          try {
            if (!thumbnailGenerator) {
              thumbnailGenerator = new ThumbnailGenerator();
            }

            // ✅ [2026-01-21] 쇼핑커넥트 모드: 글 제목을 메인 텍스트로 사용 (소제목이 아닌 블로그 제목)
            const blogTitle =
              (document.getElementById('unified-generated-title') as HTMLInputElement)?.value?.trim() ||
              (document.getElementById('unified-title') as HTMLInputElement)?.value?.trim() ||
              ((window as any).currentStructuredContent as any)?.selectedTitle?.trim() ||
              firstHeadingTitle; // 폴백: 1번 소제목

            thumbnailGenerator.setMainText(blogTitle);
            await thumbnailGenerator.setBackgroundFromUrl(imageUrl);
            toastManager.success('✅ 썸네일 생성기에 글 제목과 이미지가 적용되었습니다!');
          } catch (e) {
            console.error('[Thumbnail] 썸네일 생성기 자동 설정 실패:', e);
            toastManager.error('❌ 썸네일 자동 설정에 실패했습니다.');
          }
        }, 200);
      } catch (error) {
        console.error('[Thumbnail] 1번 소제목 썸네일 지정 실패:', error);
        toastManager.error('❌ 썸네일 자동 설정에 실패했습니다.');
      }
    });
  }

  // ✅ 수집/생성된 이미지를 기반으로 나노 바나나 프로 예비 이미지 생성
  async function generateReserveDetailImagesFromBaseImages(baseImages: any[], blogTitle: string): Promise<any[]> {
    const MAX_RESERVES = 6;
    if (!Array.isArray(baseImages) || baseImages.length === 0) {
      return [];
    }

    const baseCount = baseImages.length;
    const reserveCount = Math.min(MAX_RESERVES, Math.max(1, baseCount));

    appendLog(`🧩 예비 이미지 ${reserveCount}개를 나노 바나나 프로로 생성합니다...`, 'images-log-output');
    showImagesProgress(85, '예비 이미지 생성 중...', `나노 바나나 프로로 예비 이미지 ${reserveCount}개 생성 중`);

    const items = [] as any[];
    for (let i = 0; i < reserveCount; i++) {
      const base = baseImages[i % baseCount] || {};
      const headingTitle = String(base.heading || `소제목 ${i + 1}`).trim();
      const promptTextSource = String(base.prompt || headingTitle || blogTitle || '').trim();
      const prompt = promptTextSource || headingTitle || blogTitle || `상세 이미지 ${i + 1}`;
      const rawPath = String(base.filePath || base.url || '').trim();

      items.push({
        heading: `예비 이미지 ${i + 1}`,
        prompt,
        // ✅ [2026-02-24 FIX] 예비이미지도 체크박스 상태 존중 (nano-banana-pro 전용이므로 엔진 체크 불필요)
        allowText: !!(document.getElementById('thumbnail-text-option') as HTMLInputElement)?.checked,
        referenceImagePath: rawPath || undefined,
        referenceImageUrl: rawPath || undefined,
      });
    }

    try {
      const result = await generateImagesWithCostSafety({
        provider: 'nano-banana-2', // [2026-10-10] 예비 이미지도 나노바나나2
        items,
        postTitle: blogTitle,
        isFullAuto: false,
      });

      if (!result?.success || !Array.isArray(result.images) || result.images.length === 0) {
        throw new Error(String(result?.message || '예비 상세 이미지 생성 실패'));
      }

      const reserves = result.images.map((img: any, idx: number) => {
        const raw = String(img.filePath || img.url || img.previewDataUrl || '').trim();
        const url = raw || '';
        const preview = img.previewDataUrl || url;
        return {
          heading: `예비 이미지 ${idx + 1}`,
          filePath: raw,
          url,
          previewDataUrl: preview,
          prompt: items[idx]?.prompt || '',
          headingIndex: -1, // 예비 이미지는 소제목 인덱스와 무관
          provider: 'nano-banana-2',
        };
      });

      appendLog(`✅ 예비 이미지 ${reserves.length}개 생성 완료`, 'images-log-output');
      return reserves;
    } catch (error) {
      appendLog(`⚠️ 예비 이미지 생성 실패: ${(error as Error).message}`, 'images-log-output');
      return [];
    }
  }

  // ✅ [2026-02-02] 이미지 소스 한글 이름 매핑
  const imageSourceNames: Record<string, string> = {
    'nano-banana-2': '나노바나나3 (Nano Banana 3)',
    'nano-banana-pro': '나노 바나나 프로 (Gemini)',
    'pollinations': 'Pollinations',
    'naver': '네이버 이미지 검색',
    'naver-search': '네이버 이미지 검색',
    'imagefx': 'ImageFX (Google Labs, 제한 가능)',
    'flow': 'Flow (Nano Banana Pro)', // ✅ [v1.4.80]
    'openai-image': 'OpenAI DALL-E',
    'local-folder': '내 폴더',
    'collect-photos': '관련 사진 찾기',
    'codex-image': 'Codex 구독 이미지',
    'muse-web-image': '🎨 Muse 이미지',
  'gemini-cli-image': 'Gemini 구독 이미지',
  };

  // ✅ [2026-02-02] 실시간 이미지 미리보기 패널 (Live Preview)
  const liveImagePreview = {
    panel: null as HTMLElement | null,
    mainPreview: null as HTMLImageElement | null,
    grid: null as HTMLElement | null,
    logArea: null as HTMLElement | null,
    progressText: null as HTMLElement | null,
    items: [] as Array<{ status: 'pending' | 'generating' | 'completed' | 'failed'; url?: string; heading: string }>,
    sourceLabel: '',
    // v2.10.82 LEAK FIX: ESC keydown handler를 인스턴스에 보관 → hide()에서도 cleanup.
    //   이전: 닫기 버튼으로 hide() 호출 시 escHandler가 document에 남아 누적.
    _escHandler: null as ((e: KeyboardEvent) => void) | null,

    // 패널 생성 및 표시
    show(headings: any[], sourceLabel: string) {
      this.sourceLabel = sourceLabel;
      this.items = headings.map((h: any) => ({
        status: 'pending' as const,
        heading: String(h.title || '').trim(),
        url: undefined,
      }));

      // 기존 패널 제거
      this.hide();

      const panel = document.createElement('div');
      panel.id = 'live-image-preview-panel';
      // Colors come from the theme classes (theme-naver-components.css section 2); only layout stays inline.
      panel.className = 'nv-scrim';
      panel.style.zIndex = '99999';

      panel.innerHTML = `
        <div class="nv-modal nv-modal--wide">
        <div class="nv-modal__head">
          <h2 id="live-preview-title" class="nv-modal__title">
            🎨 이미지 생성 중... (0/${this.items.length})
          </h2>
          <button id="live-preview-close" class="nv-btn nv-btn--danger">✕ 닫기</button>
        </div>
        <div class="nv-modal__sub">${sourceLabel}로 생성 중</div>

        <!-- ✅ [2026-02-02] 좌우 배치: 왼쪽 큰 이미지, 오른쪽 그리드+로그 -->
        <div style="flex: 1; display: flex; gap: 20px; overflow: hidden; min-height: 0;">

          <!-- 왼쪽: 메인 미리보기 영역 -->
          <div style="flex: 0 0 350px; display: flex; flex-direction: column;">
            <div id="live-main-preview-container" class="nv-stage nv-stage--square">
              <div>
                <div class="nv-stage__glyph">🖼️</div>
                <div>이미지 생성 대기 중...</div>
              </div>
            </div>
            <div class="nv-panel" style="margin-top: 12px;">
              <button id="btn-open-images-folder" class="nv-btn nv-btn--primary nv-btn--block">📂 생성된 이미지 폴더 열기</button>
            </div>
          </div>

          <!-- 오른쪽: 그리드 + 로그 영역 -->
          <div style="flex: 1; display: flex; flex-direction: column; gap: 12px; min-height: 0;">

            <!-- 그리드 미리보기 영역 -->
            <div style="flex: 0 0 auto;">
              <div class="nv-label">📸 이미지 미리보기 (클릭하여 크게 보기)</div>
              <div id="live-image-grid" class="nv-slot-grid">
                ${this.items.map((item, i) => `
                  <div class="live-grid-item nv-slot nv-slot--pending" data-index="${i}">
                    <span class="nv-slot__glyph">⏳</span>
                  </div>
                `).join('')}
              </div>
            </div>

            <!-- ✅ 텍스트 포함 체크박스 -->
            <div class="nv-panel" style="flex: 0 0 auto;">
              <label class="nv-check">
                <input type="checkbox" id="live-text-overlay-checkbox">
                <span>🔤 <strong>썸네일 텍스트 포함</strong></span>
              </label>
            </div>

            <!-- 로그 영역 (더 넓게) -->
            <div style="flex: 1; min-height: 150px; overflow: hidden; display: flex; flex-direction: column;">
              <div class="nv-label">📋 진행 로그</div>
              <div id="live-preview-log" class="nv-log" style="flex: 1;">
                <div class="nv-log__line">⏳ 이미지 생성을 시작합니다...</div>
              </div>
            </div>
          </div>
        </div>
        </div>
      `;

      document.body.appendChild(panel);
      this.panel = panel;
      this.grid = panel.querySelector('#live-image-grid');
      this.logArea = panel.querySelector('#live-preview-log');
      this.progressText = panel.querySelector('#live-preview-title');

      // [2026-05-27 BUGFIX] 닫기 시 진행 중인 모든 이미지 생성 버튼 즉시 reset
      //   기존: hide()만 호출 → 메인 버튼 disabled 유지 → 사용자가 다시 못 누름 ("취소 안 됨")
      //   백그라운드 IPC는 abort 못 하지만 UI는 즉시 풀어줘 사용자가 새 시도 가능
      const closeAndReset = () => {
        try {
          const mainBtn = document.getElementById('generate-images-btn') as HTMLButtonElement | null;
          if (mainBtn) {
            mainBtn.disabled = false;
            mainBtn.innerHTML = '<span style="font-size: 1.25rem;">🎨</span><span>프롬프트대로 이미지 생성하기</span>';
          }
          const fillBtn = document.getElementById('generate-remaining-images-btn') as HTMLButtonElement | null;
          if (fillBtn) {
            fillBtn.disabled = false;
            fillBtn.innerHTML = '<span style="font-size: 1.25rem;">✨</span><span>비어있는 소제목만 이미지 생성</span>';
          }
          const collectBtn = document.getElementById('collect-remaining-images-btn') as HTMLButtonElement | null;
          if (collectBtn) {
            collectBtn.disabled = false;
            collectBtn.innerHTML = '<span style="font-size: 1.25rem;">🔍</span><span>비어있는 소제목만 이미지 수집</span>';
          }
        } catch { /* ignore button reset errors */ }
        this.hide();
      };

      // 닫기 버튼 이벤트
      panel.querySelector('#live-preview-close')?.addEventListener('click', closeAndReset);

      // ✅ [2026-02-28] 이미지 폴더 열기 버튼
      panel.querySelector('#btn-open-images-folder')?.addEventListener('click', async () => {
        try {
          if (window.api && typeof window.api.openImagesFolder === 'function') {
            await window.api.openImagesFolder();
          }
        } catch (e) {
          console.warn('[LivePreview] 이미지 폴더 열기 실패:', e);
        }
      });

      // 그리드 아이템 클릭 이벤트
      this.grid?.addEventListener('click', (e) => {
        const item = (e.target as HTMLElement).closest('.live-grid-item') as HTMLElement;
        if (item) {
          const index = parseInt(item.dataset.index || '0', 10);
          const data = this.items[index];
          if (data?.url) {
            this.setMainPreview(data.url, data.heading);
          }
        }
      });

      // ESC 키로 닫기 — v2.10.82 LEAK FIX: handler를 this._escHandler에 보관해
      //   hide()가 어떤 경로로 불려도 cleanup 보장. 이전엔 닫기 버튼 → hide() 시
      //   keydown listener가 document에 남아 누적.
      // [2026-05-27 BUGFIX] ESC도 동일하게 버튼 reset + 닫기
      const escHandler = (e: KeyboardEvent) => {
        if (e.key === 'Escape') closeAndReset();
      };
      this._escHandler = escHandler;
      document.addEventListener('keydown', escHandler);
    },

    // 패널 숨기기
    hide() {
      const existing = document.getElementById('live-image-preview-panel');
      if (existing) {
        existing.remove();
      }
      // v2.10.82 LEAK FIX: escHandler 등록되어 있으면 cleanup
      if (this._escHandler) {
        document.removeEventListener('keydown', this._escHandler);
        this._escHandler = null;
      }
      this.panel = null;
      this.grid = null;
      this.logArea = null;
      this.mainPreview = null;
      this.progressText = null;
    },

    // 메인 미리보기 이미지 설정
    setMainPreview(url: string, heading: string) {
      const container = document.getElementById('live-main-preview-container');
      if (container) {
        container.innerHTML = `<img src="${url}" alt="${heading}">`;
      }
    },

    // 그리드 아이템 업데이트
    updateItem(index: number, status: 'pending' | 'generating' | 'completed' | 'failed', url?: string) {
      if (index >= this.items.length) return;

      this.items[index].status = status;
      if (url) this.items[index].url = url;

      const gridItem = this.grid?.querySelector(`[data-index="${index}"]`) as HTMLElement;
      if (!gridItem) return;

      // The slot's look is its state class (waiting / generating / completed / failed), never an inline color.
      if (status !== 'completed' || url) gridItem.className = `live-grid-item nv-slot nv-slot--${status}`;
      if (status === 'generating') {
        gridItem.innerHTML = `<span class="nv-slot__glyph spin-animation">⚡</span>`;
      } else if (status === 'completed' && url) {
        gridItem.innerHTML = `
          <img src="${url}" class="nv-slot__img">
          <span class="nv-slot__check">✓</span>
        `;
        // 첫 번째 완료된 이미지를 자동으로 메인 미리보기에 표시
        const completedCount = this.items.filter(i => i.status === 'completed').length;
        if (completedCount === 1) {
          this.setMainPreview(url, this.items[index].heading);
        }
      } else if (status === 'failed') {
        gridItem.innerHTML = `<span class="nv-slot__glyph">✕</span>`;
      }

      // 진행률 업데이트
      const completed = this.items.filter(i => i.status === 'completed' || i.status === 'failed').length;
      if (this.progressText) {
        this.progressText.textContent = `🎨 이미지 생성 중... (${completed}/${this.items.length})`;
      }
    },

    // Tone class suffix for a log line: success green, warning amber, error red, otherwise plain.
    logTone(message: string): string {
      if (/❌|⛔|실패|오류|에러/.test(message)) return ' nv-log__line--err';
      if (/⚠️|경고|건너뛰|재시도/.test(message)) return ' nv-log__line--warn';
      if (/✅|🎉|완료|성공/.test(message)) return ' nv-log__line--ok';
      return '';
    },

    // 로그 추가
    addLog(message: string) {
      if (this.logArea) {
        const logEntry = document.createElement('div');
        logEntry.textContent = message;
        logEntry.className = `nv-log__line${this.logTone(message)}`;
        this.logArea.appendChild(logEntry);
        this.logArea.scrollTop = this.logArea.scrollHeight;
      }
    },

    // 완료 상태로 전환
    complete(successCount: number, failCount: number) {
      if (this.progressText) {
        this.progressText.innerHTML = `✅ 이미지 생성 완료! (성공: ${successCount}개${failCount > 0 ? `, 실패: ${failCount}개` : ''})`;
      }
      this.addLog(`🎉 총 ${successCount}개 이미지 생성 완료!`);

      // ✅ [2026-03-16] 5초 후 모달(패널) 자동 닫기
      setTimeout(() => {
        if (this.panel) {
          this.panel.style.transition = 'opacity 0.5s ease, transform 0.5s ease';
          this.panel.style.opacity = '0';
          this.panel.style.transform = 'translateY(20px)';
          setTimeout(() => {
            if (this.panel) {
              this.panel.style.display = 'none';
              this.panel.style.opacity = '1';
              this.panel.style.transform = '';
            }
          }, 500);
        }
      }, 5000);
    }
  };

  // CSS 애니메이션 추가 (스피너)
  if (!document.getElementById('live-preview-styles')) {
    const style = document.createElement('style');
    style.id = 'live-preview-styles';
    style.textContent = `
      @keyframes spin-pulse {
        0%, 100% { opacity: 1; transform: scale(1); }
        50% { opacity: 0.5; transform: scale(0.8); }
      }
      .spin-animation {
        animation: spin-pulse 0.8s ease-in-out infinite;
      }
    `;
    document.head.appendChild(style);
  }

  // ✅ [2026-02-24 FIX] 이벤트 위임: generate-images-btn이 나중에 동적 생성되므로 직접 바인딩 불가
  // document.body에 이벤트 위임하여 버튼 생성 시점과 무관하게 작동
  if (!(document.body as any).__generateImagesBtnDelegated) {
    (document.body as any).__generateImagesBtnDelegated = true;
    document.body.addEventListener('click', async (e) => {
      const target = (e.target as HTMLElement).closest('#generate-images-btn') as HTMLButtonElement | null;
      if (!target) return;
      const generateImagesBtnMain = target;
      // [2026-05-27 BUGFIX] 새 시도 시작 - 이전 진행 로그 초기화 + 디버그 헤딩 수 출력
      const logEl = document.getElementById('images-log-output');
      if (logEl) logEl.innerHTML = '';
      const headings = getCurrentImageHeadings();
      console.log(`[ImageGen] 🔍 [디버그] 헤딩 ${headings.length}개 감지 (DOM .prompt-item 중 promptValue 있는 것)`);
      appendLog(`🔍 [디버그] 헤딩 ${headings.length}개 감지 — 1개로 줄어들었다면 이전 시도가 prompt-text를 비웠음`, 'images-log-output');
      if (headings.length === 0) {
        alert('먼저 소제목을 분석해주세요.');
        return;
      }


      const selectedSource = document.querySelector('.image-source-btn.selected') as HTMLButtonElement;
      // ✅ [2026-02-02 FIX] 드롭다운 값 우선 사용
      const dropdownSource = (document.getElementById('image-source-select') as HTMLSelectElement)?.value;
      const imageSource = dropdownSource || selectedSource?.dataset.source || 'openai-image'; // [2026-10-10] 저장값 없음 기본 = 덕트테이프
      if (imgSyncBlockLocalFolderGeneration(imageSource, (message) => appendLog(message, 'images-log-output'))) return;
      console.log(`[ImageGeneration] 이미지 소스: ${imageSource} (드롭다운: ${dropdownSource || '없음'}, 버튼: ${selectedSource?.dataset.source || '없음'})`);

      try {
        (window as any).__manualImageGenerationInProgress = true;
        generateImagesBtnMain.disabled = true;
        generateImagesBtnMain.innerHTML = '<span style="font-size: 1.25rem;">🎨</span><span>생성 중...</span>';

        // ✅ [2026-03-17] ImageFX 사전 Google 로그인 확인 — ImageFX 명시적 선택 시에만
        if (imageSource === 'imagefx') {
          appendLog('🔍 Google 로그인 확인 중... (ImageFX 사용 준비)', 'images-log-output');
          try {
            const loginResult = await (window as any).api.checkImageFxGoogleLogin();
            if (!loginResult.loggedIn) {
              appendLog(`❌ ${loginResult.message}`, 'images-log-output');
              alert(`❌ ImageFX 사용을 위해 Google 로그인이 필요합니다.\n\n${loginResult.message}\n\n👉 메인 풀오토 이미지 설정 모달 → "🔗 Google 계정 연동" 버튼 클릭 후 로그인하세요.`);
              generateImagesBtnMain.disabled = false;
              generateImagesBtnMain.innerHTML = '<span style="font-size: 1.25rem;">🎨</span><span>프롬프트대로 이미지 생성하기</span>';
              return;
            }
            appendLog(`✅ Google 로그인 확인 완료: ${loginResult.userName || 'Google 사용자'}`, 'images-log-output');
          } catch (loginErr: any) {
            // [2026-05-27 작업 18] 로그인 확인 IPC 자체 실패 시 명확히 중단 (이전엔 "계속 시도"로 사용자 혼란)
            console.error('[ImageGen] Google 로그인 확인 실패:', loginErr);
            appendLog(`❌ Google 로그인 확인 IPC 실패: ${loginErr.message}`, 'images-log-output');
            alert(`❌ ImageFX 로그인 상태를 확인할 수 없습니다.\n\n원인: ${loginErr.message}\n\n👉 이미지 설정 모달 → "🔗 Google 계정 연동" 버튼으로 재로그인하거나, 다른 엔진(나노바나나/DeepInfra)을 선택하세요.`);
            generateImagesBtnMain.disabled = false;
            generateImagesBtnMain.innerHTML = '<span style="font-size: 1.25rem;">🎨</span><span>프롬프트대로 이미지 생성하기</span>';
            return;
          }
        }

        // ✅ [v2.11.140] Flow 구독 사전 경고 (로그인 미확인 시에만) — 로그인 창 띄우기 전에 안내
        if (imageSource === 'flow') {
          const flowGuard = await checkFlowSubscription(imageSource);
          if (flowGuard.block) {
            appendLog(`⛔ ${flowGuard.reason || 'Flow 제미나이 웹 구독 미확인'} — 생성 중단`, 'images-log-output');
            generateImagesBtnMain.disabled = false;
            generateImagesBtnMain.innerHTML = '<span style="font-size: 1.25rem;">🎨</span><span>프롬프트대로 이미지 생성하기</span>';
            (window as any).__manualImageGenerationInProgress = false;
            return;
          }
        }

        // [2026-05-27 작업 18] Flow 사전 연결/로그인 확인 — Google AI Pro 무료 쿼터 사용 시 labs.google 로그인 필요
        if (imageSource === 'flow') {
          appendLog('🔍 Flow 연결 확인 중... (Google AI Pro 무료 쿼터 / labs.google 세션)', 'images-log-output');
          try {
            const flowResult = (window as any).api.flowLogin
              ? await (window as any).api.flowLogin()
              : await (window as any).api.testFlowConnection();
            const flowLoggedIn = Boolean(flowResult?.loggedIn ?? flowResult?.ok);
            if (!flowLoggedIn) {
              appendLog(`❌ ${flowResult.message}`, 'images-log-output');
              alert(`❌ Flow 사용을 위해 Google 로그인이 필요합니다.\n\n원인: ${flowResult.message}\n\nFlow는 labs.google의 Google AI Pro 구독자 무료 쿼터를 사용합니다.\n\n👉 이미지 설정 모달 → "🔗 Google 계정 연동" 버튼 클릭 → labs.google.com 로그인 진행하세요.\n\n로그인 안 했다면 다른 엔진(나노바나나3 / ImageFX / DeepInfra)을 선택하세요.`);
              generateImagesBtnMain.disabled = false;
              generateImagesBtnMain.innerHTML = '<span style="font-size: 1.25rem;">🎨</span><span>프롬프트대로 이미지 생성하기</span>';
              return;
            }
            const userInfoStr = flowResult.userInfo?.email ? `: ${flowResult.userInfo.email}` : '';
            appendLog(`✅ Flow 연결 확인 완료${userInfoStr}`, 'images-log-output');
          } catch (flowErr: any) {
            console.error('[ImageGen] Flow 연결 확인 실패:', flowErr);
            appendLog(`❌ Flow 연결 확인 IPC 실패: ${flowErr.message}`, 'images-log-output');
            alert(`❌ Flow 연결 상태를 확인할 수 없습니다.\n\n원인: ${flowErr.message}\n\n👉 이미지 설정 모달 → "🔗 Google 계정 연동" 버튼으로 재로그인하거나, 다른 엔진(나노바나나3 / DeepInfra)을 선택하세요.`);
            generateImagesBtnMain.disabled = false;
            generateImagesBtnMain.innerHTML = '<span style="font-size: 1.25rem;">🎨</span><span>프롬프트대로 이미지 생성하기</span>';
            return;
          }
        }

        // 진행률 표시 시작
        const sourceLabel = imageSourceNames[imageSource] || imageSource;

        // ✅ [2026-02-23 FIX] 마무리만 제외 - 썸네일 + 소제목 모두 AI 이미지 생성
        // 썸네일(🖼️ 썸네일 📌 썸네일): 배치에서 함께 생성, 마무리: 이미지 불필요
        const filteredHeadings = headings.filter((h: any) => {
          const title = String(h.title || '').trim();
          return !title.includes('📝 마무리') &&
            !title.includes('마무리') &&
            !h.isConclusion;
        });

        if (filteredHeadings.length === 0) {
          appendLog('⚠️ AI 이미지를 생성할 소제목이 없습니다. (썸네일/마무리 제외됨)', 'images-log-output');
          generateImagesBtnMain.disabled = false;
          generateImagesBtnMain.innerHTML = '<span style="font-size: 1.25rem;">🎨</span><span>AI 이미지 생성</span>';
          return;
        }

        // [2026-10-20 사장님] 모달이 "너무 늦게" 떴다 — 소제목마다 AI 프롬프트 번역(3개씩, 수십 초)을 다 끝낸 뒤에야
        //   liveImagePreview.show 를 불렀다. 클릭 즉시 띄우고, 번역 진행을 모달 로그로 보여 준다.
        liveImagePreview.show(filteredHeadings, sourceLabel);
        liveImagePreview.addLog(`🤖 AI 프롬프트 번역 중... (소제목 ${filteredHeadings.length}개 → 영어 이미지 프롬프트)`);

        // ✅ [2026-02-27 FIX] AI 비동기 프롬프트 업그레이드 — Sync 폴백 프롬프트를 AI 번역으로 교체
        // Gemini → OpenAI → Claude → Perplexity 순 AI 폴백 체인으로 소제목에 맞는 정확한 프롬프트 생성
        appendLog('🤖 AI 프롬프트 번역 중... (소제목 → 영어 이미지 프롬프트)', 'images-log-output');
        const imageStyle = readRawPipelineSettings().imageStyle || 'realistic';
        try {
          // [v2.10.110] batch=3 동시성 제한 — 같은 파일 line 261 패턴과 통일.
          //   이전: 30개 소제목 동시 AI 호출 → Gemini 429 rate limit. (Agent T HIGH-1)
          const PROMPT_BATCH = 3;
          const processOne = async (h: any) => {
            const override = getManualEnglishPromptOverrideForHeading(h.title);
            if (override) { h.prompt = override; return; }
            try {
              const aiPrompt = await generateEnglishPromptForHeading(h.title || '', undefined, imageStyle, h.content);
              if (aiPrompt && aiPrompt.trim()) {
                h.prompt = aiPrompt;
                console.log(`[PromptUpgrade] ✅ AI 프롬프트 생성: "${String(h.title || '').substring(0, 25)}" → "${aiPrompt.substring(0, 60)}..."`);
              }
            } catch (e) {
              console.warn(`[PromptUpgrade] AI 프롬프트 실패, 기존 유지: "${h.title}"`, e);
            }
          };
          for (let s = 0; s < filteredHeadings.length; s += PROMPT_BATCH) {
            const e = Math.min(s + PROMPT_BATCH, filteredHeadings.length);
            await Promise.all(filteredHeadings.slice(s, e).map(processOne));
          }
          appendLog(`✅ AI 프롬프트 번역 완료! ${filteredHeadings.length}개 소제목`, 'images-log-output');
          // ✅ [2026-03-09 FIX] aiProgressModal 중복 모달 제거 — liveImagePreview가 동일 역할 수행
        } catch (upgradeError) {
          console.warn('[PromptUpgrade] 일부 실패, 기존 프롬프트로 진행:', upgradeError);
          appendLog('⚠️ 일부 AI 프롬프트 실패 → 기존 사전 번역으로 대체', 'images-log-output');
        }

        // ✅ [2026-03-09 FIX] aiProgressModal.show() 제거 — liveImagePreview가 이미지 미리보기+로그 통합 제공
        //   (모달 자체는 위에서 번역 전에 이미 띄웠다 — 여기서는 로그만.)
        liveImagePreview.addLog(`🎨 ${sourceLabel}로 이미지 생성 시작...`);
        liveImagePreview.addLog('🧵 안정성을 위해 이미지는 1개씩 순차 생성합니다.');

        showImagesProgress(0, '이미지 생성 준비 중...', '소제목 분석 완료, 이미지 순차 생성 시작');
        appendLog(`🎨 선택된 이미지 소스: ${sourceLabel}`, 'images-log-output');
        appendLog('🎨 이미지를 1개씩 순차 생성하는 중입니다...', 'images-log-output');
        appendLog('🧵 안정성을 위해 순차 처리로 생성합니다.', 'images-log-output');

        appendLog(`📋 ${headings.length}개 섹션 중 ${filteredHeadings.length}개 이미지 생성 (마무리 제외)`, 'images-log-output');
        liveImagePreview.addLog(`📋 ${filteredHeadings.length}개 대상 (마무리 제외)`);

        // ✅ 안정 처리: 각 소제목별로 이미지 1개씩 순차 생성
        const totalHeadings = filteredHeadings.length;
        let completedCount = 0;

        // ✅ 블로그 제목 가져오기 (썸네일용)
        const blogTitle = (document.getElementById('unified-generated-title') as HTMLInputElement)?.value?.trim() ||
          (document.getElementById('unified-title') as HTMLInputElement)?.value?.trim() ||
          (document.getElementById('image-title') as HTMLInputElement)?.value?.trim() || '';

        // ✅ 썸네일 텍스트 포함 여부 체크박스 확인
        const thumbnailTextCheckbox = document.getElementById('thumbnail-text-option') as HTMLInputElement;
        const includeThumbnailText = thumbnailTextCheckbox?.checked ?? false; // 기본값: 텍스트 없음

        // ✅ [2026-02-24 FIX] 수동 썸네일 체크 — 이미 설정된 썸네일이 있으면 전용 썸네일 건너뛰기
        const manualThumbnailImage = ImageManager.getImage('🖼️ 썸네일') || ImageManager.getImage('썸네일');
        const hasManualThumbnailInTab = manualThumbnailImage && (
          (manualThumbnailImage as any).isManualThumbnail === true ||
          (manualThumbnailImage as any).source === 'manual' ||
          (manualThumbnailImage as any).source === 'thumbnail-generator'
        );
        if (hasManualThumbnailInTab) {
          appendLog(`🎨 수동 설정 썸네일 감지됨 → 전용 썸네일 생성 건너뛰기`, 'images-log-output');
        }

        // ✅ [2026-02-28 FIX] 전용 썸네일 생성 — filteredHeadings에 썸네일 항목이 이미 있으면 스킵
        // '🖼️ 썸네일 📌 썸네일' 같은 항목이 소제목 분석에서 이미 나왔으면 배치에서 함께 생성됨
        const hasThumbnailHeading = filteredHeadings.some((h: any) => {
          const t = String(h.title || '').trim();
          return t.includes('🖼️ 썸네일') || t.includes('📌 썸네일');
        });
        // [2026-11-06] 관련 사진 찾기: 썸네일 칸도 소제목과 같은 한 번의 요청에 넣는다(아래 수집 블록). 따로 찾으면 수집기의
        //   중복 거르기가 두 요청 사이에서 작동하지 않아 썸네일과 소제목에 같은 사진이 들어갔다(실측 2026-11-06).
        const collectThumbnailWithBody = imageSource === 'collect-photos' && !hasManualThumbnailInTab && !hasThumbnailHeading
          && !isShoppingConnectForCurrentPost();
        if (!hasManualThumbnailInTab && !hasThumbnailHeading && !collectThumbnailWithBody) {
          try {
            const thumbnailTitle = blogTitle || resolveFirstHeadingTitleForThumbnail() || '블로그 썸네일';
            const isNanoBanana = imageSource === 'nano-banana-pro' || imageSource === 'pollinations';
            // ✅ [2026-03-05 FIX] 모든 엔진에서 텍스트 포함 허용
            // - 나노바나나프로/2: AI가 직접 한글 텍스트를 이미지에 렌더링
            // - 그 외 엔진: Sharp 후처리 텍스트 오버레이
            const thumbnailAllowText = includeThumbnailText;

            // ✅ [2026-03-11 FIX] 블로그 제목 기반 AI 추론 프롬프트 생성 (fullAutoFlow/multiAccountManager와 동일 방식)
            // 기존: filteredHeadings[0].prompt 단순 복사 → 소제목과 동일한 이미지 생성됨
            // 수정: generateEnglishPromptForHeading(blogTitle) → 블로그 제목에 맞는 고유 썸네일 생성
            let thumbnailPrompt = '';
            try {
              const globalImgSettings = typeof getGlobalImageSettings === 'function' ? getGlobalImageSettings() : {};
              const thumbStyle = globalImgSettings.imageStyle || '';
              thumbnailPrompt = await generateEnglishPromptForHeading(thumbnailTitle, '', thumbStyle);
              appendLog(`🎨 AI 썸네일 프롬프트: "${thumbnailPrompt.substring(0, 60)}..."`, 'images-log-output');
            } catch {
              // AI 전부 실패 시 폴백: 첫 소제목 프롬프트 또는 기본 프롬프트
              if (filteredHeadings.length > 0 && filteredHeadings[0].prompt) {
                thumbnailPrompt = filteredHeadings[0].prompt;
              } else {
                thumbnailPrompt = `eye-catching blog thumbnail, visual metaphor for: ${thumbnailTitle}, cinematic lighting, compelling composition, hero image style`;
              }
              appendLog(`⚠️ AI 썸네일 프롬프트 실패 → 폴백 프롬프트 사용`, 'images-log-output');
            }

            appendLog(`🖼️ 전용 썸네일 생성 중... (제목: "${thumbnailTitle.substring(0, 30)}...") ${thumbnailAllowText ? '(나노바나나프로 한글 텍스트 포함)' : '(텍스트 없음)'}`, 'images-log-output');
            liveImagePreview.addLog(`🖼️ 전용 썸네일 생성 시작...`);

            const thumbnailResult = await generateImagesWithCostSafety({
              provider: imageSource,
              items: [{
                heading: thumbnailTitle,
                prompt: thumbnailPrompt,
                englishPrompt: thumbnailPrompt, // ✅ sanitizeImagePrompt 바이패스
                isThumbnail: true,
                allowText: thumbnailAllowText,
              }],
              postTitle: blogTitle,
              isFullAuto: true,
              thumbnailTextInclude: includeThumbnailText, // ✅ [2026-03-16 FIX] 텍스트 오버레이 옵션 명시적 전달
            });

            if (thumbnailResult?.success && thumbnailResult.images && thumbnailResult.images.length > 0) {
              const thumbImg = thumbnailResult.images[0];
              const thumbUrl = thumbImg.previewDataUrl || thumbImg.filePath || thumbImg.url;
              if (thumbUrl) {
                ImageManager.setImage('🖼️ 썸네일', {
                  url: thumbUrl,
                  filePath: thumbUrl,
                  previewDataUrl: thumbUrl,
                  prompt: thumbnailPrompt,
                  heading: '🖼️ 썸네일',
                  isThumbnail: true,
                  provider: imageSource,
                  timestamp: Date.now(),
                });
                appendLog(`✅ 전용 썸네일 생성 완료!`, 'images-log-output');
                liveImagePreview.addLog(`✅ 전용 썸네일 생성 완료`);
                try { syncGlobalImagesFromImageManager(); } catch { /* ignore */ }

                // ✅ [2026-02-27 NEW] 썸네일 프리뷰(ThumbnailGenerator SVG)에도 자동 적용
                try {
                  if (!thumbnailGenerator) {
                    thumbnailGenerator = new ThumbnailGenerator();
                  }
                  thumbnailGenerator.setMainText(blogTitle || thumbnailTitle);
                  await thumbnailGenerator.setBackgroundFromUrl(thumbUrl);
                  appendLog(`🖼️ 썸네일 프리뷰 자동 업데이트 완료!`, 'images-log-output');
                } catch (previewErr) {
                  console.warn('[Thumbnail] 프리뷰 자동 업데이트 실패 (무시):', previewErr);
                }
              }
            } else {
              appendLog(`⚠️ 전용 썸네일 생성 실패 → 썸네일 없이 진행`, 'images-log-output');
              liveImagePreview.addLog(`⚠️ 썸네일 생성 실패, 소제목 이미지만 생성`);
            }
          } catch (thumbError) {
            if (generationStopIsEngineLevelError(thumbError, imageSource)) throw thumbError;
            appendLog(`⚠️ 전용 썸네일 생성 오류: ${(thumbError as Error).message} → 스킵`, 'images-log-output');
          }
        }

        // ✅ [2026-06-06] 배치 요청 비활성화: 외부 엔진 에러/락 충돌 방지를 위해 항상 순차 처리
        // [2026-05-27 BUGFIX] cost-risk provider 전체로 확장 — provider별 lock(runUiActionLocked) 충돌 회피.
        //   기존: nano-banana-pro만 batch. nano-banana-2 등은 else로 빠져 개별 호출 → 첫 1개만 lock 획득, 나머지 4개 "이미 진행 중" reject.
        //   현재: nano-banana(3종)/openai-image/dall-e-3 모두 batch single IPC → lock 1번만 사용.
        const useBatchImageGeneration = false;
        if (useBatchImageGeneration && (isCostRiskImageProvider(imageSource) || imageSource === 'pollinations')) {
          appendLog(`⚡ ${imageSource} 배치 병렬 처리 시작! (cost-risk lock 회피)`, 'images-log-output');
          liveImagePreview.addLog(`⚡ 배치 병렬 처리로 빠른 생성!`);

          // ✅ [2026-02-28 FIX] 썸네일 항목도 배치에 포함 (전용 생성 스킵됨 → 배치에서 함께 생성)
          const batchHeadings = filteredHeadings;

          // 모든 소제목을 한 번에 배치로 요청 (썸네일은 이미 별도 생성됨)
          const batchItems = batchHeadings.map((heading: any, i: number) => {
            const ref = resolveReferenceImageForHeading(String(heading.title || '').trim());
            return {
              heading: heading.title,
              prompt: heading.prompt,
              englishPrompt: heading.prompt,  // ✅ [2026-02-27 FIX] PromptBuilder가 sanitizeImagePrompt 바이패스하도록 englishPrompt 설정
              isThumbnail: false,   // ✅ 전용 썸네일 별도 생성됨 → 소제목은 항상 false
              allowText: false,     // ✅ 소제목 이미지에는 텍스트 없음
              ...ref,
            };
          });

          try {
            const imageResult = await generateImagesWithCostSafety({
              provider: imageSource,
              items: batchItems,
              postTitle: blogTitle,
              isFullAuto: true,
            });

            if (imageResult.success && imageResult.images && imageResult.images.length > 0) {
              // 결과를 소제목에 매핑
              let successCount = 0;
              let failCount = 0;
              // [2026-09-17 사장님 화면] 결과를 위치(i)가 아니라 소제목 이름으로 맞춘다. main 이 headingImageMode 로
              //   항목을 걸러 결과 배열이 소제목 배열과 어긋나면, i번째 이미지가 i번째 소제목 카드에 붙어 같은
              //   이미지가 두 칸에 보이고 엉뚱한 소제목에 저장됐다. 풀오토는 resolveImageManagerKeys 로 이미 이름 기준.
              const normalizeResultHeading = (v: any): string => String(v || '').replace(/\s+/g, ' ').trim();
              for (let k = 0; k < imageResult.images.length; k++) {
                const img = imageResult.images[k];
                const imgHeading = normalizeResultHeading(img?.heading);
                let i = imgHeading ? filteredHeadings.findIndex((h: any) => normalizeResultHeading(h?.title) === imgHeading) : -1;
                if (i < 0 && typeof img?.originalIndex === 'number' && img.originalIndex >= 0 && img.originalIndex < filteredHeadings.length) i = img.originalIndex;
                if (i < 0 && !imgHeading) i = k; // 옛 결과(heading 없음)만 위치로
                const heading = i >= 0 ? filteredHeadings[i] : undefined;
                if (img && heading) {
                  const imageUrl = img.previewDataUrl || img.filePath;
                  if (imageUrl) {
                    // [v2.11.422] Generating again replaces what the slot held: the slot becomes this one picture.
                    imageSlotPutGenerated(ImageManager, heading.title, { url: imageUrl, filePath: imageUrl, previewDataUrl: imageUrl, prompt: heading.prompt, heading: heading.title });

                    // ✅ [2026-02-28 FIX] 배치 내 썸네일 항목이면 '🖼️ 썸네일' 키로도 등록
                    const headingTitleStr = String(heading.title || '').trim();
                    if (headingTitleStr.includes('🖼️ 썸네일') || headingTitleStr.includes('📌 썸네일')) {
                      ImageManager.setImage('🖼️ 썸네일', {
                        url: imageUrl, filePath: imageUrl, previewDataUrl: imageUrl,
                        prompt: heading.prompt, heading: '🖼️ 썸네일',
                        isThumbnail: true, provider: imageSource, timestamp: Date.now(),
                      });
                      appendLog(`🖼️ 배치 썸네일 → '🖼️ 썸네일' 키로 자동 등록`, 'images-log-output');
                      try { syncGlobalImagesFromImageManager(); } catch { /* ignore */ }
                      // ThumbnailGenerator SVG 프리뷰에도 자동 적용
                      try {
                        if (!thumbnailGenerator) { thumbnailGenerator = new ThumbnailGenerator(); }
                        thumbnailGenerator.setMainText(blogTitle || headingTitleStr);
                        thumbnailGenerator.setBackgroundFromUrl(imageUrl);
                      } catch { /* ignore */ }
                    }

                    successCount++;
                    const progress = Math.floor(((i + 1) / totalHeadings) * 100);
                    showImagesProgress(progress, `이미지 생성 중... (${i + 1}/${totalHeadings})`, `"${heading.title}" 완료`);

                    // ✅ [2026-02-02] 실시간 미리보기 업데이트
                    liveImagePreview.updateItem(i, 'completed', imageUrl);
                    liveImagePreview.addLog(`✅ [${i + 1}/${totalHeadings}] ${String(heading.title || '').substring(0, 25)}... 완료`);
                  } else {
                    failCount++;
                    liveImagePreview.updateItem(i, 'failed');
                    liveImagePreview.addLog(`⚠️ [${i + 1}/${totalHeadings}] ${String(heading.title || '').substring(0, 25)}... 이미지 없음`);
                  }
                } else {
                  failCount++;
                  liveImagePreview.updateItem(i, 'failed');
                }
              }

              if (successCount > 0) {
                showImagesProgress(100, '이미지 생성 완료', `성공 ${successCount}개${failCount > 0 ? `, 실패 ${failCount}개` : ''}`);
                appendLog(`🎉 총 ${successCount}개 이미지 생성 완료!${failCount > 0 ? ` (${failCount}개 실패)` : ''}`, 'images-log-output');
                liveImagePreview.complete(successCount, failCount);

                // ✅ [2026-03-16 FIX] 배치 경로에서도 setHeadings 호출 (인덱스 기반 폴백 매칭 활성화)
                ImageManager.setHeadings(filteredHeadings);

                const generatedImages = imageResult.images.filter((img: any) => img && (img.previewDataUrl || img.filePath));

                // ✅ [2026-03-16 FIX] 배치 경로에서도 displayGeneratedImages 호출 (이미지 그리드 표시)
                try { displayGeneratedImages(generatedImages); } catch { /* ignore */ }

                updatePromptItemsWithImages(generatedImages);

                // ✅ [2026-02-27 NEW] 0번 이미지 → 썸네일 자동 동기화 (전용 썸네일 실패 시 폴백)
                try {
                  const thumbImage = ImageManager.getImage('🖼️ 썸네일');
                  if (!thumbImage || !(thumbImage as any).previewDataUrl) {
                    // 전용 썸네일이 없으면 0번 이미지를 썸네일로 자동 설정
                    const firstImg = generatedImages[0];
                    if (firstImg) {
                      const firstUrl = firstImg.previewDataUrl || firstImg.filePath;
                      if (firstUrl) {
                        ImageManager.setImage('🖼️ 썸네일', {
                          url: firstUrl,
                          filePath: firstUrl,
                          previewDataUrl: firstUrl,
                          prompt: firstImg.prompt || '',
                          heading: '🖼️ 썸네일',
                          isThumbnail: true,
                          provider: imageSource,
                          timestamp: Date.now(),
                        });
                        appendLog(`🖼️ 0번 이미지를 썸네일로 자동 설정했습니다.`, 'images-log-output');

                        // ThumbnailGenerator SVG 프리뷰에도 자동 적용
                        if (!thumbnailGenerator) {
                          thumbnailGenerator = new ThumbnailGenerator();
                        }
                        thumbnailGenerator.setMainText(blogTitle || '');
                        await thumbnailGenerator.setBackgroundFromUrl(firstUrl);
                        try { syncGlobalImagesFromImageManager(); } catch { /* ignore */ }
                      }
                    }
                  }
                } catch (thumbSyncErr) {
                  console.warn('[Thumbnail] 0번 이미지 썸네일 동기화 실패:', thumbSyncErr);
                }
              } else {
                throw new Error('모든 이미지 생성 실패');
              }
            } else {
              throw new Error(imageResult.message || '배치 이미지 생성 실패');
            }
          } catch (batchError) {
            appendLog(`❌ 배치 이미지 생성 실패: ${(batchError as Error).message}`, 'images-log-output');
            liveImagePreview.addLog(`❌ 실패: ${(batchError as Error).message}`);

          }

          generateImagesBtnMain.disabled = false;
          generateImagesBtnMain.innerHTML = '<span style="font-size: 1.25rem;">🎨</span><span>AI 이미지 생성</span>';
          appendLog('💾 이미지가 저장되었습니다. 반자동 발행 시 자동으로 삽입됩니다.', 'images-log-output');
          return; // 배치 처리 완료, 아래 순차 처리 스킵
        }

        // ✅ 비용/과금 위험 provider는 동시 요청을 막기 위해 순차 처리 (nano-banana-pro 제외)
        try {
          const providerForLock =
            imageSource === 'openai-image'
                        ? 'openai-image'
                        : '';
          const sequential = providerForLock ? isCostRiskImageProvider(providerForLock) : false;
          if (sequential) {
            showImagesProgress(0, '이미지 생성 준비 중...', '소제목 분석 완료, 순차 생성 시작');
            appendLog(`⏳ ${getCostRiskProviderLabel(providerForLock)} 보호를 위해 순차 처리로 생성합니다.`, 'images-log-output');
            liveImagePreview.addLog(`⏳ ${getCostRiskProviderLabel(providerForLock)} 보호를 위해 순차 처리로 생성합니다.`);
          }
        } catch (e) {
          console.warn('[headingImageGen] catch ignored:', e);
        }

        const providerForLock =
          imageSource === 'pollinations' || imageSource === 'nano-banana-pro'
            ? 'nano-banana-pro'
            : imageSource === 'openai-image'
                        ? 'openai-image'
                        : '';
        void providerForLock;
        const shouldRunSequentially = true;
        // [2026-10-10] 젠스파크·Codex 구독 이미지: 소제목 이미지를 먼저 한 번에 요청한다(4장씩 동시, 아래 반복 직전). 받은 칸은 generateOne 이
        //   그대로 쓰고, 못 받은 칸만 아래 엔진 분기가 지금처럼 1장씩 다시 만든다.
        let gsTabPrefetched = new Map<number, any>();
        // [2026-11-06] 관련 사진 찾기: 소제목 전체를 수집기에 한 번에 물어 받은 사진(칸 위치 → 사진). 못 찾은 칸은 여기에 없고, 아래 엔진 분기가 빈 칸으로 건너뛴다.
        let collectTabPrefetched = new Map<number, any>();

        // [2026-12-04 customer report] "The thumbnail gets the AI mark, the subheading images do not."
        //   This loop kept only the image URL from the engine result, so every body image reached publish
        //   without a provider and the AI mark step skipped it as "unknown". Carry the engine name and the
        //   collected flag; publish (imageProvenance) decides from those and never marks a collected photo.
        const headingEngineMeta = (image: any, fallbackProvider: string): Record<string, unknown> => {
          const provider = String(image?.provider || fallbackProvider || '').trim();
          return {
            ...(provider ? { provider } : {}),
            ...(image?.isCollected === true ? { isCollected: true } : {}),
          };
        };

        const generateOne = async (heading: any, i: number): Promise<any | null> => {
          try {
            // ✅ [2026-02-24 UPDATED] 전용 썸네일은 이미 별도 생성됨 → 모든 소제목은 순수 이미지
            const isThumbnailSection = false; // 전용 썸네일 별도 생성됨
            const allowText = false;           // 소제목에는 텍스트 없음
            const headingForImage = heading.title;
            const promptForImage = heading.prompt;

            appendLog(`📸 [${i + 1}/${totalHeadings}] 이미지 생성 중: ${promptForImage.substring(0, 60)}... (텍스트 없음)`, 'images-log-output');

            // ✅ [2026-02-23] 종합 이미지 생성 정보 로그 (엔진 + 모델 + 스타일 + 다양성)
            {
              const _srcLabel = imageSourceNames[imageSource] || imageSource;
              const _rawPipeline = readRawPipelineSettings();
              const _style = _rawPipeline.imageStyle || 'realistic';
              const _styleNames: Record<string, string> = { 'realistic': '📸 리얼리스틱', 'vintage': '🎞️ 빈티지', 'stickman': '🖌️ 스틱맨', 'roundy': '🫧 라운디', '2d': '✏️ 2D 웹툰' };
              const _ratio = _rawPipeline.imageRatio || _rawPipeline.subheadingImageRatio || '1:1';
              let _modelLabel = '';
              if (imageSource === 'openai-image') {
                { const _oiRaw = String(_rawPipeline.openaiImageModel || '').trim(); _modelLabel = ` | 📦 모델: ${['gpt-image-2.6-sunburst', 'gpt-image-2.6-flare', 'gpt-image-2.5-sunburst', 'gpt-image-2.5-flare'].includes(_oiRaw) ? _oiRaw : 'gpt-image-2.6-sunburst'}`; } // [2026-11-06] 실제 선택 모델 표시(2.5·2.6 명시 선택은 그대로, 그 외에는 기본 2.6 Sunburst)
              }
              appendLog(`  🖥️ 엔진: ${_srcLabel}${_modelLabel} | 🎨 스타일: ${_styleNames[_style] || _style} | 📐 ${_ratio}`, 'images-log-output');
              liveImagePreview.addLog(`🖥️ ${_srcLabel}${_modelLabel} | 🎨 ${_styleNames[_style] || _style} | 📐 ${_ratio}`);

              const _A = ['🐦 버드아이', '⬇️ 로우앵글', '🌄 와이드', '👤 미디엄', '🔍 클로즈업', '🔀 더치앵글', '¾ 쿼터뷰'];
              const _L = ['☀️ 골든아워', '🌙 블루투와일라잇', '🎭 키아로스쿠로', '☁️ 디퓨즈', '💜 네온', '💡 하이키', '✨ 백라이트', '🕯️ 캔들릿', '🔆 한낮', '🌫️ 포그', '🪟 윈도우라이트'];
              const _F = ['📷 보케', '🔭 딥포커스', '🎯 셀렉티브', '🏠 틸트시프트', '🎬 랙포커스'];
              const _C = ['🌈 비비드', '🍂 어스톤', '⚫ 모노+포인트', '🧁 파스텔', '⬛ B&W스플래시', '🟠 앰버', '💎 제이드'];
              const _R = ['📐 삼분법', '⊞ 센터대칭', '↗ 리딩라인', '🖼️ 프레임인프레임', '⬜ 네거티브스페이스'];
              appendLog(`  🎲 다양성[${i}]: ${_A[i % 7]} | ${_L[i % 11]} | ${_F[i % 5]} | ${_C[i % 7]} | ${_R[i % 5]}`, 'images-log-output');
            }

            let imageUrl: string;
            let collectedMeta: Record<string, unknown> = {}; // [2026-11-06] 관련 사진 찾기로 받은 실사진의 꼬리표(출처 캡션 · AI 표시 제외). 다른 엔진에서는 비어 있다.
            let engineMeta: Record<string, unknown> = {}; // [2026-12-04] Which engine drew this slot (AI mark at publish). Empty for searched / collected photos.
            const collectTabReady = collectTabPrefetched.get(i);
            const gsTabReady = gsTabPrefetched.get(i);

            if (gsTabReady) {
              // 젠스파크·Codex 구독 이미지로 한꺼번에 받은 칸 — 다시 만들지 않는다.
              imageUrl = gsTabReady.previewDataUrl || gsTabReady.filePath;
              engineMeta = headingEngineMeta(gsTabReady, imageSource);
              appendLog(`  ✨ ${gsPrefetchLabel(imageSource)}: 한꺼번에 받은 이미지를 씁니다`, 'images-log-output');
            } else if (collectTabReady) {
              // [2026-11-06] 관련 사진 찾기: 소제목 전체를 한 번에 물어 받은 사진 — 칸마다 다시 찾지 않는다.
              imageUrl = collectTabReady.previewDataUrl || collectTabReady.filePath;
              collectedMeta = headingCollectPhotoMeta(collectTabReady);
              appendLog(`  📷 관련 사진 찾기: 찾은 사진을 씁니다`, 'images-log-output');
            // Shopping-connect guard (v1.6.3 재설계):
            //   쇼핑 커넥트 모드일 때는 엔진 허용 여부와 무관하게 이 블록으로 일원화.
            //   - 허용 엔진(nano-banana-pro, openai-image): collectedImages를 img2img 참조로 주입
            //   - 차단 엔진(imagefx 등): provider는 유지하되 main guard에서 수집이미지로 전환
            //   둘 다 isShoppingConnect: true + collectedImages 주입으로 통일.
            } else if (isShoppingConnectForCurrentPost()) {
              const isBlocked = shouldBlockEngineForShoppingConnect(imageSource);
              if (isBlocked) {
                appendLog(`  🛒 쇼핑커넥트: 수집 이미지 직접 사용 (${imageSource} 차단, 오버레이 적용)`, 'images-log-output');
                console.log(`[ImageGen] 🛒 쇼핑커넥트 가드 발동 → ${imageSource} 차단, 메인 프로세스로 위임`);
              } else {
                appendLog(`  🛒 쇼핑커넥트 AI(${imageSource}): 수집 이미지를 img2img 참조로 주입`, 'images-log-output');
                console.log(`[ImageGen] 🛒 쇼핑커넥트 AI 모드 → ${imageSource} + collectedImages(img2img)`);
              }
              const scPool = getShoppingConnectImagePool();
              const thumbnailTextInclude = readRawPipelineSettings().thumbnailTextInclude === 'true';
              const imageResult = await generateImagesWithCostSafety({
                provider: imageSource,
                items: [{
                  heading: headingForImage,
                  prompt: promptForImage,
                  englishPrompt: promptForImage,
                  isThumbnail: isThumbnailSection,
                  allowText: allowText,
                  /*
                   * [2026-09-01] 이미지를 한 장씩 넘기므로 생성기의 루프 인덱스가 늘 0 이고,
                   * 0번 다양성 힌트(bird-eye view)만 나왔다 — 전부 부감 전신샷이 된 원인이다.
                   * 소제목 순번을 실어 보내 각도 · 조명 · 색이 실제로 돌게 한다.
                   */
                  diversityIndex: i,
                }],
                postTitle: blogTitle,
                isFullAuto: true,
                isShoppingConnect: true,
                collectedImages: scPool,
                thumbnailTextInclude: isThumbnailSection ? thumbnailTextInclude : false,
                ...codexUserReferenceOptions(imageSource, { isThumbnail: isThumbnailSection }),
              });
              if (imageResult.success && imageResult.images && imageResult.images.length > 0) {
                imageUrl = imageResult.images[0].previewDataUrl || imageResult.images[0].filePath;
                engineMeta = headingEngineMeta(imageResult.images[0], '');
              } else {
                throw new Error(imageResult.message || '🛒 쇼핑커넥트: 수집된 제품 이미지가 없습니다. 먼저 "쇼핑몰 이미지 수집" 버튼으로 제품 이미지를 크롤링하세요.');
              }
            } else if (imageSource === 'pollinations' || imageSource === 'nano-banana-pro') {
              // ✅ 선택된 소스(Pollinations 또는 Nano Banana Pro) 사용
              const ref = resolveReferenceImageForHeading(String(heading.title || '').trim());
              const imageResult = await generateImagesWithCostSafety({
                provider: imageSource, // ✅ 고정된 'nano-banana-pro' 대신 imageSource 사용
                items: [{
                  heading: headingForImage, // ✅ [2026-02-24] 썸네일=H1제목
                  prompt: promptForImage,
                  englishPrompt: promptForImage,  // ✅ [2026-02-27 FIX] sanitizeImagePrompt 바이패스
                  isThumbnail: isThumbnailSection,
                  allowText: allowText,
                  ...ref,
                }],
                postTitle: blogTitle,
                isFullAuto: true // ✅ 풀오토 모드로 처리
              });
              if (imageResult.success && imageResult.images && imageResult.images.length > 0) {
                imageUrl = imageResult.images[0].previewDataUrl || imageResult.images[0].filePath;
                engineMeta = headingEngineMeta(imageResult.images[0], imageSource);
              } else {
                throw new Error(imageResult.message || '나노 바나나 프로 이미지 생성 실패');
              }
            } else if (imageSource === 'openai-image') {
              // ✅ [2026-02-23] DALL-E (OpenAI): 전용 핸들러 (기존 else 폴백 방지)
              const ref = resolveReferenceImageForHeading(String(heading.title || '').trim());
              const imageResult = await generateImagesWithCostSafety({
                provider: 'openai-image',
                items: [{
                  heading: headingForImage, // ✅ [2026-02-24] 썸네일=H1제목
                  prompt: promptForImage,
                  englishPrompt: promptForImage,  // ✅ [2026-02-27 FIX] sanitizeImagePrompt 바이패스
                  isThumbnail: isThumbnailSection,
                  allowText: allowText,
                  ...ref,
                }],
                postTitle: blogTitle,
                isFullAuto: true,
              });
              if (imageResult.success && imageResult.images && imageResult.images.length > 0) {
                imageUrl = imageResult.images[0].previewDataUrl || imageResult.images[0].filePath;
                engineMeta = headingEngineMeta(imageResult.images[0], imageSource);
              } else {
                throw new Error(imageResult.message || 'DALL-E 이미지 생성 실패');
              }
            } else if (imageSource === 'imagefx') {
              // ✅ [2026-03-16] ImageFX 전용 분기 (Google Labs, Gemini API 키 불필요)
              console.log(`[ImageGen] ✨ ImageFX (Google Labs, 제한 가능) 이미지 생성 시작`);
              const ref = resolveReferenceImageForHeading(String(heading.title || '').trim());
              const imageResult = await generateImagesWithCostSafety({
                provider: 'imagefx',
                items: [{
                  heading: headingForImage,
                  prompt: promptForImage,
                  englishPrompt: promptForImage,
                  isThumbnail: isThumbnailSection,
                  allowText: allowText,
                  ...ref,
                }],
                postTitle: blogTitle,
                isFullAuto: true,
              });
              if (imageResult.success && imageResult.images && imageResult.images.length > 0) {
                imageUrl = imageResult.images[0].previewDataUrl || imageResult.images[0].filePath;
                engineMeta = headingEngineMeta(imageResult.images[0], imageSource);
              } else {
                throw new Error(imageResult.message || 'ImageFX 이미지 생성 실패. Google 로그인 상태를 확인해주세요.');
              }
            } else if (imageSource === 'flow') {
              // [2026-05-27] Flow (Google Labs Nano Banana 2 무료 쿼터) — 본문 분기 신규
              console.log(`[ImageGen] 🍌 Flow (Google Labs Nano Banana 2 무료) 이미지 생성 시작`);
              const ref = resolveReferenceImageForHeading(String(heading.title || '').trim());
              const imageResult = await generateImagesWithCostSafety({
                provider: 'flow',
                items: [{
                  heading: headingForImage,
                  prompt: promptForImage,
                  englishPrompt: promptForImage,
                  isThumbnail: isThumbnailSection,
                  allowText: allowText,
                  ...ref,
                }],
                postTitle: blogTitle,
                isFullAuto: true,
              });
              if (imageResult.success && imageResult.images && imageResult.images.length > 0) {
                imageUrl = imageResult.images[0].previewDataUrl || imageResult.images[0].filePath;
                engineMeta = headingEngineMeta(imageResult.images[0], imageSource);
              } else {
                throw new Error(imageResult.message || 'Flow 이미지 생성 실패. Google 로그인 + AI Pro 쿼터 확인 필요.');
              }
            } else if (imageSource === 'muse-web-image' || imageSource === 'gemini-cli-image' || imageSource === 'dropshot' || imageSource === 'genspark' || imageSource === 'codex-image' || imageSource === 'nano-banana-2' || imageSource === 'nano-banana') {
              // [2026-08-04] 누락 분기 3종 추가. dropshot(무료 구독·UI 기본 선택값),
              // nano-banana-2(₩97), nano-banana(₩54)가 분기 없이 최종 else로 떨어져
              // 최고가 nano-banana-pro(₩185)로 대체 과금되던 경로를 끊는다.
              console.log(`[ImageGen] 선택 엔진으로 생성: ${imageSource}`);
              const ref = resolveReferenceImageForHeading(String(heading.title || '').trim());
              const imageResult = await generateImagesWithCostSafety({
                provider: imageSource,
                items: [{
                  heading: headingForImage,
                  prompt: promptForImage,
                  englishPrompt: promptForImage,
                  isThumbnail: isThumbnailSection,
                  allowText: allowText,
                  ...ref,
                }],
                postTitle: blogTitle,
                isFullAuto: true,
                ...codexUserReferenceOptions(imageSource, { isThumbnail: isThumbnailSection }),
              });
              if (imageResult.success && imageResult.images && imageResult.images.length > 0) {
                imageUrl = imageResult.images[0].previewDataUrl || imageResult.images[0].filePath;
                engineMeta = headingEngineMeta(imageResult.images[0], imageSource);
              } else {
                throw new Error(imageResult.message || `${imageSource} 이미지 생성 실패`);
              }
            } else if (imageSource === 'collect-photos') {
              // [2026-11-06] 관련 사진 찾기: 소제목 전체를 위에서 한 번에 물었는데 이 칸의 사진이 없다 — 그리지 않으므로 실패가 아니라 빈 칸이다.
              //   다른 엔진으로 대체하지 않는다(자동 폴백 금지). 아래 catch 가 이 문구를 보고 건너뛴다.
              throw new Error('관련 사진 찾기: 맞는 사진이 없어 비워 둡니다');
            } else if (imageSource === 'naver-search' || imageSource === 'naver') {
              // ✅ 네이버 이미지 검색: 사용자가 명시적으로 선택한 경우에만 사용
              imageUrl = await searchNaverImage(promptForImage);
            } else {
              // [2026-08-04] 알 수 없는 엔진을 유료 엔진으로 조용히 대체하지 않는다.
              // 사용자가 고르지 않은 모델에 과금하는 것은 자동 폴백 금지 정책 위반이며,
              // 여기서 대체가 일어나면 신규 엔진 추가 시 배선 누락이 은폐된다.
              console.error(`[ImageGen] 알 수 없는 이미지 소스 "${imageSource}" — 대체 생성하지 않고 중단`);
              appendLog(`  ⛔ 알 수 없는 엔진 "${imageSource}" — 자동 대체 없이 중단합니다. 이미지 엔진을 다시 선택해주세요.`, 'images-log-output');
              throw new Error(`알 수 없는 이미지 엔진 "${imageSource}" — 자동 대체를 하지 않습니다. 설정에서 엔진을 다시 선택해주세요.`);
            }

            // 진행률 업데이트 (완료된 개수 기준)
            completedCount++;
            const headingProgressMax = 100;
            const currentProgress = Math.floor((completedCount / totalHeadings) * headingProgressMax);
            showImagesProgress(currentProgress, `이미지 생성 중... (${completedCount}/${totalHeadings})`, `"${heading.title}" 이미지 생성 완료`);
            appendLog(`✅ [${completedCount}/${totalHeadings}] 이미지 생성 완료`, 'images-log-output');

            // ✅ [2026-02-02] 실시간 미리보기 업데이트
            liveImagePreview.updateItem(i, 'completed', imageUrl);
            liveImagePreview.addLog(`✅ [${completedCount}/${totalHeadings}] ${String(heading.title || '').trim()} 완료`);

            return {
              ...engineMeta,
              // [SPEC-NAVER-IMAGE-2026] Keep the thumbnail director's flags (provider / no-overlay / real photo).
              ...takeThumbnailDirectorMeta(headingForImage, imageUrl),
              url: imageUrl,
              ...collectedMeta,
              prompt: promptForImage,
              heading: headingForImage,
              index: i
            };
          } catch (error) {
            completedCount++;
            const currentProgress = Math.floor((completedCount / totalHeadings) * 100);
            // [SPEC-NAVER-IMAGE-2026 FINAL §1] A heading the odd/even setting leaves out is a skip, not a failure.
            if (/소제목 이미지 설정\(.+\)에 따라/.test(String((error as Error)?.message || ''))) {
              appendLog(`⏭️ [${completedCount}/${totalHeadings}] "${String(heading.title || '').trim()}" — 소제목 이미지 설정(홀수/짝수)에 따라 이미지 없음`, 'images-log-output');
              showImagesProgress(currentProgress, `이미지 생성 중... (${completedCount}/${totalHeadings})`, `"${heading.title}" 설정상 이미지 없음`);
              liveImagePreview.updateItem(i, 'pending');
              liveImagePreview.addLog(`⏭️ ${String(heading.title || '').trim()} — 설정상 이미지 없음`);
              return null;
            }
            // [2026-11-06] 관련 사진 찾기: 맞는 사진이 없는 칸은 실패가 아니라 빈 칸이다(다른 엔진으로 대체하지 않는다).
            if (/맞는 사진이 없어 비워 둡니다/.test(String((error as Error)?.message || ''))) {
              appendLog(`⏭️ [${completedCount}/${totalHeadings}] "${String(heading.title || '').trim()}" — 맞는 사진을 못 찾아 비워 둡니다`, 'images-log-output');
              showImagesProgress(currentProgress, `이미지 생성 중... (${completedCount}/${totalHeadings})`, `"${heading.title}" 맞는 사진 없음`);
              liveImagePreview.updateItem(i, 'pending');
              liveImagePreview.addLog(`⏭️ ${String(heading.title || '').trim()} — 맞는 사진 없음, 비워 둠`);
              return null;
            }
            if (generationStopIsEngineLevelError(error, imageSource)) throw error;
            appendLog(`❌ [${completedCount}/${totalHeadings}] 이미지 생성 실패: ${(error as Error).message}`, 'images-log-output');
            reportCodexReferenceFailure((error as Error)?.message);
            showImagesProgress(currentProgress, `이미지 생성 중... (${completedCount}/${totalHeadings})`, `"${heading.title}" 이미지 생성 실패`);
            // ✅ [2026-02-02] 실시간 미리보기 업데이트
            liveImagePreview.updateItem(i, 'failed');
            liveImagePreview.addLog(`❌ [${completedCount}/${totalHeadings}] ${String(heading.title || '').trim()} 실패: ${(error as Error).message}`);
            return null;
          }
        };

        // [2026-11-04] codex-image 도 같은 경로: main 이 한 세션 한 장씩 4개를 동시에 돌린다(gsPrefetchBatchProvider).
        // [2026-11-04] 사장님: "풀오토는 썸네일에 글자가 들어가는데 이미지 관리 탭에서 만들면 안 들어간다". 썸네일 칸을 본문과
        //   같이 한 번에 보내면 isThumbnail:false · allowText:false 로 나가고, 썸네일 디렉터(문구 AUTO · 엔진이 제목 포스터를 그림)는
        //   한 장짜리 호출에만 붙어 통째로 빠졌다. 풀오토와 같은 규칙(gsPrefetchBodyIndexes)으로 썸네일은 빼고, 1장씩 경로가 만든다.
        const gsTabItems = gsPrefetchBatchProvider(imageSource) && !isShoppingConnectForCurrentPost()
          ? filteredHeadings.map((heading: any, i: number) => {
            const gsTabTitle = String(heading.title || '');
            return {
              heading: heading.title,
              prompt: heading.prompt,
              englishPrompt: heading.prompt,
              isThumbnail: gsTabTitle.includes('🖼️ 썸네일') || gsTabTitle.includes('📌 썸네일'),
              allowText: false,
              diversityIndex: i,
              ...resolveReferenceImageForHeading(gsTabTitle.trim()),
            };
          })
          : [];
        const gsTabBodyIndexes = gsPrefetchBodyIndexes(imageSource, gsTabItems);
        if (gsTabBodyIndexes.length > 0) {
          const gsTabBatch = gsTabBodyIndexes.map((i: number) => gsTabItems[i]);
          appendLog(`🚀 ${gsPrefetchLabel(imageSource)}: 소제목 이미지 ${gsTabBatch.length}장을 한 번에 요청합니다 (최대 4장 동시).`, 'images-log-output');
          gsTabBodyIndexes.forEach((i: number) => liveImagePreview.updateItem(i, 'generating'));
          try {
            const gsTabResult = await generateImagesWithCostSafety({
              provider: imageSource,
              items: gsTabBatch,
              ...codexUserReferenceOptions(imageSource),
              postTitle: blogTitle,
              isFullAuto: true,
              allowPartialResults: true,
            });
            gsTabPrefetched = gsPrefetchMatchImages(gsTabItems, gsTabBodyIndexes, Array.isArray(gsTabResult?.images) ? gsTabResult.images : []);
            const gsTabMissing = gsTabBatch.length - gsTabPrefetched.size;
            appendLog(`✅ ${gsPrefetchLabel(imageSource)}: ${gsTabPrefetched.size}/${gsTabBatch.length}장 받음${gsTabMissing > 0 ? ` — 못 받은 ${gsTabMissing}칸은 1장씩 다시 만듭니다` : ''}${gsTabPrefetched.size === 0 && gsTabResult?.message ? ` (${String(gsTabResult.message).substring(0, 160)})` : ''}`, 'images-log-output');
          } catch (gsTabError) {
            if (generationStopIsEngineLevelError(gsTabError, imageSource)) throw gsTabError;
            appendLog(`⚠️ ${gsPrefetchLabel(imageSource)} 한꺼번에 요청 실패 — 1장씩 만듭니다: ${String((gsTabError as Error)?.message || gsTabError).substring(0, 160)}`, 'images-log-output');
          }
        }

        const results: Array<any | null> = [];

        // [2026-11-06] 관련 사진 찾기: 소제목마다 따로 부르면 수집기가 글 전체(제목·도입·다른 소제목)를 못 보고 중복도 못 거른다.
        //   소제목 전체를 한 번에 보내고, 받은 사진은 소제목 이름으로 칸에 맞춘다. 못 찾은 칸은 빈 칸 — generateOne 이 건너뛴다.
        //   수집기가 오류(동의 없음 등)를 돌려주면 다른 엔진으로 대체하지 않고 여기서 멈춘다(바깥 catch 가 안내).
        if (imageSource === 'collect-photos' && !isShoppingConnectForCurrentPost() && filteredHeadings.length > 0) {
          const collectItems = filteredHeadings.map((heading: any) => ({
            heading: heading.title,
            prompt: heading.prompt,
            englishPrompt: heading.prompt,
            isThumbnail: false,
            allowText: false,
          }));
          const collectThumbnailTitle = blogTitle || resolveFirstHeadingTitleForThumbnail() || '블로그 썸네일';
          // The thumbnail slot goes last so the body slots keep their heading positions (collectTabPrefetched keys).
          const collectRequestItems = collectThumbnailWithBody
            ? [...collectItems, {
              heading: collectThumbnailTitle,
              prompt: collectThumbnailTitle,
              englishPrompt: collectThumbnailTitle,
              isThumbnail: true,
              allowText: false,
            }]
            : collectItems;
          appendLog(`📷 관련 사진 찾기: 소제목 ${collectItems.length}칸${collectThumbnailWithBody ? '과 썸네일' : ''}의 사진을 한 번에 찾습니다.`, 'images-log-output');
          collectItems.forEach((_item: any, i: number) => liveImagePreview.updateItem(i, 'generating'));
          const collectRequest = {
            provider: 'collect-photos',
            items: collectRequestItems,
            postTitle: blogTitle,
            isFullAuto: true,
            collectWholeArticle: true,
            imageGenerationTimeoutMs: COLLECT_JOB_TIMEOUT_MS,
          };
          // [2026-11-15] The photo-check engine could not run (limit / login): ask how to go on, then search again from the start.
          //   "직접 고를게요" hands the failure back unchanged, so it stops right below as before.
          const collectResult = await photoCheckRetryLoop(
            await generateImagesWithCostSafety(collectRequest),
            (mode) => generateImagesWithCostSafety({ ...collectRequest, photoCheckMode: mode, paidClaudePhotoRetry: mode === 'api-claude' }),
            (message) => appendLog(message, 'images-log-output'),
          );
          if (collectResult?.success === false) {
            collectItems.forEach((_item: any, i: number) => liveImagePreview.updateItem(i, 'failed'));
            throw new Error(String(collectResult.message || '관련 사진 찾기에 실패했습니다.'));
          }
          collectTabPrefetched = gsPrefetchMatchImages(
            collectItems,
            collectItems.map((_item: any, i: number) => i),
            Array.isArray(collectResult?.images) ? collectResult.images : [],
          );
          appendLog(`✅ 관련 사진 찾기: ${collectItems.length}칸 중 ${collectTabPrefetched.size}칸에 사진을 찾았습니다`, 'images-log-output');
          if (collectThumbnailWithBody) {
            const collectThumb = (Array.isArray(collectResult?.images) ? collectResult.images : []).find((img: any) => img?.isThumbnail === true);
            const collectThumbUrl = String(collectThumb?.previewDataUrl || collectThumb?.filePath || '');
            if (collectThumbUrl) {
              ImageManager.setImage('🖼️ 썸네일', {
                url: collectThumbUrl,
                filePath: collectThumbUrl,
                previewDataUrl: collectThumbUrl,
                prompt: collectThumbnailTitle,
                isThumbnail: true,
                heading: '🖼️ 썸네일',
                timestamp: Date.now(),
                ...headingCollectPhotoMeta(collectThumb),
              });
              try { syncGlobalImagesFromImageManager(); } catch { /* ignore */ }
              try {
                if (!thumbnailGenerator) { thumbnailGenerator = new ThumbnailGenerator(); }
                thumbnailGenerator.setMainText(blogTitle || collectThumbnailTitle);
                await thumbnailGenerator.setBackgroundFromUrl(collectThumbUrl);
              } catch { /* the preview is optional */ }
              appendLog(`🖼️ 썸네일: 제목으로 찾은 사진을 넣었습니다`, 'images-log-output');
            } else {
              appendLog(`⚠️ 썸네일에 맞는 사진을 못 찾아 비워 둡니다`, 'images-log-output');
            }
          }
        }
        if (shouldRunSequentially) {
          // [2026-10-20 사장님 "저번부터 고치라 했는데"] 9/2 의 미리보기 자리 배치(imagePreviewBatch)는 "비어있는 소제목만"
          //   버튼에만 붙어 있었다. 이 버튼의 루프도 소제목마다 IPC 1번 → main 은 늘 index 0 → 1번 타일이 생성된
          //   이미지를 전부 차례로 보여 줬다. 루프가 자기 자리를 알려준다.
          beginImagePreviewBatch(filteredHeadings.length);
          try {
            for (let i = 0; i < filteredHeadings.length; i++) {
              setImagePreviewBatchSlot(i);
              const result = await generateOne(filteredHeadings[i], i);
              results.push(result);
              if (imageSource === 'muse-web-image') {
                generationStopRememberMuseImage(result,i,(heading,image)=>ImageManager.setImage(heading,image));
                syncGlobalImagesFromImageManager();
              }
            }
          } finally { endImagePreviewBatch(); }
        }

        // ✅ IMPORTANT: 결과 null(실패) 때문에 인덱스가 당겨지면 소제목 매칭이 깨짐.
        // 따라서 headings 기준으로 인덱스를 고정한 채, 성공한 항목만 이미지로 채운다.
        const normalizedImages = filteredHeadings
          .map((heading: any, idx: number) => {
            const img = results[idx];
            if (!img) return null;
            const headingTitle = String(img?.heading || heading?.title || `소제목 ${idx + 1}`).trim();
            const rawUrl = String(img?.url || '').trim();
            if (!rawUrl) return null;
            return {
              heading: headingTitle,
              filePath: rawUrl,
              url: rawUrl,
              previewDataUrl: rawUrl,
              prompt: String(img?.prompt || heading?.prompt || '').trim(),
              headingIndex: idx,
              isThumbnail: false, // ✅ 전용 썸네일 별도 생성됨 → 소제목은 항상 false
              // [SPEC-NAVER-IMAGE-2026] director flags survive to ImageManager → publish.
              ...(img?.provider ? { provider: img.provider } : {}),
              ...(img?.disableTextOverlay === true ? { disableTextOverlay: true } : {}),
              ...(img?.isCollected === true ? { isCollected: true } : {}),
              ...(img?.caption ? { caption: img.caption } : {}),
              ...(img?.sourceUrl ? { sourceUrl: img.sourceUrl } : {}),
            };
          })
          .filter((v: any) => v !== null);

        const generatedImages = normalizedImages;

        // ✅ 소제목 정보도 동기화 (썸네일/발행에서 인덱스 매칭 안정화)
        ImageManager.setHeadings(filteredHeadings);

        // ✅ 썸네일 지정/발행에서 확실히 찾도록 ImageManager에도 등록 (소제목 이미지만)
        normalizedImages.forEach((img: any) => {
          if (img?.heading) {
            ImageManager.setImage(img.heading, {
              ...img,
              timestamp: Date.now(),
            });
            // ✅ [2026-02-28 FIX] 순차 처리에서도 썸네일 항목이면 '🖼️ 썸네일' 키로 등록
            const hTitle = String(img.heading || '').trim();
            if (hTitle.includes('🖼️ 썸네일') || hTitle.includes('📌 썸네일')) {
              ImageManager.setImage('🖼️ 썸네일', {
                ...img,
                heading: '🖼️ 썸네일',
                isThumbnail: true,
                // [SPEC-NAVER-IMAGE-2026] A real-photo composite keeps its own provider (no AI mark).
                provider: img.provider || imageSource,
                timestamp: Date.now(),
              });
              appendLog(`🖼️ 순차 썸네일 → '🖼️ 썸네일' 키로 자동 등록`, 'images-log-output');
              // ThumbnailGenerator SVG 프리뷰에도 자동 적용
              try {
                if (!thumbnailGenerator) { thumbnailGenerator = new ThumbnailGenerator(); }
                thumbnailGenerator.setMainText(blogTitle || hTitle);
                thumbnailGenerator.setBackgroundFromUrl(img.url || img.filePath);
              } catch { /* ignore */ }
            }
          }
        });
        // ✅ [2026-02-12 P1 FIX #5] 직접 할당 → syncGlobalImagesFromImageManager
        try { syncGlobalImagesFromImageManager(); } catch { /* ignore */ }

        // ✅ 영어 프롬프트 이미지 미리보기 업데이트
        updatePromptItemsWithImages(normalizedImages);

        const successCount = generatedImages.length;
        const failCount = totalHeadings - successCount;
        const totalCount = (normalizedImages || []).length;
        showImagesProgress(100, '이미지 생성 완료', totalCount > 0 ? `소제목 이미지 ${totalCount}개 준비 완료` : '이미지 생성 완료');

        // ✅ [2026-02-02] 실시간 미리보기 완료
        liveImagePreview.complete(successCount, failCount);

        appendLog(`🎉 총 ${generatedImages.length}개의 소제목 이미지가 생성되었습니다!`, 'images-log-output');

        appendLog(`💾 이미지가 저장되었습니다. 반자동 발행 시 자동으로 삽입됩니다.`, 'images-log-output');

      } catch (error) {
        appendLog(`❌ 이미지 생성 실패: ${(error as Error).message}`, 'images-log-output');
        alert(`❌ 이미지 생성 실패: ${(error as Error).message}`);
        liveImagePreview.addLog(`❌ 이미지 생성 실패: ${(error as Error).message}`);

      } finally {
        delete (window as any).__manualImageGenerationInProgress;
        if (generateImagesBtnMain) {
          generateImagesBtnMain.disabled = false;
          generateImagesBtnMain.innerHTML = '<span style="font-size: 1.25rem;">🎨</span><span>프롬프트대로 이미지 생성하기</span>';
        }
      }
    });
  }
  /**
   * [2026-09-08] 소제목에 실제로 쓸 수 있는 이미지가 붙어 있는가.
   *
   * "비어있는 소제목만 생성" 의 대상 선별과 완료 판정이 같은 기준을 봐야 한다.
   * 예전에는 선별에만 쓰이고 완료는 결과를 보지 않아, 0장이 나와도 "완료" 가 떴다.
   */
  const headingHasUsableImage = (headingTitle: string): boolean => {
    const title = String(headingTitle || '').trim();
    if (!title) return false;
    try {
      const resolvedKey = ImageManager.resolveHeadingKey(title);
      const primary = ImageManager.getImage(resolvedKey);
      const key = String(getStableImageKey(primary) || '').trim();
      if (!primary || !key) return false;
      const list = ImageManager.getImages(resolvedKey) || [];
      return Array.isArray(list) && list.length > 0;
    } catch {
      return false;
    }
  };

  // ✅ 비어있는 소제목만 이미지 생성 버튼
  const generateRemainingImagesBtn = document.getElementById('generate-remaining-images-btn') as HTMLButtonElement;
  if (generateRemainingImagesBtn) {
    generateRemainingImagesBtn.addEventListener('click', async () => {
      // [2026-05-27 BUGFIX] 새 시도 시 진행 로그 초기화
      const logEl = document.getElementById('images-log-output');
      if (logEl) logEl.innerHTML = '';
      const headings = getCurrentImageHeadings();
      if (headings.length === 0) {
        alert('먼저 소제목을 분석해주세요.');
        return;
      }

      // ✅ 버그 수정: ImageManager 기반으로 비어있는 소제목 감지 (DOM 대신)
      const emptyHeadings = headings.filter((h: any) => {
        const headingTitle = String(h?.title || h?.heading || '').trim();
        if (!headingTitle) return false;
        return !headingHasUsableImage(headingTitle);
      });

      if (emptyHeadings.length === 0) {
        alert('✅ 모든 소제목에 이미지가 배치되어 있습니다!');
        return;
      }

      const selectedSource = document.querySelector('.image-source-btn.selected') as HTMLButtonElement;
      // ✅ [2026-02-02 FIX] 드롭다운 값 우선 사용
      const dropdownSource = (document.getElementById('image-source-select') as HTMLSelectElement)?.value;
      const imageSource = dropdownSource || selectedSource?.dataset.source || 'openai-image'; // [2026-10-10] 저장값 없음 기본 = 덕트테이프
      if (imgSyncBlockLocalFolderGeneration(imageSource, (message) => appendLog(message, 'images-log-output'))) return;
      console.log(`[ImageGeneration] 남은 이미지 소스: ${imageSource}`);

      try {
        (window as any).__manualImageGenerationInProgress = true;
        generateRemainingImagesBtn.disabled = true;
        generateRemainingImagesBtn.innerHTML = '<span>🔄</span><span>생성 중...</span>';

        aiProgressModal.show('비어있는 소제목 이미지 생성 중...', {
          autoAnimate: false,
          icon: '✨',
          initialLog: '⏳ 비어있는 소제목에 이미지 생성을 시작합니다...',
        });
        showImagesProgress(0, '비어있는 소제목 이미지 생성 시작...', `${emptyHeadings.length}개 소제목 대상`);

        appendLog(`🎨 비어있는 ${emptyHeadings.length}개 소제목에 이미지 생성 시작...`, 'images-log-output');
        aiProgressModal.addLog(`🎨 비어있는 ${emptyHeadings.length}개 소제목에 이미지 생성 시작...`);

        // [2026-09-02 사장님] 소제목마다 IPC 한 번 → main 은 늘 index 0 → 1번 타일만 바뀌던 것. 루프가 자리를 알려준다.
        beginImagePreviewBatch(emptyHeadings.length);
        try {
        for (let i = 0; i < emptyHeadings.length; i++) {
          const heading = emptyHeadings[i];
          // [2026-09-08] 못 찾으면 -1 이 그대로 다양성 시드로 흘러 각도가 엉킨다. 루프 순번으로 받는다.
          const foundIndex = headings.findIndex((h: any) => h.title === heading.title);
          const originalIndex = foundIndex >= 0 ? foundIndex : i;
          setImagePreviewBatchSlot(i);

          appendLog(`📸 [${i + 1}/${emptyHeadings.length}] "${heading.title}" 이미지 생성 중...`, 'images-log-output');
          // ✅ [2026-02-23] 종합 이미지 생성 정보 로그 (엔진 + 모델 + 스타일 + 다양성)
          {
            const _srcLabel = imageSourceNames[imageSource] || imageSource;
            const _rawPipeline = readRawPipelineSettings();
            const _style = _rawPipeline.imageStyle || 'realistic';
            const _styleNames: Record<string, string> = { 'realistic': '📸 리얼리스틱', 'vintage': '🎞️ 빈티지', 'stickman': '🖌️ 스틱맨', 'roundy': '🫧 라운디', '2d': '✏️ 2D 웹툰' };
            const _ratio = _rawPipeline.imageRatio || _rawPipeline.subheadingImageRatio || '1:1';
            let _modelLabel = '';
            if (imageSource === 'openai-image') {
              { const _oiRaw = String(_rawPipeline.openaiImageModel || '').trim(); _modelLabel = ` | 📦 모델: ${['gpt-image-2.6-sunburst', 'gpt-image-2.6-flare', 'gpt-image-2.5-sunburst', 'gpt-image-2.5-flare'].includes(_oiRaw) ? _oiRaw : 'gpt-image-2.6-sunburst'}`; } // [2026-11-06] 실제 선택 모델 표시(2.5·2.6 명시 선택은 그대로, 그 외에는 기본 2.6 Sunburst)
            }
            appendLog(`  🖥️ 엔진: ${_srcLabel}${_modelLabel} | 🎨 스타일: ${_styleNames[_style] || _style} | 📐 ${_ratio}`, 'images-log-output');

            const _A = ['🐦 버드아이', '⬇️ 로우앵글', '🌄 와이드', '👤 미디엄', '🔍 클로즈업', '🔀 더치앵글', '¾ 쿼터뷰'];
            const _L = ['☀️ 골든아워', '🌙 블루투와일라잇', '🎭 키아로스쿠로', '☁️ 디퓨즈', '💜 네온', '💡 하이키', '✨ 백라이트', '🕯️ 캔들릿', '🔆 한낮', '🌫️ 포그', '🪟 윈도우라이트'];
            const _F = ['📷 보케', '🔭 딥포커스', '🎯 셀렉티브', '🏠 틸트시프트', '🎬 랙포커스'];
            const _C = ['🌈 비비드', '🍂 어스톤', '⚫ 모노+포인트', '🧁 파스텔', '⬛ B&W스플래시', '🟠 앰버', '💎 제이드'];
            const _R = ['📐 삼분법', '⊞ 센터대칭', '↗ 리딩라인', '🖼️ 프레임인프레임', '⬜ 네거티브스페이스'];
            appendLog(`  🎲 다양성[${i}]: ${_A[i % 7]} | ${_L[i % 11]} | ${_F[i % 5]} | ${_C[i % 7]} | ${_R[i % 5]}`, 'images-log-output');
          }
          const p = Math.floor((i / Math.max(1, emptyHeadings.length)) * 100);
          showImagesProgress(p, `이미지 생성 중... (${i + 1}/${emptyHeadings.length})`, String(heading.title || ''));
          aiProgressModal.update(p, `이미지 생성 중... (${i + 1}/${emptyHeadings.length})`);
          aiProgressModal.addLog(`📸 [${i + 1}/${emptyHeadings.length}] ${String(heading.title || '').trim()} 생성 중...`);

          await regenerateSingleImageForHeading(originalIndex, heading.title, heading.prompt, {stopOnEngineFailure:true,provider:imageSource});
        }
        } finally { endImagePreviewBatch(); }

        // ✅ 영어 프롬프트 이미지 미리보기 업데이트
        const allImages = (window as any).imageManagementGeneratedImages || [];
        updatePromptItemsWithImages(allImages);

        /*
         * [2026-09-08 사용자 실측] "생성 완료" 가 떴는데 이미지가 없었다.
         *
         * regenerateSingleImageForHeading 은 실패를 자기 catch 에서 삼키고 rethrow 하지 않는다
         * (429·타임아웃도 그렇게 지나간다). 그래서 루프는 언제나 정상 종료했고, 완료 문구는
         * 결과를 보지 않고 대상 개수(emptyHeadings.length)를 그대로 찍었다 — 0장이어도 "완료".
         * 성공 판정을 대상 개수가 아니라 실제로 채워진 증가분으로 바꾼다.
         */
        const filledCount = emptyHeadings.filter(
          (h: any) => headingHasUsableImage(String(h?.title || h?.heading || '')),
        ).length;
        const failedCount = emptyHeadings.length - filledCount;

        if (filledCount === 0) {
          const message = `이미지가 한 장도 생성되지 않았습니다 (대상 ${emptyHeadings.length}개). `
            + '위 로그의 실패 사유(할당량 초과·타임아웃 등)를 확인해주세요.';
          appendLog(`❌ ${message}`, 'images-log-output');
          showImagesProgress(100, '❌ 이미지 생성 실패', `0/${emptyHeadings.length}`);
          aiProgressModal.complete(false, {
            failureTitle: '이미지 생성 실패',
            failureIcon: '❌',
            failureLog: `❌ ${message}`,
          });
        } else if (failedCount > 0) {
          const message = `${filledCount}/${emptyHeadings.length}개만 생성되었습니다 (${failedCount}개 실패). `
            + '비어있는 소제목이 남아 있습니다 — 다시 시도하거나 다른 엔진을 선택해주세요.';
          appendLog(`⚠️ ${message}`, 'images-log-output');
          showImagesProgress(100, '⚠️ 일부만 생성됨', `${filledCount}/${emptyHeadings.length}`);
          aiProgressModal.complete(false, {
            failureTitle: '일부만 생성됨',
            failureIcon: '⚠️',
            failureLog: `⚠️ ${message}`,
          });
        } else {
          appendLog(`✅ ${filledCount}개 이미지 생성 완료!`, 'images-log-output');
          showImagesProgress(100, '✅ 이미지 생성 완료!', `${filledCount}개 완료`);
          aiProgressModal.complete(true, {
            successTitle: '이미지 생성 완료!',
            successIcon: '✅',
            successLog: `✅ ${filledCount}개 이미지 생성 완료!`,
          });
        }

      } catch (error) {
        appendLog(`❌ 이미지 생성 실패: ${(error as Error).message}`, 'images-log-output');
        aiProgressModal.complete(false, {
          failureTitle: '이미지 생성 실패',
          failureIcon: '❌',
          failureLog: `❌ 이미지 생성 실패: ${(error as Error).message}`,
        });
      } finally {
        delete (window as any).__manualImageGenerationInProgress;
        generateRemainingImagesBtn.disabled = false;
        generateRemainingImagesBtn.innerHTML = '<span style="font-size: 1.25rem;">✨</span><span>비어있는 소제목만 이미지 생성</span>';
      }
    });
  }

  // ✅ 비어있는 소제목만 이미지 수집 버튼
  const collectRemainingImagesBtn = document.getElementById('collect-remaining-images-btn') as HTMLButtonElement;
  if (collectRemainingImagesBtn) {
    collectRemainingImagesBtn.addEventListener('click', async () => {
      // [2026-05-27 BUGFIX] 새 시도 시 진행 로그 초기화
      const logEl = document.getElementById('images-log-output');
      if (logEl) logEl.innerHTML = '';
      const headings = getCurrentImageHeadings();
      if (headings.length === 0) {
        if ((window as any).toastManager) (window as any).toastManager.warning('먼저 소제목을 분석해주세요.');
        return;
      }

      // ✅ 버그 수정: ImageManager 기반으로 비어있는 소제목 감지 (DOM 대신)
      const emptyHeadings = headings.filter((h: any) => {
        const headingTitle = String(h?.title || h?.heading || '').trim();
        if (!headingTitle) return false;
        return !headingHasUsableImage(headingTitle);
      });

      if (emptyHeadings.length === 0) {
        if ((window as any).toastManager) (window as any).toastManager.success('✅ 모든 소제목에 이미지가 배치되어 있습니다!');
        return;
      }

      // 검색어 가져오기
      let searchKeyword = (document.getElementById('image-title') as HTMLInputElement)?.value?.trim() || '';
      if (!searchKeyword) {
        searchKeyword = (document.getElementById('unified-generated-title') as HTMLInputElement)?.value?.trim() ||
          (document.getElementById('unified-title') as HTMLInputElement)?.value?.trim() || '';
      }

      if (!searchKeyword) {
        if ((window as any).toastManager) (window as any).toastManager.warning('⚠️ 이미지 수집을 위한 제목/키워드를 입력해주세요.');
        return;
      }

      try {
        collectRemainingImagesBtn.disabled = true;
        collectRemainingImagesBtn.innerHTML = '<span>🔄</span><span>수집 중...</span>';

        aiProgressModal.show('비어있는 소제목 이미지 수집 중...', {
          autoAnimate: false,
          icon: '🔍',
          initialLog: '⏳ 네이버 이미지 수집을 시작합니다...',
        });
        showImagesProgress(0, '이미지 수집 시작...', `${emptyHeadings.length}개 소제목 대상`);

        appendLog(`🔍 비어있는 ${emptyHeadings.length}개 소제목에 이미지 수집 시작...`, 'images-log-output');
        aiProgressModal.addLog(`🔍 비어있는 ${emptyHeadings.length}개 소제목에 이미지 수집 시작...`);

        // 네이버 이미지 검색
        showImagesProgress(10, '네이버 이미지 검색 중...', searchKeyword.substring(0, 40));
        aiProgressModal.update(10, '네이버 이미지 검색 중...');
        const result = await window.api.searchNaverImages(searchKeyword);

        if (result.success && result.images && result.images.length > 0) {
          // 비어있는 소제목에 이미지 배치
          const imagesToUse = result.images
            .map((image: any) => {
              const resolvedUrl = String(
                image?.url ||
                image?.link ||
                image?.filePath ||
                image?.previewDataUrl ||
                image?.thumbnail ||
                ''
              ).trim();
              const previewUrl = String(
                image?.thumbnail ||
                image?.previewDataUrl ||
                image?.filePath ||
                image?.url ||
                image?.link ||
                ''
              ).trim() || resolvedUrl;
              return resolvedUrl ? { ...image, resolvedUrl, previewUrl } : null;
            })
            .filter((image: any) => image !== null)
            .slice(0, emptyHeadings.length);

          if (imagesToUse.length === 0) {
            throw new Error('검색 결과에 사용할 수 있는 이미지 URL이 없습니다.');
          }

          for (let i = 0; i < Math.min(imagesToUse.length, emptyHeadings.length); i++) {
            const heading = emptyHeadings[i];
            const image = imagesToUse[i];
            const originalIndex = headings.findIndex((h: any) => h.title === heading.title);

            const p = Math.floor(((i + 1) / Math.max(1, Math.min(imagesToUse.length, emptyHeadings.length))) * 90);
            showImagesProgress(p, `이미지 배치 중... (${i + 1}/${Math.min(imagesToUse.length, emptyHeadings.length)})`, String(heading.title || ''));
            aiProgressModal.update(p, `이미지 배치 중... (${i + 1}/${Math.min(imagesToUse.length, emptyHeadings.length)})`);
            aiProgressModal.addLog(`✅ [${i + 1}/${Math.min(imagesToUse.length, emptyHeadings.length)}] ${String(heading.title || '').trim()} 배치`);

            // ✅ 안전한 HTML 이스케이프
            const safeTitle = escapeHtml(heading.title || '');
            const safePrompt = escapeHtml(heading.prompt || '');
            const imageUrl = image.previewUrl || image.resolvedUrl;

            // 이미지 미리보기 업데이트
            const promptItem = document.querySelector(`.prompt-item[data-index="${originalIndex + 1}"]`);
            if (promptItem) {
              const imageContainer = promptItem.querySelector('.generated-image');
              if (imageContainer) {
                imageContainer.innerHTML = `
                  <img src="${imageUrl}" 
                       style="width: 100%; height: 100%; object-fit: cover; border-radius: 6px;"
                       onerror="this.src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22%3E%3Crect fill=%22%23ddd%22 width=%22100%22 height=%22100%22/%3E%3Ctext x=%2250%22 y=%2250%22 text-anchor=%22middle%22 fill=%22%23999%22%3E로드 실패%3C/text%3E%3C/svg%3E'">
                  <div style="position: absolute; bottom: 0; left: 0; right: 0; padding: 0.5rem; background: linear-gradient(transparent, rgba(0,0,0,0.8)); display: flex; gap: 0.5rem; justify-content: center;">
                    <button type="button" class="select-local-image-btn" data-heading-index="${originalIndex}" style="padding: 0.25rem 0.5rem; background: #8b5cf6; color: white; border: none; border-radius: 4px; font-size: 0.75rem; cursor: pointer;">📁</button>
                    <button type="button" class="regenerate-single-image-btn" data-heading-index="${originalIndex}" style="padding: 0.25rem 0.5rem; background: #3b82f6; color: white; border: none; border-radius: 4px; font-size: 0.75rem; cursor: pointer;">🔄</button>
                    <button type="button" class="remove-heading-image-btn" data-heading-index="${originalIndex}" style="padding: 0.25rem 0.5rem; background: #ef4444; color: white; border: none; border-radius: 4px; font-size: 0.75rem; cursor: pointer;">🗑️</button>
                  </div>
                `;
                (imageContainer as HTMLElement).style.position = 'relative';

                ensurePromptCardRemoveButtons();
                ensurePromptCardRemoveHandler();
              }
            }

            // ImageManager에 등록
            ImageManager.setImage(heading.title, {
              heading: heading.title,
              filePath: image.resolvedUrl,
              previewDataUrl: image.previewUrl,
              provider: 'naver',
              url: image.resolvedUrl
            });
          }

          // ✅ [2026-02-12 FIX] 수집 후 ImageManager→전역변수 동기화 (누락 수정)
          syncGlobalImagesFromImageManager();
          try { ImageManager.syncAllPreviews(); } catch { /* ignore */ }

          // ✅ 영어 프롬프트 이미지 미리보기 업데이트
          const allImages = (window as any).imageManagementGeneratedImages || [];
          updatePromptItemsWithImages(allImages);

          appendLog(`✅ ${Math.min(imagesToUse.length, emptyHeadings.length)}개 이미지 수집 완료!`, 'images-log-output');

          showImagesProgress(100, '✅ 이미지 수집 완료!', `${Math.min(imagesToUse.length, emptyHeadings.length)}개 배치 완료`);
          aiProgressModal.complete(true, {
            successTitle: '이미지 수집 완료!',
            successIcon: '✅',
            successLog: `✅ ${Math.min(imagesToUse.length, emptyHeadings.length)}개 이미지 수집 완료!`,
          });
        } else {
          throw new Error(result.message || '이미지를 찾을 수 없습니다.');
        }

      } catch (error) {
        appendLog(`❌ 이미지 수집 실패: ${(error as Error).message}`, 'images-log-output');
        aiProgressModal.complete(false, {
          failureTitle: '이미지 수집 실패',
          failureIcon: '❌',
          failureLog: `❌ 이미지 수집 실패: ${(error as Error).message}`,
        });
      } finally {
        collectRemainingImagesBtn.disabled = false;
        collectRemainingImagesBtn.innerHTML = '<span style="font-size: 1.25rem;">🔍</span><span>비어있는 소제목만 이미지 수집</span>';
      }
    });
  }

  // ✅ 쇼핑몰 이미지 수집 버튼 이벤트
  const shoppingCollectBtn = document.getElementById('shopping-collect-save-btn') as HTMLButtonElement;
  const shoppingUrlInput = document.getElementById('shopping-url-input') as HTMLInputElement;
  const shoppingCollectResult = document.getElementById('shopping-collect-result') as HTMLDivElement;
  const shoppingCollectContent = document.getElementById('shopping-collect-content') as HTMLDivElement;

  if (shoppingCollectBtn && shoppingUrlInput) {
    shoppingCollectBtn.addEventListener('click', async () => {
      const shoppingUrl = shoppingUrlInput.value.trim();

      if (!shoppingUrl) {
        alert('쇼핑몰 URL을 입력해주세요.');
        return;
      }

      try {
        shoppingCollectBtn.disabled = true;
        shoppingCollectBtn.innerHTML = '<span>🔄</span><span>수집 중...</span>';

        appendLog(`🛒 쇼핑몰 이미지 수집 시작: ${shoppingUrl}`, 'images-log-output');

        // IPC를 통해 쇼핑몰 이미지 수집 요청
        const result = await window.api.collectImagesFromShopping(shoppingUrl);

        if (result.success && result.images && result.images.length > 0) {
          // ✅ 전체 수집된 이미지 개수 알림
          const totalCollected = result.images.length;
          appendLog(`🎉 쇼핑몰에서 총 ${totalCollected}개의 이미지를 수집했습니다!`, 'images-log-output');
          toastManager.info(`🛒 총 ${totalCollected}개 쇼핑몰 이미지 수집 완료!`);

          // ✅ 소제목 정보 가져오기
          const currentHeadings = getCurrentImageHeadings();

          // ✅ 소제목 개수 확인 - 소제목이 있으면 소제목 개수만큼, 없으면 5개 기본
          const targetCount = currentHeadings.length > 0 ? currentHeadings.length : 5;
          appendLog(`📊 소제목 ${currentHeadings.length}개 감지 → ${targetCount}개 이미지 소제목에 배치`, 'images-log-output');

          // ✅ 수집된 이미지를 소제목에 맞게 배치 (소제목 개수만큼만!)
          const collectedImages = result.images.slice(0, targetCount).map((img: any, idx: number) => ({
            heading: currentHeadings[idx]?.title || `소제목 ${idx + 1}`,
            filePath: img.url || img.filePath,
            url: img.url || img.filePath,
            previewDataUrl: img.url || img.filePath,
            prompt: img.alt || '쇼핑몰 제품 이미지',
            provider: 'shopping',
            headingIndex: idx
          }));

          appendLog(`🖼️ 쇼핑몰 이미지 ${collectedImages.length}개가 소제목에 매칭됨`, 'images-log-output');

          // ✅ 나머지 이미지 (소제목에 배치되지 않은 이미지)
          const remainingImages = result.images.slice(targetCount);
          const remainingCount = remainingImages.length;

          if (remainingCount > 0) {
            appendLog(`📦 나머지 ${remainingCount}개 이미지를 추가 보관합니다...`, 'images-log-output');
          }

          // ✅ 전체 이미지 (배치된 이미지 + 나머지 이미지) 로컬에 저장
          // ✅ result.images는 문자열 배열 또는 객체 배열일 수 있음
          const allImagesToSave = result.images.map((img: any, idx: number) => ({
            url: typeof img === 'string' ? img : (img.url || img.filePath || img.link || img.thumbnail || ''),
            heading: idx < targetCount
              ? (currentHeadings[idx]?.title || `소제목 ${idx + 1}`)
              : `예비 이미지 ${idx - targetCount + 1}`
          }));

          appendLog(`💾 전체 ${allImagesToSave.length}개 이미지를 로컬 폴더에 저장 중...`, 'images-log-output');

          // ✅ [2026-01-21] 폴더명을 글 제목 또는 제품명으로 생성 (특수문자 제거)
          const blogTitle = (document.getElementById('unified-generated-title') as HTMLInputElement)?.value?.trim() ||
            (document.getElementById('unified-title') as HTMLInputElement)?.value?.trim() ||
            (result as any).productName || (result as any).name || '';
          const sanitizedFolderName = blogTitle
            .replace(/[<>:"/\\|?*]/g, '')  // 경로 불가 문자 제거
            .replace(/\s+/g, ' ')           // 연속 공백 제거
            .trim()
            .substring(0, 50).replace(/[.\s]+$/g, '') || '쇼핑몰_' + new Date().getTime();  // ✅ 50자 제한 + trailing dot/space 제거

          const saveResult = await window.api.downloadAndSaveMultipleImages(
            allImagesToSave,
            sanitizedFolderName,
            { destination: 'configured-root' },
          );

          // 저장된 경로로 이미지 업데이트
          if (saveResult.success && saveResult.savedImages) {
            collectedImages.forEach((img, idx) => {
              const savedImg = saveResult.savedImages[idx];
              if (savedImg?.filePath) {
                // ✅ 로컬 경로로 모든 URL 필드 업데이트 (외부 URL은 로드 실패함)
                const localPath = savedImg.filePath;
                img.filePath = localPath;
                img.url = localPath;
                img.previewDataUrl = localPath;
                (img as any).savedToLocal = savedImg.savedToLocal ?? true;
              }
            });

            const savedCount = saveResult.savedImages.filter((i: any) => i && i.filePath).length;
            appendLog(`💾 ${savedCount}개 이미지 로컬 저장 완료!`, 'images-log-output');

            if (saveResult.folderPath) {
              appendLog(`📁 저장 위치: ${saveResult.folderPath}`, 'images-log-output');
            }

            // ✅ 나머지 이미지 정보 표시
            if (remainingCount > 0) {
              appendLog(`✨ 소제목에 ${collectedImages.length}개 배치 + 예비 ${remainingCount}개 저장됨`, 'images-log-output');
              appendLog(`💡 팁: 예비 이미지를 사용하려면 소제목 옆 📁 버튼을 눌러 변경하세요!`, 'images-log-output');
            }
          }

          // ✅ 전역 변수에 설정 (기존 이미지 대체)
          generatedImages = collectedImages;
          (window as any).imageManagementGeneratedImages = collectedImages;

          // ✅✅ [신규] currentStructuredContent.images에도 저장 (쇼핑커넥트 참조 이미지용)
          if (currentStructuredContent) {
            (currentStructuredContent as any).images = collectedImages;
            (window as any).currentStructuredContent = currentStructuredContent;
            console.log(`[Renderer] ✅ currentStructuredContent.images에 ${collectedImages.length}개 수집 이미지 저장됨`);
          }

          // ✅ ImageManager에 이미지 등록 (발행 시 매칭을 위해 필수!)
          collectedImages.forEach((img: any) => {
            if (img.heading) {
              ImageManager.setImage(img.heading, {
                ...img,
                timestamp: Date.now()
              });
              console.log(`[ImageManager] 쇼핑몰 이미지 등록: "${img.heading}" → ${img.filePath?.substring(0, 50)}...`);
            }
          });
          appendLog(`🔗 ImageManager에 ${collectedImages.length}개 이미지 등록 완료 (발행 시 소제목과 자동 매칭)`, 'images-log-output');

          // ✅ 그리드에 이미지 표시
          displayGeneratedImages(collectedImages);

          // ✅ 소제목 미리보기에도 이미지 배치
          updatePromptItemsWithImages(collectedImages);

          // ✅ 예비 이미지 빠른 교체 썸네일 업데이트
          updateReserveImagesThumbnails();

          // 결과 표시
          if (shoppingCollectResult && shoppingCollectContent) {
            shoppingCollectResult.style.display = 'block';
            shoppingCollectContent.innerHTML = `✅ ${collectedImages.length}개의 이미지가 로컬에 저장되고 소제목에 배치되었습니다!`;
          }

          appendLog(`✅ ${collectedImages.length}개의 쇼핑몰 이미지 수집 및 저장 완료!`, 'images-log-output');
          toastManager.success(`✅ ${collectedImages.length}개의 이미지가 로컬에 저장되고 소제목에 배치되었습니다!`);
        } else {
          throw new Error(result.message || '이미지를 찾을 수 없습니다.');
        }
      } catch (error) {
        const errorMessage = (error as Error).message;
        appendLog(`❌ 쇼핑몰 이미지 수집 실패: ${errorMessage}`, 'images-log-output');

        if (shoppingCollectResult && shoppingCollectContent) {
          shoppingCollectResult.style.display = 'block';
          shoppingCollectContent.innerHTML = `❌ 수집 실패: ${errorMessage}`;
        }
        if ((window as any).toastManager) (window as any).toastManager.error(`❌ 쇼핑몰 이미지 수집 실패: ${errorMessage}`);
      } finally {
        shoppingCollectBtn.disabled = false;
        shoppingCollectBtn.innerHTML = '<span>🛒</span><span>쇼핑몰 이미지 수집 및 저장</span>';
      }
    });
  }

  // ✅ [v2.7.80] URL 이미지만 수집 버튼 — content-url-collect의 URL만 사용 (키워드 검색 X)
  const urlOnlyCollectBtn = document.getElementById('url-only-collect-btn') as HTMLButtonElement | null;
  if (urlOnlyCollectBtn) {
    urlOnlyCollectBtn.addEventListener('click', async () => {
      const urlInput = document.getElementById('content-url-collect') as HTMLInputElement | null;
      const sourceUrl = (urlInput?.value || '').trim();
      if (!sourceUrl || !/^https?:\/\//i.test(sourceUrl)) {
        if ((window as any).toastManager) (window as any).toastManager.warning('⚠️ 위 URL 입력란에 http(s):// URL을 먼저 입력하세요.');
        return;
      }
      const titleInput = document.getElementById('image-title') as HTMLInputElement | null;
      // ✅ [v2.7.88] 폴더명 우선순위:
      //   1) 사용자가 입력한 #image-title (제목 필드)
      //   2) 통합 탭 생성된 제목
      //   3) 페이지 OG/title (crawl 후 결정)
      //   4) URL 호스트명 + 타임스탬프 (최후 폴백)
      const userTitle = (titleInput?.value || '').trim() ||
        (document.getElementById('unified-generated-title') as HTMLInputElement | null)?.value?.trim() ||
        (document.getElementById('unified-title') as HTMLInputElement | null)?.value?.trim() ||
        '';
      const postId = `url-${Date.now()}`;

      const originalText = urlOnlyCollectBtn.innerHTML;
      try {
        urlOnlyCollectBtn.disabled = true;
        urlOnlyCollectBtn.innerHTML = '<span>🔄</span><span>URL 이미지 수집 중...</span>';
        appendLog(`🔗 URL 전용 이미지 수집 시작: ${sourceUrl.slice(0, 80)}`, 'images-log-output');

        /*
         * [2026-11-11] 쇼핑몰 주소(단축 주소 포함)는 풀오토와 같은 쇼핑 수집기로 모으고,
         * 대표 표시 + 로컬 저장 + currentStructuredContent.collectedImages 동기화까지 같은 방식으로 한다.
         * 그 밖의 주소는 예전처럼 일반 페이지 크롤러(image:crawlFromUrl). 쇼핑 수집이 실패해도
         * 일반 크롤러로 몰래 넘어가지 않고 이유를 그대로 보여 준다.
         */
        const collected = await collectImageTabUrlImages((window as any).api, sourceUrl, {
          title: userTitle,
          content: currentStructuredContent || (window as any).currentStructuredContent || null,
        });
        if (!collected.ok) {
          if (collected.notice) appendLog(`ℹ️ ${collected.notice}`, 'images-log-output');
          if (collected.kind === 'shopping') {
            appendLog(`❌ 쇼핑몰 이미지 수집 실패: ${collected.message}`, 'images-log-output');
            if ((window as any).toastManager) (window as any).toastManager.error(`❌ 쇼핑몰 이미지 수집 실패: ${collected.message}`);
            return;
          }
          throw new Error(collected.message);
        }
        if (collected.notice) {
          appendLog(`ℹ️ ${collected.notice}`, 'images-log-output');
          if ((window as any).toastManager) (window as any).toastManager.warning(`ℹ️ ${collected.notice}`);
        }
        refreshCodexReferenceImages();
        const allImages: string[] = collected.imageUrls;
        if (collected.kind === 'shopping') {
          appendLog(`🛒 쇼핑몰 상품 이미지 ${allImages.length}개 수집 (풀오토와 같은 방식)`, 'images-log-output');
          appendLog(describeCodexReferenceReflectionNow(collected.poolSynced), 'images-log-output');
        } else {
          appendLog(`📥 URL 페이지에서 ${allImages.length}개 이미지 발견`, 'images-log-output');
        }

        // ✅ [v2.7.88] 폴더명 결정 (페이지 title 폴백)
        let postTitle = userTitle;
        if (!postTitle) {
          const pageTitle = String(collected.title || '').trim();
          if (pageTitle) {
            // 네이버 블로그 " : 네이버 블로그" 접미사 제거
            postTitle = pageTitle.replace(/\s*[:|·]\s*네이버\s*블로그\s*$/i, '').trim();
          }
        }
        if (!postTitle) {
          // 최후 폴백: URL 호스트명 + 타임스탬프
          try {
            const u = new URL(sourceUrl);
            postTitle = `${u.hostname}-${new Date().toISOString().slice(0, 10)}`;
          } catch {
            postTitle = `url-collect-${Date.now()}`;
          }
        }
        appendLog(`📁 저장 폴더: ${postTitle}`, 'images-log-output');

        // ImageManager + 헤딩 (있으면 매칭, 없으면 가상 헤딩)
        const ImageManager = (window as any).ImageManager;
        const syncFn = (window as any).syncGlobalImagesFromImageManager || (() => {});
        if (!ImageManager || typeof ImageManager.addImage !== 'function') {
          throw new Error('ImageManager 미초기화 — 앱 재시작 필요');
        }
        const headings = getCurrentImageHeadings();
        const realHeadingTitles = headings
          .map((h: any) => String(h?.title || h?.heading || h).trim())
          .filter(Boolean);
        /*
         * [2026-09-09 사장님] "예비 이미지로 폴더만 저장해야 되는데 생성된 이미지에 같이
         * 배치가 되어 있어요. 소제목 분석을 했으니까 그 소제목에 맞게 넣어주고 나머지는
         * 같이 두지 마세요."
         *
         * 예전에는 소제목 수를 넘는 이미지에 "🔗 URL 이미지 N" 가상 헤딩을 붙여 전부
         * ImageManager 에 넣었다. 그래서 예비로만 두려던 사진이 생성된 이미지 목록에 끼고
         * 발행 후보로도 올라왔다.
         *
         * 이제 소제목이 있으면 그 수만큼만 배치하고, 넘치는 것은 폴더에만 저장한다.
         * 소제목이 아예 없을 때는 배치할 자리가 없어 목록이 유일한 접근 경로이므로
         * 예전처럼 가상 헤딩을 쓴다(그 경우까지 감추면 사진을 꺼낼 방법이 사라진다).
         */
        const hasRealHeadings = realHeadingTitles.length > 0;
        const headingTitles = hasRealHeadings
          ? realHeadingTitles
          : allImages.map((_, i) => `🔗 URL 이미지 ${i + 1}`);
        const placeableCount = hasRealHeadings
          ? Math.min(allImages.length, realHeadingTitles.length)
          : allImages.length;
        if (hasRealHeadings && allImages.length > placeableCount) {
          appendLog(
            `📎 소제목 ${realHeadingTitles.length}개에 ${placeableCount}장 배치 · `
            + `나머지 ${allImages.length - placeableCount}장은 예비로 폴더에만 저장합니다`,
            'images-log-output',
          );
        }

        // ✅ 각 URL을 다운로드 + 폴더 저장 + ImageManager 추가
        let savedCount = 0;
        for (let i = 0; i < allImages.length; i++) {
          const imgUrl = allImages[i];
          const isSpareCollectedImage = i >= placeableCount; // 소제목보다 많은 사진 — 폴더에만 둔다
          const heading = headingTitles[i] || `🔗 URL 이미지 ${i + 1}`;
          let filePath: string | undefined;
          let previewDataUrl: string | undefined;
          // 쇼핑 수집은 풀을 만들 때 이미 로컬에 저장했다 — 같은 사진을 두 번 내려받지 않는다.
          const preSaved = collected.pooledImages[i];
          try {
            if (preSaved?.localPath) {
              filePath = preSaved.localPath;
              previewDataUrl = preSaved.previewDataUrl;
              savedCount++;
              appendLog(`💾 ${i + 1}/${allImages.length}: ${(filePath || '').split(/[\\/]/).pop() || ''}`, 'images-log-output');
            } else {
              const dl = await (window as any).api.downloadAndSaveImage(imgUrl, heading, postTitle, postId);
              if (dl?.success && dl.filePath) {
                filePath = dl.filePath;
                previewDataUrl = dl.previewDataUrl;
                savedCount++;
                appendLog(`💾 ${i + 1}/${allImages.length}: ${(filePath || '').split(/[\\/]/).pop() || ''}`, 'images-log-output');
              } else {
                appendLog(`⚠️ ${i + 1}/${allImages.length} 저장 실패: ${dl?.message || 'unknown'}`, 'images-log-output');
              }
            }
          } catch (e: any) {
            appendLog(`⚠️ ${i + 1}/${allImages.length} 다운로드 오류: ${e?.message?.slice(0, 50)}`, 'images-log-output');
          }

          // [2026-09-09] 예비 사진은 ImageManager 에 넣지 않는다 — 폴더 저장은 위에서 끝났다.
          //   넣으면 "생성된 이미지" 목록에 끼고 발행 후보로도 올라온다.
          if (isSpareCollectedImage) continue;

          // ImageManager 추가 (헤딩이 실제 헤딩이면 매칭, 아니면 가상 슬롯)
          try {
            // [v2.11.422] Collecting again replaces what the heading held (it used to pile up behind the old picture).
            imageSlotPutGenerated(ImageManager, heading, {
              url: imgUrl,
              filePath,
              previewDataUrl,
              heading,
              prompt: heading,
              timestamp: Date.now() + i,
              isCollected: true,
              savedToLocal: filePath,
              source: 'url-only-collect',
            });
          } catch (e: any) {
            console.warn(`[URL Collect] ImageManager 추가 실패: ${e?.message}`);
          }
        }
        try { syncFn(); } catch { /* ignore */ }

        // ✅ [v2.10.23] URL 이미지 수집 후 UI 갱신 추가 — 사용자 보고 '풀오토만 폴더 보이고 URL 수집 안 보임'
        //   원인: 디스크 저장은 정상이지만 generatedImages 배열 + UI 그리드 + 프롬프트 카드가 갱신 안 됨
        //   조치: 풀오토/AI 자동 수집과 동일하게 displayGeneratedImages + updatePromptItemsWithImages + 글로벌 배열 갱신
        try {
          const collectedForUI: any[] = [];
          for (let i = 0; i < allImages.length; i++) {
            const heading = headingTitles[i] || `🔗 URL 이미지 ${i + 1}`;
            const imgs = ImageManager.getImages(heading);
            if (imgs && imgs.length > 0) {
              const last = imgs[imgs.length - 1];
              collectedForUI.push({
                ...last,
                heading,
                headingIndex: i,
              });
            }
          }
          if (collectedForUI.length > 0) {
            (window as any).generatedImages = collectedForUI;
            (window as any).imageManagementGeneratedImages = collectedForUI;
            try { displayGeneratedImages(collectedForUI); } catch { /* skip */ }
            try { updatePromptItemsWithImages(collectedForUI); } catch { /* skip */ }
            try { updateReserveImagesThumbnails(); } catch { /* skip */ }
            console.log(`[URL Collect] ✅ UI 갱신: ${collectedForUI.length}개 이미지 그리드/프롬프트 카드 반영`);
          }
        } catch (uiErr: any) {
          console.warn('[URL Collect] UI 갱신 실패 (디스크 저장은 정상):', uiErr?.message);
        }

        appendLog(`✅ URL 이미지 수집 완료: ${savedCount}/${allImages.length}개 폴더 저장 + 배치`, 'images-log-output');
        if (savedCount > 0) {
          appendLog(`📁 저장 위치: ${collected.folderPath || `Downloads/naver-blog-images/${postTitle}/`}`, 'images-log-output');
        }
        if ((window as any).toastManager) (window as any).toastManager.success(`✅ URL 이미지 ${savedCount}/${allImages.length}개 수집 완료`);
      } catch (e: any) {
        appendLog(`❌ URL 이미지 수집 실패: ${e?.message?.slice(0, 100)}`, 'images-log-output');
        if ((window as any).toastManager) (window as any).toastManager.error(`❌ URL 수집 실패: ${e?.message?.slice(0, 60)}`);
      } finally {
        urlOnlyCollectBtn.disabled = false;
        urlOnlyCollectBtn.innerHTML = originalText;
      }
    });
  }

  // ✅ AI 자동 수집 및 저장하기 버튼 (네이버 이미지 검색 API 활용)
  const aiAutoCollectBtn = document.getElementById('ai-auto-collect-save-btn') as HTMLButtonElement;

  if (aiAutoCollectBtn) {
    // [공식문서 캡처] 체크박스 UI 주입 (실패해도 기존 플로우 무영향)
    try { injectDocCaptureModeUI(); } catch (e: any) { console.warn('[DocCapture] UI 주입 실패:', e?.message); }
    aiAutoCollectBtn.addEventListener('click', async () => {
      // 제목 또는 키워드 가져오기
      const imageTitleInputLocal = document.getElementById('image-title') as HTMLInputElement;
      let searchKeyword = imageTitleInputLocal?.value?.trim() || '';

      // 제목이 없으면 통합탭에서 가져오기
      if (!searchKeyword) {
        searchKeyword = (document.getElementById('unified-generated-title') as HTMLInputElement)?.value?.trim() ||
          (document.getElementById('unified-title') as HTMLInputElement)?.value?.trim() || '';
      }

      if (!searchKeyword) {
        if ((window as any).toastManager) (window as any).toastManager.warning('⚠️ 제목이나 키워드를 입력해주세요.');
        return;
      }

      // [이슈 끝판왕 수집] 키워드 모드는 항상 신규 하네스 사용 (사용자 요청: 체크박스 없이 자동).
      // URL이 입력된 경우만 기존 "URL 이미지 수집" 플로우 유지 — 사용자가 그 페이지의
      // 이미지를 원한다는 명시적 의도이므로 검색 하네스로 덮지 않는다.
      const issueSourceUrlEarly = (
        (document.getElementById('unified-source-url') as HTMLInputElement)?.value?.trim()
        || (document.getElementById('image-source-url') as HTMLInputElement)?.value?.trim()
        || ''
      );
      const issueUrlModeEarly = /^https?:\/\//i.test(issueSourceUrlEarly);
      if (!issueUrlModeEarly) {
        try {
          aiAutoCollectBtn.disabled = true;
          // [공식문서 캡처] 체크 ON → 공식 페이지 캡처를 먼저 배치하고,
          // 캡처가 없는 소제목만 이슈 수집이 이어서 채운다.
          let docPlaced = 0;
          if (isDocCaptureModeEnabled()) {
            aiAutoCollectBtn.innerHTML = '<span>🏛️</span><span>공식문서 캡처 중...</span>';
            try {
              docPlaced = await runDocCaptureCollect(searchKeyword, (msg) => appendLog(msg, 'images-log-output'));
            } catch (docErr: any) {
              appendLog(`⚠️ 공식문서 캡처 오류 (일반 수집으로 계속): ${docErr?.message || docErr}`, 'images-log-output');
            }
          }
          aiAutoCollectBtn.innerHTML = '<span>🏆</span><span>이슈 끝판왕 수집 중...</span>';
          const placed = await runIssueEndgameCollect(
            searchKeyword,
            (msg) => appendLog(msg, 'images-log-output'),
            { onlyEmptyHeadings: docPlaced > 0 },
          );
          if (placed + docPlaced > 0) {
            toastManager.info(`🏆 수집 완료: 공식캡처 ${docPlaced}개 + 검색수집 ${placed}개 배치!`);
          }
        } catch (issueErr: any) {
          appendLog(`❌ 이슈 끝판왕 수집 오류: ${issueErr?.message || issueErr}`, 'images-log-output');
        } finally {
          aiAutoCollectBtn.disabled = false;
          aiAutoCollectBtn.innerHTML = '<span>🤖</span><span>AI 자동 수집 및 저장하기</span>';
        }
        return;
      }

      // ✅ 실시간 정보로 수집하기 체크박스 확인
      const realtimeCrawlCheckbox = document.getElementById('image-realtime-crawl') as HTMLInputElement;
      const useRealtimeCrawl = realtimeCrawlCheckbox?.checked ?? true;

      // ✅ 이 버튼은 무조건 네이버 API로만 이미지 수집 (AI 이미지 생성은 별도 버튼에서 처리)

      try {
        aiAutoCollectBtn.disabled = true;
        aiAutoCollectBtn.innerHTML = '<span>🔄</span><span>네이버 이미지 수집 중...</span>';

        let result: any;

        // ✅ AI 자동 수집 버튼은 무조건 네이버 API로만 이미지 수집 (AI 이미지 생성은 별도 기능)
        appendLog(`🔍 네이버 API로 이미지 50개 수집 시작: "${searchKeyword}"`, 'images-log-output');

        // ✅ [100점 개선] AI 자동 수집 - 소제목별 개별 검색 + URL 이미지 우선 + Gemini 문맥 분석
        appendLog(`🚀 [100점 모드] AI 스마트 이미지 수집 시작: "${searchKeyword}"`, 'images-log-output');

        // ✅ 소제목 정보 가져오기
        const currentHeadings = getCurrentImageHeadings();
        const targetCount = currentHeadings.length > 0 ? currentHeadings.length : 5;
        appendLog(`📊 소제목 ${currentHeadings.length}개 감지`, 'images-log-output');

        // ✅ 핵심 주제 추출 (폴백용)
        let coreSubject = searchKeyword.split(' ')[0];
        try {
          const coreResult = await (window.api as any).extractCoreSubject(searchKeyword);
          if (coreResult.success && coreResult.subject) {
            coreSubject = coreResult.subject;
            appendLog(`🎯 핵심 주제 추출: "${coreSubject}"`, 'images-log-output');
          }
        } catch (err) {
          console.warn('[AI 수집] 핵심 주제 추출 실패, 폴백 사용');
        }

        // ✅ URL 입력 확인 (통합탭 또는 이미지탭)
        const sourceUrlInput = document.getElementById('unified-source-url') as HTMLInputElement ||
          document.getElementById('image-source-url') as HTMLInputElement;
        const sourceUrl = sourceUrlInput?.value?.trim() || '';

        let urlImages: string[] = [];

        // ✅ 1단계: URL 이미지 크롤링 (있는 경우) → 1번 소제목(썸네일)에 배치
        if (sourceUrl && (sourceUrl.startsWith('http://') || sourceUrl.startsWith('https://'))) {
          appendLog(`🔗 URL에서 이미지 크롤링 중: ${sourceUrl.substring(0, 50)}...`, 'images-log-output');
          try {
            const crawlResult = await (window.api as any).crawlImagesFromUrl(sourceUrl);
            if (crawlResult.success && crawlResult.images && crawlResult.images.length > 0) {
              urlImages = crawlResult.images;
              appendLog(`✅ URL에서 ${urlImages.length}개 이미지 발견!`, 'images-log-output');
            }
          } catch (err) {
            appendLog(`⚠️ URL 크롤링 실패: ${(err as Error).message}`, 'images-log-output');
          }
        }

        // ✅ [100점 최종] 2단계: 배치 검색어 최적화 (Gemini 1회 호출)
        const headingTitles = currentHeadings.map((h: any) => h.title || `소제목 ${currentHeadings.indexOf(h) + 1}`);
        let optimizedQueries: Array<{ heading: string; optimizedQuery: string; broaderQuery: string }> = [];

        try {
          appendLog(`🧠 Gemini 배치 검색어 최적화 중... (API 호출 1회)`, 'images-log-output');
          const batchResult = await (window.api as any).batchOptimizeSearchQueries(searchKeyword, headingTitles);
          if (batchResult.success && batchResult.results) {
            optimizedQueries = batchResult.results;
            appendLog(`✅ ${optimizedQueries.length}개 소제목 검색어 최적화 완료!`, 'images-log-output');
          }
        } catch (err) {
          console.warn('[AI 수집] 배치 최적화 실패, 기본 키워드 사용');
        }

        // ✅ [2026-06-23] API 없이 동작하는 로컬 이미지 검색어 일반화.
        //   글 제목/소제목은 "핵심개체(앞) + 후킹문구(뒤)" 구조라 그대로 검색하면 너무 specific해
        //   네이버 이미지 0개("방탄소년단 진, 브라질 3관왕 소식에 팬덤이 진짜 놀란 이유?" → 0).
        //   앞쪽 핵심 토큰 N개만 뽑고 후킹/불용어를 제거 → "방탄소년단 진 브라질 3관왕".
        //   Gemini 최적화(429 등)와 extractCoreSubject가 모두 실패해도 검색이 되도록 보장.
        const localGeneralizeImageQuery = (text: string, maxTokens = 4): string => {
          if (!text) return '';
          const STOP = new Set(['소식', '이유', '진짜', '정말', '놀란', '충격', '화제', '근황', '공개', '숨겨진', '그것', '이것', '모두', '드디어', '결국', '과연', '바로', '대박', '최초', '단독', '이', '가', '은', '는', '을', '를', '에', '도', '와', '과', '의', '로']);
          const tokens = text
            .replace(/[?!.…,"'()[\]·•~-]/g, ' ')
            .split(/\s+/)
            .map((t) => t.trim())
            .filter((t) => t && !STOP.has(t));
          return tokens.slice(0, maxTokens).join(' ').trim();
        };

        // 폴백: 최적화 실패 시 — 제목 전체가 아니라 로컬 일반화 키워드로 생성(0개 방지).
        //   썸네일 헤딩("🖼️ 썸네일")은 헤딩 글자 대신 글 제목 핵심어로 검색(브이로그 아닌 제목 이미지).
        if (optimizedQueries.length === 0) {
          optimizedQueries = headingTitles.map((h: string) => {
            const base = h.includes('썸네일') ? searchKeyword : h;
            return {
              heading: h,
              optimizedQuery: localGeneralizeImageQuery(base, 4) || coreSubject || searchKeyword,
              broaderQuery: localGeneralizeImageQuery(searchKeyword, 2) || coreSubject
            };
          });
        }

        // ✅ [v2.11.141] 사람처럼 수집 (사용자 요청): 소제목 N개를 같은 밀리초에 동시
        // 발사하던 버스트를 무작위 시차로 분산한다. 사람이 검색창에 하나씩 입력하는
        // 리듬(0.9~2.3초 간격)이라 네이버 API 입장에서 기계적 패턴이 사라진다.
        const humanPause = (minMs: number, maxMs: number): Promise<void> =>
          new Promise((resolveFn) => setTimeout(resolveFn, minMs + Math.random() * (maxMs - minMs)));
        appendLog(`🧍 사람처럼 자연스러운 간격으로 이미지 수집 시작 (${targetCount}개 소제목)...`, 'images-log-output');

        // ✅ [v2.8.4] URL 모드 — sourceUrl이 입력되어 있으면 키워드 검색 폴백 전면 차단
        //   사용자 보고: "썸네일이미지는 이미지수집이 잘됫는데 나머지이미지는 링크에서
        //               가져온게아니라 검색수집이 된거같은데 전혀관련없는 이미지가 수집됫습니다"
        //   문제: urlImages.length=0이거나 부족하면 폴백으로 네이버 키워드 검색이 들어감 →
        //         "URL로 수집"한다고 했는데 키워드 검색 결과가 섞임.
        //   조치: _urlMode일 때 페이지 순서대로 1:1 배분, 부족분은 빈 슬롯 (키워드 검색 차단).
        const _urlMode = !!sourceUrl && /^https?:\/\//i.test(sourceUrl);
        const searchPromises = optimizedQueries.slice(0, targetCount).map(async (q, i) => {
          const heading = q.heading;

          // ✅ [v2.8.4] URL 모드: 페이지 순서 1:1 배분만, 키워드 검색 절대 금지
          if (_urlMode) {
            if (i < urlImages.length) {
              const referenceImageUrl = urlImages[i];
              appendLog(`🔗 [${i + 1}] "${heading}" → URL 이미지 배분 (페이지 순서 ${i + 1}/${urlImages.length})`, 'images-log-output');
              return {
                heading,
                filePath: referenceImageUrl,
                url: referenceImageUrl,
                previewDataUrl: referenceImageUrl,
                prompt: `URL 페이지 이미지 (${i + 1}/${urlImages.length})`,
                provider: 'url-only',
                headingIndex: i,
                referenceImageUrl,
                success: true
              };
            }
            appendLog(`⚠️ [${i + 1}] "${heading}" → URL 페이지 이미지 부족 (빈 슬롯, 키워드 검색 차단)`, 'images-log-output');
            return { heading, headingIndex: i, success: false };
          }

          // 키워드 모드 (URL 미입력) — 기존 동작
          // ✅ [2026-01-29 FIX] 모든 소제목에 크롤링 이미지 순환 배분 (img2img 참조용)
          const referenceImageUrl = urlImages.length > 0
            ? urlImages[i % urlImages.length]
            : undefined;

          if (referenceImageUrl) {
            appendLog(`🖼️ [${i + 1}] "${heading}" → 참조 이미지 배분 (img2img)`, 'images-log-output');
            return {
              heading,
              filePath: referenceImageUrl,
              url: referenceImageUrl,
              previewDataUrl: referenceImageUrl,
              prompt: `img2img (URL ${i % urlImages.length + 1}/${urlImages.length})`,
              provider: 'url-img2img',
              headingIndex: i,
              referenceImageUrl, // ✅ img2img 참조 이미지 URL
              success: true
            };
          }

          // 네이버 검색 (3단계 폴백) — URL 미입력 시에만 동작
          // [v2.11.141] 사람 리듬: 소제목별 시차(순번 × ~1.1초 + 지터) + 폴백 재검색 간
          // 짧은 지터. 동시 버스트/기계적 등간격 패턴 제거.
          await humanPause(400 + i * 900, 1400 + i * 1300);
          let searchResult = await window.api.searchNaverImages(q.optimizedQuery);

          if (!searchResult.success || !searchResult.images || searchResult.images.length === 0) {
            await humanPause(350, 900);
            searchResult = await window.api.searchNaverImages(q.broaderQuery);
          }

          if (!searchResult.success || !searchResult.images || searchResult.images.length === 0) {
            await humanPause(350, 900);
            searchResult = await window.api.searchNaverImages(coreSubject);
          }

          // ✅ [2026-06-23] 위 폴백(API 기반)이 모두 0개면, API 없이 만든 로컬 일반화 키워드로 재시도.
          //   Gemini/extractCoreSubject가 실패해 coreSubject까지 부정확해도 검색이 되도록 보장.
          //   썸네일 헤딩은 헤딩 글자가 아니라 글 제목 핵심어로 검색(제목 이미지 우선).
          if (!searchResult.success || !searchResult.images || searchResult.images.length === 0) {
            const g1base = heading.includes('썸네일') ? searchKeyword : heading;
            const g1 = localGeneralizeImageQuery(g1base, 4);
            if (g1 && g1 !== q.optimizedQuery) {
              await humanPause(350, 900);
              searchResult = await window.api.searchNaverImages(g1);
            }
          }
          if (!searchResult.success || !searchResult.images || searchResult.images.length === 0) {
            const g2 = localGeneralizeImageQuery(searchKeyword, 2);
            if (g2) {
              await humanPause(350, 900);
              searchResult = await window.api.searchNaverImages(g2);
            }
          }

          if (searchResult.success && searchResult.images && searchResult.images.length > 0) {
            // ✅ [100점] 품질 필터: 해상도 400x300 이상만 선택
            const qualityImages = searchResult.images.filter((img: any) => {
              const w = parseInt(img.sizewidth || img.width || '0', 10);
              const h = parseInt(img.sizeheight || img.height || '0', 10);
              return (w >= 400 && h >= 300) || (w === 0 && h === 0);
            });

            const targetImages = qualityImages.length > 0 ? qualityImages : searchResult.images;
            const selectedImage = targetImages[i % targetImages.length] || targetImages[0];

            // ✅ [100점 개선] 예비 이미지 5개 추가 수집 (폴더 저장용)
            const backupImages: any[] = [];
            for (let j = 1; j <= 5 && j < targetImages.length; j++) {
              const backupImg = targetImages[(i + j) % targetImages.length];
              if (backupImg && (backupImg.url || backupImg.link) !== (selectedImage.url || selectedImage.link)) {
                backupImages.push({
                  url: backupImg.url || backupImg.link,
                  heading: `${heading} (예비${j})`
                });
              }
            }

            return {
              heading,
              filePath: selectedImage.url || selectedImage.link,
              url: selectedImage.url || selectedImage.link,
              previewDataUrl: selectedImage.thumbnail || selectedImage.url,
              prompt: q.optimizedQuery,
              provider: 'naver',
              headingIndex: i,
              success: true,
              backupImages // ✅ 예비 이미지 배열
            };
          }

          // URL 이미지 폴백
          if (urlImages.length > i) {
            return {
              heading,
              filePath: urlImages[i],
              url: urlImages[i],
              previewDataUrl: urlImages[i],
              prompt: 'URL 이미지',
              provider: 'url',
              headingIndex: i,
              success: true
            };
          }

          return { heading, headingIndex: i, success: false };
        });

        const searchResults = await Promise.all(searchPromises);
        const collectedImages: any[] = searchResults.filter((r: any) => r.success);

        // 로그 출력
        searchResults.forEach((r: any, i: number) => {
          if (r.success) {
            appendLog(`   ✅ [${i + 1}] "${r.heading}" → ${r.provider} 이미지`, 'images-log-output');
          } else {
            appendLog(`   ⚠️ [${i + 1}] "${r.heading}" → 이미지 없음`, 'images-log-output');
          }
        });

        if (collectedImages.length > 0) {
          appendLog(`🎉 총 ${collectedImages.length}개 이미지 수집 완료!`, 'images-log-output');
          toastManager.info(`🖼️ ${collectedImages.length}개 스마트 이미지 수집 완료!`);

          // ✅ 이미지를 로컬 폴더에 저장 (메인 이미지)
          const allImagesToSave = collectedImages.map((img: any) => ({
            url: img.url,
            heading: img.heading
          }));

          // ✅ [100점 개선] 예비 이미지도 폴더에 저장 (UI에는 표시 안 함)
          let backupCount = 0;
          collectedImages.forEach((img: any) => {
            if (img.backupImages && Array.isArray(img.backupImages)) {
              img.backupImages.forEach((backup: any) => {
                allImagesToSave.push(backup);
                backupCount++;
              });
            }
          });

          if (backupCount > 0) {
            appendLog(`📂 예비 이미지 ${backupCount}개도 함께 저장 (폴더 전용)`, 'images-log-output');
          }

          appendLog(`💾 ${allImagesToSave.length}개 이미지를 로컬 폴더에 저장 중...`, 'images-log-output');
          console.warn('[AI 자동수집] downloadAndSaveMultipleImages 호출 — searchKeyword:', searchKeyword, 'images:', allImagesToSave.length);
          const saveResult = await window.api.downloadAndSaveMultipleImages(
            allImagesToSave,
            searchKeyword
          );
          // ✅ [v2.10.54] 자세한 로그 — 사용자 진단용 (saveResult Object만으론 부족)
          const savedOk = (saveResult?.savedImages || []).filter((s: any) => s && s.filePath).length;
          const savedFail = (saveResult?.savedImages || []).length - savedOk;
          console.warn('[AI 자동수집] saveResult:', JSON.stringify({
            success: saveResult?.success,
            totalRequested: allImagesToSave.length,
            savedOk,
            savedFail,
            folderPath: saveResult?.folderPath,
            error: (saveResult as any)?.error,
            firstThree: (saveResult?.savedImages || []).slice(0, 3),
          }, null, 2));
          appendLog(`📊 저장 결과 — 요청 ${allImagesToSave.length}개, 성공 ${savedOk}개, 실패 ${savedFail}개`, 'images-log-output');

          // ✅ [v2.10.51] 사용자 보고 '폴더에 저장 안 된다' — saveResult 실패 시 명확한 alert
          if (!saveResult?.success) {
            const errMsg = (saveResult as any)?.error || (saveResult as any)?.message || '알 수 없는 이유';
            appendLog(`❌ 이미지 저장 실패: ${errMsg}`, 'images-log-output');
            alert(`❌ 이미지 저장 실패\n\n원인: ${errMsg}\n\n환경설정 → 이미지 저장 경로를 확인해주세요.\n또는 F12 → Console 탭의 [AI 자동수집] 로그를 확인해주세요.`);
          } else if (!saveResult.savedImages || saveResult.savedImages.length === 0) {
            appendLog(`⚠️ 이미지 0개 저장됨 (다운로드 모두 실패)`, 'images-log-output');
            alert(`⚠️ 이미지 다운로드 실패\n\n수집한 ${allImagesToSave.length}개 이미지의 다운로드가 모두 실패했습니다.\n네트워크 또는 이미지 URL 차단(핫링크) 가능성.\n\n다른 키워드로 재시도해주세요.`);
          }

          // 저장된 경로로 이미지 업데이트 (heading 기반 매칭)
          if (saveResult.success && saveResult.savedImages) {
            // ✅ heading 기반으로 매칭 (다운로드 실패 시 인덱스 어긋남 방지)
            const savedMap = new Map(
              saveResult.savedImages
                .filter((s: any) => s && s.heading && s.filePath)
                .map((s: any) => [s.heading, s.filePath])
            );

            collectedImages.forEach((img: any) => {
              const savedPath = savedMap.get(img.heading);
              if (savedPath) {
                img.filePath = savedPath;
                img.url = savedPath;
                img.previewDataUrl = savedPath;
                (img as any).savedToLocal = true;
              }
              // ✅ 저장 실패 시 원본 URL 유지 (이미 설정된 url 사용)
            });

            const savedCount = saveResult.savedImages.filter((i: any) => i && i.filePath).length;
            appendLog(`💾 ${savedCount}개 이미지 로컬 저장 완료!`, 'images-log-output');
            if (saveResult.folderPath) {
              appendLog(`📁 저장 위치: ${saveResult.folderPath}`, 'images-log-output');
            }

            // ✅ 일부 이미지 저장 실패 알림
            const failedCount = collectedImages.length - savedCount;
            if (failedCount > 0) {
              appendLog(`⚠️ ${failedCount}개 이미지는 원본 URL로 표시됩니다 (다운로드 실패)`, 'images-log-output');
            }
          }

          // ✅ 전역 변수에 설정
          generatedImages = collectedImages as any[];
          (window as any).imageManagementGeneratedImages = collectedImages;

          // ✅ ImageManager에 등록
          collectedImages.forEach((img: any) => {
            if (img.heading) {
              ImageManager.setImage(img.heading, {
                ...img,
                timestamp: Date.now()
              });
            }
          });
          appendLog(`🔗 ImageManager에 ${collectedImages.length}개 이미지 등록 완료`, 'images-log-output');

          // ✅ UI 업데이트
          displayGeneratedImages(collectedImages);
          updatePromptItemsWithImages(collectedImages);
          updateReserveImagesThumbnails();

          appendLog(`✅ [100점 모드] 스마트 이미지 수집 완료!`, 'images-log-output');
          if ((window as any).toastManager) (window as any).toastManager.success(`✅ ${collectedImages.length}개의 이미지가 소제목별로 배치되었습니다!`);

          // ✅ [v2.10.52] 사용자 보고 '저장된 폴더가 어디인지 모르겠다' — 폴더 경로 + 열기 옵션 명시
          const finalFolderPath = saveResult?.folderPath;
          if (finalFolderPath) {
            const totalSaved = saveResult?.savedImages?.length || 0;
            const mainCount = collectedImages.length;
            const backupSaved = Math.max(0, totalSaved - mainCount);
            const openFolder = confirm(
              `✅ 이미지 저장 완료!\n\n` +
              `📁 저장 위치:\n${finalFolderPath}\n\n` +
              `📊 저장 결과:\n` +
              `  • 메인 이미지: ${mainCount}개 (소제목별 배치)\n` +
              `  • 예비 이미지: ${backupSaved}개 (폴더 보관용)\n` +
              `  • 총 ${totalSaved}개 저장\n\n` +
              `지금 폴더를 열까요?`
            );
            if (openFolder) {
              try {
                await (window.api as any).openPath?.(finalFolderPath);
              } catch (e: any) {
                alert(`폴더 열기 실패: ${e?.message}\n\n경로를 직접 복사해주세요:\n${finalFolderPath}`);
              }
            }
          }
        } else {
          // ✅ [v2.10.51] 빈 결과 명확한 안내 (기존: result.message 접근 시 undefined 에러)
          //   사용자 보고: 'AI 자동 수집 안 된다' — 검색 결과 0개 시 toast만 잠깐 떠서 못 봄
          appendLog(`❌ 모든 소제목 이미지 검색 실패 (검색어: "${searchKeyword}")`, 'images-log-output');
          alert(
            `❌ 이미지를 찾을 수 없습니다\n\n` +
            `검색어: "${searchKeyword}"\n` +
            `소제목 ${currentHeadings.length}개 모두에서 네이버 이미지 검색 결과가 0개입니다.\n\n` +
            `해결 방법:\n` +
            `1. 검색어를 더 일반적으로 변경 (너무 specific하면 결과 없음)\n` +
            `2. 글 제목을 다시 확인 (제목이 곧 검색어가 됨)\n` +
            `3. 네이버 검색 API 키 확인 (환경설정)\n` +
            `4. F12 → Console 탭의 [AI 자동수집] 로그 확인 후 보고`
          );
        }
      } catch (error) {
        const errorMessage = (error as Error).message;
        appendLog(`❌ 네이버 이미지 수집 실패: ${errorMessage}`, 'images-log-output');
        if ((window as any).toastManager) (window as any).toastManager.error(`❌ 이미지 수집 실패: ${errorMessage}`);
      } finally {
        aiAutoCollectBtn.disabled = false;
        aiAutoCollectBtn.innerHTML = '<span>🤖</span><span>AI 자동 수집 및 저장하기</span>';
      }
    });
  }
}

// ✅ 수집된 이미지 표시 함수
export function displayCollectedImages(images: any[]): void {
  const previewContainer = document.getElementById('images-preview-grid') ||
    document.getElementById('generated-images-preview') ||
    document.querySelector('.generated-images-grid');

  if (!previewContainer) {
    console.log('[Images] 미리보기 컨테이너를 찾을 수 없습니다.');
    return;
  }

  // 기존 이미지 유지하면서 추가
  images.filter(img => img).forEach((img, idx) => {
    if (!img) return;
    const imageDiv = document.createElement('div');
    imageDiv.className = 'collected-image-item';
    imageDiv.style.cssText = `
      position: relative;
      border-radius: 8px;
      overflow: hidden;
      aspect-ratio: 1;
      background: var(--bg-tertiary);
      cursor: pointer;
    `;

    imageDiv.innerHTML = `
      <img src="${toFileUrlMaybe(img.previewDataUrl || img.url || img.filePath || '')}" alt="${img.heading || ''}" 
           style="width: 100%; height: 100%; object-fit: cover;"
           onerror="this.src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22%3E%3Crect fill=%22%23ddd%22 width=%22100%22 height=%22100%22/%3E%3Ctext x=%2250%22 y=%2250%22 text-anchor=%22middle%22 fill=%22%23999%22%3E이미지%3C/text%3E%3C/svg%3E'">
      <div style="position: absolute; bottom: 0; left: 0; right: 0; padding: 0.5rem; background: linear-gradient(transparent, rgba(0,0,0,0.8)); color: white; font-size: 0.75rem;">
        ${img.heading}
      </div>
      <button class="select-image-btn" data-image-index="${idx}" style="position: absolute; top: 0.25rem; right: 0.25rem; width: 24px; height: 24px; border-radius: 50%; background: var(--primary); color: white; border: none; cursor: pointer; font-size: 0.75rem;">✓</button>
    `;

    previewContainer.appendChild(imageDiv);
  });

  appendLog(`📸 ${images.length}개 이미지가 미리보기에 추가되었습니다.`, 'images-log-output');
}

// 소제목에서 영어 프롬프트 생성
export function extractHeadingsFromContent(content: string): any[] {
  const headings = content.split('\n').filter(line => line.trim().startsWith('## ')).map(line => line.trim().substring(3));

  // ✅ [2026-02-27 FIX] extractHeadingsFromContent는 동기 함수이므로 Sync 유지 (UI 초기 표시용)
  // 실제 이미지 생성 시에는 AI 기반 generateEnglishPromptForHeading이 호출됨
  return headings.map(heading => ({
    title: heading,
    prompt: getManualEnglishPromptOverrideForHeading(heading) || generateEnglishPromptForHeadingSync(heading)
  }));
}

// 영어 프롬프트 생성 (동적 번역 적용) - ✅ 구체적인 이미지 프롬프트 생성
export function generateEnglishPromptForHeadingSync(heading: string): string {
  // ✅ 1단계: 프롬프트 정리
  let cleanPrompt = heading
    .replace(/【[^】]*】/g, '') // 【...】 괄호와 그 안의 내용 제거
    .replace(/\[[^\]]*\]/g, '') // [...] 괄호와 그 안의 내용 제거
    .replace(/^\s*\d+[\.\s\)]*/, '') // 시작 부분의 숫자와 점(1. 2.) 제거
    .replace(/[\u{1F300}-\u{1F9FF}]/gu, '') // 이모지 제거
    .replace(/[?,!]/g, '') // 물음표, 느낌표 제거
    .replace(/\s+/g, ' ')
    .trim();

  // 만약 정제 후 비어있다면 원본 사용 (최후의 보루)
  if (!cleanPrompt) cleanPrompt = heading.trim();

  // ✅ 소제목 패턴 감지 및 구체적 프롬프트 생성
  const patterns: Array<{ pattern: RegExp; prompt: (match: RegExpMatchArray) => string }> = [
    // 개인정보/보안 관련
    { pattern: /개인정보.*유출|유출.*개인정보|정보.*유출/, prompt: () => 'digital data leak security breach, hacker computer screen, cybersecurity concept, dramatic lighting, 4k' },
    { pattern: /해킹|사이버.*공격/, prompt: () => 'hacker in dark room, computer screens with code, cybersecurity attack, dramatic blue light, 4k' },
    { pattern: /보안|보호|방지/, prompt: () => 'digital security shield, protection concept, lock and data, professional tech, 4k' },

    // 정부/정책 관련
    { pattern: /정부.*대책|정부.*노력|정부.*대응/, prompt: () => 'government policy documents, official building exterior, national emblem, professional setting, 4k' },
    { pattern: /정책|법안|규제/, prompt: () => 'legal documents, policy papers, government seal, professional office, 4k' },

    // 피해/영향 관련
    { pattern: /피해.*예방|2차.*피해|추가.*피해/, prompt: () => 'protection shield concept, safety measure, warning prevention, professional infographic style, 4k' },
    { pattern: /피해|손실|손해/, prompt: () => 'damage alert concept, caution warning sign, broken objects, dramatic lighting, 4k' },

    // 뉴스/속보 관련
    { pattern: /속보|긴급|충격|발표/, prompt: () => 'breaking news concept, news studio, urgent announcement, professional media, 4k' },
    { pattern: /뉴스|소식|보도/, prompt: () => 'news broadcast studio, professional journalism, media coverage, 4k' },

    // 쇼핑몰/이커머스 관련
    { pattern: /쿠팡|배달|이커머스|온라인.*쇼핑/, prompt: () => 'e-commerce delivery concept, online shopping, packages and smartphone, modern, 4k' },
    { pattern: /스마트스토어|네이버.*쇼핑|쇼핑몰/, prompt: () => 'online marketplace concept, shopping cart and products, e-commerce, modern design, 4k' },

    // 건강/의료 관련
    { pattern: /건강.*팁|건강.*관리|건강.*비결/, prompt: () => 'healthy lifestyle concept, fitness and nutrition, fresh vegetables, bright positive mood, 4k' },
    { pattern: /병원|진료|치료/, prompt: () => 'modern hospital interior, healthcare concept, medical equipment, clean professional, 4k' },
    { pattern: /운동|피트니스|헬스/, prompt: () => 'fitness workout concept, gym equipment, dumbbells and yoga mat, energetic atmosphere, 4k' },

    // 음식/요리 관련
    { pattern: /레시피|요리.*방법|만들기/, prompt: () => 'cooking preparation, kitchen scene, fresh ingredients, appetizing food photography, 4k' },
    { pattern: /맛집|식당|음식점/, prompt: () => 'restaurant interior, delicious food served, dining experience, warm lighting, 4k' },
    { pattern: /아침.*식사|저녁.*식사|점심/, prompt: () => 'delicious meal setting, food photography, fresh ingredients, appetizing, 4k' },

    // 연예/스포츠 관련 (인물 중심)
    { pattern: /배우|연예인|가수|아이돌|스타|활동/, prompt: (match: any) => `famous Korean celebrity ${match[0]}, professional K-star photography, detailed facial features, realistic likeness, 8k` },
    { pattern: /결혼|열애|열애설|발표/, prompt: () => 'Korean celebrity news, romantic and elegant atmosphere, happy celebrity couple concept, professional photography, 16:9' },
    { pattern: /근황|모습|일상/, prompt: () => 'Korean celebrity lifestyle, natural candid photography, high-end editorial style, real-life resemblance, 4k' },

    // 여행/관광 관련
    { pattern: /여행.*팁|여행.*추천|여행지/, prompt: () => 'travel destination scenery, tourism concept, beautiful landscape, vacation mood, 4k' },
    { pattern: /호텔|숙소|리조트/, prompt: () => 'luxury hotel interior, travel accommodation, comfortable room, elegant, 4k' },

    // 기술/IT 관련
    { pattern: /AI|인공지능|머신러닝/, prompt: () => 'artificial intelligence concept, futuristic technology, neural network visualization, modern tech, 4k' },
    { pattern: /스마트폰|모바일|앱/, prompt: () => 'smartphone technology concept, mobile app interface, modern device, clean design, 4k' },

    // 금융/경제 관련
    { pattern: /지원금|보조금|수당|급여|연금|장려금/, prompt: () => 'government subsidy financial support concept, official documents and calculator on desk, financial aid paperwork, professional office, 4k' },
    { pattern: /신청.*방법|신청서|접수|서류|자격.*조건/, prompt: () => 'application form and official documents, paperwork filing process, pen and forms on desk, clean office setting, 4k' },
    { pattern: /혜택|복지|지원.*제도|사회.*보장/, prompt: () => 'welfare benefits concept, social support system, government aid documents, professional infographic style, 4k' },
    { pattern: /대출|이자|금리|상환/, prompt: () => 'bank loan concept, financial documents and calculator, interest rate chart, professional banking, 4k' },
    { pattern: /보험|의료보험|건강보험|실비/, prompt: () => 'insurance policy documents, health coverage concept, protection shield with documents, professional, 4k' },
    { pattern: /투자|주식|재테크/, prompt: () => 'investment concept, stock market chart, financial growth, professional business, 4k' },
    { pattern: /경제|금융|은행/, prompt: () => 'business finance concept, money and charts, professional economy, 4k' },

    // 교육/학습 관련
    { pattern: /공부.*방법|학습.*팁|교육/, prompt: () => 'education learning concept, books and study materials, desk with notes, bright atmosphere, 4k' },

    // 뷰티/패션 관련
    { pattern: /뷰티|화장|메이크업/, prompt: () => 'beauty cosmetics concept, makeup products, elegant skincare, professional photography, 4k' },
    { pattern: /패션|스타일|코디/, prompt: () => 'fashion style concept, trendy outfit, modern clothing, professional fashion photography, 4k' },

    // 부동산/인테리어 관련
    { pattern: /부동산|아파트|집/, prompt: () => 'modern apartment interior, real estate concept, beautiful home, bright living space, 4k' },
    { pattern: /인테리어|가구|꾸미기/, prompt: () => 'interior design concept, stylish home decor, modern furniture, aesthetic room, 4k' },

    // 자동차/교통 관련
    { pattern: /자동차|차량|드라이브/, prompt: () => 'modern car concept, automobile technology, sleek vehicle design, professional auto photography, 4k' },

    // 일반 질문 패턴
    { pattern: /어떻게|방법|팁/, prompt: () => 'helpful tips concept, how-to guide, step by step instruction, informative, 4k' },
    { pattern: /왜|이유|원인/, prompt: () => 'question and answer concept, research analysis, magnifying glass with documents, analytical, 4k' },
    { pattern: /무엇|뭐|어떤/, prompt: () => 'information discovery concept, learning and research, knowledge exploration, 4k' },
  ];

  // 패턴 매칭
  for (const { pattern, prompt } of patterns) {
    const match = cleanPrompt.match(pattern);
    if (match) {
      console.log(`[EnglishPrompt] 패턴 매칭: "${cleanPrompt}" → 구체적 프롬프트 생성`);
      const base = prompt(match);
      const reviewAnchor = getReviewProductAnchor();
      if (reviewAnchor) {
        return `${base}, product review, hands-on real-world usage of ${reviewAnchor}, realistic tabletop scene, Korean hands/person (if a person appears), Korean lifestyle context, natural lighting, close-up detail, 4k`;
      }
      // 연예 카테고리인 경우 한국인 특성 추가
      const finalPrompt = base.includes('celebrity') || base.includes('K-star')
        ? `${base}, authentic Korean ethnicity, specific facial resemblance, realistic skin texture`
        : base;
      return finalPrompt;
    }
  }

  // ✅ 2단계: 한영 번역 사전 (imageGenerator.ts와 동일)
  const koreanToEnglish: Record<string, string> = {
    // 기본/일반
    '아침 식사': 'breakfast', '아침식사': 'breakfast', '아침': 'morning', '식사': 'meal',
    '건강': 'healthy', '건강한': 'healthy', '완성': 'complete', '팁': 'tips',
    '방법': 'method', '중요': 'important', '시작': 'start', '나만의': 'personal',
    '맞춤': 'customized', '추천': 'recommended',

    // 연령대
    '40대': 'middle aged', '30대': 'young adult', '50대': 'mature',
    '20대': 'young', '60대': 'senior',

    // 음식
    '메뉴': 'menu', '레시피': 'recipe', '요리': 'cooking', '음식': 'food',
    '영양': 'nutrition', '영양 가득한': 'nutritious', '가득한': 'full of',
    '단백질': 'protein', '채소': 'vegetables', '과일': 'fruits',
    '달걀': 'egg', '계란': 'egg', '우유': 'milk', '빵': 'bread',
    '샐러드': 'salad', '국수': 'noodles', '밥': 'rice', '고기': 'meat',
    '생선': 'fish', '치킨': 'chicken', '피자': 'pizza', '햄버거': 'hamburger',
    '커피': 'coffee', '차(음료)': 'tea', '주스': 'juice',
    '디저트': 'dessert', '케이크': 'cake',

    // 시간/속도
    '초간단': 'quick easy', '간단하면서도': 'simple', '5분': 'five minutes',
    '10분': 'ten minutes', '간단': 'simple', '빠른': 'fast', '느린': 'slow',
    '즉시': 'immediate', '지금': 'now', '오늘': 'today', '내일': 'tomorrow',
    '어제': 'yesterday', '주간': 'weekly', '월간': 'monthly', '연간': 'yearly',

    // 영화/엔터테인먼트
    '영화': 'movie film', '시상식': 'award ceremony', '레드카펫': 'red carpet',
    '영화제': 'film festival', '시상': 'award', '수상': 'award winning',
    '배우': 'actor actress', '연기자': 'actor', '감독': 'director',
    '제작': 'production', '촬영': 'filming shooting', '촬영 중': 'filming',
    '불참': 'absence', '참석': 'attendance', '포착': 'captured',
    '공개': 'public', '발표': 'announcement', '소식': 'news', '뉴스': 'news',
    '연예': 'entertainment', '연예계': 'entertainment industry',
    '스타': 'star celebrity', '아이돌': 'idol', '가수': 'singer',
    '그룹': 'group', '콘서트': 'concert', '공연': 'performance',
    '무대': 'stage', '드라마': 'drama', '시리즈': 'series',
    '프리미어': 'premiere', '개봉': 'release', '흥행': 'box office',
    '관객': 'audience', '평점': 'rating', '트레일러': 'trailer', '포스터': 'poster',

    // 스포츠
    '스포츠': 'sports', '축구': 'soccer football', '야구': 'baseball',
    '농구': 'basketball', '배구': 'volleyball', '테니스': 'tennis',
    '골프': 'golf', '수영': 'swimming', '달리기': 'running',
    '경기': 'game match', '경쟁': 'competition', '선수': 'player athlete',
    '팀': 'team', '우승': 'championship', '승리': 'victory win',
    '패배': 'defeat loss', '득점': 'score', '골': 'goal',
    '경기장': 'stadium', '올림픽': 'olympics', '월드컵': 'world cup',

    // 기술/IT
    '기술': 'technology', 'IT': 'IT', '컴퓨터': 'computer',
    '스마트폰': 'smartphone', '폰': 'phone', '태블릿': 'tablet',
    '노트북': 'laptop', '게임': 'game', '앱': 'app application',
    '소프트웨어': 'software', '하드웨어': 'hardware',
    '인공지능': 'artificial intelligence AI', 'AI': 'AI', '로봇': 'robot',
    '인터넷': 'internet', '웹': 'web', '사이트': 'site website',
    '프로그램': 'program', '개발': 'development', '코딩': 'coding',
    '프로그래밍': 'programming', '데이터': 'data', '정보': 'information',
    '보안': 'security', '해킹': 'hacking', '바이러스': 'virus',

    // 패션/뷰티
    '패션': 'fashion', '옷': 'clothes clothing', '의류': 'clothing',
    '스타일': 'style', '코디': 'coordination', '옷차림': 'outfit',
    '드레스': 'dress', '정장': 'suit', '신발': 'shoes', '가방': 'bag',
    '악세서리': 'accessories', '화장품': 'cosmetics', '뷰티': 'beauty',
    '메이크업': 'makeup', '스킨케어': 'skincare', '헤어': 'hair',
    '네일': 'nail', '향수': 'perfume', '브랜드': 'brand', '디자인': 'design',

    // 여행/관광
    '여행': 'travel tourism', '관광': 'tourism', '휴가': 'vacation holiday',
    '휴양': 'resort', '호텔': 'hotel', '리조트': 'resort', '해변': 'beach',
    '바다': 'sea ocean', '산': 'mountain', '숲': 'forest', '공원': 'park',
    '명소': 'attraction', '관광지': 'tourist spot', '랜드마크': 'landmark',
    '박물관': 'museum', '미술관': 'art gallery', '전시': 'exhibition',
    '축제': 'festival',

    // 건강/의료
    '의료': 'medical', '병원': 'hospital', '의사': 'doctor', '간병': 'nursing',
    '치료': 'treatment', '수술': 'surgery', '약': 'medicine',
    '건강검진': 'health checkup', '운동': 'exercise workout', '요가': 'yoga',
    '필라테스': 'pilates', '헬스': 'gym fitness', '다이어트': 'diet',
    '체중': 'weight', '비만': 'obesity', '스트레스': 'stress',
    '수면': 'sleep', '면역': 'immunity',

    // 교육/학습
    '교육': 'education', '학교': 'school', '대학': 'university college',
    '학생': 'student', '선생님': 'teacher', '공부': 'study', '학습': 'learning',
    '시험': 'exam test', '과제': 'assignment', '수업': 'class lesson',
    '강의': 'lecture', '책': 'book', '학원': 'academy', '과외': 'tutoring',
    '입시': 'entrance exam', '취업': 'employment', '면접': 'interview',

    // 부동산/인테리어
    '부동산': 'real estate', '집': 'house home', '아파트': 'apartment',
    '빌라': 'villa', '오피스텔': 'officetel', '인테리어': 'interior',
    '리모델링': 'remodeling', '가구': 'furniture', '침대': 'bed',
    '소파': 'sofa', '책상': 'desk', '의자': 'chair', '조명': 'lighting',
    '장식': 'decoration', '벽지': 'wallpaper', '바닥': 'floor',

    // 자동차/교통
    '자동차': 'car automobile', '차': 'car', '운전': 'driving', '도로': 'road',
    '고속도로': 'highway', '교통': 'traffic', '대중교통': 'public transportation',
    '지하철': 'subway metro', '버스': 'bus', '택시': 'taxi', '기차': 'train',
    '비행기': 'airplane', '공항': 'airport', '항구': 'port',

    // 쇼핑/구매
    '쇼핑': 'shopping', '구매': 'purchase buy', '판매': 'sale',
    '할인': 'discount', '마켓': 'market', '상점': 'store shop',
    '온라인': 'online', '오프라인': 'offline', '배송': 'delivery',
    '결제': 'payment', '카드': 'card', '현금': 'cash',

    // 날씨/계절
    '날씨': 'weather', '맑음': 'sunny', '비': 'rain', '눈': 'snow',
    '바람': 'wind', '구름': 'cloud', '봄': 'spring', '여름': 'summer',
    '가을': 'autumn fall', '겨울': 'winter', '계절': 'season',
    '온도': 'temperature', '더위': 'heat', '추위': 'cold',

    // 감정/상태
    '기쁨': 'joy happiness', '슬픔': 'sadness', '화': 'anger',
    '놀람': 'surprise', '두려움': 'fear', '사랑': 'love',
    '행복': 'happiness', '만족': 'satisfaction', '실망': 'disappointment',
    '걱정': 'worry', '안심': 'relief', '피곤': 'tired',
    '활기': 'energy', '편안': 'comfort',

    // 동물/자연
    '동물': 'animal', '강아지': 'puppy dog', '고양이': 'cat', '새': 'bird',
    '물고기': 'fish', '나무': 'tree', '꽃': 'flower', '풀': 'grass',
    '하늘': 'sky', '별': 'star', '달': 'moon', '자연': 'nature',
    '환경': 'environment',

    // 가족/인간관계
    '가족': 'family', '부모': 'parents', '아버지': 'father dad',
    '어머니': 'mother mom', '형제': 'siblings', '자매': 'sisters',
    '친구': 'friend', '동료': 'colleague', '이웃': 'neighbor',
    '사람': 'person people', '아이': 'child kid', '아기': 'baby',
    '청소년': 'teenager', '성인': 'adult', '노인': 'elderly',

    // 직업/일
    '직업': 'job occupation', '일': 'work job', '회사': 'company',
    '사무실': 'office', '회의': 'meeting', '프로젝트': 'project',
    '업무': 'work task', '업계': 'industry', '비즈니스': 'business',
    '경영': 'management', '마케팅': 'marketing', '영업': 'sales',
    '고객': 'customer client', '서비스': 'service',

    // 취미/여가
    '취미': 'hobby', '여가': 'leisure', '영화감상': 'movie watching',
    '음악': 'music', '노래': 'song singing', '춤': 'dance',
    '그림': 'drawing painting', '사진': 'photo photography',
    '글쓰기': 'writing', '원예': 'gardening', '수집': 'collecting',
    '만들기': 'making crafting',

    // 종교/철학
    '종교': 'religion', '신앙': 'faith', '기도': 'prayer', '예배': 'worship',
    '절': 'temple', '교회': 'church', '사원': 'temple', '철학': 'philosophy',
    '명상': 'meditation', '영성': 'spirituality',

    // 정치/사회
    '정치': 'politics', '정부': 'government', '국회': 'parliament',
    '선거': 'election', '정당': 'political party', '사회': 'society',
    '경제': 'economy', '금융': 'finance', '은행': 'bank', '주식': 'stock',
    '투자': 'investment', '세금': 'tax',

    // 금융/보조금/복지
    '지원금': 'government subsidy financial support', '보조금': 'subsidy grant',
    '수당': 'allowance benefit', '급여': 'salary wage', '연금': 'pension',
    '장려금': 'incentive subsidy', '대출': 'loan', '이자': 'interest rate',
    '금리': 'interest rate', '상환': 'repayment', '보험': 'insurance',
    '의료보험': 'health insurance', '건강보험': 'health insurance',
    '복지': 'welfare', '혜택': 'benefit', '자격': 'eligibility qualification',
    '신청': 'application apply', '접수': 'filing submission',
    '서류': 'documents paperwork', '증명서': 'certificate',
    '소득': 'income', '저소득': 'low income', '기초생활': 'basic livelihood',
    '예산': 'budget', '재정': 'fiscal finance',
    '납부': 'payment remittance', '환급': 'refund tax return',
    '공제': 'deduction', '면제': 'exemption', '감면': 'tax reduction',
    '정부지원': 'government support', '국가지원': 'national support',

    // 이유/원인
    '이유': 'reason cause', '원인': 'cause', '결과': 'result',
    '영향': 'influence effect', '문제': 'problem issue', '해결': 'solution',
    '대책': 'measure', '방안': 'plan', '목적': 'purpose', '의도': 'intention',

    // 긴급/상황
    '급한': 'urgent', '긴급': 'emergency', '필수': 'essential',
    '필요': 'need', '당장': 'immediately', '바로': 'right away',
    '빨리': 'quickly', '서둘러': 'hurry',

    // 한국 고유명사
    '송혜교': 'actress', '청룡영화상': 'film awards', '청룡': 'film awards',

    // ✅ 추가: 자주 사용되는 단어들
    '개인정보': 'personal data privacy', '유출': 'data leak breach', '심각한': 'serious critical',
    '상황': 'situation', '어떤': 'what kind', '노력': 'effort', '하고': 'doing',
    '있나': 'is there', '얼마나': 'how much', '막기': 'prevent block', '위해': 'for in order to',
    '쿠팡': 'e-commerce delivery', '네이버': 'portal search', '카카오': 'messenger platform',
    '삼성': 'samsung electronics', 'LG': 'LG electronics', '현대': 'hyundai',
    '애플': 'apple technology', '구글': 'google tech', '마이크로소프트': 'microsoft',
    '테슬라': 'tesla electric car', '아마존': 'amazon marketplace',
    '비트코인': 'bitcoin cryptocurrency', '암호화폐': 'cryptocurrency',
    '주의': 'caution warning', '조심': 'careful caution', '경고': 'warning alert',
    '해결책': 'solution', '대응': 'response countermeasure', '조치': 'action measure',
    '확인': 'check confirm', '점검': 'inspection check', '검토': 'review examine',
    '분석': 'analysis', '조사': 'investigation research', '연구': 'research study',
    '발견': 'discovery finding', '출시': 'launch release',
    '업데이트': 'update', '변경': 'change modification', '개선': 'improvement',
    '성공': 'success', '실패': 'failure', '성장': 'growth',
    '하락': 'decline drop', '상승': 'rise increase', '증가': 'increase',
    '감소': 'decrease', '변화': 'change', '트렌드': 'trend',
    '인기': 'popular trending', '화제': 'hot topic', '논란': 'controversy',
    '비판': 'criticism', '칭찬': 'praise', '평가': 'evaluation review',
  };

  // ✅ 3단계: 번역 적용 (긴 단어부터)
  let englishQuery = cleanPrompt;
  const sortedEntries = Object.entries(koreanToEnglish).sort((a, b) => b[0].length - a[0].length);
  sortedEntries.forEach(([ko, en]) => {
    englishQuery = englishQuery.replace(new RegExp(ko, 'g'), en);
  });

  // ✅ 4단계: 불필요한 문법 단어만 제거 (핵심 한국어 단어는 보존)
  englishQuery = englishQuery
    .replace(/\b(왜|어떻게|무엇을|이렇게|해보세요)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  // ✅ 4.5단계: 스마트 형태소 분해 — 미번역 한국어 복합어 자동 번역
  // "전기차" → "electric vehicle", "피부병" → "skin disease"
  const morphemeProcessed = englishQuery.split(/\s+/).map(word => {
    // 한국어 문자가 포함된 단어만 형태소 분해 시도
    if (/[가-힣]/.test(word) && word.length >= 2) {
      const decomposed = decomposeKoreanCompound(word, koreanToEnglish);
      if (decomposed) {
        console.log(`[SmartDict] 형태소 분해 성공: "${word}" → "${decomposed}"`);
        return decomposed;
      }
      // 분해 실패 시 한국어 원본 보존 (Gemini가 이해 가능)
      return word;
    }
    return word;
  }).join(' ');

  englishQuery = morphemeProcessed;

  // ✅ 5단계: 영어 키워드 추출 + 미번역 한국어 보존
  const words = englishQuery.split(/\s+/).filter(word => {
    if (word.length < 2) return false;
    return true; // 영어든 한국어든 보존
  });

  const mixedQuery = words.join(' ');

  // ✅ 6단계: 완전히 빈 경우에만 원본 heading 직접 사용
  if (!mixedQuery || mixedQuery.trim().length < 3) {
    // [2026-02-24 FIX] 이전: "concept scene, topic visual" 같은 무의미한 제네릭 폴백
    // 수정: 한국어 원본을 그대로 전달 (Gemini 네이티브 한국어 이해 활용)
    englishQuery = cleanPrompt;
  } else {
    englishQuery = mixedQuery;
  }

  // ✅ 7단계: 구체적인 이미지 프롬프트 생성 (소제목 내용 반영)
  const finalWords = englishQuery.split(/\s+/).filter(w => w.length > 2);

  // 소제목에서 핵심 키워드 추출 (한글 포함)
  const koreanKeywords = heading
    .replace(/[^\w\s가-힣]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 1)
    .slice(0, 5);

  // 키워드를 영어로 변환하여 추가
  const additionalKeywords: string[] = [];
  for (const word of koreanKeywords) {
    for (const [ko, en] of sortedEntries) {
      if (word.includes(ko) && !englishQuery.includes(en)) {
        additionalKeywords.push(en.split(' ')[0]); // 첫 번째 영어 단어만
        break;
      }
    }
  }

  // 기본 키워드와 추가 키워드 합치기
  let combinedQuery = englishQuery;
  if (additionalKeywords.length > 0) {
    combinedQuery = `${englishQuery} ${additionalKeywords.slice(0, 3).join(' ')}`;
  }

  // 품질 키워드 추가 - 실사 이미지 스타일 강조
  const qualityKeywords = 'professional photography, natural lighting, high detail, cinematic composition, 4k resolution';

  // ✅ 8단계: 구체적인 프롬프트 생성
  const reviewAnchor = getReviewProductAnchor();
  const reviewCue = reviewAnchor
    ? `, product review, hands-on usage of ${reviewAnchor}, realistic tabletop scene, close-up detail, product focused`
    : '';
  const finalPrompt = `${combinedQuery}, ${qualityKeywords}${reviewCue}`;

  console.log(`[EnglishPrompt] 최종: "${heading}" → "${finalPrompt}"`);

  return finalPrompt || cleanPrompt;
}

// ✅ 썸네일용 프롬프트 생성 (1번 소제목 - 제목 텍스트 포함)
function generateThumbnailPromptWithTitle(heading: string, blogTitle: string, basePromptOverride?: string): string {
  // ✅ [2026-02-27] 썸네일은 동기 컨텍스트에서 호출되므로 Sync 유지
  // generateThumbnailPromptWithTitle 호출 시 이미 override가 전달되는 경우가 대부분
  const basePrompt = String(basePromptOverride || '').trim() || generateEnglishPromptForHeadingSync(heading);

  // 썸네일용 프롬프트: 제목 텍스트를 포함한 4K 실사 배경
  const thumbnailPrompt = `${basePrompt.replace(/, 4k resolution/g, '')}, 
    with prominent Korean text overlay "${blogTitle}" in bold modern font, 
    eye-catching thumbnail design for blog, 
    text should be clearly readable and centered, 
    vibrant colors, high contrast, 
    professional blog thumbnail style, 
    ultra realistic 4k photograph background, 
    cinematic lighting, 
    perfect for Naver blog homepage exposure`;

  console.log(`[ThumbnailPrompt] 썸네일용 프롬프트 생성: "${heading}" → "${thumbnailPrompt.substring(0, 100)}..."`);

  return thumbnailPrompt;
}

// ✅ [2026-02-23 FIX] 엔진별 썸네일 텍스트 분기
// 나노바나나프로: 한글 텍스트 지원 → 제목 포함 프롬프트
// 그 외 엔진: NEVER TEXT → SVG 오버레이로 별도 처리
export function generateImagePromptByIndex(heading: string, index: number, blogTitle?: string): string {
  const overridePrompt = getManualEnglishPromptOverrideForHeading(heading);

  // 현재 선택된 이미지 엔진 확인
  const dropdownSource = (document.getElementById('image-source-select') as HTMLSelectElement)?.value;
  const isNanoBanana = dropdownSource === 'nano-banana-pro';

  if (index === 0 && blogTitle && isNanoBanana) {
    // 나노바나나프로 + 썸네일: 한글 제목 포함 프롬프트
    console.log(`[ImagePrompt] 1번 썸네일 (나노바나나프로 한글 텍스트): "${heading}"`);
    return generateThumbnailPromptWithTitle(heading, blogTitle, overridePrompt);
  } else {
    // 그 외: NEVER TEXT
    // ✅ [2026-02-27] 동기 컨텍스트 (getPromptForImageGeneration) → Sync 유지
    // 실제 이미지 생성 시에는 AI 기반 경로가 사용됨
    const basePrompt = overridePrompt || generateEnglishPromptForHeadingSync(heading);
    const noTextPrompt = `${basePrompt}, NEVER include any text, letters, words, numbers, watermarks, or typography in the image, pure visual content only, clean image without any written elements`;
    console.log(`[ImagePrompt] ${index + 1}번 ${index === 0 ? '썸네일' : '소제목'} (NEVER TEXT): "${heading}" → "${noTextPrompt.substring(0, 80)}..."`);
    return noTextPrompt;
  }
}

// 소제목 자동 분석 함수 (반자동 모드용)
export interface AutoAnalyzeHeadingsOptions {
  /** Reports completed/total sections so a caller can drive a progress UI. */
  onProgress?: (done: number, total: number) => void;
  /** Manual typing only needs local heading detection; avoid an AI call per edit. */
  localOnly?: boolean;
}

let headingAnalysisRevision = 0;

function headingAnalysisSnapshot(content: any): string {
  return JSON.stringify([
    content?.selectedTitle, content?.bodyPlain, content?.introduction, content?.conclusion,
    content?.keywords,
    (content?.headings || []).map((heading: any) => [heading?.title || heading, heading?.content, heading?.summary]),
  ]);
}

function renderAnalyzedImageHeadings(structuredContent: any, headings: any[]): void {
  displayImageHeadingsWithPrompts(headings);
  let imagesForUi = Array.isArray(generatedImages) ? generatedImages : [];
  try {
    const all = ImageManager.getAllImages();
    if (Array.isArray(all) && all.length > 0) imagesForUi = all;
  } catch (error) {
    console.warn('[headingImageGen] 이미지 목록 읽기 실패:', error);
  }
  updateUnifiedImagePreview(structuredContent?.headings || [], imagesForUi);
  displayGeneratedImages(imagesForUi);
  if (headings.length > 0 && imagesForUi.length > 0) {
    (window as any).generatedImages = imagesForUi;
    (window as any).imageManagementGeneratedImages = imagesForUi;
    updatePromptItemsWithImages(imagesForUi);
  }
}

export async function autoAnalyzeHeadings(
  structuredContent: any,
  options: AutoAnalyzeHeadingsOptions = {},
): Promise<void> {
  const revision = ++headingAnalysisRevision;
  const snapshot = headingAnalysisSnapshot(structuredContent);
  const pasteRevision = Number((window as any).__semiAutoPasteRevision || 0);
  const activeContent = (window as any).currentStructuredContent;
  const isCurrent = () => revision === headingAnalysisRevision
    && snapshot === headingAnalysisSnapshot(structuredContent)
    && pasteRevision === Number((window as any).__semiAutoPasteRevision || 0)
    && (activeContent !== structuredContent || (window as any).currentStructuredContent === structuredContent);
  try {
    if (!structuredContent || !Array.isArray(structuredContent.headings)
      || (structuredContent.headings.length === 0 && !structuredContent.introduction)) {
      renderAnalyzedImageHeadings(structuredContent, []);
      appendLog('⚠️ 소제목이 없어 분석을 건너뜁니다.');
      return;
    }

    // ✅ 서론, 소제목들, 마무리를 모두 포함한 통합 배열 생성
    const allSections: any[] = [];

    // ✅ [2026-02-23 FIX] 모든 모드에서 서론이 있으면 썸네일 섹션 추가
    // 서론 위 썸네일 이미지 생성을 모든 콘텐츠 모드에서 지원
    if (structuredContent.introduction) {
      allSections.push({
        title: '🖼️ 썸네일',
        content: structuredContent.introduction,
        prompt: structuredContent.thumbnailPrompt,
        isThumbnail: true,
        isIntro: true
      });
    }

    // 소제목들 추가
    structuredContent.headings.forEach((heading: any) => {
      allSections.push({
        title: heading.title || heading,
        content: heading.content || heading.summary || '',
        prompt: heading.prompt,
        isHeading: true
      });
    });

    // 마무리 추가 (있는 경우)
    if (structuredContent.conclusion) {
      allSections.push({
        title: '📝 마무리',
        content: structuredContent.conclusion,
        isConclusion: true
      });
    }

    appendLog(`🔍 ${allSections.length}개 섹션 분석 시작... (서론: ${structuredContent.introduction ? '있음' : '없음'}, 마무리: ${structuredContent.conclusion ? '있음' : '없음'})`);
    try {
      options.onProgress?.(0, allSections.length);
    } catch { /* progress reporting must never break the analysis */ }

    // Show detected sections immediately, including their existing images.
    const localHeadings = allSections.map((section: any) => ({
      ...section,
      prompt: getManualEnglishPromptOverrideForHeading(section.title)
        || (section.prompt !== section.title ? section.prompt : '')
        || generateEnglishPromptForHeadingSync(section.title),
    }));
    renderAnalyzedImageHeadings(structuredContent, localHeadings);
    if (options.localOnly) return;

    // 소제목을 이미지 관리 탭 형식으로 변환
    // ✅ [2026-03-22] 동시성 제한 (2개씩) — Promise.all 전체 동시 발사 → Rate limit 방지
    const CONCURRENCY = 2;
    const headings: Array<{ title: string; content: string; prompt: string; isIntro?: boolean; isConclusion?: boolean }> = [];
    for (let i = 0; i < allSections.length; i += CONCURRENCY) {
      if (!isCurrent()) return;
      const batch = allSections.slice(i, i + CONCURRENCY);
      const batchResults = await Promise.all(batch.map(async (section: any) => {
        const title = section.title;
        const override = getManualEnglishPromptOverrideForHeading(title);
        const prompt = override || await generateEnglishPromptForHeading(
          title,
          structuredContent.keywords,
          undefined,
          section.content,
        );
        return {
          title,
          content: section.content,
          prompt,
          isHeading: section.isHeading,
          isIntro: section.isIntro,
          isConclusion: section.isConclusion
        };
      }));
      if (!isCurrent()) return;
      headings.push(...batchResults);
      try {
        options.onProgress?.(Math.min(headings.length, allSections.length), allSections.length);
      } catch { /* progress reporting must never break the analysis */ }
    }

    // ✅ [2026-02-27 CRITICAL FIX] AI 프롬프트를 structuredContent.headings에 write-back
    // autoAnalyzeHeadings가 생성한 영어 프롬프트가 LOCAL headings 배열에만 저장되고
    // 원본 structuredContent.headings에는 반영되지 않아서, 이후 generateImagesForAutomation에서
    // h.prompt가 undefined → 한국어 제목이 프롬프트로 사용되는 치명적 버그 수정
    if (structuredContent.headings && Array.isArray(structuredContent.headings)) {
      // headings 배열에서 소제목(isHeading)에 해당하는 항목만 필터 (서론/마무리 제외)
      const headingPrompts = headings.filter((h: any) => !h.isIntro && !h.isConclusion);
      for (let i = 0; i < Math.min(structuredContent.headings.length, headingPrompts.length); i++) {
        if (headingPrompts[i]?.prompt) {
          structuredContent.headings = structuredContent.headings.map((heading: any, index: number) =>
            index === i ? { ...heading, prompt: headingPrompts[i].prompt } : heading);
          console.log(`[autoAnalyzeHeadings] ✅ Write-back prompt[${i}]: "${String(structuredContent.headings[i].title || '').substring(0, 20)}" → "${String(headingPrompts[i].prompt).substring(0, 50)}..."`);
        }
      }
      appendLog(`📝 ${headingPrompts.length}개 소제목에 AI 영어 프롬프트 저장 완료`);
    }

    renderAnalyzedImageHeadings(structuredContent, headings);

    appendLog(`✅ ${headings.length}개 소제목 분석 완료!`);
  } catch (error) {
    if (!isCurrent()) return;
    appendLog(`❌ 소제목 자동 분석 실패: ${(error as Error).message}`);
    throw error;
  }
}

// [2026-09-29] Per-heading "AI 활용" card toggle. Cycle and labels are kept
// inline (renderer bundle must not import src/automation/imageProvenance).
const AI_MARK_OVERRIDE_CYCLE: readonly string[] = ['', 'on', 'off'];
const AI_MARK_OVERRIDE_LABELS: Record<string, string> = { '': '자동', on: '켬', off: '끔' };
function nextAiMarkOverride(current: string): string {
  const idx = AI_MARK_OVERRIDE_CYCLE.indexOf(current);
  return AI_MARK_OVERRIDE_CYCLE[(idx + 1) % AI_MARK_OVERRIDE_CYCLE.length];
}
function aiMarkOverrideLabel(value: string): string {
  return `🤖 AI 활용: ${AI_MARK_OVERRIDE_LABELS[value] || AI_MARK_OVERRIDE_LABELS['']}`;
}
function currentAiMarkOverride(headingTitle: string): string {
  return typeof ImageManager?.getAiMarkOverride === 'function' ? ImageManager.getAiMarkOverride(headingTitle) : '';
}

// 이미지 헤딩 표시
export function displayImageHeadingsWithPrompts(headings: any[]): void {
  const promptsContainer = document.getElementById('prompts-container') as HTMLDivElement;
  const promptsPlaceholder = document.getElementById('prompts-placeholder') as HTMLDivElement;

  // [v2.11.x] 중복 "썸네일 텍스트 포함" 제거: 여기서 동적 렌더하던 체크박스는
  // 이미지 소스 선택 영역의 정적 체크박스(#thumbnail-text-option)와 같은 id라
  // getElementById가 정적 것만 읽어 시각적 중복일 뿐이었다. 정적 체크박스를
  // 단일 진실로 유지하고, 소제목 분석하기 아래 동적 클론은 제거한다.
  const thumbnailOptionHost = document.getElementById('thumbnail-text-option-host') as HTMLDivElement | null;
  if (thumbnailOptionHost) {
    thumbnailOptionHost.style.display = 'none';
    thumbnailOptionHost.innerHTML = '';
  }

  if (!promptsContainer || !promptsPlaceholder) return;

  if (headings.length === 0) {
    promptsContainer.innerHTML = '';
    (window as any)._headingTitles = [];
    (window as any)._headingPrompts = [];
    promptsContainer.style.display = 'none';
    promptsPlaceholder.style.display = 'block';
    promptsPlaceholder.innerHTML = '<div style="color: var(--text-muted); font-style: italic;">소제목이 발견되지 않았습니다.</div>';
    return;
  }

  const normalizedHeadings = (Array.isArray(headings) ? headings : []).map((h: any, index: number) => {
    const titleRaw = typeof h === 'string' ? String(h || '').trim() : String(h?.title || h || '').trim();
    const title = titleRaw || `소제목 ${index + 1}`;
    const override = getManualEnglishPromptOverrideForHeading(title);
    const promptRaw = typeof h === 'string' ? '' : String(h?.prompt || '').trim();
    const prompt = override || promptRaw || generateEnglishPromptForHeadingSync(title);
    // Section roles are explicit; a body heading can legitimately be named 마무리.
    const isConclusion = h?.isConclusion === true;
    // ✅ [2026-02-24 FIX] isIntro/isThumbnail 플래그 보존 → 모달 썸네일 배지 표시용
    const isIntro = !!(h?.isIntro);
    const isThumbnail = !!(h?.isThumbnail);
    return { title, prompt, isConclusion, isIntro, isThumbnail };
  });

  // ✅ [2026-01-21] 마무리 섹션은 UI에서 숨김 (AI 이미지 생성 제외와 일관성)
  const displayHeadings = normalizedHeadings.filter(h => !h.isConclusion);

  // ✅ 기존 프롬프트 아이템 모두 제거
  promptsContainer.innerHTML = '';

  // ✅ 각 소제목에 대한 프롬프트 아이템 동적 생성
  // ✅ 프롬프트 데이터는 글로벌 배열에 저장하여 data- 속성 문제 방지
  (window as any)._headingPrompts = displayHeadings.map((h) => h.prompt || '');
  (window as any)._headingTitles = displayHeadings.map((h) => h.title || '');

  displayHeadings.forEach((heading, index) => {
    // ✅ 안전한 HTML 이스케이프 적용
    const safeTitle = escapeHtml(heading.title || `소제목 ${index + 1}`);
    const safePrompt = escapeHtml(heading.prompt || '');

    // ✅ [2026-02-24] 썸네일 여부 판별 → 배지 + accent 테두리
    const isThumbnailItem = !!(heading.isIntro || heading.isThumbnail);

    const promptItem = document.createElement('div');
    promptItem.className = 'prompt-item';
    promptItem.setAttribute('data-index', `${index + 1}`);
    promptItem.setAttribute('data-heading-title', heading.title || `소제목 ${index + 1}`);
    promptItem.style.cssText = `
      background: ${isThumbnailItem ? 'linear-gradient(135deg, rgba(245, 158, 11, 0.08), rgba(217, 119, 6, 0.04))' : 'var(--bg-secondary)'};
      border: 1px solid ${isThumbnailItem ? 'rgba(245, 158, 11, 0.4)' : 'var(--border-light)'};
      border-radius: 12px;
      padding: 1rem;
      transition: all 0.2s;
    `;

    // ✅ [2026-02-24] 썸네일 배지: 🖼️ 아이콘 + 라벨
    const numberBadge = isThumbnailItem
      ? `<div style="width: 32px; height: 32px; border-radius: 50%; background: linear-gradient(135deg, #f59e0b, #d97706); display: flex; align-items: center; justify-content: center; color: white; font-weight: 600; font-size: 0.9rem;">🖼️</div>`
      : `<div style="width: 32px; height: 32px; border-radius: 50%; background: linear-gradient(135deg, var(--primary), var(--secondary)); display: flex; align-items: center; justify-content: center; color: white; font-weight: 600; font-size: 0.9rem;">${index + 1}</div>`;
    const thumbnailLabel = isThumbnailItem
      ? `<span style="font-size: 0.7rem; padding: 2px 6px; background: rgba(245, 158, 11, 0.2); color: #d97706; border-radius: 4px; font-weight: 600;">📌 썸네일</span>`
      : '';

    promptItem.innerHTML = `
      <div style="display: flex; align-items: center; gap: 0.75rem; margin-bottom: 0.75rem;">
        ${numberBadge}
        <div style="flex: 1;">
          <div class="heading-title-text" style="font-weight: 600; color: var(--text-strong); font-size: 0.95rem; display: flex; align-items: center; gap: 0.5rem;"><span class="heading-title-pure">${safeTitle}</span> ${thumbnailLabel}</div>
        </div>
      </div>
      <div style="margin-bottom: 0.75rem;">
        <div style="font-size: 0.85rem; color: var(--text-muted); margin-bottom: 0.5rem;">📝 이미지 프롬프트:</div>
        <div class="prompt-text" style="font-size: 0.9rem; color: var(--text-strong); padding: 0.5rem; background: var(--bg-tertiary); border-radius: 6px; font-family: monospace; word-break: break-word;">${safePrompt}</div>
        <div style="display:flex; gap:0.5rem; justify-content:flex-end; margin-top: 0.5rem;">
          <button type="button" class="edit-heading-prompt-btn" data-heading-index="${index}" style="padding: 0.35rem 0.65rem; background: rgba(59,130,246,0.16); color: var(--text-strong); border: 1px solid rgba(59,130,246,0.35); border-radius: 6px; font-size: 0.75rem; cursor: pointer;">✏️ 수정</button>
          <button type="button" class="reset-heading-prompt-btn" data-heading-index="${index}" style="padding: 0.35rem 0.65rem; background: rgba(239,68,68,0.12); color: var(--text-strong); border: 1px solid rgba(239,68,68,0.25); border-radius: 6px; font-size: 0.75rem; cursor: pointer;">↩️ 초기화</button>
        </div>
      </div>
      <div class="generated-images-container" data-heading-index="${index}" style="width: 100%; min-height: 200px; border: 2px dashed var(--border-color); border-radius: 8px; background: var(--bg-tertiary); overflow: hidden; padding: 0.75rem;">
        <div class="generated-image" style="width: 100%; aspect-ratio: 16 / 9; min-height: 220px; border-radius: 8px; overflow: hidden; display: flex; align-items: center; justify-content: center; margin-bottom: 0.75rem; border: 2px dashed var(--border-color); background: var(--bg-tertiary); position: relative;">
          <span style="color: var(--text-muted); font-size: 1.5rem;">🖼️</span>
        </div>
        <div class="images-grid" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(100px, 1fr)); gap: 0.5rem; margin-bottom: 0.75rem;">
          <!-- 이미지들이 여기에 동적으로 추가됨 -->
        </div>
        <div class="no-image-placeholder" style="display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 1rem; gap: 0.5rem;">
          <span style="color: var(--text-muted); font-size: 2rem;">🖼️</span>
          <span style="color: var(--text-muted); font-size: 0.85rem;">이미지 없음</span>
        </div>
        <!-- ✅ 예비 이미지 빠른 교체 영역 (썸네일만 표시) -->
        <div class="reserve-images-strip" data-heading-index="${index}" style="display: none; margin-bottom: 0.5rem; padding: 0.5rem; background: linear-gradient(135deg, rgba(245, 158, 11, 0.1), rgba(217, 119, 6, 0.1)); border-radius: 8px; border: 1px solid rgba(245, 158, 11, 0.3);">
          <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
            <span style="color: #f59e0b; font-size: 0.75rem; font-weight: 600; white-space: nowrap;">⚡ 예비 이미지:</span>
            <div class="reserve-thumbs" style="display: flex; gap: 4px; flex-wrap: wrap;"></div>
          </div>
        </div>
        
        <div style="display: flex; gap: 0.5rem; flex-wrap: wrap; justify-content: center; margin-top: 0.5rem;">
          <button type="button" class="select-local-image-btn" data-heading-index="${index}" style="padding: 0.4rem 0.75rem; background: linear-gradient(135deg, #8b5cf6, #7c3aed); color: white; border: none; border-radius: 6px; font-size: 0.8rem; cursor: pointer; display: flex; align-items: center; gap: 0.25rem;" title="저장된 이미지에서 선택">
            🔄 변경
          </button>
          <button type="button" class="add-multiple-images-btn" data-heading-index="${index}" style="padding: 0.4rem 0.75rem; background: linear-gradient(135deg, #10b981, #059669); color: white; border: none; border-radius: 6px; font-size: 0.8rem; cursor: pointer; display: flex; align-items: center; gap: 0.25rem;" title="로컬 파일에서 이미지 추가">
            ➕ 추가
          </button>
          <button type="button" class="regenerate-single-image-btn" data-heading-index="${index}" style="padding: 0.4rem 0.75rem; background: linear-gradient(135deg, #3b82f6, #2563eb); color: white; border: none; border-radius: 6px; font-size: 0.8rem; cursor: pointer; display: flex; align-items: center; gap: 0.25rem;" title="이미지 생성">
            🔄 생성
          </button>
          <button type="button" class="generate-heading-video-btn" data-heading-index="${index}" style="padding: 0.4rem 0.75rem; background: linear-gradient(135deg, #22c55e, #16a34a); color: white; border: none; border-radius: 6px; font-size: 0.8rem; cursor: pointer; display: flex; align-items: center; gap: 0.25rem;" title="AI 영상 생성">
            🎬 영상 생성
          </button>
          <button type="button" class="set-primary-image-btn" data-heading-index="${index}" style="padding: 0.4rem 0.75rem; background: linear-gradient(135deg, #f59e0b, #d97706); color: white; border: none; border-radius: 6px; font-size: 0.8rem; cursor: pointer; display: flex; align-items: center; gap: 0.25rem;" title="선택된 이미지를 대표 이미지로 지정">
            ⭐ 대표 지정
          </button>
          <button type="button" class="clear-heading-images-btn" data-heading-index="${index}" style="padding: 0.4rem 0.75rem; background: var(--bg-tertiary); color: var(--text-muted); border: 1px solid var(--border-light); border-radius: 6px; font-size: 0.8rem; cursor: pointer;" title="모든 이미지 제거">
            🗑️ 전체삭제
          </button>
          <button type="button" class="ai-mark-toggle-btn" data-heading-index="${index}" style="padding: 0.4rem 0.75rem; background: var(--bg-tertiary); color: var(--text-muted); border: 1px solid var(--border-light); border-radius: 6px; font-size: 0.8rem; cursor: pointer;" title="이 소제목 이미지의 AI 활용 마크: 자동(전역 설정·출처 따름) → 켬 → 끔. 직접 찍은 사진을 넣었다면 끔">
            ${aiMarkOverrideLabel(currentAiMarkOverride(heading.title || ''))}
          </button>
        </div>
      </div>
    `;

    promptsContainer.appendChild(promptItem);
  });

  promptsContainer.style.display = 'grid';
  promptsPlaceholder.style.display = 'none';

  // ✅ 새로고침 버튼 표시
  const refreshPromptsBtn = document.getElementById('refresh-prompts-btn');
  if (refreshPromptsBtn) {
    refreshPromptsBtn.style.display = 'flex';
  }

  // ✅ [2026-02-11 FIX] 쇼핑커넥트 모드에서만 "1번 → 썸네일 생성기" 버튼 표시
  const setFirstHeadingThumbnailBtn = document.getElementById('set-first-heading-thumbnail-btn');
  if (setFirstHeadingThumbnailBtn) {
    const thumbBtnContentMode = (document.getElementById('unified-content-mode') as HTMLSelectElement)?.value || '';
    setFirstHeadingThumbnailBtn.style.display = thumbBtnContentMode === 'shopping-connect' ? 'flex' : 'none';
  }

  // ✅ 예비 이미지 빠른 교체 썸네일 업데이트
  if (typeof updateReserveImagesThumbnails === 'function') {
    updateReserveImagesThumbnails();
  }

  // ✅ [2026-02-24 FIX] generate-images-btn 동적 생성 — 클릭 핸들러(L30796)가 이 ID를 참조하므로 반드시 DOM에 존재해야 함
  if (!document.getElementById('generate-images-btn')) {
    const generateBtnContainer = document.createElement('div');
    generateBtnContainer.style.cssText = 'display: flex; justify-content: center; margin-top: 1.5rem; margin-bottom: 1rem;';
    const generateBtn = document.createElement('button');
    generateBtn.type = 'button';
    generateBtn.id = 'generate-images-btn';
    generateBtn.style.cssText = `
      padding: 1rem 2.5rem;
      background: linear-gradient(135deg, #6366f1, #4f46e5, #7c3aed);
      color: white;
      border: none;
      border-radius: 12px;
      font-size: 1.1rem;
      font-weight: 700;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 0.75rem;
      box-shadow: 0 4px 15px rgba(99, 102, 241, 0.4);
      transition: all 0.3s ease;
      min-width: 280px;
      justify-content: center;
    `;
    generateBtn.innerHTML = '<span style="font-size: 1.25rem;">🎨</span><span>프롬프트대로 이미지 생성하기</span>';
    generateBtn.onmouseenter = () => {
      generateBtn.style.transform = 'translateY(-2px)';
      generateBtn.style.boxShadow = '0 6px 20px rgba(99, 102, 241, 0.5)';
    };
    generateBtn.onmouseleave = () => {
      generateBtn.style.transform = 'translateY(0)';
      generateBtn.style.boxShadow = '0 4px 15px rgba(99, 102, 241, 0.4)';
    };
    generateBtnContainer.appendChild(generateBtn);
    promptsContainer.parentElement?.insertBefore(generateBtnContainer, promptsContainer.nextSibling);
    console.log('[ImageManagement] ✅ generate-images-btn 동적 생성 완료');
  }

  appendLog(`✅ ${displayHeadings.length}개의 소제목 미리보기를 표시했습니다.`);
}

export function updateReserveImagesThumbnails(): void {
  document.querySelectorAll('.reserve-images-strip').forEach((strip) => {
    (strip as HTMLElement).style.display = 'none';
  });
}

export function getHeadingSelectedImageKeyStore(): Record<string, string> {
  const w = window as any;
  if (!w.__headingSelectedImageKeys) w.__headingSelectedImageKeys = {};
  return w.__headingSelectedImageKeys;
}

export function getHeadingSelectedImageKey(headingKey: string): string {
  const store = getHeadingSelectedImageKeyStore();
  return String(store[String(headingKey || '').trim()] || '').trim();
}

export function setHeadingSelectedImageKey(headingKey: string, imageKey: string): void {
  const store = getHeadingSelectedImageKeyStore();
  const hk = String(headingKey || '').trim();
  if (!hk) return;
  store[hk] = String(imageKey || '').trim();
}

// ============================================
// 🎯 통합 이미지 이벤트 핸들러 (전역 이벤트 위임)
// ============================================
export function initUnifiedImageEventHandlers(): void {
  // 이미 초기화되었으면 중복 방지
  if ((document.body as any).__unifiedImageHandlersInitialized) return;
  (document.body as any).__unifiedImageHandlersInitialized = true;

  console.log('[ImageManager] 통합 이미지 이벤트 핸들러 초기화');

  // ✅ 헬퍼 함수: headingIndex로 headingTitle 찾기
  const getHeadingTitleByIndex = (index: number): string => {
    const headings = ImageManager.headings;
    if (headings && headings[index]) {
      return typeof headings[index] === 'string' ? headings[index] : (headings[index].title || '');
    }
    return (window as any)._headingTitles?.[index] || `소제목 ${index + 1}`;
  };

  // ✅ 예비 이미지 우클릭 → 크게 보기
  document.body.addEventListener('contextmenu', (e) => {
    const target = e.target as HTMLElement;
    if (target.classList.contains('quick-replace-thumb')) {
      e.preventDefault();
      const imgSrc = (target as HTMLImageElement).src;
      if (imgSrc) {
        showImageModal(imgSrc);
      }
    }
  });

  // 전역 클릭 이벤트 위임
  document.body.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;

    const setPrimaryBtn = (target.classList.contains('set-primary-image-btn') ? target : target.closest('.set-primary-image-btn')) as HTMLElement | null;
    if (setPrimaryBtn) {
      e.preventDefault();
      e.stopPropagation();
      const headingIndex = parseInt(String(setPrimaryBtn.dataset.headingIndex || '0'), 10);
      const headingTitle = String((window as any)._headingTitles?.[headingIndex] || '').trim() || getHeadingTitleByIndex(headingIndex);
      if (!headingTitle) return;
      const resolved = (() => {
        try {
          return ImageManager.resolveHeadingKey(headingTitle);
        } catch {
          return headingTitle;
        }
      })();
      const selectedKey = getHeadingSelectedImageKey(resolved);
      if (!selectedKey) {
        toastManager.warning('대표로 지정할 이미지가 선택되지 않았습니다. 먼저 썸네일을 선택하세요.');
        return;
      }
      try {
        ImageManager.setPrimaryImageByKey(headingTitle, selectedKey);
      } catch (err) {
        console.error('[ImageManager] setPrimaryImageByKey failed:', err);
      }
      return;
    }

    const bigPrevBtn = (target.classList.contains('big-preview-prev-btn') ? target : target.closest('.big-preview-prev-btn')) as HTMLElement | null;
    const bigNextBtn = (target.classList.contains('big-preview-next-btn') ? target : target.closest('.big-preview-next-btn')) as HTMLElement | null;
    const bigNavBtn = bigPrevBtn || bigNextBtn;
    if (bigNavBtn) {
      e.preventDefault();
      e.stopPropagation();
      const dir = bigPrevBtn ? -1 : 1;
      const headingIndex = parseInt(String(bigNavBtn.dataset.headingIndex || '0'), 10);
      const headingTitle = String(bigNavBtn.dataset.headingTitle || '').trim() || String((window as any)._headingTitles?.[headingIndex] || '').trim() || getHeadingTitleByIndex(headingIndex);
      if (!headingTitle) return;
      const resolved = (() => {
        try {
          return ImageManager.resolveHeadingKey(headingTitle);
        } catch {
          return headingTitle;
        }
      })();
      let list: any[] = [];
      try {
        list = ImageManager.getImages(resolved) || [];
      } catch {
        list = [];
      }
      if (!Array.isArray(list) || list.length === 0) return;
      const primaryKey = (() => {
        try {
          return getStableImageKey(ImageManager.getImage(resolved));
        } catch {
          return '';
        }
      })();
      const currentKey = getHeadingSelectedImageKey(resolved) || primaryKey || getStableImageKey(list[0]);
      let idx = list.findIndex((img: any) => getStableImageKey(img) === currentKey);
      if (idx < 0) idx = 0;
      const nextIdx = (idx + dir + list.length) % list.length;
      const nextKey = getStableImageKey(list[nextIdx]);
      if (nextKey) setHeadingSelectedImageKey(resolved, nextKey);
      try {
        updatePromptItemsWithImages(ImageManager.getAllImages());
      } catch {
      }
      return;
    }

    // ✅ 작은 그리드 썸네일 클릭 → 대표 이미지로 승격 + 큰 미리보기 동기화
    const gridItem = (target.classList.contains('grid-image-item') ? target : target.closest('.grid-image-item')) as HTMLElement | null;
    if (gridItem) {
      const isDelete = !!(target.classList.contains('remove-single-grid-image-btn') || target.closest('.remove-single-grid-image-btn'));
      if (!isDelete) {
        e.preventDefault();
        e.stopPropagation();
        const headingIndex = parseInt(String(gridItem.dataset.headingIndex || '0'), 10);
        const headingTitle = String(gridItem.dataset.headingTitle || '').trim() || getHeadingTitleByIndex(headingIndex);
        const key = String(gridItem.dataset.imageKey || '').trim() || getStableImageKey({ url: (gridItem.querySelector('img') as HTMLImageElement | null)?.src });
        if (headingTitle && key) {
          try {
            const resolved = (() => {
              try {
                return ImageManager.resolveHeadingKey(headingTitle);
              } catch {
                return headingTitle;
              }
            })();
            setHeadingSelectedImageKey(resolved, key);
            updatePromptItemsWithImages(ImageManager.getAllImages());
          } catch (err) {
            console.error('[ImageManager] thumbnail select failed:', err);
          }
        }
        return;
      }
    }

    // ✅ 0-1. 예비 이미지 빠른 교체 (썸네일 클릭) - 우클릭: 크게보기, 좌클릭: 교체
    if (target.classList.contains('quick-replace-thumb')) {
      e.preventDefault();
      e.stopPropagation();

      const headingIndex = parseInt(target.dataset.headingIndex || '0');
      const reserveIndex = parseInt(target.dataset.reserveIndex || '0');
      const headingTitle = target.dataset.headingTitle || getHeadingTitleByIndex(headingIndex);
      const imgSrc = (target as HTMLImageElement).src;

      console.log(`[QuickReplace] 클릭됨 - headingIndex: ${headingIndex}, reserveIndex: ${reserveIndex}, headingTitle: ${headingTitle}`);

      // 예비 이미지 가져오기
      const allImages = (window as any).imageManagementGeneratedImages || generatedImages || [];
      const headingsCount = ImageManager.headings?.length || 0;
      const reserveImages = allImages.slice(headingsCount);

      console.log(`[QuickReplace] 전체 이미지: ${allImages.length}, 소제목 수: ${headingsCount}, 예비 이미지: ${reserveImages.length}`);

      if (reserveImages[reserveIndex] && headingTitle) {
        const reserveImage = reserveImages[reserveIndex];

        // 현재 이미지와 예비 이미지 교체
        const currentImage = ImageManager.getImage(headingTitle);

        console.log(`[QuickReplace] 교체 시작 - 예비[${reserveIndex}] → "${headingTitle}"`);

        // 예비 이미지를 소제목에 배치
        ImageManager.setImage(headingTitle, {
          ...reserveImage,
          heading: headingTitle,
          headingIndex: headingIndex
        });

        // 현재 이미지를 예비로 이동 (교체된 위치에)
        if (currentImage) {
          const actualReserveIdx = headingsCount + reserveIndex;
          allImages[actualReserveIdx] = { ...currentImage, heading: `예비 이미지 ${reserveIndex + 1}`, headingIndex: -1 };
        }

        // 배치된 이미지 업데이트
        allImages[headingIndex] = { ...reserveImage, heading: headingTitle, headingIndex: headingIndex };

        (window as any).imageManagementGeneratedImages = allImages;
        syncGlobalImagesFromImageManager();
        updateReserveImagesThumbnails();

        toastManager.success(`⚡ ${headingIndex + 1}번 소제목 이미지 빠른 교체!`);
        appendLog(`⚡ [빠른 교체] ${headingIndex + 1}번 소제목 이미지 변경 완료`);
      } else {
        console.warn(`[QuickReplace] 교체 실패 - reserveImages[${reserveIndex}]: ${!!reserveImages[reserveIndex]}, headingTitle: ${headingTitle}`);
        // 예비 이미지가 없거나 headingTitle이 없으면 크게 보기
        if (imgSrc) {
          showImageModal(imgSrc);
        }
      }
      return;
    }

    // ✅ 0-2. 예비 이미지 바로 배치 버튼
    if (target.classList.contains('quick-assign-reserve-btn')) {
      e.preventDefault();
      e.stopPropagation();

      const headingIndex = parseInt(target.dataset.headingIndex || '0');
      const headingTitle = target.dataset.headingTitle || getHeadingTitleByIndex(headingIndex);

      // 예비 이미지 가져오기
      const allImages = (window as any).imageManagementGeneratedImages || generatedImages || [];
      const headingsCount = ImageManager.headings?.length || 0;
      const reserveImages = allImages.slice(headingsCount);

      if (reserveImages.length > 0 && headingTitle) {
        const reserveImage = reserveImages[0]; // 첫 번째 예비 이미지

        // 예비 이미지를 소제목에 배치
        ImageManager.setImage(headingTitle, reserveImage);

        // UI 동기화
        ImageManager.syncAllPreviews();
        displayGeneratedImages(allImages);

        toastManager.success(`⚡ ${headingIndex + 1}번 소제목에 예비 이미지 배치!`);
        appendLog(`⚡ [빠른 배치] ${headingIndex + 1}번 소제목에 예비 이미지 배치 완료`);
      }
      return;
    }

    // 1. 소제목 분석 미리보기 - 이미지 제거 버튼

    // 2. 소제목 분석 미리보기 - 이미지 재생성 버튼
    if (target.classList.contains('regenerate-image-btn')) {
      e.preventDefault();
      e.stopPropagation();

      // ✅ headingTitle 또는 headingIndex로 제목 찾기
      const headingIndex = parseInt(target.dataset.headingIndex || target.dataset.imageIndex || '0');
      const headingTitle = target.dataset.headingTitle || getHeadingTitleByIndex(headingIndex);
      const prompt = target.dataset.prompt || headingTitle;

      if (headingTitle) {
        appendLog(`🔄 "${headingTitle}" 이미지 재생성 시작...`);
        regenerateSingleImage(headingTitle, prompt);
      }
      return;
    }

    if (target.classList.contains('remove-heading-video-btn') || target.closest('.remove-heading-video-btn')) {
      e.preventDefault();
      e.stopPropagation();

      const btn = target.classList.contains('remove-heading-video-btn') ? target : (target.closest('.remove-heading-video-btn') as HTMLElement);
      const headingIndex = parseInt(btn?.dataset.headingIndex || '0');
      const headingTitle = btn?.dataset.headingTitle || getHeadingTitleByIndex(headingIndex);

      if (headingTitle && confirm(`"${headingTitle}" 소제목의 영상을 제거하시겠습니까?`)) {
        (async () => {
          try {
            await removeHeadingVideoByTitle(headingTitle);
          } catch (err) {
            toastManager.error(`소제목 영상 제거 오류: ${(err as Error).message}`);
          }
        })();
      }
      return;
    }

    if (target.classList.contains('regenerate-heading-video-btn') || target.closest('.regenerate-heading-video-btn')) {
      e.preventDefault();
      e.stopPropagation();

      const btn = target.classList.contains('regenerate-heading-video-btn') ? target : (target.closest('.regenerate-heading-video-btn') as HTMLElement);
      const headingIndex = parseInt(btn?.dataset.headingIndex || '0');
      const headingTitle = btn?.dataset.headingTitle || getHeadingTitleByIndex(headingIndex);

      if (headingTitle) {
        (async () => {
          try {
            await regenerateHeadingVideoByTitle(headingTitle);
          } catch (err) {
            toastManager.error(`소제목 영상 재생성 오류: ${(err as Error).message}`);
          }
        })();
      }
      return;
    }

    if (target.classList.contains('edit-heading-prompt-btn') || target.closest('.edit-heading-prompt-btn')) {
      e.preventDefault();
      e.stopPropagation();

      const btn = target.classList.contains('edit-heading-prompt-btn')
        ? target
        : (target.closest('.edit-heading-prompt-btn') as HTMLElement);
      const headingIndex = parseInt(btn?.dataset.headingIndex || '0');
      (window as any).showHeadingPromptEditModal(headingIndex);
      return;
    }

    if (target.classList.contains('reset-heading-prompt-btn') || target.closest('.reset-heading-prompt-btn')) {
      e.preventDefault();
      e.stopPropagation();

      const btn = target.classList.contains('reset-heading-prompt-btn')
        ? target
        : (target.closest('.reset-heading-prompt-btn') as HTMLElement);
      const headingIndex = parseInt(btn?.dataset.headingIndex || '0');
      const headingTitle =
        (window as any)._headingTitles?.[headingIndex] ||
        // ✅ [2026-03-16 FIX] data-heading-title 우선 사용 (배지 오염 방지)
        (document.querySelector(`.prompt-item[data-index="${headingIndex + 1}"]`) as HTMLElement | null)?.getAttribute('data-heading-title')?.trim() ||
        (document.querySelector(`.prompt-item[data-index="${headingIndex + 1}"] .heading-title-pure`) as HTMLElement | null)?.textContent?.trim() ||
        `소제목 ${headingIndex + 1}`;

      clearManualEnglishPromptOverrideForHeading(String(headingTitle || '').trim());
      // ✅ [2026-02-27 FIX] AI 기반 프롬프트 초기화 (Gemini→OpenAI→Claude→Perplexity 폴백 체인)
      const promptEl = document.querySelector(`.prompt-item[data-index="${headingIndex + 1}"] .prompt-text`) as HTMLElement | null;
      if (promptEl) {
        promptEl.textContent = '🔄 AI 프롬프트 생성 중...';
      }
      generateEnglishPromptForHeading(String(headingTitle || '').trim()).then((autoPrompt: string) => {
        try {
          const hp = (window as any)._headingPrompts || [];
          hp[headingIndex] = autoPrompt;
          (window as any)._headingPrompts = hp;
        } catch (e) {
          console.warn('[headingImageGen] catch ignored:', e);
        }
        if (promptEl) {
          promptEl.textContent = autoPrompt;
        }
        console.log(`[HeadingImageGen] ✅ AI 프롬프트 초기화 완료: "${headingTitle}" → "${autoPrompt.substring(0, 50)}..."`);
      }).catch((e) => {
        console.warn('[HeadingImageGen] AI 프롬프트 생성 실패:', e);
        if (promptEl) {
          promptEl.textContent = '⚠️ 프롬프트 생성 실패 — 다시 시도해주세요';
        }
      });
      toastManager.success('영어 프롬프트를 자동 생성값으로 초기화했습니다.');
      return;
    }

    // ✅ 2-0. 이미지가 있는 소제목 - 폴더에서 이미지 선택 버튼
    if (target.classList.contains('select-folder-image-btn') || target.closest('.select-folder-image-btn')) {
      e.preventDefault();
      e.stopPropagation();

      const btn = target.classList.contains('select-folder-image-btn') ? target : target.closest('.select-folder-image-btn') as HTMLElement;
      const headingIndex = parseInt(btn?.dataset.headingIndex || btn?.dataset.imageIndex || '0');
      const headingTitle = btn?.dataset.headingTitle || btn?.dataset.heading || getHeadingTitleByIndex(headingIndex);

      // ✅ 저장된 이미지에서 선택하는 모달 표시
      if (headingTitle) {
        selectLocalImageForHeading(headingIndex, headingTitle);
      } else {
        showSavedImagesForReplace(headingIndex);
      }
      return;
    }

    // ✅ 2-1. 빈 소제목 - 저장된 이미지에서 선택 버튼 (📁 폴더 / 🔄 변경)
    if (target.classList.contains('select-local-image-btn') || target.closest('.select-local-image-btn')) {
      e.preventDefault();
      e.stopPropagation();

      const btn = target.classList.contains('select-local-image-btn') ? target : target.closest('.select-local-image-btn') as HTMLElement;
      const headingIndex = parseInt(btn?.dataset.headingIndex || '0');

      // ✅ [2026-08-23] 교체 대상은 자기 카드의 제목으로 확정한다.
      //   기존엔 카드 슬롯 인덱스를 그대로 넘겼는데, ImageManager.headings가 글 불러오기
      //   경로에서는 썸네일을 미포함하는 본문 목록이라 한 칸씩 밀렸다.
      //   카드엔 data-heading-title이 항상 붙어 있으므로 인덱스를 다시 풀 이유가 없다.
      const replaceCardTitle = String(
        btn?.dataset.headingTitle
        || (btn?.closest('.prompt-item') as HTMLElement | null)?.getAttribute('data-heading-title')
        || '',
      ).trim();
      const replaceTarget: number | { title: string } = replaceCardTitle ? { title: replaceCardTitle } : headingIndex;

      // ✅ [v2.10.49] 사용자 보고 '변경 버튼 누르면 폴더 모달이 안 뜬다' — 진단 + 견고성 강화
      console.warn('[변경 버튼] 클릭 — 대상:', replaceCardTitle || `#${headingIndex}`);
      try {
        // window 폴백 우선 (showSavedImagesForReplace가 module 스코프 미해석 시 대비)
        const fn = (window as any).showSavedImagesForReplace || showSavedImagesForReplace;
        if (typeof fn !== 'function') {
          alert('⚠️ 폴더 선택 모달 함수가 로드되지 않았습니다.\n앱을 재시작해주세요.');
          return;
        }
        const result = fn(replaceTarget);
        if (result && typeof result.catch === 'function') {
          result.catch((err: any) => {
            console.warn('[변경 버튼] showSavedImagesForReplace 실패:', err);
            alert(`⚠️ 폴더 모달 표시 실패: ${err?.message || err}\n환경설정 → 이미지 저장 경로를 먼저 지정해주세요.`);
          });
        }
      } catch (err: any) {
        console.warn('[변경 버튼] 동기 예외:', err);
        alert(`⚠️ 폴더 모달 표시 중 오류: ${err?.message || err}`);
      }
      return;
    }

    // ✅ 2-2. 빈 소제목 - 단일 이미지 생성 버튼
    if (target.classList.contains('regenerate-single-image-btn') || target.closest('.regenerate-single-image-btn')) {
      e.preventDefault();
      e.stopPropagation();

      const btn = target.classList.contains('regenerate-single-image-btn') ? target : target.closest('.regenerate-single-image-btn') as HTMLElement;
      const headingIndex = parseInt(btn?.dataset.headingIndex || '0');
      // ✅ 글로벌 배열에서 제목과 프롬프트 가져오기
      const headingTitle = String(
        (window as any)._headingTitles?.[headingIndex] ||
        // ✅ [2026-03-16 FIX] data-heading-title 우선 사용 (배지 오염 방지)
        (document.querySelector(`.prompt-item[data-index="${headingIndex + 1}"]`) as HTMLElement | null)?.getAttribute('data-heading-title')?.trim() ||
        (document.querySelector(`.prompt-item[data-index="${headingIndex + 1}"] .heading-title-pure`) as HTMLElement | null)?.textContent?.trim() ||
        getHeadingTitleByIndex(headingIndex) ||
        ''
      ).trim();
      const headingPrompts = (window as any)._headingPrompts || [];
      let prompt = String(headingPrompts[headingIndex] || '').trim();
      if (!prompt) {
        prompt = String(
          (document.querySelector(`.prompt-item[data-index="${headingIndex + 1}"] .prompt-text`) as HTMLElement | null)?.textContent || ''
        ).trim();
      }

      if (!prompt) {
        toastManager.warning('해당 소제목의 영어 프롬프트가 없습니다. 먼저 프롬프트를 생성해주세요.');
        return;
      }

      if (!headingTitle) {
        toastManager.warning('소제목 제목을 찾을 수 없습니다. 먼저 소제목 분석/생성을 다시 실행해주세요.');
        return;
      }

      regenerateSingleImage(headingTitle, prompt);
      return;
    }

    if (target.classList.contains('undo-skip-btn') || target.closest('.undo-skip-btn')) {
      e.preventDefault();
      e.stopPropagation();

      const btn = target.classList.contains('undo-skip-btn') ? target : (target.closest('.undo-skip-btn') as HTMLElement);
      const headingIndex = parseInt(btn?.dataset.headingIndex || '0');
      const headingTitle = (window as any)._headingTitles?.[headingIndex] || getHeadingTitleByIndex(headingIndex);
      undoSkipHeadingImage(headingIndex, String(headingTitle || '').trim());
      return;
    }

    // ✅ 2-3. 빈 소제목 - 이미지 건너뛰기 버튼
    if (target.classList.contains('skip-heading-image-btn') || target.closest('.skip-heading-image-btn')) {
      e.preventDefault();
      e.stopPropagation();

      const btn = target.classList.contains('skip-heading-image-btn') ? target : target.closest('.skip-heading-image-btn') as HTMLElement;
      const headingIndex = parseInt(btn?.dataset.headingIndex || '0');
      // ✅ 글로벌 배열에서 제목 가져오기
      const headingTitle = (window as any)._headingTitles?.[headingIndex] || '';

      skipHeadingImage(headingIndex, headingTitle);
      return;
    }

    // ✅ 2-4. 여러 이미지 추가 버튼
    if (target.classList.contains('add-multiple-images-btn') || target.closest('.add-multiple-images-btn')) {
      e.preventDefault();
      e.stopPropagation();

      const btn = target.classList.contains('add-multiple-images-btn') ? target : target.closest('.add-multiple-images-btn') as HTMLElement;
      const headingIndex = parseInt(btn?.dataset.headingIndex || '0');
      // ✅ 글로벌 배열에서 제목 가져오기
      const headingTitle = String(
        (window as any)._headingTitles?.[headingIndex] ||
        // ✅ [2026-03-16 FIX] data-heading-title 우선 사용 (배지 오염 방지)
        (document.querySelector(`.prompt-item[data-index="${headingIndex + 1}"]`) as HTMLElement | null)?.getAttribute('data-heading-title')?.trim() ||
        (document.querySelector(`.prompt-item[data-index="${headingIndex + 1}"] .heading-title-pure`) as HTMLElement | null)?.textContent?.trim() ||
        getHeadingTitleByIndex(headingIndex) ||
        ''
      ).trim();

      if (!headingTitle) {
        toastManager.warning('소제목 제목을 찾을 수 없습니다. 먼저 소제목 분석/생성을 다시 실행해주세요.');
        alert('⚠️ 소제목 제목을 찾을 수 없습니다.\n먼저 소제목 분석/생성을 다시 실행해주세요.');
        return;
      }

      // ✅ [v2.10.49] 사용자 보고 '추가 버튼 누르면 폴더 모달이 안 뜬다' — 진단 + 견고성
      console.warn('[추가 버튼] 클릭 — headingIndex:', headingIndex, 'headingTitle:', headingTitle);
      try {
        const fn = (window as any).addMultipleImagesToHeading || addMultipleImagesToHeading;
        if (typeof fn !== 'function') {
          alert('⚠️ 이미지 추가 함수가 로드되지 않았습니다.\n앱을 재시작해주세요.');
          return;
        }
        const result = fn(headingIndex, headingTitle);
        if (result && typeof result.catch === 'function') {
          result.catch((err: any) => {
            console.warn('[추가 버튼] addMultipleImagesToHeading 실패:', err);
            alert(`⚠️ 이미지 추가 모달 표시 실패: ${err?.message || err}\n환경설정 → 이미지 저장 경로를 먼저 지정해주세요.`);
          });
        }
      } catch (err: any) {
        console.warn('[추가 버튼] 동기 예외:', err);
        alert(`⚠️ 이미지 추가 모달 표시 중 오류: ${err?.message || err}`);
      }
      return;
    }

    // ✅ 2-5. 전체 이미지 삭제 버튼
    if (target.classList.contains('clear-heading-images-btn') || target.closest('.clear-heading-images-btn')) {
      e.preventDefault();
      e.stopPropagation();

      const btn = target.classList.contains('clear-heading-images-btn') ? target : target.closest('.clear-heading-images-btn') as HTMLElement;
      const headingIndex = parseInt(btn?.dataset.headingIndex || '0');
      // ✅ 글로벌 배열에서 제목 가져오기
      const headingTitle = (window as any)._headingTitles?.[headingIndex] || '';

      if (confirm(`"${headingTitle}" 소제목의 모든 이미지를 삭제하시겠습니까?`)) {
        clearHeadingImages(headingIndex, headingTitle);
      }
      return;
    }

    // [2026-09-29] 2-5b. AI 활용 카드 토글 (자동 → 켬 → 끔 → 자동)
    if (target.classList.contains('ai-mark-toggle-btn') || target.closest('.ai-mark-toggle-btn')) {
      e.preventDefault();
      e.stopPropagation();

      const btn = (target.classList.contains('ai-mark-toggle-btn') ? target : target.closest('.ai-mark-toggle-btn')) as HTMLElement;
      const headingIndex = parseInt(btn?.dataset.headingIndex || '0');
      const headingTitle = String((window as any)._headingTitles?.[headingIndex] || '').trim() || getHeadingTitleByIndex(headingIndex);
      const next = nextAiMarkOverride(currentAiMarkOverride(headingTitle));
      ImageManager.setAiMarkOverride(headingTitle, next);
      btn.textContent = aiMarkOverrideLabel(next);
      appendLog(`🤖 "${headingTitle}" AI 활용 마크: ${AI_MARK_OVERRIDE_LABELS[next]}${next === '' ? ' (전역 설정·이미지 출처 따름)' : ''}`);
      return;
    }

    // ✅ 2-6. 개별 이미지 제거 버튼 (이미지 그리드 내)
    if (target.classList.contains('remove-single-grid-image-btn') || target.closest('.remove-single-grid-image-btn')) {
      e.preventDefault();
      e.stopPropagation();

      const btn = target.classList.contains('remove-single-grid-image-btn') ? target : target.closest('.remove-single-grid-image-btn') as HTMLElement;
      const headingIndex = parseInt(btn?.dataset.headingIndex || '0');
      const imageIndex = parseInt(btn?.dataset.imageIndex || '0');
      const gridItem = btn.closest('.grid-image-item') as HTMLElement | null;
      const headingTitle = String(gridItem?.dataset.headingTitle || btn?.dataset.headingTitle || '').trim();
      const imageKey = String(btn?.dataset.imageKey || gridItem?.dataset.imageKey || '').trim();

      removeSingleImageFromHeading(headingIndex, imageIndex, headingTitle, imageKey);
      return;
    }

    // 3. 생성된 이미지 미리보기 - 이미지 제거 버튼
    if (target.classList.contains('remove-generated-image-btn') || target.closest('.remove-generated-image-btn')) {
      e.preventDefault();
      e.stopPropagation();

      const btn = target.classList.contains('remove-generated-image-btn')
        ? target
        : (target.closest('.remove-generated-image-btn') as HTMLElement);
      const headingTitle = btn?.dataset.headingTitle;
      if (headingTitle) {
        if (confirm(`"${headingTitle}" 소제목의 이미지를 제거하시겠습니까?`)) {
          ImageManager.removeImage(headingTitle);
          try {
            (window as any).imageManagementGeneratedImages = ImageManager.getAllImages();
          } catch (e) {
            console.warn('[headingImageGen] catch ignored:', e);
          }
          try {
            syncGlobalImagesFromImageManager();
          } catch (e) {
            console.warn('[headingImageGen] catch ignored:', e);
          }
          toastManager.success(`✅ "${headingTitle}" 이미지 제거 완료!`);
        }
      }
      return;
    }

    // ✅ 2-7. 소제목별 AI 영상 생성 버튼
    if (target.classList.contains('generate-heading-video-btn') || target.closest('.generate-heading-video-btn')) {
      e.preventDefault();
      e.stopPropagation();

      const btn = target.classList.contains('generate-heading-video-btn') ? target : (target.closest('.generate-heading-video-btn') as HTMLElement);
      const headingIndex = parseInt(btn?.dataset.headingIndex || '0');
      const headingTitle = (window as any)._headingTitles?.[headingIndex] || getHeadingTitleByIndex(headingIndex);
      generateHeadingVideoForPrompt(headingIndex, headingTitle);
      return;
    }
  });
}

// 단일 이미지 재생성
async function regenerateSingleImage(headingTitle: string, prompt: string): Promise<void> {
  try {
    const resolvedHeadingTitle = String(headingTitle || '').trim();
    if (!resolvedHeadingTitle) {
      toastManager.warning('소제목 제목을 찾을 수 없습니다. 먼저 소제목 분석/생성을 다시 실행해주세요.');
      return;
    }

    const resolvedHeadingKey = (() => {
      try {
        return ImageManager.resolveHeadingKey(resolvedHeadingTitle);
      } catch {
        return resolvedHeadingTitle;
      }
    })();

    const selectedKey = (() => {
      try {
        return String(getHeadingSelectedImageKey(resolvedHeadingKey) || '').trim();
      } catch {
        return '';
      }
    })();

    const headingIndex = (() => {
      try {
        const hs = (ImageManager as any)?.headings;
        const list = Array.isArray(hs) ? hs : [];
        const idx = list.findIndex((h: any) => {
          const t = typeof h === 'string' ? String(h || '').trim() : String(h?.title || h || '').trim();
          return t === resolvedHeadingTitle;
        });
        if (idx >= 0) return idx;
      } catch (e) {
        console.warn('[headingImageGen] catch ignored:', e);
      }
      try {
        const titles = (window as any)._headingTitles;
        if (Array.isArray(titles)) {
          const idx = titles.findIndex((t: any) => String(t || '').trim() === resolvedHeadingTitle);
          if (idx >= 0) return idx;
        }
      } catch (e) {
        console.warn('[headingImageGen] catch ignored:', e);
      }
      return -1;
    })();

    toastManager.info(`🔄 "${resolvedHeadingTitle}" 이미지 재생성 중...`);

    // [SPEC-NAVER-IMAGE-2026 FINAL §2] The same routing rule as the grid buttons: the picked engine only.
    //   An empty choice used to fall back to 'nano-banana-pro' silently (a Gemini charge nobody chose).
    const selectedSource = readSelectedImageSource();
    const route = resolveImageRegenerateRoute(selectedSource);
    if (route.kind === 'blocked') {
      toastManager.warning(selectedSource === 'saved'
        ? '저장된 이미지는 생성할 수 없습니다. 다른 이미지 소스를 선택해주세요.'
        : route.message);
      return;
    }
    const provider = route.provider;

    const safePrompt = String(prompt || '').trim() || resolvedHeadingTitle;
    if (!safePrompt) {
      toastManager.warning('이미지 프롬프트가 비어있습니다. 먼저 프롬프트를 생성해주세요.');
      return;
    }

    // Route through the central choke point so the shopping-connect hard
    // rule (nano-banana-pro only) is enforced. Direct window.api.generateImages
    // calls bypass costAndAutoGen's isShoppingConnect auto-injection and let
    // ImageFX/DALL-E execute in shopping mode.
    // [2026-11-04] Same request as the first generation (English scene, no-text rule, reference, post title) — imageDisplayGrid.
    const storedImage = (() => { try { return ImageManager.getImage(resolvedHeadingKey); } catch { return undefined; } })();
    const { missingEnglishPrompt, ...regenerateRequest } = buildImageRegenerateRequest(resolvedHeadingTitle, safePrompt, storedImage);
    if (missingEnglishPrompt) appendLog(`⚠️ "${resolvedHeadingTitle}" 의 영어 장면 프롬프트가 없어 소제목으로 만듭니다 — 처음 생성과 그림이 달라질 수 있습니다.`, 'images-log-output');
    const result = await generateImagesWithCostSafety({
      provider,
      ...regenerateRequest,
      regenerate: true,
      postId: currentPostId || undefined,
    });

    if (result.success && result.images && result.images.length > 0) {
      const newImage = result.images[0];

      const newImageObj: any = {
        heading: resolvedHeadingTitle,
        filePath: newImage.filePath,
        previewDataUrl: newImage.previewDataUrl,
        provider: newImage.provider,
        url: newImage.url || newImage.filePath,
        prompt,
        ...(headingIndex >= 0 ? { headingIndex } : {}),
        // [SPEC-NAVER-IMAGE-2026 FINAL §3] this image's own text state, so publish draws the copy once.
        textRendered: newImage.textRendered === true,
        disableTextOverlay: newImage.disableTextOverlay === true,
        ...(newImage.isCollected === true ? { isCollected: true } : {}),
        timestamp: Date.now(),
      };

      // ✅ [2026-03-16 FIX] 재생성 시 해당 소제목의 기존 이미지를 모두 제거하고 새 이미지로 완전 교체
      // 이전: selectedKey/대표(0번)만 교체 → 나머지 예비/추가 이미지가 남아 공존하는 문제
      ImageManager.imageMap.set(resolvedHeadingKey, [{ ...newImageObj, heading: resolvedHeadingKey }]);
      ImageManager.unsetHeadings.delete(resolvedHeadingKey);
      try {
        ImageManager.syncGeneratedImagesArray();
      } catch (e) {
        console.warn('[headingImageGen] catch ignored:', e);
      }
      try {
        ImageManager.syncAllPreviews();
      } catch (e) {
        console.warn('[headingImageGen] catch ignored:', e);
      }
      const newKey = String(getStableImageKey(newImageObj) || '').trim();
      if (newKey) {
        try {
          setHeadingSelectedImageKey(resolvedHeadingKey, newKey);
        } catch (e) {
          console.warn('[headingImageGen] catch ignored:', e);
        }
      }

      // ✅ [2026-02-12 P3 FIX #15] 중복 할당 제거 — syncGlobal이 처리
      try {
        syncGlobalImagesFromImageManager();
      } catch (e) {
        console.warn('[headingImageGen] catch ignored:', e);
      }

      try {
        const allImagesAfter = ImageManager.getAllImages();
        displayGeneratedImages(allImagesAfter);
        updatePromptItemsWithImages(allImagesAfter);
      } catch (e) {
        console.warn('[headingImageGen] catch ignored:', e);
      }

      toastManager.success(`✅ "${resolvedHeadingTitle}" 이미지 재생성 완료!`);
    } else {
      throw new Error(result.message || '이미지 생성 실패');
    }
  } catch (error) {
    console.error('[ImageManager] 이미지 재생성 실패:', error);
    toastManager.error(`❌ 이미지 재생성 실패: ${(error as Error).message}`);
  }
}

// ✅ 빈 소제목에 로컬 이미지 선택 (폴더에서 불러오기 UI와 동일하게 변경)
async function selectLocalImageForHeading(headingIndex: number, headingTitle: string): Promise<void> {
  try {
    // ✅ 저장된 이미지 폴더 목록을 먼저 표시 (폴더에서 불러오기와 동일한 UI)
    let basePath = '';
    try {
      basePath = await getRequiredImageBasePath();
    } catch {
      basePath = '';
    }

    if (basePath) {
      const dirEntries = await window.api.readDirWithStats?.(basePath);
      const folders = dirEntries?.filter((entry: any) => entry.isDirectory) || [];

      if (folders.length > 0) {
        // 저장된 폴더가 있으면 폴더 선택 모달 표시
        showFolderSelectionForHeading(headingIndex, headingTitle, basePath, folders);
        return;
      }
    }

    // 저장된 폴더가 없으면 기존 파일 선택 다이얼로그 사용
    const result = await window.api.selectLocalImageFile();

    // ✅ 안전한 HTML 이스케이프
    const safeTitle = escapeHtml(headingTitle);

    if (result.success && result.filePath) {
      const imageUrl = result.previewDataUrl || result.filePath || '';
      // 이미지 미리보기 업데이트
      const promptItem = document.querySelector(`.prompt-item[data-index="${headingIndex + 1}"]`);
      if (promptItem) {
        const imageContainer = promptItem.querySelector('.generated-image');
        if (imageContainer) {
          imageContainer.innerHTML = `
            <img src="${imageUrl}" 
                 style="width: 100%; height: 100%; object-fit: cover; border-radius: 6px;"
                 onerror="this.src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22%3E%3Crect fill=%22%23ddd%22 width=%22100%22 height=%22100%22/%3E%3Ctext x=%2250%22 y=%2250%22 text-anchor=%22middle%22 fill=%22%23999%22%3E로드 실패%3C/text%3E%3C/svg%3E'">
            <div style="position: absolute; bottom: 0; left: 0; right: 0; padding: 0.5rem; background: linear-gradient(transparent, rgba(0,0,0,0.8)); display: flex; gap: 0.5rem; justify-content: center;">
              <button type="button" class="select-local-image-btn" data-heading-index="${headingIndex}" style="padding: 0.25rem 0.5rem; background: #8b5cf6; color: white; border: none; border-radius: 4px; font-size: 0.75rem; cursor: pointer;">📁</button>
              <button type="button" class="regenerate-single-image-btn" data-heading-index="${headingIndex}" style="padding: 0.25rem 0.5rem; background: #3b82f6; color: white; border: none; border-radius: 4px; font-size: 0.75rem; cursor: pointer;">🔄</button>
              <button type="button" class="remove-heading-image-btn" data-heading-index="${headingIndex}" style="padding: 0.25rem 0.5rem; background: #ef4444; color: white; border: none; border-radius: 4px; font-size: 0.75rem; cursor: pointer;">🗑️</button>
            </div>
          `;
          (imageContainer as HTMLElement).style.position = 'relative';

          ensurePromptCardRemoveButtons();
          ensurePromptCardRemoveHandler();
        }
      }

      // ImageManager에 등록
      ImageManager.setImage(headingTitle, {
        heading: headingTitle,
        filePath: result.filePath,
        previewDataUrl: result.previewDataUrl || result.filePath,
        provider: 'local',
        url: result.filePath
      });

      try {
        (window as any).imageManagementGeneratedImages = ImageManager.getAllImages();
      } catch (e) {
        console.warn('[headingImageGen] catch ignored:', e);
      }
      syncGlobalImagesFromImageManager();
      try {
        updatePromptItemsWithImages((window as any).imageManagementGeneratedImages || []);
      } catch (e) {
        console.warn('[headingImageGen] catch ignored:', e);
      }

      appendLog(`✅ "${headingTitle}" 소제목에 로컬 이미지 배치 완료`, 'images-log-output');
      toastManager.success(`✅ 로컬 이미지 배치 완료!`);
    }
  } catch (error) {
    console.error('[Image] 로컬 이미지 선택 실패:', error);
    toastManager.error(`❌ 이미지 선택 실패: ${(error as Error).message}`);
  }
}

// ✅ 소제목용 폴더 선택 모달 (메인 폴더 선택과 동일한 리스트형 UI)
async function showFolderSelectionForHeading(
  headingIndex: number,
  headingTitle: string,
  basePath: string,
  folders: any[],
  mode: 'single' | 'multi' = 'single',
): Promise<void> {
  // 기존 모달 제거
  const existingModal = document.getElementById('folder-selection-modal');
  if (existingModal) existingModal.remove();

  const modal = document.createElement('div');
  modal.id = 'folder-selection-modal';
  modal.style.cssText = `
    position: fixed; top: 0; left: 0; width: 100%; height: 100%;
    background: var(--nv-scrim); z-index: 10001;
    display: flex; align-items: center; justify-content: center;
  `;

  const safeHeadingTitle = escapeHtml(headingTitle);

  const sortedFolders = [...folders].sort((a: any, b: any) => {
    const at = Number(a?.mtime || 0);
    const bt = Number(b?.mtime || 0);
    return bt - at;
  });

  const renderFolderItem = (folder: any) => {
    const name = String(folder?.name || '').trim();
    const date = folder?.mtime ? new Date(folder.mtime) : null;
    const dateLabel = date ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` : '';
    const titleLabel = name.replace(/^\d{4}-\d{2}-\d{2}_?/, '').trim() || name;
    return `
      <button type="button" class="folder-item" data-folder-name="${escapeHtml(name)}" style="width: 100%; padding: 0.9rem 1rem; background: linear-gradient(135deg, var(--bg-secondary), var(--bg-tertiary)); border: 2px solid var(--border-light); border-radius: 12px; cursor: pointer; transition: all 0.2s; text-align: left; display: flex; align-items: center; gap: 0.75rem;">
        <span style="font-size: 1.5rem; line-height: 1;">📂</span>
        <div style="min-width:0; flex: 1;">
          <div style="display:flex; align-items:center; gap: 0.5rem;">
            ${dateLabel ? `<span style="background: var(--nv-select-bg); color: var(--primary); padding: 2px 6px; border-radius: 6px; font-size: 0.75rem; font-weight: 700; white-space: nowrap;">${dateLabel}</span>` : ''}
            <span style="color: var(--text-strong); font-weight: 800; font-size: 0.95rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(titleLabel)}</span>
          </div>
          <div style="margin-top: 0.25rem; color: var(--text-muted); font-size: 0.78rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(name)}</div>
        </div>
        <span style="color: var(--text-muted); font-weight: 900;">→</span>
      </button>
    `;
  };

  modal.innerHTML = `
    <div style="background: var(--bg-primary); border-radius: 16px; padding: 2rem; max-width: 900px; width: 90%; max-height: 85vh; overflow: hidden; box-shadow: var(--shadow-xl); position: relative; display: flex; flex-direction: column;">
      <button id="close-folder-modal" style="position: absolute; top: 1rem; right: 1rem; background: var(--nv-red); color: var(--text-white); border: none; border-radius: 50%; width: 36px; height: 36px; cursor: pointer; font-size: 1.5rem; display: flex; align-items: center; justify-content: center; font-weight: bold; box-shadow: var(--shadow-md); transition: all 0.2s; z-index: 1;" onmouseover="this.style.background='rgba(220, 38, 38, 1)'; this.style.transform='scale(1.1)';" onmouseout="this.style.background='rgba(239, 68, 68, 0.9)'; this.style.transform='scale(1)';">✕</button>
      <h2 style="margin: 0 0 1rem 0; color: var(--text-gold); font-size: 1.5rem; display: flex; align-items: center; gap: 0.5rem;">
        <span style="font-size: 1.75rem;">📁</span>
        <span>"${safeHeadingTitle}" 소제목에 배치할 이미지 폴더 선택</span>
        <span style="font-size: 0.85rem; color: var(--text-muted); font-weight: 400; margin-left: auto;">⬇️ 최신순</span>
      </h2>

      <div style="margin-bottom: 1rem; display: flex; gap: 0.5rem; align-items: center;">
        <div style="flex: 1; position: relative;">
          <input type="text" id="heading-folder-search-input" placeholder="폴더명 검색 (예: 바디프랜드, 2025-12-05)" style="width: 100%; padding: 0.6rem 0.75rem 0.6rem 2.25rem; background: var(--bg-tertiary); border: 2px solid var(--border-light); border-radius: 8px; color: var(--text-strong); font-size: 0.9rem;"/>
          <span style="position: absolute; left: 0.6rem; top: 50%; transform: translateY(-50%); font-size: 1rem;">🔍</span>
        </div>
        <button id="heading-folder-refresh-btn" type="button" title="방금 수집한 폴더가 안 보이면 새로고침" style="padding: 0.5rem 0.85rem; background: var(--nv-fill); color: var(--text-white); border: none; border-radius: 8px; cursor: pointer; font-size: 0.85rem; font-weight: 700; white-space: nowrap;">🔄 새로고침</button>
        <span id="heading-folder-count-label" style="color: var(--text-muted); font-size: 0.8rem; white-space: nowrap;">${sortedFolders.length}개</span>
      </div>

      <div id="heading-folder-list" style="flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 0.6rem; padding: 0.25rem;">
        ${sortedFolders.map((f: any) => renderFolderItem(f)).join('')}
      </div>

      <div style="margin-top: 1rem; padding-top: 1rem; border-top: 2px solid var(--border-light); display: flex; justify-content: space-between; align-items: center; gap: 1rem;">
        <button id="select-file-directly" style="padding: 0.6rem 1.25rem; background: var(--bg-tertiary); color: var(--text-strong); border: 1px solid var(--border-light); border-radius: 8px; cursor: pointer; font-weight: 600;">📄 파일에서 직접 선택</button>
        <button id="cancel-folder-modal" style="padding: 0.6rem 1.25rem; background: var(--bg-tertiary); color: var(--text-strong); border: 1px solid var(--border-light); border-radius: 8px; cursor: pointer; font-weight: 600;">닫기</button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  // 닫기 및 바깥 클릭
  modal.querySelector('#close-folder-modal')?.addEventListener('click', () => modal.remove());
  modal.querySelector('#cancel-folder-modal')?.addEventListener('click', () => modal.remove());
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

  // 검색
  const searchInput = modal.querySelector('#heading-folder-search-input') as HTMLInputElement | null;
  const listEl = modal.querySelector('#heading-folder-list') as HTMLDivElement | null;
  const countEl = modal.querySelector('#heading-folder-count-label') as HTMLSpanElement | null;

  const applySearch = () => {
    if (!searchInput || !listEl || !countEl) return;
    const q = searchInput.value.toLowerCase().trim();
    const filtered = q === ''
      ? sortedFolders
      : sortedFolders.filter((f: any) => String(f?.name || '').toLowerCase().includes(q));
    listEl.innerHTML = filtered.map((f: any) => renderFolderItem(f)).join('');
    countEl.textContent = `${filtered.length}개`;
    attachFolderClickEvents();
  };

  // ✅ [v2.10.18] 새로고침 버튼 — 방금 수집한 폴더가 모달 리스트에 안 뜰 때 즉시 갱신
  const refreshBtn = modal.querySelector('#heading-folder-refresh-btn') as HTMLButtonElement | null;
  const refreshFolders = async (silent: boolean = false): Promise<boolean> => {
    try {
      const fresh = await (window.api as any).readDirWithStats?.(basePath);
      const freshFolders = (fresh || []).filter((entry: any) => entry.isDirectory);
      const resorted = [...freshFolders].sort((a: any, b: any) => Number(b?.mtime || 0) - Number(a?.mtime || 0));
      // 변동 감지: 개수 또는 최상단 폴더 mtime 비교
      const countChanged = resorted.length !== sortedFolders.length;
      const topMtimeChanged = resorted[0]?.mtime !== sortedFolders[0]?.mtime;
      const changed = countChanged || topMtimeChanged;
      if (changed) {
        sortedFolders.length = 0;
        sortedFolders.push(...resorted);
        applySearch();
        if (!silent) console.log(`[FolderModal] 🔄 갱신: ${sortedFolders.length}개 폴더`);
        else console.log(`[FolderModal] 🔁 자동 감지 → ${sortedFolders.length}개로 갱신`);
      }
      return changed;
    } catch (e: any) {
      if (!silent) console.warn('[FolderModal] 새로고침 실패:', e?.message);
      return false;
    }
  };

  refreshBtn?.addEventListener('click', async () => {
    refreshBtn.disabled = true;
    refreshBtn.textContent = '⏳ 갱신 중...';
    await refreshFolders(false);
    refreshBtn.disabled = false;
    refreshBtn.textContent = '🔄 새로고침';
  });

  // ✅ [v2.10.45] 사용자 보고 '이미지 수집해도 폴더 모달에 안 뜬다' — 폴링 15s → 2s 즉시 단축
  //   v2.10.33 15s 변경이 사용자 시나리오 (이미지 수집 직후 폴더 선택)와 충돌
  //   조치: 2s 폴링 + 모달 열린 직후 추가 강제 갱신 (디스크 동기화 지연 방어)
  //   부하 비교: 2s × 282 stat ≈ 200ms 메인 스레드 점유 / 매 2초. SSD에선 50ms 미만
  let pollPaused = false;
  const onVisibilityChange = () => {
    pollPaused = document.hidden;
    if (!pollPaused && document.body.contains(modal)) {
      refreshFolders(true).catch(() => { /* skip */ });
    }
  };
  document.addEventListener('visibilitychange', onVisibilityChange);

  // ✅ [v2.10.45] 모달 열린 직후 강제 갱신 (디스크 동기화 지연 방어)
  //   1초/3초 후 자동 갱신 — 이미지 수집 직후 모달 열어도 새 폴더 즉시 보임
  setTimeout(() => { if (document.body.contains(modal)) refreshFolders(true).catch(() => { /* skip */ }); }, 1000);
  setTimeout(() => { if (document.body.contains(modal)) refreshFolders(true).catch(() => { /* skip */ }); }, 3000);

  // ✅ [v2.10.45] 이미지 수집 완료 이벤트 listen → 즉시 갱신
  //   semiAutoImageSearch에서 'image-collection-completed' dispatch 시 모달이 열려있으면 갱신
  const onImageCollected = () => {
    if (!document.body.contains(modal)) return;
    console.warn('[FolderModal] 🔔 이미지 수집 완료 이벤트 수신 → 즉시 갱신');
    // 디스크 동기화 약간 후 갱신
    setTimeout(() => refreshFolders(false).catch(() => { /* skip */ }), 300);
  };
  window.addEventListener('image-collection-completed', onImageCollected);

  const pollInterval = setInterval(() => {
    if (!document.body.contains(modal)) {
      clearInterval(pollInterval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('image-collection-completed', onImageCollected);
      return;
    }
    if (pollPaused) return; // 백그라운드 시 부하 0
    refreshFolders(true).catch(() => { /* skip */ });
  }, 2000);

  // 모달 닫힘 시 폴링 정리 (DOM 이벤트 + MutationObserver 둘 다)
  const stopPoll = () => {
    clearInterval(pollInterval);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('image-collection-completed', onImageCollected);
  };
  modal.querySelector('#close-folder-modal')?.addEventListener('click', stopPoll);
  modal.querySelector('#cancel-folder-modal')?.addEventListener('click', stopPoll);
  modal.addEventListener('click', (e) => { if (e.target === modal) stopPoll(); });

  const attachFolderClickEvents = () => {
    listEl?.querySelectorAll('.folder-item').forEach((item) => {
      item.addEventListener('click', async () => {
        const folderName = (item as HTMLElement).dataset.folderName || '';
        if (!folderName) return;
        modal.remove();
        const folderPath = `${basePath}/${folderName}`;
        const folderImages = await loadImagesFromFolderForHeading(folderPath);
        if (folderImages.length > 0) {
          if (mode === 'multi') {
            showMultipleImageSelectionModal(
              headingIndex,
              headingTitle,
              folderImages.map((img) => String(img.filePath || '')),
            );
          } else {
            showImageSelectionForHeading(headingIndex, headingTitle, folderImages, folderName);
          }
        } else {
          toastManager.error('이 폴더에서 이미지를 찾을 수 없습니다.');
        }
      });
    });
  };

  searchInput?.addEventListener('input', applySearch);
  attachFolderClickEvents();

  // 파일에서 직접 선택
  modal.querySelector('#select-file-directly')?.addEventListener('click', async () => {
    modal.remove();
    if (mode === 'multi' && typeof (window.api as any)?.showOpenDialog === 'function') {
      const pick = await (window.api as any).showOpenDialog({
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'jfif', 'jpe', 'png', 'gif', 'webp', 'bmp', 'avif'] }],
      });
      const paths = Array.isArray(pick?.filePaths) ? pick.filePaths : [];
      if (!pick?.canceled && paths.length > 0) {
        addImagesToHeadingGrid(headingIndex, headingTitle, paths);
        appendLog(`✅ "${headingTitle}" 소제목에 ${paths.length}개 이미지 추가됨`, 'images-log-output');
        toastManager.success(`✅ ${paths.length}개 이미지 추가 완료!`);
      }
      return;
    }

    const result = await window.api.selectLocalImageFile();
    if (result.success && result.filePath) {
      applyImageToHeadingFromFolder(headingIndex, headingTitle, result.filePath, result.previewDataUrl || result.filePath);
    }
  });

  // 기존 hover 효과는 CSS 대신 item 스타일 자체에 남긴 상태 (리스트형에서도 자연스럽게 보임)
}

// ✅ 소제목용 폴더 내 이미지 로드
async function loadImagesFromFolderForHeading(folderPath: string): Promise<any[]> {
  try {
    const files = await window.api.readDirWithStats?.(folderPath);
    if (!files) return [];

    // [2026-09-22] .jfif = JPEG 별칭 / [2026-10-01] .avif = 업로드 직전 JPG 변환
    const imageExtensions = ['.jpg', '.jpeg', '.jfif', '.jpe', '.png', '.gif', '.webp', '.bmp', '.avif'];
    const imageFiles = files.filter((file: any) =>
      !file.isDirectory &&
      imageExtensions.some(ext => file.name.toLowerCase().endsWith(ext))
    );

    return imageFiles.map((file: any) => ({
      filePath: `${folderPath}/${file.name}`,
      name: file.name,
      previewDataUrl: `file:///${folderPath.replace(/\\/g, '/')}/${file.name}`
    }));
  } catch (error) {
    console.error('폴더 이미지 로드 실패:', error);
    return [];
  }
}

// ✅ 소제목용 이미지 선택 모달 (폴더 내 이미지 표시)
function showImageSelectionForHeading(headingIndex: number, headingTitle: string, images: any[], folderName: string): void {
  const existingModal = document.getElementById('image-selection-modal');
  if (existingModal) existingModal.remove();

  const modal = document.createElement('div');
  modal.id = 'image-selection-modal';
  modal.style.cssText = `
    position: fixed; top: 0; left: 0; width: 100%; height: 100%;
    background: var(--nv-scrim); z-index: 10002;
    display: flex; align-items: center; justify-content: center;
  `;

  const safeHeadingTitle = escapeHtml(headingTitle);
  const safeFolderName = escapeHtml(folderName);

  const selectedImages: Set<string> = new Set();

  modal.innerHTML = `
    <div style="background: var(--bg-primary); border-radius: 16px; padding: 2rem; max-width: 900px; width: 90%; max-height: 85vh; overflow-y: auto; box-shadow: var(--shadow-xl);">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem;">
        <h2 style="margin: 0; color: var(--text-strong);">
          🖼️ "${safeHeadingTitle}" 소제목에 추가할 이미지 선택
        </h2>
        <button id="close-img-modal" style="background: none; border: none; font-size: 1.5rem; cursor: pointer; color: var(--text-muted);">&times;</button>
      </div>
      <p style="color: var(--text-muted); font-size:1rem; margin-bottom: 1rem;">📁 ${safeFolderName} (${images.length}개 이미지) · 이미지를 눌러 선택하세요. 크게 보기는 선택을 바꾸지 않습니다.</p>
      
      <div id="images-grid" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 0.75rem; margin-bottom: 1.5rem; max-height: 50vh; overflow-y: auto; padding: 0.5rem;">
        ${images.map((img, i) => `
          <div class="image-picker-tile" style="min-width:0;">
          <button type="button" class="img-item" aria-label="${i + 1}번 이미지 선택" aria-pressed="false" data-img-path="${escapeHtml(img.filePath)}" style="
            position: relative;
            width:100%; padding:0; display:block; background: var(--bg-tertiary);
            aspect-ratio: 1;
            border-radius: 8px;
            overflow: hidden;
            border: 3px solid transparent;
            cursor: pointer;
            transition: all 0.2s;
          ">
            <img src="${escapeHtml(img.previewDataUrl || toFileUrlMaybe(img.filePath))}" alt="${i + 1}번 이미지" style="width: 100%; height: 100%; object-fit: cover;"
                 onerror="this.src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22%3E%3Crect fill=%22%23333%22 width=%22100%22 height=%22100%22/%3E%3C/svg%3E'">
            <div class="check-overlay" style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; background: var(--nv-select-bg); display: none; align-items: center; justify-content: center;">
              <span style="font-size: 2rem;">✅</span>
            </div>
          </button>
          </div>
        `).join('')}
      </div>
      
      <div style="display: flex; justify-content: space-between; align-items: center;">
        <span id="selected-count" style="color: var(--text-muted);">0개 선택됨</span>
        <div style="display: flex; gap: 0.75rem;">
          <button id="cancel-img-modal" style="padding: 0.75rem 1.5rem; background: var(--bg-tertiary); color: var(--text-strong); border: 1px solid var(--border-light); border-radius: 8px; cursor: pointer;">취소</button>
          <button id="confirm-img-modal" style="padding: 0.75rem 1.5rem; background: var(--nv-fill); color: var(--text-white); border: none; border-radius: 8px; cursor: pointer; font-weight: 600;">선택 완료</button>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  // 이벤트 핸들러
  modal.querySelector('#close-img-modal')?.addEventListener('click', () => modal.remove());
  modal.querySelector('#cancel-img-modal')?.addEventListener('click', () => modal.remove());
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

  // 이미지 선택 토글
  modal.querySelectorAll('.img-item').forEach((item, imageIndex) => {
    attachImagePickerPreview(item.parentElement!, {
      src: item.querySelector('img')?.getAttribute('src') || '',
      title: `${headingTitle} · ${imageIndex + 1}번 이미지`,
      isSelected: () => selectedImages.has((item as HTMLElement).dataset.imgPath || ''),
      onSelect: () => {
        if (!selectedImages.has((item as HTMLElement).dataset.imgPath || '')) (item as HTMLButtonElement).click();
      },
    });
    item.addEventListener('click', () => {
      const imgPath = (item as HTMLElement).dataset.imgPath || '';
      const overlay = item.querySelector('.check-overlay') as HTMLElement;

      if (selectedImages.has(imgPath)) {
        selectedImages.delete(imgPath);
        (item as HTMLElement).style.borderColor = 'transparent';
        if (overlay) overlay.style.display = 'none';
      } else {
        selectedImages.add(imgPath);
        (item as HTMLElement).style.borderColor = '#3b82f6';
        if (overlay) overlay.style.display = 'flex';
      }

      const countEl = modal.querySelector('#selected-count');
      if (countEl) countEl.textContent = `${selectedImages.size}개 선택됨`;
      item.setAttribute('aria-pressed', String(selectedImages.has(imgPath)));
    });
  });

  // 확인 버튼
  modal.querySelector('#confirm-img-modal')?.addEventListener('click', () => {
    if (selectedImages.size === 0) {
      alert('이미지를 선택해주세요.');
      return;
    }

    const imagesArray = Array.from(selectedImages);
    modal.remove();

    // 선택된 이미지들을 소제목에 추가
    addImagesToHeadingGrid(headingIndex, headingTitle, imagesArray);

    appendLog(`✅ "${headingTitle}" 소제목에 ${imagesArray.length}개 이미지 추가됨`, 'images-log-output');
    toastManager.success(`✅ ${imagesArray.length}개 이미지 추가 완료!`);
  });
}

// ✅ 이미지를 소제목에 적용 (단일 이미지용 - 폴더 선택 모달용)
function applyImageToHeadingFromFolder(headingIndex: number, headingTitle: string, filePath: string, previewUrl: string): void {
  const safeTitle = escapeHtml(headingTitle);

  const promptItem = document.querySelector(`.prompt-item[data-index="${headingIndex + 1}"]`);
  if (promptItem) {
    const container = promptItem.querySelector('.generated-images-container');
    if (container) {
      let grid = container.querySelector('.images-grid') as HTMLElement;
      const placeholder = container.querySelector('.no-image-placeholder') as HTMLElement;
      const generatedImagePlaceholder = container.querySelector('.generated-image') as HTMLElement;

      if (!grid) {
        grid = document.createElement('div');
        grid.className = 'images-grid';
        grid.style.cssText = 'display: grid; grid-template-columns: repeat(auto-fill, minmax(100px, 1fr)); gap: 0.5rem; margin-bottom: 0.75rem;';
        container.insertBefore(grid, container.firstChild);
      }

      if (placeholder) placeholder.style.display = 'none';
      // ✅ [2026-03-10 FIX] .generated-image를 선택된 이미지의 큰 미리보기로 업데이트
      if (generatedImagePlaceholder) {
        const previewSrc = previewUrl || `file:///${filePath.replace(/\\/g, '/')}`;
        generatedImagePlaceholder.innerHTML = `
          <img src="${previewSrc}" 
               style="width: 100%; height: 100%; object-fit: cover; border-radius: 6px;"
               onerror="this.src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22%3E%3Crect fill=%22%23333%22 width=%22100%22 height=%22100%22/%3E%3Ctext x=%2250%22 y=%2250%22 text-anchor=%22middle%22 fill=%22%23999%22%3E로드 실패%3C/text%3E%3C/svg%3E'">
        `;
        generatedImagePlaceholder.style.position = 'relative';
      }

      const existingImages = grid.querySelectorAll('.grid-image-item')?.length || 0;
      const imageKey = toFileUrlMaybe(`file:///${String(filePath || '').replace(/\\/g, '/')}`);
      const imgItem = document.createElement('div');
      imgItem.className = 'grid-image-item';
      if (imageKey) imgItem.setAttribute('data-image-key', String(imageKey));
      imgItem.setAttribute('data-heading-index', String(headingIndex));
      imgItem.setAttribute('data-heading-title', String(headingTitle || ''));
      imgItem.style.cssText = 'position: relative; aspect-ratio: 1; border-radius: 6px; overflow: hidden;';
      imgItem.innerHTML = `
        <img src="file:///${filePath.replace(/\\/g, '/')}" style="width: 100%; height: 100%; object-fit: cover;" onerror="this.src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22%3E%3Crect fill=%22%23333%22 width=%22100%22 height=%22100%22/%3E%3C/svg%3E'">
        <button type="button" class="remove-single-grid-image-btn" data-heading-index="${headingIndex}" data-image-index="${existingImages}" data-heading-title="${safeTitle}" data-image-key="${escapeHtml(String(imageKey || ''))}" style="position: absolute; top: 4px; right: 4px; background: var(--nv-red); color: var(--text-white); border: none; border-radius: 50%; width: 24px; height: 24px; cursor: pointer; font-size: 0.8rem;">✕</button>
      `;
      grid.appendChild(imgItem);
    }
  }

  // ImageManager에 추가
  ImageManager.addImage(headingTitle, {
    heading: headingTitle,
    filePath: filePath,
    url: `file:///${filePath.replace(/\\/g, '/')}`,
    previewDataUrl: previewUrl,
    provider: 'local',
    savedToLocal: true,
    headingIndex: headingIndex
  });

  // ✅ [2026-02-12 P1 FIX #3] 직접 할당 → syncGlobalImagesFromImageManager
  try { syncGlobalImagesFromImageManager(); } catch { /* ignore */ }

  appendLog(`✅ "${headingTitle}" 소제목에 이미지 추가됨`, 'images-log-output');
  toastManager.success(`✅ 이미지 추가 완료!`);
}

/**
 * [2026-11-06] 관련 사진 찾기로 받은 실사진의 꼬리표 — AI 표시 제외(provider collected) · 글자 덧그리기 금지 · 사진 아래 출처 캡션.
 * 이미지 탭 결과 정리가 이 필드를 버리면 출처 캡션이 발행까지 가지 못한다.
 */
function headingCollectPhotoMeta(photo: any): Record<string, unknown> {
  return {
    provider: 'collected',
    isCollected: true,
    disableTextOverlay: true,
    ...(photo?.caption ? { caption: photo.caption } : {}),
    ...(photo?.sourceUrl ? { sourceUrl: photo.sourceUrl } : {}),
  };
}

// ✅ 빈 소제목에 이미지 생성
async function regenerateSingleImageForHeading(headingIndex: number, headingTitle: string, prompt: string, batchOptions: {stopOnEngineFailure?:boolean;provider?:string} = {}): Promise<void> {
  try {
    const resolvedHeadingTitle = String(headingTitle || '').trim() || getHeadingTitleByIndex(headingIndex) || `소제목 ${headingIndex + 1}`;
    toastManager.info(`🔄 "${resolvedHeadingTitle}" 이미지 생성 중...`);

    // ✅ [2026-02-02 FIX] 드롭다운 값 우선 사용
    const selectedSource = document.querySelector('.image-source-btn.selected') as HTMLButtonElement;
    const dropdownSource = (document.getElementById('image-source-select') as HTMLSelectElement)?.value;
    const imageSource = dropdownSource || selectedSource?.dataset.source || 'openai-image'; // [2026-10-10] 저장값 없음 기본 = 덕트테이프
    if (imgSyncBlockLocalFolderGeneration(imageSource, (message) => appendLog(message, 'images-log-output'))) return;
    console.log(`[ImageGeneration] 개별 이미지 소스: ${imageSource}`);

    // ✅ 블로그 제목 가져오기 (썸네일용)
    const blogTitle = (document.getElementById('unified-generated-title') as HTMLInputElement)?.value?.trim() ||
      (document.getElementById('unified-title') as HTMLInputElement)?.value?.trim() ||
      (document.getElementById('image-title') as HTMLInputElement)?.value?.trim() || '';

    /*
     * [2026-09-08] 프롬프트와 본문 근거를 일괄 생성 경로와 같은 수준으로 올린다.
     *
     * 종전: generateImagePromptByIndex → generateEnglishPromptForHeadingSync(사전 치환)
     *   결과가 한영 혼종이라("대상 check confirm과 application apply은 어디서 하나")
     *   모델이 읽는 건 모든 소제목에 동일한 꼬리뿐이었고, 그래서 무슨 소제목이든
     *   같은 스톡 장면이 나왔다(사장님 실측 6장 전부 책상·노트북).
     * 지금: 소제목 본문을 근거로 LLM 프롬프트를 받고, 실패하면 종전 값으로 되돌린다.
     */
    const headingContext = buildHeadingImageContext(
      (window as any).currentStructuredContent,
      resolvedHeadingTitle,
      blogTitle,
    );
    const syncPrompt = generateImagePromptByIndex(resolvedHeadingTitle, headingIndex, blogTitle);
    let finalPrompt = syncPrompt;
    // 나노바나나 썸네일은 한글 제목을 그림 안에 렌더링하는 전용 프롬프트라 그대로 둔다.
    const isNanoBananaThumbnail = headingIndex === 0 && Boolean(blogTitle)
      && ((document.getElementById('image-source-select') as HTMLSelectElement)?.value === 'nano-banana-pro');
    if (!isNanoBananaThumbnail) {
      try {
        const aiPrompt = String(await generateEnglishPromptForHeading(
          resolvedHeadingTitle,
          headingContext.globalSubject || undefined,
          undefined,
          headingContext.sectionContent || undefined,
        ) || '').trim();
        if (aiPrompt && !looksLikeUntranslatedPrompt(aiPrompt)) {
          finalPrompt = `${aiPrompt}, NEVER include any text, letters, words, numbers, watermarks, or typography in the image, pure visual content only, clean image without any written elements`;
          appendLog(`  🧠 본문 근거로 프롬프트 생성 (${headingContext.sectionContent.length}자 근거)`, 'images-log-output');
        } else {
          appendLog(`  ⚠️ AI 프롬프트가 비었거나 한글이 남아 기존 방식으로 진행합니다.`, 'images-log-output');
        }
      } catch (promptError) {
        appendLog(`  ⚠️ AI 프롬프트 생성 실패, 기존 방식으로 진행: ${(promptError as Error).message}`, 'images-log-output');
      }
    }

    /** 모든 엔진 요청이 같은 재료를 싣는다 — 순번·제목·본문 근거. */
    const imageContextFields = {
      diversityIndex: headingIndex,
      articleTitle: headingContext.articleTitle || undefined,
      globalSubject: headingContext.globalSubject || undefined,
      articleContext: headingContext.articleContext || undefined,
      sectionContent: headingContext.sectionContent || undefined,
    };

    appendLog(`🎨 "${resolvedHeadingTitle}" 이미지 생성 시작 (${imageSource}, ${headingIndex === 0 ? '썸네일' : 'NEVER TEXT'})...`, 'images-log-output');

    let imageUrl: string;
    let collectedMeta: Record<string, unknown> = {}; // [2026-11-06] 관련 사진 찾기로 받은 실사진의 꼬리표. 다른 엔진에서는 비어 있다.

    // ✅ [2026-03-11 FIX] 모든 엔진에서 텍스트 포함 허용 (nano-banana: AI 직접 렌더링, 기타: Sharp 후처리)
    const thumbnailTextChecked = (document.getElementById('thumbnail-text-option') as HTMLInputElement)?.checked ?? false;
    const allowTextForRegen = headingIndex === 0 && thumbnailTextChecked;

    // Shopping-connect guard (재생성, v1.6.3 재설계):
    //   쇼핑 커넥트 모드일 때는 엔진 허용 여부와 무관하게 이 블록으로 일원화.
    //   허용 엔진(nano-banana-pro, openai-image)은 collectedImages를 img2img 참조로 주입.
    if (isShoppingConnectForCurrentPost()) {
      const useCollectedOriginal = getSubImageMode() === 'collected';
      if (useCollectedOriginal) {
        const collectedLayout = createShoppingCollectedPublishImages({
          images: getShoppingConnectImagePool(),
          headings: currentStructuredContent?.headings || [],
          headingImageMode: 'all',
          postTitle: currentStructuredContent?.selectedTitle || blogTitle,
        });
        const directImage = collectedLayout[headingIndex];
        imageUrl = String(directImage?.previewDataUrl || directImage?.url || directImage?.filePath || '').trim();
        if (!imageUrl) {
          throw new Error('SHOPPING_COLLECTED_IMAGES_REQUIRED: 이 위치에 다시 배치할 수집 원본 이미지가 없습니다. 상품 이미지를 다시 수집해 주세요.');
        }
        appendLog(`🛒 수집 원본을 "${resolvedHeadingTitle}" 위치에 다시 배치했습니다. AI 호출 없음.`, 'images-log-output');
      } else {
      const isBlocked = shouldBlockEngineForShoppingConnect(imageSource);
      if (isBlocked) {
        appendLog(`🛒 쇼핑커넥트: "${resolvedHeadingTitle}" → 수집 이미지 재사용 (${imageSource} 차단)`, 'images-log-output');
      } else {
        appendLog(`🛒 쇼핑커넥트 AI(${imageSource}) 재생성: img2img 참조 주입`, 'images-log-output');
      }
      const scPool = getShoppingConnectImagePool();
      const thumbnailTextInclude = readRawPipelineSettings().thumbnailTextInclude === 'true';
      const imageResult = await generateImagesWithCostSafety({
        provider: imageSource,
        // [2026-09-10] 'gpt-image-2' 하드코딩 제거 — 모델은 costAndAutoGen 이 config(SSOT)로 맞춘다.
        //   고정값은 2.5 를 고른 사용자에게 낡은 모델로 검사를 받게 했다.
        imageModel: undefined,
        items: [{
          // [2026-09-08] 소제목 순번을 실어야 각도·조명·색이 돈다 — 없으면 생성기가 늘 0번(부감)을 쓴다.
          ...imageContextFields,
          heading: resolvedHeadingTitle,
          prompt: finalPrompt,
          isThumbnail: headingIndex === 0,
          allowText: allowTextForRegen,
        }],
        postTitle: blogTitle,
        isFullAuto: true,
        isShoppingConnect: true,
        collectedImages: scPool,
        thumbnailTextInclude: allowTextForRegen ? thumbnailTextInclude : false,
        ...codexUserReferenceOptions(imageSource, { isThumbnail: headingIndex === 0 }),
      });
      if (imageResult.success && imageResult.images && imageResult.images.length > 0) {
        imageUrl = imageResult.images[0].previewDataUrl || imageResult.images[0].filePath;
      } else {
        throw new Error(imageResult.message || '🛒 쇼핑커넥트: 수집된 제품 이미지가 없습니다. 먼저 "쇼핑몰 이미지 수집" 버튼으로 제품 이미지를 크롤링하세요.');
      }
      }
    } else if (imageSource === 'pollinations' || imageSource === 'nano-banana-pro') {
      imageUrl = await generateNanoBananaProImage(finalPrompt);
    } else if (imageSource === 'openai-image') {
      // ✅ [2026-02-23] OpenAI DALL-E: 개별 재생성 핸들러 추가
      const imageResult = await generateImagesWithCostSafety({
        provider: 'openai-image',
        items: [{ heading: resolvedHeadingTitle, prompt: finalPrompt, isThumbnail: headingIndex === 0, allowText: allowTextForRegen, ...imageContextFields }],
        postTitle: blogTitle,
        isFullAuto: true,
      });
      if (imageResult.success && imageResult.images && imageResult.images.length > 0) {
        imageUrl = imageResult.images[0].previewDataUrl || imageResult.images[0].filePath;
      } else {
        throw new Error(imageResult.message || 'DALL-E 이미지 생성 실패');
      }
    } else if (imageSource === 'imagefx') {
      // ✅ [2026-03-16] ImageFX 전용 분기 (Google Labs, Gemini API 키 불필요)
      console.log(`[ImageGen] ✨ ImageFX (Google Labs, 제한 가능) 개별 재생성`);
      const imageResult = await generateImagesWithCostSafety({
        provider: 'imagefx',
        items: [{ heading: resolvedHeadingTitle, prompt: finalPrompt, isThumbnail: headingIndex === 0, allowText: allowTextForRegen, ...imageContextFields }],
        postTitle: blogTitle,
        isFullAuto: true,
      });
      if (imageResult.success && imageResult.images && imageResult.images.length > 0) {
        imageUrl = imageResult.images[0].previewDataUrl || imageResult.images[0].filePath;
      } else {
        throw new Error(imageResult.message || 'ImageFX 이미지 생성 실패. Google 로그인 상태를 확인해주세요.');
      }
    } else if (imageSource === 'flow') {
      // ✅ [v1.4.80] Flow (Nano Banana Pro) 전용 분기 — Google AI Pro 무료 쿼터
      console.log(`[ImageGen] 🍌 Flow (Nano Banana Pro, AI Pro 무료) 개별 재생성`);
      const imageResult = await generateImagesWithCostSafety({
        provider: 'flow',
        items: [{ heading: resolvedHeadingTitle, prompt: finalPrompt, isThumbnail: headingIndex === 0, allowText: allowTextForRegen, ...imageContextFields }],
        postTitle: blogTitle,
        isFullAuto: true,
      });
      if (imageResult.success && imageResult.images && imageResult.images.length > 0) {
        imageUrl = imageResult.images[0].previewDataUrl || imageResult.images[0].filePath;
      } else {
        throw new Error(imageResult.message || 'Flow 이미지 생성 실패. Google 로그인 상태를 확인해주세요.');
      }
    } else if (imageSource === 'muse-web-image' || imageSource === 'gemini-cli-image' || imageSource === 'dropshot' || imageSource === 'genspark' || imageSource === 'codex-image' || imageSource === 'nano-banana-2' || imageSource === 'nano-banana') {
      // [2026-08-04] 일괄 생성과 동일한 누락 분기 3종 — 개별 재생성에서도
      // 선택 엔진이 최고가 nano-banana-pro로 대체되던 경로를 끊는다.
      console.log(`[ImageGen] 선택 엔진으로 개별 재생성: ${imageSource}`);
      const imageResult = await generateImagesWithCostSafety({
        provider: imageSource,
        items: [{ heading: resolvedHeadingTitle, prompt: finalPrompt, isThumbnail: headingIndex === 0, allowText: allowTextForRegen, ...imageContextFields }],
        postTitle: blogTitle,
        isFullAuto: true,
        ...codexUserReferenceOptions(imageSource, { isThumbnail: headingIndex === 0 }),
      });
      if (imageResult?.success === true && imageResult.filteredByMode === true
        && (!Array.isArray(imageResult.images) || imageResult.images.length === 0)) {
        appendLog(`⏭️ "${resolvedHeadingTitle}" — 소제목 이미지 설정에 따라 건너뜁니다.`, 'images-log-output');
        return;
      }
      if (imageResult.success && imageResult.images && imageResult.images.length > 0) {
        imageUrl = imageResult.images[0].previewDataUrl || imageResult.images[0].filePath;
      } else {
        throw new Error(imageResult.message || `${imageSource} 이미지 생성 실패`);
      }
    } else if (imageSource === 'collect-photos') {
      // [2026-11-06] 관련 사진 찾기: 이 칸 하나의 사진을 수집기로 다시 찾는다. 수집기는 그리지 않으므로 못 찾으면 실패가 아니라 빈 칸이다(다른 엔진으로 대체하지 않음).
      const imageResult = await generateImagesWithCostSafety({
        provider: 'collect-photos',
        items: [{ heading: resolvedHeadingTitle, prompt: finalPrompt, englishPrompt: finalPrompt, isThumbnail: headingIndex === 0, allowText: false, ...imageContextFields }],
        postTitle: blogTitle,
        isFullAuto: true,
      });
      if (imageResult.success === false) {
        throw new Error(imageResult.message || '관련 사진 찾기에 실패했습니다.');
      }
      const collectedPhoto = Array.isArray(imageResult.images) ? imageResult.images[0] : undefined;
      imageUrl = String(collectedPhoto?.previewDataUrl || collectedPhoto?.filePath || '');
      if (!imageUrl) {
        throw new Error('관련 사진 찾기: 맞는 사진이 없어 비워 둡니다');
      }
      collectedMeta = headingCollectPhotoMeta(collectedPhoto);
    } else if (imageSource === 'naver-search' || imageSource === 'naver') {
      // ✅ 네이버 이미지 검색: 사용자가 명시적으로 선택한 경우에만 사용
      imageUrl = await searchNaverImage(finalPrompt);
    } else {
      // [2026-08-04] 유료 엔진으로의 조용한 대체 금지 (일괄 생성 경로와 동일 계약).
      console.error(`[ImageGen] 알 수 없는 이미지 소스 "${imageSource}" — 대체 생성하지 않고 중단`);
      throw new Error(`알 수 없는 이미지 엔진 "${imageSource}" — 자동 대체를 하지 않습니다. 설정에서 엔진을 다시 선택해주세요.`);
    }

    // ✅ 안전한 HTML 이스케이프
    const safeTitle = escapeHtml(resolvedHeadingTitle);
    const safePrompt = escapeHtml(prompt);

    // 이미지 미리보기 업데이트
    const promptItem = document.querySelector(`.prompt-item[data-index="${headingIndex + 1}"]`);
    if (promptItem) {
      const imageContainer = promptItem.querySelector('.generated-image');
      if (imageContainer) {
        imageContainer.innerHTML = `
          <img src="${imageUrl}" 
               style="width: 100%; height: 100%; object-fit: cover; border-radius: 6px;"
               onerror="this.src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22%3E%3Crect fill=%22%23ddd%22 width=%22100%22 height=%22100%22/%3E%3Ctext x=%2250%22 y=%2250%22 text-anchor=%22middle%22 fill=%22%23999%22%3E로드 실패%3C/text%3E%3C/svg%3E'">
          <div style="position: absolute; bottom: 0; left: 0; right: 0; padding: 0.5rem; background: linear-gradient(transparent, rgba(0,0,0,0.8)); display: flex; gap: 0.5rem; justify-content: center;">
            <button type="button" class="select-local-image-btn" data-heading-index="${headingIndex}" style="padding: 0.25rem 0.5rem; background: #8b5cf6; color: white; border: none; border-radius: 4px; font-size: 0.75rem; cursor: pointer;">📁</button>
            <button type="button" class="regenerate-single-image-btn" data-heading-index="${headingIndex}" style="padding: 0.25rem 0.5rem; background: #3b82f6; color: white; border: none; border-radius: 4px; font-size: 0.75rem; cursor: pointer;">🔄</button>
            <button type="button" class="remove-heading-image-btn" data-heading-index="${headingIndex}" style="padding: 0.25rem 0.5rem; background: #ef4444; color: white; border: none; border-radius: 4px; font-size: 0.75rem; cursor: pointer;">🗑️</button>
          </div>
        `;
        (imageContainer as HTMLElement).style.position = 'relative';
      }
    }

    // ImageManager에 등록
    ImageManager.setImage(resolvedHeadingTitle, {
      heading: resolvedHeadingTitle,
      filePath: imageUrl,
      previewDataUrl: imageUrl,
      provider: imageSource,
      url: imageUrl,
      prompt,
      ...collectedMeta,
    });

    // ✅ [2026-02-12 FIX] ImageManager→전역변수 통합 동기화 (기존 직접 조작 제거 → 일관성 보장)
    syncGlobalImagesFromImageManager();
    try { ImageManager.syncAllPreviews(); } catch { /* ignore */ }

    appendLog(`✅ "${resolvedHeadingTitle}" 이미지 생성 완료!`, 'images-log-output');
    toastManager.success(`✅ 이미지 생성 완료!`);
  } catch (error) {
    console.error('[Image] 이미지 생성 실패:', error);
    appendLog(`❌ "${String(headingTitle || '').trim() || `소제목 ${headingIndex + 1}`}" 이미지 생성 실패: ${(error as Error).message}`, 'images-log-output');
    toastManager.error(`❌ 이미지 생성 실패: ${(error as Error).message}`);
    if (batchOptions.stopOnEngineFailure && generationStopIsEngineLevelError(error,batchOptions.provider)) throw error;
  }
}

// ✅ 소제목 이미지 건너뛰기
function skipHeadingImage(headingIndex: number, headingTitle: string): void {
  // ✅ 안전한 HTML 이스케이프
  const safeTitle = escapeHtml(headingTitle);

  const promptItem = document.querySelector(`.prompt-item[data-index="${headingIndex + 1}"]`);
  if (promptItem) {
    const imageContainer = promptItem.querySelector('.generated-images-container') || promptItem.querySelector('.generated-image');
    if (imageContainer) {
      const placeholder = imageContainer.querySelector('.no-image-placeholder');
      if (placeholder) {
        (placeholder as HTMLElement).innerHTML = `
          <span style="color: var(--text-muted); font-size: 2rem;">⏭️</span>
          <span style="color: var(--text-muted); font-size: 0.85rem;">이미지 없이 진행</span>
          <button type="button" class="undo-skip-btn" data-heading-index="${headingIndex}" style="padding: 0.4rem 0.75rem; background: var(--bg-tertiary); color: var(--text-strong); border: 1px solid var(--border-light); border-radius: 6px; font-size: 0.8rem; cursor: pointer;">
            ↩️ 되돌리기
          </button>
        `;
      }
    }
  }

  appendLog(`⏭️ "${headingTitle}" 소제목은 이미지 없이 진행됩니다.`, 'images-log-output');
}

function undoSkipHeadingImage(headingIndex: number, headingTitle: string): void {
  const promptItem = document.querySelector(`.prompt-item[data-index="${headingIndex + 1}"]`);
  if (promptItem) {
    const imageContainer = promptItem.querySelector('.generated-images-container') || promptItem.querySelector('.generated-image');
    if (imageContainer) {
      const placeholder = imageContainer.querySelector('.no-image-placeholder');
      if (placeholder) {
        (placeholder as HTMLElement).innerHTML = `
          <span style="color: var(--text-muted); font-size: 2rem;">🖼️</span>
          <span style="color: var(--text-muted); font-size: 0.85rem;">이미지 없음</span>
        `;
      }
    }
  }

  appendLog(`↩️ "${headingTitle}" 소제목의 이미지 건너뛰기를 되돌렸습니다.`, 'images-log-output');
}

// ✅ 소제목에 여러 이미지 추가
async function addMultipleImagesToHeading(headingIndex: number, headingTitle: string): Promise<void> {
  try {
    let basePath = '';
    try {
      basePath = await getRequiredImageBasePath();
    } catch {
      basePath = '';
    }

    if (basePath) {
      const dirEntries = await window.api.readDirWithStats?.(basePath);
      const folders = dirEntries?.filter((entry: any) => entry.isDirectory) || [];
      if (folders.length > 0) {
        await showFolderSelectionForHeading(headingIndex, headingTitle, basePath, folders, 'multi');
        return;
      }
    }

    // 폴더가 없으면 OS 파일 선택창(다중 선택)으로 폴백
    if (typeof (window.api as any)?.showOpenDialog === 'function') {
      const pick = await (window.api as any).showOpenDialog({
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'jfif', 'jpe', 'png', 'gif', 'webp', 'bmp', 'avif'] }],
      });
      const paths = Array.isArray(pick?.filePaths) ? pick.filePaths : [];
      if (!pick?.canceled && paths.length > 0) {
        addImagesToHeadingGrid(headingIndex, headingTitle, paths);
        appendLog(`✅ "${headingTitle}" 소제목에 ${paths.length}개 이미지 추가됨`, 'images-log-output');
        toastManager.success(`✅ ${paths.length}개 이미지 추가 완료!`);
        return;
      }
    }

    // 최종 폴백: 기존 단일 파일 선택
    selectLocalImageForHeading(headingIndex, headingTitle);

  } catch (error) {
    console.error('[AddMultipleImages] 오류:', error);
    // 폴더 선택 실패 시 기존 로컬 이미지 선택 기능 사용
    selectLocalImageForHeading(headingIndex, headingTitle);
  }
}

// ✅ 여러 이미지 선택 모달
function showMultipleImageSelectionModal(headingIndex: number, headingTitle: string, images: string[]): void {
  // 기존 모달 제거
  const existingModal = document.getElementById('multiple-image-selection-modal');
  if (existingModal) existingModal.remove();

  const modal = document.createElement('div');
  modal.id = 'multiple-image-selection-modal';
  modal.style.cssText = `
    position: fixed; top: 0; left: 0; width: 100%; height: 100%;
    background: var(--nv-scrim); z-index: 10001;
    display: flex; align-items: center; justify-content: center;
  `;

  const selectedImages: Set<string> = new Set();

  modal.innerHTML = `
    <div style="background: var(--bg-primary); border-radius: 12px; padding: 1.5rem; width: 90%; max-width: 800px; max-height: 80vh; overflow-y: auto;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem;">
        <h3 style="margin: 0; color: var(--text-strong);">🖼️ "${escapeHtml(headingTitle)}" 소제목에 추가할 이미지 선택</h3>
        <button id="close-multi-img-modal" style="background: none; border: none; font-size: 1.5rem; cursor: pointer; color: var(--text-muted);">&times;</button>
          </div>
      <p style="color: var(--text-muted); font-size:1rem; margin-bottom: 1rem;">이미지를 눌러 선택하세요. 크게 보기는 선택을 바꾸지 않습니다. 선택 완료를 누르면 소제목에 추가됩니다.</p>
      <div id="multi-images-grid" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 0.75rem; margin-bottom: 1rem;"></div>
      <div style="display: flex; justify-content: space-between; align-items: center;">
        <span id="selected-count" style="color: var(--text-muted);">0개 선택됨</span>
        <div style="display: flex; gap: 0.75rem;">
          <button id="cancel-multi-img" style="padding: 0.75rem 1.5rem; background: var(--bg-tertiary); color: var(--text-strong); border: 1px solid var(--border-light); border-radius: 8px; cursor: pointer;">취소</button>
          <button id="confirm-multi-img" style="padding: 0.75rem 1.5rem; background: var(--nv-fill); color: var(--text-white); border: none; border-radius: 8px; cursor: pointer; font-weight: 600;">선택 완료</button>
        </div>
        </div>
      </div>
    `;

  document.body.appendChild(modal);

  // 이벤트 핸들러
  modal.querySelector('#close-multi-img-modal')?.addEventListener('click', () => modal.remove());
  modal.querySelector('#cancel-multi-img')?.addEventListener('click', () => modal.remove());
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

  // 이미지 선택 토글
  const gridEl = modal.querySelector('#multi-images-grid') as HTMLElement | null;
  const renderBatchSize = 36;
  let renderIndex = 0;
  const safeFallback = "data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22%3E%3Crect fill=%22%23333%22 width=%22100%22 height=%22100%22/%3E%3C/svg%3E";

  const attachItemHandlers = (item: HTMLElement) => {
    item.addEventListener('click', () => {
      const imgPath = item.getAttribute('data-img-path') || '';
      const overlay = item.querySelector('.check-overlay') as HTMLElement;

      if (selectedImages.has(imgPath)) {
        selectedImages.delete(imgPath);
        item.style.borderColor = 'transparent';
        if (overlay) overlay.style.display = 'none';
      } else {
        selectedImages.add(imgPath);
        item.style.borderColor = '#3b82f6';
        if (overlay) overlay.style.display = 'flex';
      }

      const countEl = modal.querySelector('#selected-count');
      if (countEl) countEl.textContent = `${selectedImages.size}개 선택됨`;
      item.setAttribute('aria-pressed', String(selectedImages.has(imgPath)));
    });
  };

  const renderNextBatch = () => {
    if (!gridEl || !modal.isConnected) return;
    const frag = document.createDocumentFragment();
    const end = Math.min(images.length, renderIndex + renderBatchSize);
    for (let i = renderIndex; i < end; i++) {
      const img = images[i];
      const tile = document.createElement('div');
      tile.className = 'image-picker-tile';
      tile.style.minWidth = '0';
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'multi-img-item';
      item.setAttribute('aria-label', `${i + 1}번 이미지 선택`);
      item.setAttribute('aria-pressed', 'false');
      item.setAttribute('data-img-path', img);
      item.style.cssText = 'width:100%; padding:0; display:block; background: var(--bg-tertiary); position: relative; aspect-ratio: 1; border-radius: 8px; overflow: hidden; border: 3px solid transparent; cursor: pointer; transition: all 0.2s;';
      const src = toFileUrlMaybe(img);
      item.innerHTML = `
        <img src="${escapeHtml(src)}" alt="${i + 1}번 이미지" loading="lazy" decoding="async" style="width: 100%; height: 100%; object-fit: cover;" onerror="this.src='${safeFallback}'">
        <div class="check-overlay" style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; background: var(--nv-select-bg); display: none; align-items: center; justify-content: center;">
          <span style="font-size: 2rem;">✅</span>
        </div>
      `;
      attachItemHandlers(item);
      tile.append(item);
      attachImagePickerPreview(tile, {
        src, title: `${headingTitle} · ${i + 1}번 이미지`,
        isSelected: () => selectedImages.has(img),
        onSelect: () => { if (!selectedImages.has(img)) item.click(); },
      });
      frag.appendChild(tile);
    }
    gridEl.appendChild(frag);
    renderIndex = end;
    if (renderIndex < images.length) {
      requestAnimationFrame(renderNextBatch);
    }
  };

  requestAnimationFrame(renderNextBatch);

  // 확인 버튼
  modal.querySelector('#confirm-multi-img')?.addEventListener('click', async () => {
    if (selectedImages.size === 0) {
      alert('이미지를 선택해주세요.');
      return;
    }

    // 선택된 이미지들을 소제목에 추가
    const imagesArray = Array.from(selectedImages);
    addImagesToHeadingGrid(headingIndex, headingTitle, imagesArray);

    modal.remove();
    appendLog(`✅ "${headingTitle}" 소제목에 ${imagesArray.length}개 이미지 추가됨`, 'images-log-output');
    toastManager.success(`✅ ${imagesArray.length}개 이미지 추가 완료!`);
  });
}

// ✅ 소제목 이미지 그리드에 이미지 추가
function addImagesToHeadingGrid(headingIndex: number, headingTitle: string, imagePaths: string[]): void {
  // ✅ 안전한 HTML 이스케이프
  const safeTitle = escapeHtml(headingTitle);

  console.log(`[addImagesToHeadingGrid] headingIndex: ${headingIndex}, headingTitle: "${headingTitle}", imagePaths: ${imagePaths.length}개`);

  const promptItem = document.querySelector(`.prompt-item[data-index="${headingIndex + 1}"]`);
  if (!promptItem) {
    console.warn(`[addImagesToHeadingGrid] promptItem을 찾을 수 없음: data-index="${headingIndex + 1}"`);
    return;
  }

  const container = promptItem.querySelector('.generated-images-container');
  if (!container) {
    console.warn(`[addImagesToHeadingGrid] container를 찾을 수 없음`);
    return;
  }

  let grid = container.querySelector('.images-grid') as HTMLElement;
  const placeholder = container.querySelector('.no-image-placeholder') as HTMLElement;
  const generatedImagePlaceholder = container.querySelector('.generated-image') as HTMLElement;

  // ✅ images-grid가 없으면 생성
  if (!grid) {
    console.log(`[addImagesToHeadingGrid] images-grid가 없어서 생성`);
    grid = document.createElement('div');
    grid.className = 'images-grid';
    grid.style.cssText = 'display: grid; grid-template-columns: repeat(auto-fill, minmax(100px, 1fr)); gap: 0.5rem; margin-bottom: 0.75rem;';
    container.insertBefore(grid, container.firstChild);
  }

  if (placeholder) placeholder.style.display = 'none';
  // ✅ [2026-03-10 FIX] .generated-image를 첫 번째 이미지의 큰 미리보기로 업데이트
  if (generatedImagePlaceholder && imagePaths.length > 0) {
    const firstImgSrc = `file:///${imagePaths[0].replace(/\\/g, '/')}`;
    generatedImagePlaceholder.innerHTML = `
      <img src="${firstImgSrc}" 
           style="width: 100%; height: 100%; object-fit: cover; border-radius: 6px;"
           onerror="this.src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22%3E%3Crect fill=%22%23333%22 width=%22100%22 height=%22100%22/%3E%3Ctext x=%2250%22 y=%2250%22 text-anchor=%22middle%22 fill=%22%23999%22%3E로드 실패%3C/text%3E%3C/svg%3E'">
    `;
    generatedImagePlaceholder.style.position = 'relative';
  }

  // 기존 이미지 수 확인
  const existingImages = grid?.querySelectorAll('.grid-image-item')?.length || 0;

  imagePaths.forEach((imgPath, i) => {
    const imgIndex = existingImages + i;
    const imageKey = toFileUrlMaybe(`file:///${String(imgPath || '').replace(/\\/g, '/')}`);
    const imgItem = document.createElement('div');
    imgItem.className = 'grid-image-item';
    if (imageKey) imgItem.setAttribute('data-image-key', imageKey);
    imgItem.setAttribute('data-heading-index', String(headingIndex));
    imgItem.setAttribute('data-heading-title', String(headingTitle || ''));
    imgItem.style.cssText = 'position: relative; aspect-ratio: 1; border-radius: 6px; overflow: hidden; cursor: pointer; border: 2px solid transparent; transition: all 0.15s;';
    imgItem.innerHTML = `
      <img src="file:///${imgPath.replace(/\\/g, '/')}" style="width: 100%; height: 100%; object-fit: cover;" onerror="this.src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22%3E%3Crect fill=%22%23333%22 width=%22100%22 height=%22100%22/%3E%3C/svg%3E'">
      <button type="button" class="remove-single-grid-image-btn" data-heading-index="${headingIndex}" data-image-index="${imgIndex}" data-heading-title="${safeTitle}" data-image-key="${escapeHtml(imageKey)}" style="position: absolute; top: 4px; right: 4px; background: rgba(239,68,68,0.9); color: white; border: none; border-radius: 50%; width: 24px; height: 24px; cursor: pointer; font-size: 0.8rem;">✕</button>
    `;
    grid?.appendChild(imgItem);

    console.log(`[addImagesToHeadingGrid] 이미지 추가됨: ${imgPath.substring(imgPath.length - 30)}`);

    // ✅ ImageManager에 추가 (setImage 대신 addImage 사용 - 여러 이미지 지원)
    ImageManager.addImage(headingTitle, {
      heading: headingTitle,
      filePath: imgPath,
      url: `file:///${imgPath.replace(/\\/g, '/')}`,
      previewDataUrl: `file:///${imgPath.replace(/\\/g, '/')}`,
      provider: 'local',
      savedToLocal: true,
      headingIndex: headingIndex,
      imageIndex: imgIndex
    });
  });

  try {
    (window as any).imageManagementGeneratedImages = ImageManager.getAllImages();
  } catch (e) {
    console.warn('[headingImageGen] catch ignored:', e);
  }
  syncGlobalImagesFromImageManager();
  console.log(`[addImagesToHeadingGrid] 완료: 총 ${ImageManager.getAllImages().length}개 이미지`);
}

// ✅ 소제목의 모든 이미지 삭제
function clearHeadingImages(headingIndex: number, headingTitle: string): void {
  const promptItem = document.querySelector(`.prompt-item[data-index="${headingIndex + 1}"]`);
  if (!promptItem) return;

  const container = promptItem.querySelector('.generated-images-container');
  if (!container) return;

  const grid = container.querySelector('.images-grid') as HTMLElement;
  const placeholder = container.querySelector('.no-image-placeholder') as HTMLElement;
  const generatedImagePlaceholder = container.querySelector('.generated-image') as HTMLElement;

  if (grid) grid.innerHTML = '';
  if (placeholder) {
    placeholder.style.display = 'flex';
    placeholder.innerHTML = `
      <span style="color: var(--text-muted); font-size: 2rem;">🖼️</span>
      <span style="color: var(--text-muted); font-size: 0.85rem;">이미지 없음</span>
    `;
  }
  // ✅ [2026-03-09 FIX] 전체삭제 시 .generated-image 플레이스홀더 다시 표시
  if (generatedImagePlaceholder) generatedImagePlaceholder.style.display = 'flex';

  // ImageManager에서 제거
  ImageManager.removeImage(headingTitle);

  appendLog(`🗑️ "${headingTitle}" 소제목의 모든 이미지가 삭제되었습니다.`, 'images-log-output');
}

// ✅ 소제목의 개별 이미지 제거
function removeSingleImageFromHeading(headingIndex: number, imageIndex: number, headingTitle: string, imageKey?: string): void {
  const promptItem = document.querySelector(`.prompt-item[data-index="${headingIndex + 1}"]`);
  if (!promptItem) return;

  const container = promptItem.querySelector('.generated-images-container');
  if (!container) return;

  const grid = container.querySelector('.images-grid') as HTMLElement | null;
  const placeholder = container.querySelector('.no-image-placeholder') as HTMLElement | null;

  if (!grid) return;

  try {
    pushImageHistorySnapshot('removeSingleImageFromHeading');
  } catch (e) {
    console.warn('[headingImageGen] catch ignored:', e);
  }

  let removedSrc: string | null = null;
  const key = String(imageKey || '').trim();

  let targetItem: HTMLElement | null = null;
  if (key) {
    const items = Array.from(grid.querySelectorAll('.grid-image-item')) as HTMLElement[];
    targetItem = items.find((it) => String((it as any)?.dataset?.imageKey || '').trim() === key) || null;
  }

  if (!targetItem) {
    // 클릭된 버튼의 data-image-index로 실제 DOM 아이템 찾기
    const btnSelector = `.remove-single-grid-image-btn[data-image-index="${imageIndex}"]`;
    const btnEl = grid.querySelector(btnSelector) as HTMLElement | null;
    if (btnEl) {
      targetItem = btnEl.closest('.grid-image-item') as HTMLElement | null;
    }
  }

  // 폴백: 인덱스로 접근 (이전 데이터와의 호환성)
  if (!targetItem) {
    const imageItems = grid.querySelectorAll('.grid-image-item');
    if (imageItems && imageItems[imageIndex]) {
      targetItem = imageItems[imageIndex] as HTMLElement;
    }
  }

  if (targetItem) {
    const imgEl = targetItem.querySelector('img') as HTMLImageElement | null;
    if (imgEl && imgEl.src) {
      removedSrc = imgEl.src;
    }
    targetItem.remove();
  }

  // 남은 이미지가 없으면 placeholder 표시
  const remainingImages = grid.querySelectorAll('.grid-image-item')?.length || 0;
  if (remainingImages === 0 && placeholder) {
    placeholder.style.display = 'flex';
    placeholder.innerHTML = `
      <span style="color: var(--text-muted); font-size: 2rem;">🖼️</span>
      <span style="color: var(--text-muted); font-size: 0.85rem;">이미지 없음</span>
    `;
    // ✅ [2026-03-09 FIX] 마지막 이미지 삭제 시 .generated-image 플레이스홀더도 복원
    const generatedImagePlaceholder = container.querySelector('.generated-image') as HTMLElement;
    if (generatedImagePlaceholder) generatedImagePlaceholder.style.display = 'flex';
  }

  // ImageManager에서도 동일한 이미지 제거 (예비 이미지 자동 승격 방지)
  try {
    const titleKey = (() => {
      const raw = String(headingTitle || '').trim();
      const fallback = String((window as any)._headingTitles?.[headingIndex] || '').trim() || getHeadingTitleByIndex(headingIndex);
      const candidate = raw || fallback;
      if (!candidate) return '';
      try {
        return ImageManager.resolveHeadingKey(candidate);
      } catch {
        return candidate;
      }
    })();

    if (titleKey) {
      const imagesForHeading = ImageManager.getImages(titleKey);
      let targetIdx = -1;

      if (key) {
        targetIdx = imagesForHeading.findIndex((img: any) => getStableImageKey(img) === key);
      }

      if (removedSrc) {
        const normalizedRemoved = toFileUrlMaybe(String(removedSrc || '').trim());
        if (targetIdx < 0) {
          targetIdx = imagesForHeading.findIndex((img: any) => {
            const raw = img?.url || img?.filePath || img?.previewDataUrl || '';
            const norm = toFileUrlMaybe(String(raw || '').trim());
            return norm === normalizedRemoved;
          });
        }
      }

      // 매칭 실패 시 전달받은 imageIndex를 폴백으로 사용
      if (targetIdx < 0) {
        targetIdx = imageIndex;
      }

      if (targetIdx >= 0 && targetIdx < imagesForHeading.length) {
        ImageManager.removeImageAtIndex(titleKey, targetIdx);
      }
    }

    // 전역 이미지 배열도 동기화 (예비 이미지 포함)
    try {
      const allImagesAfter = ImageManager.getAllImages();
      (window as any).imageManagementGeneratedImages = allImagesAfter;
    } catch (e) {
      console.warn('[headingImageGen] catch ignored:', e);
    }
  } catch (error) {
    console.error('[ImageManager] 개별 이미지 제거 동기화 실패:', error);
  }

  appendLog(`❌ "${headingTitle}" 소제목에서 이미지 1개 제거됨`, 'images-log-output');
  syncGlobalImagesFromImageManager();

  // ✅ [2026-03-16 FIX] 삭제 후 프롬프트 영역 UI 전체 갱신
  // 이전: DOM에서 grid-image-item만 제거 → .generated-image 대표 미리보기가 갱신되지 않아 전체가 사라진 것처럼 보임
  try {
    const allImagesAfterRemove = ImageManager.getAllImages();
    updatePromptItemsWithImages(allImagesAfterRemove);
  } catch (e) {
    console.warn('[headingImageGen] 삭제 후 UI 갱신 실패:', e);
  }
}

// 현재 이미지 헤딩 가져오기
export function getCurrentImageHeadings(): any[] {
  const headings: any[] = [];
  const promptItems = document.querySelectorAll('#prompts-container .prompt-item:not([style*="display: none"])');

  promptItems.forEach((item, index) => {
    const promptText = item.querySelector('.prompt-text') as HTMLDivElement;

    const promptValue = String(promptText?.textContent || '').trim();
    // ✅ [2026-03-16 FIX] data-heading-title 속성 우선 사용 (배지 텍스트 '📌 썸네일' 오염 방지)
    // 기존: .heading-title-text의 textContent → 배지 포함한 '🖼️ 썸네일 📌 썸네일' 추출됨
    // 수정: data-heading-title → 순수 제목만 추출 → ImageManager key 매칭 정상화
    const dataTitle = String((item as HTMLElement).getAttribute('data-heading-title') || '').trim();
    const pureSpan = item.querySelector('.heading-title-pure') as HTMLElement | null;
    const pureTitle = pureSpan ? String(pureSpan.textContent || '').trim() : '';
    const globalTitle = String((window as any)._headingTitles?.[index] || '').trim();
    const titleValue = dataTitle || pureTitle || globalTitle || `소제목 ${index + 1}`;
    if (promptValue) {
      headings.push({
        title: titleValue,
        prompt: promptValue,
        index
      });
    }
  });

  return headings;
}
