/**
 * imageNarrativeMode.ts
 *
 * Main entry point for the "photo-start" content source toggle.
 * Manages the orthogonal axis toggle (keyword / image) and coordinates
 * the upload, review, and quick-mode sub-modules.
 *
 * Phase 3 — SPEC-IMAGE-NARRATIVE-2026
 */

import type {
  ImageNarrativeContext,
  NarrativePlan,
  VisionProvider,
  InferenceMode,
} from '../../imageNarrative/types.js';
import { initImageNarrativeUpload, getUploadedImages } from './imageNarrativeUpload.js';
import {
  getReviewEdits,
  initImageNarrativeReview,
  isReviewComplete,
  showReviewPanel,
} from './imageNarrativeReview.js';
import { executeFullAutoFlow } from './fullAutoFlow.js';
import { autoAnalyzeHeadings } from './headingImageGen.js';
import { fillSemiAutoFields, enableSemiAutoPublishButton } from './contentGeneration.js';
import { assertMuseWebVisionSupported } from './museWebConnect.js';
import {
  beginVisionInferRequest,
  endVisionInferRequest,
  isVisionInferStale,
  cancelActiveVisionInfer,
} from './visionInferCancel.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Which content source the user has selected. */
export type ContentSource = 'keyword' | 'image';

/** State shared by sub-modules (immutable updates only). */
export interface ImageNarrativeState {
  readonly source: ContentSource;
  readonly provider: VisionProvider;
  readonly mode: InferenceMode;
  readonly isInferring: boolean;
  readonly plan: NarrativePlan | null;
}

// ---------------------------------------------------------------------------
// Module-level state (single mutable reference, never mutated in place)
// ---------------------------------------------------------------------------

let _modeState: ImageNarrativeState = {
  source: 'keyword',
  provider: 'gemini',
  mode: 'auto',
  isInferring: false,
  plan: null,
};

/** Returns a copy of the current module state. */
export function getImageNarrativeState(): ImageNarrativeState {
  return { ..._modeState };
}

function setPhotoModeState(patch: Partial<ImageNarrativeState>): void {
  _modeState = { ..._modeState, ...patch };
}

function _getProgressModal(): any | null {
  return (window as any).aiProgressModal || (window as any).currentProgressModal || null;
}

function _readManualTitle(): string | undefined {
  const title = _readFormField('image-narrative-manual-title');
  return title ? title.slice(0, 120) : undefined;
}

// ---------------------------------------------------------------------------
// Initialization
// ---------------------------------------------------------------------------

/**
 * Initializes the image-narrative toggle section.
 * Must be called inside DOMContentLoaded.
 */
export function initImageNarrativeMode(): void {
  // The photo-source UI now lives inside the unified generation-tabs
  // ("사진으로 생성" tab). The old standalone keyword/image toggle was removed,
  // so init no longer depends on those buttons existing — only on the upload
  // area and its sub-modules.
  const narrativeArea = document.getElementById('image-narrative-area');
  if (!narrativeArea) {
    console.warn('[ImageNarrativeMode] image-narrative-area not found — skipping init');
    return;
  }

  initImageNarrativeUpload();
  initImageNarrativeReview();
  document.getElementById('image-narrative-business-info-btn')?.addEventListener('click', () => (window as any).openBusinessGlobalModal?.());
  document.getElementById('image-narrative-kind')?.addEventListener('change', _fitNotesToKind);
  document.getElementById('open-work-photos-btn')?.addEventListener('click', _openWorkPhotos);
  _bindInferButton();
  _bindReviewGenerateEvent();
}

// ---------------------------------------------------------------------------
// Provider selection
// ---------------------------------------------------------------------------

/**
 * Returns the Vision provider hint sent with the payload. The main process
 * derives the real provider from the global AI engine (routeTextToVision), so
 * this is only a fallback hint — there is no longer a separate provider picker.
 */
export function getSelectedProvider(): VisionProvider {
  return _modeState.provider;
}

let _reviewGenerateBound = false;

function _bindReviewGenerateEvent(): void {
  if (_reviewGenerateBound) return;
  _reviewGenerateBound = true;

  // "글 생성하기" → 반자동 편집까지만 (generateOnly), 발행 보류
  document.addEventListener('imageNarrative:generate', async (event) => {
    const detail = (event as CustomEvent).detail ?? {};
    if (detail.plan) {
      setPhotoModeState({ plan: detail.plan as NarrativePlan });
    }
    await _handlePublish(detail.edits, true);
  });

  // "바로 풀오토 발행" → 생성 + 배치 + 네이버 발행 원스톱 (Phase 5)
  document.addEventListener('imageNarrative:publish', async (event) => {
    const detail = (event as CustomEvent).detail ?? {};
    if (detail.plan) {
      setPhotoModeState({ plan: detail.plan as NarrativePlan });
    }
    await _handlePublish(detail.edits, false);
  });
}

// ---------------------------------------------------------------------------
// Infer button
// ---------------------------------------------------------------------------

function _bindInferButton(): void {
  const btn = document.getElementById('image-narrative-infer-btn');
  if (!btn) return;

  btn.addEventListener('click', async () => {
    // While inferring the same button is the stop button.
    if (_modeState.isInferring) {
      await _stopInference('infer button');
      return;
    }
    await _startInference();
  });
}

async function _stopInference(source: string): Promise<void> {
  const aborted = await cancelActiveVisionInfer(`photo mode stop (${source})`);
  console.log(`[ImageNarrativeMode] 추론 중지 요청 — aborted=${aborted} source=${source}`);
  _getProgressModal()?.complete?.(false, {
    failureTitle: '사진 추론 중지',
    failureIcon: '⏹',
    failureLog: '사용자가 추론을 중지했습니다.',
  });
  setPhotoModeState({ isInferring: false });
  _setInferButtonState(false);
  _showToast('사진 추론을 중지했습니다.', 'info');
}

async function _startInference(): Promise<void> {
  if (_modeState.isInferring) return;

  const images = getUploadedImages();
  const context = _readPhotoContext();
  if (images.length < 3) {
    _showToast('최소 3장 이상의 이미지를 업로드해 주세요.', 'error');
    return;
  }

  setPhotoModeState({ isInferring: true, plan: null });
  _setInferButtonState(true);
  const manualTitle = _readManualTitle();
  const progress = _getProgressModal();
  const requestId = beginVisionInferRequest();

  try {
    // Modal에 실시간 단계 애니메이션을 위임한다. 추론은 단일 IPC 호출(블로킹)이라
    assertMuseWebVisionSupported(document.querySelector<HTMLInputElement>('input[name="primaryGeminiTextModel"]:checked')?.value);
    // 수동 update만 쓰면 24%에서 멈춰 보임 → autoAnimate custom steps로 살아있게 표시.
    // 최소화(⬇)/닫기(✕)/하단 FAB 복원은 aiProgressModal에 내장되어 있다.
    progress?.show?.('📸 사진으로 글생성', {
      autoAnimate: true,
      mode: 'custom',
      icon: '📸',
      initialLog: `업로드한 사진 ${images.length}장을 분석합니다.`,
      steps: [
        { percent: 12, step: '🖼️ 사진 확인 중...' },
        { percent: 28, step: '👁️ Vision AI가 사진을 분석 중...' },
        { percent: 55, step: '🧩 장면·맥락 추론 중...' },
        { percent: 80, step: '📋 사진별 결과 정리 중...' },
      ],
    });
    progress?.addLog?.('사진 분석 엔진: 메인 AI 글생성 엔진과 동일하게 사용');
    if (manualTitle) progress?.addLog?.(`사용자 지정 제목: ${manualTitle}`);

    // ✅ [SPEC-IMAGE-NARRATIVE] 표준 IPC 채널로 통일 (Quick Mode와 동일).
    // 이전: 존재하지 않는 electronAPI.inferImages → 항상 undefined → "Vision 추론 실패".
    const result = await (window as any).api?.inferAndWrite?.({
      images: images.map((img) => ({
        imageId: img.id,
        imageBase64: img.base64,
        mimeType: img.mimeType,
      })),
      provider: _modeState.provider,
      mode: _readPhotoKind(),
      context,
      // The article is written after the person has checked the photos, not here.
      planOnly: true,
      requestId,
    });

    // User pressed stop (or started a new run) while this IPC was in flight — the stop
    // handler already reset the UI; a late result must not reopen the review panel.
    if (isVisionInferStale(requestId) || result?.cancelled) {
      console.log('[ImageNarrativeMode] 중지된 추론의 늦은 응답 무시');
      if (!isVisionInferStale(requestId)) setPhotoModeState({ isInferring: false });
      return;
    }

    if (!result || !result.success) {
      throw new Error(result?.message ?? 'Vision 추론 실패');
    }

    const plan = result.plan as NarrativePlan;
    setPhotoModeState({ plan, isInferring: false });
    _showReadKind(plan.mode);
    showReviewPanel(plan, images);
    progress?.complete?.(true, {
      successTitle: '사진 추론 완료',
      successIcon: '✅',
      successLog: '리뷰 패널에 사진별 추론 결과를 표시했습니다.',
    });
  } catch (err) {
    if (isVisionInferStale(requestId)) return; // stopped by the user — already reported
    console.error('[ImageNarrativeMode] Inference failed:', err);
    progress?.complete?.(false, {
      failureTitle: '사진 추론 실패',
      failureIcon: '❌',
      failureLog: (err as Error).message,
    });
    _showToast(`추론 실패: ${(err as Error).message}`, 'error');
    setPhotoModeState({ isInferring: false });
  } finally {
    endVisionInferRequest(requestId);
    if (!_modeState.isInferring) _setInferButtonState(false);
  }
}

// The button stays enabled while inferring so it can act as the stop button.
function _setInferButtonState(loading: boolean): void {
  const btn = document.getElementById('image-narrative-infer-btn');
  if (!btn) return;
  (btn as HTMLButtonElement).disabled = false;
  btn.textContent = loading ? '⏹ 추론 중지' : '🔍 추론 시작';
  btn.title = loading ? '진행 중인 사진 추론을 중지합니다' : '';
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function _showToast(message: string, type: 'error' | 'info' = 'info'): void {
  // Delegates to the global toastManager if available
  const tm = (window as any).toastManager;
  if (tm?.show) {
    tm.show(message, type);
  } else {
    console.warn('[ImageNarrativeMode] Toast:', message);
  }
}

// ---------------------------------------------------------------------------
// Public API for Phase 4 integration
// ---------------------------------------------------------------------------

/** Returns the current NarrativePlan (null if not yet inferred). */
export function getNarrativePlan(): NarrativePlan | null {
  return _modeState.plan;
}

/** Programmatically sets the inferred plan (used by fullAutoFlow in Phase 4). */
export function setNarrativePlan(plan: NarrativePlan): void {
  setPhotoModeState({ plan });
}

/**
 * [2026-09-15 사장님 실측] "발행 다 하고 나서 자동으로 다음 글 작성할 수 있게 초기화가
 * 되어야 하는데 안 되네요. 전체 초기화해도 남아 있습니다."
 *
 * resetPhotoModeForNextPost 는 올린 사진과 상황 메모만 비웠다. 정작 지난 글의 **추론 결과**
 * (plan)는 이 모듈 안에 그대로 남아, 사진을 새로 올려도 옛 플랜이 살아 있었다.
 * 화면은 비어 보이는데 상태는 지난 글이라 다음 글에 지난 여행이 섞여 든다.
 *
 * 추론 중이었다면 그 표시도 내린다 — 발행이 끝났는데 "분석 중"이 남아 있으면 안 된다.
 */
export function resetNarrativeState(): void {
  setPhotoModeState({ plan: null, isInferring: false });
  _showReadKind();
}

// ---------------------------------------------------------------------------
// Phase 4: publish button wire-up
// ---------------------------------------------------------------------------

/**
 * Binds the "publish" button in the image-narrative area.
 * When clicked, collects uploaded images + current settings and delegates to
 * executeFullAutoFlow with contentMode === 'image-narrative'.
 *
 * Must be called after initImageNarrativeMode().
 */
export function bindImageNarrativePublish(): void {
  const btn = document.getElementById('image-narrative-publish-btn');
  if (!btn) {
    console.warn('[ImageNarrativeMode] Publish button not found — skipping bind');
    return;
  }

  btn.addEventListener('click', async () => {
    await _handlePublish();
  });
}

/**
 * Generates the article from photos and routes it through the full-auto flow.
 *
 * @param generateOnly When true ("글 생성하기"), stops at the semi-auto editor:
 *   the body lands in the unified edit tabs and images are placed in the image
 *   manager by heading, but nothing is published — the user reviews then publishes
 *   manually. When false ("바로 풀오토 발행"), generates and publishes in one shot.
 */
async function _handlePublish(reviewEdits?: unknown, generateOnly = false): Promise<void> {
  const images = getUploadedImages();
  if (images.length < 3) {
    _showToast('최소 3장 이상의 이미지를 업로드해 주세요.', 'error');
    return;
  }
  if (_modeState.plan && !isReviewComplete()) {
    _showToast('빨간색으로 표시된 항목에 설명을 입력한 뒤 진행해 주세요.', 'error');
    return;
  }

  const edits = reviewEdits ?? Object.fromEntries(getReviewEdits());
  const context = _readPhotoContext();
  const manualTitle = _readManualTitle();

  // Build the formData payload for executeFullAutoFlow
  const formData: Record<string, unknown> = {
    contentMode: 'image-narrative',
    _generateOnly: generateOnly,
    imageNarrative: {
      images: images.map((img) => ({
        imageId: img.id,
        imageBase64: img.base64,
        mimeType: img.mimeType,
      })),
      provider: _modeState.provider,
      mode: _readPhotoKind(),
      context,
      manualTitle,
      searchWord: _readFormField('image-narrative-search-word'),
      plan: _modeState.plan ?? undefined,
      reviewEdits: edits,
    },
    // Carry through any global form settings if available
    category: _readFormField('unified-category'),
    toneStyle: _readFormField('unified-tone-style'),
    targetChars: _readTargetChars(),
  };

  // 클릭 즉시 중앙 진행 모달을 띄운다(추론 시작과 동일한 aiProgressModal — 최소화/FAB 포함).
  // 이전엔 executeFullAutoFlow 내부의 인라인 진행바만 갱신돼 "반응 없음"으로 보였다.
  const progress = _getProgressModal();
  const title = generateOnly ? '📝 사진으로 글 생성 중...' : '🚀 사진으로 글 생성 + 발행 중...';
  const steps = generateOnly
    ? [
        { percent: 15, step: '🖼️ 사진 분석 결과 정리 중...' },
        { percent: 35, step: '✍️ 블로그 글 작성 중...' },
        { percent: 60, step: '🧩 소제목별 이미지 배치 중...' },
        { percent: 82, step: '📋 반자동 편집 탭 구성 중...' },
      ]
    : [
        { percent: 12, step: '🖼️ 사진 분석 결과 정리 중...' },
        { percent: 30, step: '✍️ 블로그 글 작성 중...' },
        { percent: 50, step: '🧩 소제목별 이미지 배치 중...' },
        { percent: 70, step: '🔐 네이버 발행 준비 중...' },
        { percent: 88, step: '📤 네이버 블로그 발행 중...' },
      ];

  try {
    progress?.show?.(title, {
      autoAnimate: true,
      mode: 'custom',
      icon: generateOnly ? '📝' : '🚀',
      initialLog: `사진 ${images.length}장으로 ${generateOnly ? '글을 생성합니다' : '글 생성 후 네이버에 발행합니다'}.`,
      steps,
    });
    await executeFullAutoFlow(formData);
    progress?.complete?.(true, {
      successTitle: generateOnly ? '글 생성 완료' : '발행 완료',
      successIcon: '✅',
      successLog: generateOnly
        ? '반자동 편집 탭과 이미지 관리탭에 배치했습니다. 검토 후 발행하세요.'
        : '네이버 블로그 발행까지 완료했습니다.',
    });
    if (generateOnly) {
      // [2026-08-16] 반자동 발행 배선 — 키워드 반자동 글생성과 동일 상태로 만든다.
      // 이전: 손수 만든 필드 채움만 하고 발행 상태머신(hasGeneratedContent/발행모드)을
      // 안 건드려서, 발행 버튼이 "먼저 글을 생성하세요"로 잠기거나 풀오토 경로로 새던 문제.
      const sc = (window as any).currentStructuredContent;
      try {
        if (sc) fillSemiAutoFields(sc);
        else _populateSemiAutoEditor();
      } catch (e) {
        console.warn('[ImageNarrativeMode] fillSemiAutoFields 실패 — 자체 채움 폴백:', e);
        _populateSemiAutoEditor();
      }

      // 일반 글생성과 동일하게 소제목 분석을 자동 실행 — 이미지 관리탭에 소제목 구조를
      // 채우고 배치된 사진을 본문 소제목별로 정리한다(사용자 보고: 자동 분석 누락).
      try {
        if (sc?.headings?.length) await autoAnalyzeHeadings(sc);
      } catch (e) {
        console.warn('[ImageNarrativeMode] 소제목 자동 분석 실패(무시):', e);
      }

      // 발행 상태머신 동기화: 생성 완료 플래그 + 반자동 모드 선택 + 발행 버튼 활성화.
      try {
        (window as any).markContentGenerated?.();
        for (const selId of ['publish-mode-top-select', 'publish-mode-select']) {
          const sel = document.getElementById(selId) as HTMLSelectElement | null;
          if (sel) sel.value = 'semi-auto';
        }
        (window as any).syncPublishMode?.('semi-auto');
        enableSemiAutoPublishButton();
      } catch (e) {
        console.warn('[ImageNarrativeMode] 발행 상태 동기화 실패(무시):', e);
      }

      const section = document.getElementById('unified-semi-auto-section');
      if (section) section.style.display = 'block';
      section?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      _showToast('글 생성 완료 — 확인 후 [반자동 발행 시작]을 누르면 바로 발행됩니다.', 'info');
    }
  } catch (err) {
    console.error('[ImageNarrativeMode] Flow failed:', err);
    progress?.complete?.(false, {
      failureTitle: generateOnly ? '글 생성 실패' : '발행 실패',
      failureIcon: '❌',
      failureLog: (err as Error).message,
    });
    _showToast(`${generateOnly ? '글 생성' : '발행'} 실패: ${(err as Error).message}`, 'error');
  }
}

/**
 * Fills the standard 반자동 편집 (semi-auto edit) fields from the generated content.
 *
 * The full-auto flow populates the structure preview + title, but the editable
 * body/hashtag fields live in the unified semi-auto section and were left empty
 * for the image-narrative path (only keyword mode wired them). We read the
 * already-built StructuredContent from window.currentStructuredContent and fill
 * body (소제목 + 본문 재구성) + hashtags so the user can review and publish.
 */
function _populateSemiAutoEditor(): void {
  const sc = (window as any).currentStructuredContent;
  if (!sc) return;

  const section = document.getElementById('unified-semi-auto-section');
  if (section) section.style.display = 'block';

  const bodyEl = document.getElementById('unified-generated-content') as HTMLTextAreaElement | null;
  if (bodyEl) {
    const headings = Array.isArray(sc.headings) ? sc.headings : [];
    const blocks: string[] = [];
    if (sc.introduction) blocks.push(String(sc.introduction));
    for (const h of headings) {
      if (h?.title) blocks.push(String(h.title));
      const body = h?.content || h?.summary;
      if (body) blocks.push(String(body));
    }
    if (sc.conclusion) blocks.push(String(sc.conclusion));
    const text = blocks.length > 0 ? blocks.join('\n\n') : String(sc.bodyPlain || sc.content || '');
    if (text.trim()) {
      bodyEl.value = text;
      bodyEl.readOnly = false;
    }
  }

  const tagsEl = document.getElementById('unified-generated-hashtags') as HTMLInputElement | null;
  if (tagsEl && sc.hashtags) {
    tagsEl.value = Array.isArray(sc.hashtags) ? sc.hashtags.join(' ') : String(sc.hashtags);
    tagsEl.readOnly = false;
  }

  section?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function _readFormField(id: string): string | undefined {
  const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
  return el?.value?.trim() || undefined;
}

/** What the person picked in 글 종류; the main process checks the value. */
function _readPhotoKind(): InferenceMode {
  return (_readFormField('image-narrative-kind') as InferenceMode | undefined) ?? 'auto';
}

/** Tells what the photos were taken for. A shop's photos also bring up the button for the shop form. */
function _showReadKind(kind?: InferenceMode): void {
  const row = document.getElementById('image-narrative-kind-row');
  const auto = document.querySelector<HTMLOptionElement>('#image-narrative-kind option[value=""]');
  if (!row || !auto) return;
  row.dataset.readKind = kind ?? '';
  const name = kind ? document.querySelector(`#image-narrative-kind option[value="${kind}"]`)?.textContent : '';
  auto.textContent = name ? `알아서 (${name})` : '알아서';
  _fitNotesToKind();
}

/** A shop is asked for the job, everybody else for the day. */
const PHOTO_WORK_NOTES = {
  label: '이 일에서 겪은 것 · 손님이 한 말',
  placeholder: '사진 번호로 적어 주세요. 예: 1번은 줄눈이 다 떨어져 있던 바닥. 뜯어 보니 방수층이 갈라져 있었음. 방수를 두 번 칠하고 하루 말림. 총 3일 걸림. 원인을 어떻게 찾았는지, 끝나고 나아졌는지, 비슷한 집에 꼭 알려 주고 싶은 것도 적어 주세요.',
} as const;
let _photoDayNotes: { readonly label: string; readonly placeholder: string } | null = null;

function _fitNotesToKind(): void {
  const label = document.getElementById('image-narrative-notes-label');
  const notes = document.getElementById('image-narrative-context-notes') as HTMLTextAreaElement | null;
  if (!label || !notes) return;
  _photoDayNotes ??= { label: label.textContent ?? '', placeholder: notes.placeholder };
  const picked = _readFormField('image-narrative-kind') ?? document.getElementById('image-narrative-kind-row')?.dataset.readKind;
  const shown = picked === 'work' || picked === 'promo' ? PHOTO_WORK_NOTES : _photoDayNotes;
  label.textContent = shown.label;
  notes.placeholder = shown.placeholder;
  const place = document.getElementById('image-narrative-context-place') as HTMLInputElement | null;
  if (place) place.placeholder = picked === 'work' ? '예: 부산 해운대구 아파트' : '예: 강릉 바다';
  // A job is asked for in its own boxes; a box that is already filled in never disappears.
  for (const box of document.querySelectorAll<HTMLElement>('.image-narrative-context-field[data-photo-kind]')) {
    const isFilled = Boolean(box.querySelector('input')?.value.trim());
    box.hidden = !isFilled && (box.dataset.photoKind === 'job') !== (picked === 'work');
  }
}

/** From the shop mode straight to the place where the shop's own photos go in. */
function _openWorkPhotos(): void {
  (window as any).switchGenerationTab?.('image');
  const kind = document.getElementById('image-narrative-kind') as HTMLSelectElement | null;
  if (kind && kind.value !== 'promo') {
    kind.value = 'work';
    kind.dispatchEvent(new Event('change', { bubbles: true }));
  }
  document.getElementById('content-generation-tabs')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function _readTargetChars(): number | undefined {
  const el = document.getElementById('unified-target-chars') as HTMLSelectElement | null;
  if (!el) return undefined;
  const n = parseInt(el.value, 10);
  return Number.isNaN(n) ? undefined : n;
}

function _readPhotoContext(): ImageNarrativeContext | undefined {
  const context: ImageNarrativeContext = {
    timeHint: _readFormField('image-narrative-context-time'),
    mainPeople: _readFormField('image-narrative-context-people'),
    place: _readFormField('image-narrative-context-place'),
    occasion: _readFormField('image-narrative-context-occasion'),
    customerSaid: _readFormField('image-narrative-context-said'),
    hardPart: _readFormField('image-narrative-context-hard'),
    customerAfter: _readFormField('image-narrative-context-after'),
    lessNeeded: _readFormField('image-narrative-context-less'),
    paid: _readFormField('image-narrative-context-paid'),
    notes: _readFormField('image-narrative-context-notes'),
  };
  return Object.values(context).some(Boolean) ? context : undefined;
}
