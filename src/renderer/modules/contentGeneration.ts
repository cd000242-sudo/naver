// ═══════════════════════════════════════════════════════════════════
// ✅ [2026-02-26 모듈화] 콘텐츠 생성/편집 모듈
// renderer.ts에서 추출된 콘텐츠 생성/CTA/반자동 관련 함수들
// ═══════════════════════════════════════════════════════════════════

// ✅ renderer.ts의 전역 변수/함수 참조
import { readHomefeedSeoChoice } from './aiExperienceToggleGate.js';
import { markAutomaticPreviousPostCta } from '../utils/previousPostScope.js';
import { extractSemiAutoHeadingsFromBody } from '../utils/semiAutoHeadingExtractor.js';
import { bodyIsTitlelessReconstruction } from '../utils/semiAutoHeadingExtractor.js';
import { hideAppProgressModal, showAppProgressModal } from '../utils/appProgressModal.js';
import { ensureAgentEngineReady, isAgentEngine } from '../utils/agentModeGuard.js';
import { applyKeywordPrefixToTitle } from '../utils/titleUtils.js';
import { normalizeHashtags } from '../utils/hashtagUtils.js';
import { applyPendingArticleTablesToGeneratedContent } from './articleTableComposer.js';
import { buildRendererContentPolicyContext, matchesTypedKeyword } from '../utils/contentPolicyContext.js';
import { resolveTextModelProfile, isAgentTextProvider } from '../../runtime/modelRegistry.js';
import { mergeCustomPrompt, resolveLewordGenerationKeyword } from '../../contentRequestSections.js';
import type { FillSemiAutoFieldsOptions } from '../types/index.js';
import { resolveArticleTypeHint } from '../../shared/categoryTaxonomy.js';
import { decideKeywordPrefix } from '../../content/keywordTitlePrefixPolicy.js';
import { renderTitleCandidateChips } from './titleCandidateChips.js';
import { collectKeywordHomefeedPhotos } from '../utils/semiAutoImageSearch.js';
import { runIssueEndgameCollect } from './issueCollectMode.js';
import { todayHomeSearchWord } from './todayHomeTitle.js';

declare let currentStructuredContent: any;
declare let generatedImages: any[];
declare let currentPostId: string | null;
declare const ImageManager: any;
declare const toastManager: any;
declare const UnifiedDOMCache: any;
declare function appendLog(msg: string, ...args: any[]): void;
declare function escapeHtml(str: string): string;
declare function updateUnifiedPreview(content: any): void;
declare function updateUnifiedImagePreview(headings: any[], images: any[]): void;
// [v2.10.119] 페러프레이징 후 소제목 분석 + 이미지 관리 동기화용 — headingImageGen.ts:3132 정의됨.
//   같은 renderer.js 번들 내라 런타임에 접근 가능. 일반 글 생성 흐름은 직접 호출 중.
declare function autoAnalyzeHeadings(structuredContent: any): Promise<void>;
declare function displayGeneratedImages(images: any[]): void;
declare function updatePromptItemsWithImages(images: any[]): void;
declare function syncGlobalImagesFromImageManager(): void;
declare function refreshGeneratedPostsList(): void;
declare function saveGeneratedPost(content: any, isUpdate?: boolean, opts?: any): string;
declare function loadGeneratedPosts(): any[];
declare function hydrateImageManagerFromImages(images: any, headings?: any): void;
declare function generateAIContentFromData(data: any): Promise<any>;
declare function showUnifiedProgress(progress: number, title: string, detail?: string): void;
declare function hideUnifiedProgress(): void;
declare function collectFormData(): any;
declare function updateRiskIndicators(...args: any[]): void;
declare function readUnifiedCtasFromUi(): any[];
declare function getScheduleDateFromInput(inputId: string): string | undefined;
declare function isShoppingConnectModeActive(): boolean;

/** [2026-10-21] 발행 화면에서 고른 블로그 계정(account.id) — 그 블로그의 설정 · 성과를 생성에 쓰게 한다. 직접 입력이면 없음. */
function contentGenerationSelectedAccountId(): string | undefined {
  const value = (document.getElementById('main-account-selector') as HTMLSelectElement | null)?.value?.trim();
  return value && /^[\w-]{1,120}$/.test(value) ? value : undefined;
}

// ✅ [v1.4.24] business 모드 — businessInfo 수집 + 사전 검증 (helper)
// ✅ [v1.4.28] window._businessInfo (글로벌 모달 저장값) 우선, 없으면 4-panel 폴백
function collectBusinessInfo(contentMode: string): any {
  if (contentMode !== 'business') return undefined;
  // 글로벌 모달 저장값 우선 (단일 진실)
  const globalInfo = (window as any)._businessInfo;
  if (globalInfo && globalInfo.name) {
    return globalInfo;
  }
  const get = (id: string) => (document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement)?.value?.trim() || undefined;
  // 4가지 ID prefix를 순서대로 시도 (먼저 값이 있는 것을 사용)
  const tryGet = (suffix: string) =>
    get('unified-business-info-' + suffix) ||
    get('continuous-modal-business-info-' + suffix) ||
    get('ma-business-info-' + suffix) ||
    get('business-info-' + suffix);
  const nationwide =
    (document.getElementById('unified-business-service-nationwide') as HTMLInputElement)?.checked ||
    (document.getElementById('continuous-modal-business-service-nationwide') as HTMLInputElement)?.checked ||
    (document.getElementById('ma-business-service-nationwide') as HTMLInputElement)?.checked ||
    (document.getElementById('business-service-nationwide') as HTMLInputElement)?.checked;
  const serviceArea: 'nationwide' | 'regional' = nationwide ? 'nationwide' : 'regional';
  const info = {
    name: tryGet('name'),
    phone: tryGet('phone'),
    kakao: tryGet('kakao'),
    address: tryGet('address'),
    hours: tryGet('hours'),
    region: serviceArea === 'nationwide' ? undefined : tryGet('region'),
    serviceArea,
    extra: tryGet('extra'),
  };
  const missing: string[] = [];
  if (!info.name) missing.push('업체명');
  if (!info.phone && !info.kakao) missing.push('전화번호 또는 카카오톡');
  if (info.serviceArea === 'regional' && !info.region) missing.push('서비스 지역');
  if (missing.length > 0) {
    alert(`🏢 업체 홍보 모드 필수 정보 누락:\n\n• ${missing.join('\n• ')}\n\n발행 전 입력해주세요.`);
    throw new Error(`업체 정보 누락: ${missing.join(', ')}`);
  }
  return info;
}
/**
 * [2026-11-05] 업체 글의 강조 각도를 돌려 붙인다 — 풀오토에만 있던 로테이션을 반자동 · 연속발행에도 건다.
 *   업종 칸 · 키워드로 업종을 정해 맞지 않는 각도(의료의 사례 · 혜택 등)는 돌리지 않는다.
 *   전역 _businessInfo 를 건드리지 않도록 복사본을 돌려준다. 실패하면 각도 없이 진행(백엔드가 업종별 랜덤 각도).
 */
function withBusinessAngle(info: any, keywords: string[]): any {
  if (!info || typeof (window as any).rotateBusinessAngle !== 'function') return info;
  try {
    const angle = (window as any).rotateBusinessAngle(info.name || '', info, keywords.join(' '));
    if (angle) {
      appendLog(`🎯 이번 글 강조 각도: ${angle.label}`);
      return { ...info, promoAngle: angle.label, promoAngleDirective: angle.directive };
    }
  } catch (angleErr) {
    console.warn('[ContentGeneration] 각도 로테이션 실패(기본 진행):', angleErr);
  }
  return info;
}
declare function setKeywordTitleOptionsFromItem(...args: any[]): void;
declare function getProgressModal(): any;
declare function isFullAutoStopRequested(...args: any[]): boolean;
declare function autoSearchAndPopulateImages(...args: any[]): void;

// ✅ [v2.7.97] resolveForceOptionsFromDOM 제거 — 반자동 가드 우회 회귀 차단
//   문제: structuredContent.sourceUrl / fallbackUrl(글생성 URL) / #unified-source-url 등
//         "글 생성용 URL"을 이미지 수집 옵트인으로 오인 → 반자동 체크박스 OFF 상태에서도
//         이미지 수집이 무단 실행됨.
//   해결: 명시적 외부 옵트인(_publishForceOptions, 연속/다계정에서 주입)만 가드 우회 허용.
//         반자동은 #semi-auto-collect-images-on-generate 체크박스가 단일 권한 게이트.
//         풀오토/다계정은 자체 파이프라인(fullAutoFlow / multiAccountManager)에서 직접 수집.
declare let aiProgressModal: any;
declare function normalizeReadableBodyText(text: string): string;
declare function startAutosave(): void;
declare function startAutoBackup(): void;
declare function syncIntegratedPreviewFromInputs(): void;
declare const EnhancedApiClient: any;
declare function generateAutoCTA(...args: any[]): any;
declare function isPaywallPayload(payload: any): boolean;
declare function activatePaywall(...args: any[]): void;
declare function getReviewHeadingSeed(...args: any[]): any;
declare function applyReviewHeadingPrefix(...args: any[]): void;

const CONTENT_GENERATION_TIMEOUT_MS = 360000;
// [2026-09-03] Subscription CLI engines (Claude Code / Codex / Antigravity) run the CLI's own
//   reasoning loop over a ~65K-char prompt; a 12K-char probe answered in 144s, the real prompt takes
//   longer. The 6-minute cap aborted every such post before it finished (twice, retry included).
//   API engines keep the 6-minute cap.
// [2026-09-04 사장님 결정] 품질 미달 시 재생성 1회가 붙으면 Claude Code 는 2편 분량(최대 9분×2)이라 15분을 넘긴다 → 30분.
const AGENT_CONTENT_GENERATION_TIMEOUT_MS = 1800000;
const resolveContentGenerationTimeoutMs = (generator: string): number =>
  (isAgentEngine(String(generator || '')) ? AGENT_CONTENT_GENERATION_TIMEOUT_MS : CONTENT_GENERATION_TIMEOUT_MS);
const CONTENT_GENERATION_RETRY_COUNT = 0;
const CONTENT_GENERATION_RETRY_NOTICE = '응답이 6분 이상 지연되면 진행 중인 요청을 중단합니다. 같은 요청을 중복으로 다시 보내지 않으니 안심하세요.';

// [2026-06-30] 모달/진행 로그에 실제 사용 엔진을 정확히 표기 (raw 'agent-codex' → '에이전트 (Codex 구독)').
function engineLabel(generator: string): string {
  const map: Record<string, string> = {
    'agent-codex': '에이전트 · 코덱스(Codex)',
    'agent-claude': '에이전트 · 클로드 코드(Claude Code)',
    'agent-gemini': '에이전트 · 제미나이(Gemini)',
    'muse-web': 'Muse 웹',
    'muse-code': 'Muse Code',
    gemini: 'Gemini',
    openai: 'OpenAI',
    claude: 'Claude',
    perplexity: 'Perplexity',
  };
  return map[generator] || generator;
}

/**
 * Human-readable label of the ACTUAL text model in use, for progress logs.
 * Reads the selected model radio (SSOT selector) and resolves it through the
 * same model registry the main process uses, so the log shows e.g.
 * "GPT-5.6 Luna" / "Gemini 3.1 Flash-Lite" instead of only the provider.
 * Falls back to the coarse provider label if resolution is unavailable.
 */
function selectedModelLabel(generator: string): string {
  try {
    const selected = (
      document.querySelector('input[name="primaryGeminiTextModel"]:checked') as HTMLInputElement | null
    )?.value?.trim();
    if (selected && isAgentTextProvider(selected)) return engineLabel(generator);
    if (selected) {
      const profile = resolveTextModelProfile(selected);
      return profile.displayName || engineLabel(generator);
    }
  } catch {
    // Unsupported/blank selector → fall through to provider label.
  }
  return engineLabel(generator);
}

function appendContentGenerationRetryNotice(activeModal?: any): void {
  appendLog(`🔁 ${CONTENT_GENERATION_RETRY_NOTICE}`);
  if (activeModal?.addLog) activeModal.addLog(`🔁 ${CONTENT_GENERATION_RETRY_NOTICE}`);
}

/**
 * The title field shows in every mode and its value stays on screen, so only a generation pressed on the URL tab
 * (fromUrlTab) or a shopping-connect run reads it; keyword / continuous / multi-account generations must not.
 */
export function readManualTitleOverrideForContent(contentMode?: string, fromUrlTab = false): string | undefined {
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

function applyManualTitleOverrideToContent(structuredContent: any, manualTitle?: string): void {
  const title = String(manualTitle || '').trim();
  if (!structuredContent || !title) return;
  structuredContent.title = title;
  structuredContent.selectedTitle = title;
  structuredContent.manualTitleLocked = true;
  structuredContent.manualTitleValue = title;
  structuredContent.titleAlternatives = [title];
  structuredContent.titleCandidates = [{ text: title, score: 100, reasoning: '사용자 지정 제목' }];
}

/** Swaps the semi-auto title for one of the generator's other candidates (chip click). */
function applyTitleCandidate(nextTitle: string): void {
  const title = String(nextTitle || '').trim();
  const titleInput = document.getElementById('unified-generated-title') as HTMLInputElement | null;
  if (!title || !titleInput) return;
  titleInput.value = title;
  // Preview sync + image-tab title mirror both listen for 'input'.
  titleInput.dispatchEvent(new Event('input', { bubbles: true }));
  const sc = (window as any).currentStructuredContent;
  if (sc) {
    sc.selectedTitle = title;
    sc.title = title;
    if (sc._postId) {
      try {
        saveGeneratedPost(sc, true);
      } catch (err) {
        console.warn('[TitleCandidate] 저장 글 제목 갱신 실패:', err instanceof Error ? err.message : err);
      }
    }
    renderTitleCandidateChips(sc, applyTitleCandidate);
  }
  appendLog(`📝 제목 후보 적용: "${title}"`);
}

// ✅ [2026-03-14] 강화된 키워드 중복 제거 공통 함수
// 키워드와 AI 생성 제목 사이의 중복을 5단계로 제거:
// 1. 정규화 (따옴표/특수문자 제거) 버전으로 매칭
// 2. 전체 구문 regex 제거
// 3. 개별 단어 순서 앞부분 제거
// 4. 겹치는 접미사/접두사 감지 (키워드 뒤쪽 단어 = 제목 앞쪽 단어)
// 5. 잔여 구두점/공백 정리
/**
 * [2026-09-08] 개인 프롬프트를 UI 에서 읽는 단일 창구.
 *
 * #custom-prompt-input 은 모달이 모드별 localStorage 값을 실어 두는 hidden textarea 다
 * (체크 OFF 면 빈 값). #unified-custom-prompt 는 구버전 호환 폴백이다.
 * 경로마다 따로 읽다가 URL 경로에서는 아예 빠져 있었다 — 한 곳에서 읽는다.
 */
/**
 * [2026-09-15 사장님 요청] 맨 앞 요약표를 넣을지 — 화면 체크박스 하나에서만 읽는다.
 *
 * 사장님이 본 발행글의 첫 표가 내부 진단값으로 채워져 있었다("검색 결과를 수집하지 못했습니다",
 * "Google News 주제 불일치 유사도 5%"). 그 원인은 따로 막았지만, 표 자체를 끌 수 있어야 한다는 요청이다.
 *
 * 읽는 곳을 함수 하나로 모은다 — 생성 호출부가 세 곳이라 각자 읽으면 한 곳이 빠져도 조용히 무시된다
 * (이 파일 위쪽에 같은 사고가 주석으로 남아 있다). 체크박스가 없으면 켠 것으로 본다 = 기존 동작.
 */
export function readSummaryTableOptionFromUi(): boolean {
  const el = document.getElementById('unified-summary-table') as HTMLInputElement | null;
  return el ? el.checked === true : true;
}

function readCustomPromptFromUi(): string | undefined {
  const unified = (document.getElementById('custom-prompt-input') as HTMLTextAreaElement | null)?.value?.trim();
  /*
   * [2026-10-22] 개인 프롬프트가 있으면 요청사항을 버리던 결함 — 이제 둘 다 싣는다(개인 프롬프트 · 항목 값이 앞).
   * 연속발행 항목 값엔 큐 저장 때 요청사항이 이미 합쳐져 있어 mergeCustomPrompt 가 두 번 붙이지 않는다.
   */
  const extraRequest = (document.getElementById('unified-extra-request') as HTMLTextAreaElement | null)?.value?.trim();
  if (unified) return mergeCustomPrompt(unified, extraRequest) || undefined;
  /*
   * [2026-09-12] 단일 생성 화면의 "추가 요청사항". 배선은 이미 있었는데 입력창이 없었다 —
   * 연속발행 모달에만 있었고, 통합 화면의 입력창은 사용자정의 모드에서만 보였다.
   *
   * 순서: 항목별(연속발행이 hidden 으로 실어 둔 값) → 이 화면의 요청사항 → 구버전 폴백.
   * 연속발행 중에는 위 hidden 이 항목 값을 들고 있으므로 큐가 지정한 것이 그대로 이긴다.
   */
  if (extraRequest) return extraRequest;
  const legacy = (document.getElementById('unified-custom-prompt') as HTMLTextAreaElement | null)?.value?.trim();
  return legacy || undefined;
}

/**
 * 요청사항은 이번 글에만 적용한다 — 저장하지 않고 생성이 끝나면 비운다.
 * 지난 요청이 다음 글에 조용히 따라붙는 사고를 막는다(사장님 결정 2026-09-12).
 */
export function clearExtraRequestAfterGeneration(): void {
  const el = document.getElementById('unified-extra-request') as HTMLTextAreaElement | null;
  if (el && el.value) el.value = '';
}

/**
 * 새 글 생성을 시작할 때 반자동편집 필드를 비운다.
 *
 * [2026-09-17] 미리보기에는 새 글이 뜨는데 반자동편집 칸에는 이전 글이 그대로
 * 남아 있었다. 생성 시작 블록이 이미지·postId·전역 상태는 비우면서 화면 입력칸만
 * 빠뜨렸고, fillSemiAutoFields 는 생성이 끝나야 값을 덮는다. 그래서 생성 중이거나
 * 실패하면 이전 글이 계속 보이고, 그걸 새 글로 알고 발행할 위험이 있었다.
 * (풀오토 경로에는 같은 초기화가 이미 들어 있다 — fullAutoFlow 의 prevTitleInput)
 */
export function clearSemiAutoFieldsBeforeGeneration(): void {
  for (const id of ['unified-generated-title', 'unified-generated-content',
                    'unified-generated-hashtags']) {
    const el = document.getElementById(id) as
      HTMLInputElement | HTMLTextAreaElement | null;
    if (el) el.value = '';
  }
  (window as any).updatePublishButtonVisibility?.();
}

function cleanKeywordFromTitle(keyword: string, title: string): string {
  let cleaned = title.trim();

  // 정규화 함수: 따옴표, 콤마, 특수문자를 제거하여 순수 텍스트만 남김
  const normalize = (s: string) => s.replace(/[''"""\u2018\u2019\u201C\u201D,，·\-–—:：;；!！?？()\[\]「」『』\s]+/g, ' ').trim().toLowerCase();

  const kwNorm = normalize(keyword);
  const titleNorm = normalize(cleaned);

  // 1단계: 정규화된 전체 키워드가 제목에 포함되어 있으면 제거
  if (titleNorm.includes(kwNorm)) {
    // 정규화된 키워드 단어들로 원문에서 연속 구간 찾아 제거
    const kwNormWords = kwNorm.split(/\s+/).filter(w => w.length > 0);
    const titleWords = cleaned.split(/\s+/);
    const titleNormWords = titleWords.map(w => normalize(w));

    // 연속 매칭 구간 찾기
    for (let start = 0; start <= titleNormWords.length - kwNormWords.length; start++) {
      let match = true;
      for (let j = 0; j < kwNormWords.length; j++) {
        if (!titleNormWords[start + j].includes(kwNormWords[j]) &&
          !kwNormWords[j].includes(titleNormWords[start + j])) {
          match = false;
          break;
        }
      }
      if (match) {
        // 매칭된 구간 제거
        titleWords.splice(start, kwNormWords.length);
        cleaned = titleWords.join(' ');
        break;
      }
    }
  } else {
    // 2단계: 원문 그대로 regex 제거 시도
    const kwEscaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    cleaned = cleaned.replace(new RegExp(kwEscaped, 'gi'), '').trim();
  }

  // 3단계: 키워드 단어들이 제목 앞부분에 순서대로 나오면 제거
  const kwWords = keyword.split(/[\s,]+/).filter(w => w.length > 0);
  if (kwWords.length > 1) {
    let titleWords = cleaned.split(/\s+/).filter(w => w.length > 0);
    let removeCount = 0;
    const kwNormWords = kwWords.map(w => normalize(w));
    const tNormWords = titleWords.map(w => normalize(w));
    for (let i = 0; i < kwNormWords.length && i < tNormWords.length; i++) {
      if (tNormWords[i].includes(kwNormWords[i]) || kwNormWords[i].includes(tNormWords[i])) {
        removeCount++;
      } else {
        break;
      }
    }
    if (removeCount > 0) {
      titleWords = titleWords.slice(removeCount);
      cleaned = titleWords.join(' ');
    }
  }

  // 4단계: 겹치는 접미사/접두사 감지 및 제거
  // 키워드의 끝 N 단어가 제목의 처음 N 단어와 겹치면 제목에서 그 부분 제거
  // 예: keyword="이소나, 남편 강상준과 국악 공연서 만난 인연"
  //     title="남편 강상준과 국악 공연서 시작된 7년 인연"
  //     → "남편 강상준과 국악 공연서"가 겹침 → 제거
  if (kwWords.length > 1) {
    let titleWords = cleaned.split(/\s+/).filter(w => w.length > 0);
    if (titleWords.length > 0) {
      const kwNormWords = kwWords.map(w => normalize(w));
      const tNormWords = titleWords.map(w => normalize(w));

      // 키워드 뒤에서 1개씩 증가하며 제목 앞쪽과 매칭
      let bestOverlap = 0;
      for (let overlap = 1; overlap <= Math.min(kwNormWords.length, tNormWords.length); overlap++) {
        let allMatch = true;
        for (let j = 0; j < overlap; j++) {
          const kwIdx = kwNormWords.length - overlap + j;
          if (!tNormWords[j].includes(kwNormWords[kwIdx]) && !kwNormWords[kwIdx].includes(tNormWords[j])) {
            allMatch = false;
            break;
          }
        }
        if (allMatch) {
          bestOverlap = overlap;
        }
      }
      if (bestOverlap >= 2) {
        // 2단어 이상 겹치면 제거 (1단어는 우연의 일치 가능성이 높으므로 제외)
        titleWords = titleWords.slice(bestOverlap);
        cleaned = titleWords.join(' ');
      }
    }
  }

  // 5단계: 잔여 구두점/공백 정리
  cleaned = cleaned
    .replace(/^[,\s·\-–—:：;；!！?？()\[\]「」『』]+/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return cleaned;
}

// ✅ [2026-03-07] URL 스크래핑 시 원본 블로거 메타데이터 제거
function sanitizeScrapedContent(content: any): void {
  if (!content) return;
  // 블로거 메타데이터/출처 패턴
  const metaPatterns = [
    /(?:작성자|글쓴이|by|출처|ⓒ|저작권|Copyright)\s*[:：]?\s*[^\n,]{2,30}/gi,
    /블로그\s*(?:홈|메인|바로가기)/gi,
    /(?:이웃추가|팬하기|구독하기|공감\s*\d*)/gi,
    /(?:댓글\s*\d+|공감\s*\d+|조회\s*\d+)/gi,
    /(?:네이버|Naver)\s*블로그/gi,
    /blog\.naver\.com\/[a-zA-Z0-9_]+/gi,
  ];
  const fieldsToClean = ['bodyPlain', 'bodyHtml', 'introduction', 'conclusion'];
  for (const field of fieldsToClean) {
    if (content[field] && typeof content[field] === 'string') {
      for (const p of metaPatterns) {
        content[field] = content[field].replace(p, '').trim();
      }
    }
  }
  // headings 내부 본문도 정리
  if (Array.isArray(content.headings)) {
    for (const h of content.headings) {
      if (h.content && typeof h.content === 'string') {
        for (const p of metaPatterns) {
          h.content = h.content.replace(p, '').trim();
        }
      }
    }
  }
}

// [Phase 1-1/v2.11.0] 콘텐츠 생성/페러프레이징/글 불러오기 공통 post-processing 파이프라인.
//   배경: D3 진단 — paraphraseContent가 generateContent의 post-processing 공유 안 함 → 5연속 fix.
//   v2.10.117~122에서 누락된 단계를 *하나씩* 추가하다가 5번 fix 반복.
//   해결: 단일 함수 — 모든 호출자가 *동일* 파이프라인 실행 → 누락 영구 차단.
// 단계:
//   1. 글로벌 상태 업데이트 (currentStructuredContent + window mirror)
//   2. saveGeneratedPost (forceNew 옵션으로 중복 방지 우회 가능)
//   3. updateUnifiedPreview (섹션 표시)
//   4. updateUnifiedImagePreview (headings 있으면)
//   5. autoAnalyzeHeadings (headings 있으면 — AI API 호출 비용)
//   6. image-title input 자동 채움
//   7. posts-list-content 펼치기 (접힘 상태 해제)
//   8. markContentGenerated (발행 버튼 활성화)
//   9. refreshGeneratedPostsList
// 호출자:
//   - generateContentFromUrl (선택적 — 기존 분산 코드 유지하면 중복 위험)
//   - paraphraseContent (✓ v2.11.0에서 통합)
//   - postListUI 글 불러오기 (✓ v2.11.0에서 통합)
export function rebuildHeadingsFromPreferredBody(structuredContent: any): void {
  if (!structuredContent || typeof structuredContent !== 'object') return;

  /*
   * [2026-09-09 사장님] "붙여넣기하면 소제목을 알아서 분석하지만 내 의도와 다른 내용을
   * 소제목으로 지정해놨더라고." — 사용자가 직접 정한 소제목은 휴리스틱이 덮으면 안 된다.
   * 손을 댄 순간부터 본문의 "## " 표기가 진실이고, 추측은 물러난다.
   */
  if (structuredContent.headingsLockedByUser === true) {
    console.log('[Headings] 사용자가 지정한 소제목 — 자동 재추출 건너뜀');
    return;
  }
  const body = String(structuredContent.bodyPlain || structuredContent.content || '').trim();
  if (!body) return;

  // [2026-08-23] 본문은 AI 소제목으로부터 합성된다(제목 줄 + 빈 줄 + 내용을 이어붙인다). 그래서 AI
  //   소제목이 본문에 그대로 들어 있으면 이미 일치하고, 휴리스틱으로 다시 뽑을 이유가 없다.
  //   실측: 정중형 어미로 끝나는 소제목("전환하면 실적이 그대로 인정돼요")은 추출기가 문장으로
  //   보고 버려서, AI가 준 5개 중 1개가 통째로 사라지고 그 본문이 앞 섹션에 흡수됐다.
  //   페러프레이징 프롬프트가 구어체 소제목을 요구하므로 이 손실은 상시 발생한다.
  const aiTitles: string[] = (Array.isArray(structuredContent.headings) ? structuredContent.headings : [])
    .map((heading: any) => String(heading?.title || '').trim())
    .filter((title: string) => title.length > 0);
  if (aiTitles.length > 0 && aiTitles.every((title: string) => body.includes(title))) return;

  const extracted = extractSemiAutoHeadingsFromBody(body);
  // 추출이 실패하면 기존 소제목을 유지한다. 빈 배열로 덮으면 미리보기·소제목 분석·이미지
  // 배치가 한꺼번에 죽는다(사용자 보고: "소제목/본문 미리보기가 사라짐").
  if (extracted.length === 0) return;
  structuredContent.headings = extracted.map((heading) => ({
    title: heading.title,
    content: heading.content,
    prompt: heading.prompt || heading.title,
    source: 'paraphrase:body-heading',
  }));
}

/*
 * [2026-09-12 사장님 요청] "반자동 편집에 붙여넣기가 되면 이미지관리탭 콘텐츠 입력 제목
 * 필드에 자동으로 제목이 들어가도록."
 *
 * 자동 입력 자체는 있었다(생성 후처리 6단계). 붙여넣기에서 안 채워진 이유는 그 시점의
 * structuredContent.selectedTitle 이 비어 있기 때문이다 — 붙여넣기는 본문만 들어오고 제목은
 * 편집 화면의 입력칸에 있다. 그래서 화면 제목칸을 폴백으로 두고, 제목이 바뀌면 따라가게 한다.
 */
export function syncImageTabTitle(preferredTitle?: string): void {
  try {
    const target = document.getElementById('image-title') as HTMLInputElement | null;
    if (!target) return;
    const fromEditor = (document.getElementById('unified-generated-title') as HTMLInputElement | null)?.value?.trim() || '';
    const fromState = String((window as any).currentStructuredContent?.selectedTitle || '').trim();
    const title = String(preferredTitle || '').trim() || fromEditor || fromState;
    if (!title || target.value === title) return;
    target.value = title;
    // 다른 모듈이 input 을 듣고 있을 수 있다.
    try { target.dispatchEvent(new Event('input', { bubbles: true })); } catch { /* 무시 */ }
  } catch { /* 화면 갱신 실패는 생성을 막지 않는다 */ }
}

/** 편집 화면 제목칸이 바뀌면 이미지 탭 제목을 따라가게 한다. 한 번만 배선한다. */
export function initImageTabTitleMirror(): void {
  const titleInput = document.getElementById('unified-generated-title') as HTMLInputElement | null;
  if (!titleInput || titleInput.dataset.imageTitleMirror === 'on') return;
  titleInput.dataset.imageTitleMirror = 'on';
  titleInput.addEventListener('input', () => syncImageTabTitle());
  syncImageTabTitle();
}

export async function applyContentPostProcessing(
  structuredContent: any,
  opts?: {
    source?: 'generate' | 'paraphrase' | 'load';
    forceNew?: boolean;
    skipAnalyze?: boolean; // load 시 generateContent에서 이미 분석된 경우 중복 방지
  },
): Promise<void> {
  const source = opts?.source || 'generate';
  const log = (msg: string) => console.log(`[postProcess:${source}] ${msg}`);

  // [2026-09-12] 글이 실제로 나온 뒤에만 요청사항을 비운다 — 실패하면 적은 글이 남아 있어야 한다.
  //   불러오기(load)는 생성이 아니므로 건드리지 않는다.
  if (source !== 'load') clearExtraRequestAfterGeneration();

  // 1. 글로벌 상태
  try {
    currentStructuredContent = structuredContent;
    (window as any).currentStructuredContent = structuredContent;
  } catch (e) { console.warn(`[postProcess:${source}] state 실패:`, e); }

  // 2. 글 목록 저장
  try {
    const savedId = saveGeneratedPost(structuredContent, false, opts?.forceNew ? ({ forceNew: true } as any) : undefined);
    log(`saveGeneratedPost id=${savedId}`);
  } catch (e) { console.warn(`[postProcess:${source}] save 실패:`, e); }

  // 3. 통합 미리보기 섹션 표시
  try {
    updateUnifiedPreview(structuredContent);
  } catch (e) { console.warn(`[postProcess:${source}] preview 실패:`, e); }

  // 4. 통합 이미지 미리보기 (headings 있으면 일반 흐름 재사용)
  try {
    const headings = Array.isArray(structuredContent.headings) ? structuredContent.headings : [];
    if (headings.length > 0) {
      // [2026-09-11] 번들 스코프 함수다 — window 에는 없다. window 로 찾던 동안 이 경로의
      //   이미지 미리보기가 조용히 건너뛰어졌다.
      if (typeof updateUnifiedImagePreview === 'function') updateUnifiedImagePreview(headings, []);
    } else {
      // headings 없으면 (페러프레이징 plain body) bodyPlain 직접 표시
      const integratedPreview = document.getElementById('unified-integrated-preview');
      const body = String(structuredContent.bodyPlain || structuredContent.content || '').trim();
      if (integratedPreview && body) {
        const safe = body.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        integratedPreview.innerHTML = `<div style="padding: 0.5rem; line-height: 1.7; white-space: pre-wrap; color: var(--text-strong); font-size: 0.95rem;">${safe}</div>`;
      }
    }
  } catch (e) { console.warn(`[postProcess:${source}] imagePreview 실패:`, e); }

  // 5. 소제목 분석 (headings 있고 skipAnalyze 아닌 경우)
  if (!opts?.skipAnalyze && Array.isArray(structuredContent.headings) && structuredContent.headings.length > 0) {
    try {
      log('autoAnalyzeHeadings 시작');
      await autoAnalyzeHeadings(structuredContent);
      log('autoAnalyzeHeadings 완료');
    } catch (e) { console.warn(`[postProcess:${source}] analyze 실패:`, e); }
  }

  // 6. 이미지 관리 탭 제목 자동 입력
  syncImageTabTitle(structuredContent?.selectedTitle);

  // 7. 글 목록 펼치기
  try {
    const postsContent = document.getElementById('posts-list-content');
    if (postsContent && postsContent.style.display === 'none') {
      postsContent.style.display = 'block';
    }
  } catch { /* ignore */ }

  // 8. 발행 버튼 활성화
  try {
    const markFn = (window as any).markContentGenerated;
    if (typeof markFn === 'function') {
      markFn();
    } else {
      enableSemiAutoPublishButton();
      enableFullAutoPublishButton();
    }
  } catch { /* ignore */ }

  // 9. 글 목록 새로고침
  try {
    refreshGeneratedPostsList();
  } catch (e) { console.warn(`[postProcess:${source}] refresh 실패:`, e); }

  // 10. Risk indicators (AI detection, SEO score, legal risk, daily recommendation)
  //     generateContentFromUrl and generateContentFromKeywords call updateRiskIndicators
  //     directly. paraphraseContent reaches this function instead, so the call must
  //     live here to ensure all three entry points update the summary bar.
  try {
    updateRiskIndicators(structuredContent);
    log('updateRiskIndicators 완료');
  } catch (e) { console.warn(`[postProcess:${source}] riskIndicators 실패:`, e); }
}

// ✅ [SPEC-KEYWORD-ENDGAME Phase 2-B] 블루오션 자동선정 (옵트인) — 토글이 켜져 있으면 메인키워드의
//   경쟁 낮은 연관어를 서브키워드로 keywordList에 추가한다(Mode A: 메인 유지, 주제 안 바뀜).
//   광고 API 없어도 Tier 2로 저경쟁 롱테일 선정(keywordAnalyzer). 선정에 ~5~10초 걸려 기본 OFF,
//   실패해도 생성은 계속. URL/키워드 두 생성 경로가 공유한다.
async function augmentKeywordListWithBlueOcean(keywordList: string[]): Promise<void> {
  const toggle = document.getElementById('blueocean-auto-select') as HTMLInputElement | null;
  if (!toggle?.checked || keywordList.length === 0) return;
  try {
    appendLog('🌊 블루오션 키워드 자동선정 중... (경쟁 낮은 연관어 탐색, 잠시 소요)');
    const bo = await (window.api as any).findBlueOceanKeywords?.(keywordList[0], 3);
    const picked: string[] = (bo?.success && Array.isArray(bo.keywords))
      ? bo.keywords.map((k: any) => String(k?.keyword || '').trim()).filter(Boolean)
      : [];
    const before = keywordList.length;
    for (const kw of picked) {
      if (kw && !keywordList.some(existing => existing.toLowerCase() === kw.toLowerCase())) {
        keywordList.push(kw);
      }
    }
    if (keywordList.length > before) {
      appendLog(`✅ 블루오션 서브키워드 ${keywordList.length - before}개 추가: ${keywordList.slice(before).join(', ')}`);
    } else {
      appendLog('ℹ️ 블루오션 후보 없음 — 메인키워드로 진행 (광고 API 설정 시 정확도 상승)');
    }
  } catch (e) {
    appendLog(`⚠️ 블루오션 자동선정 건너뜀(생성 계속): ${(e as Error).message}`);
  }
}

/** Last step of a finished draft (keyword or address): collect its photos when the owner ticked the box, then close the dialog. */
async function finishDraftWithPhotos(draft: Parameters<typeof collectKeywordHomefeedPhotos>[0], title: string): Promise<void> {
  // The collector reuses this progress dialog. Never schedule a delayed close
  // over its consent, vision choice or live progress. The draft is already saved.
  let handedOff = false;
  try {
    await collectKeywordHomefeedPhotos(draft, {
      run: runIssueEndgameCollect,
      log: appendLog,
      hide: () => {
        syncImageTabTitle(title);
        aiProgressModal.hide?.();
        handedOff = true;
      },
    });
  } catch {
    appendLog('⚠️ 글은 생성됐지만 사진 수집을 완료하지 못했습니다. 이미지 관리에서 다시 시도해 주세요.');
  }
  if (!handedOff && !draft.suppressModal && aiProgressModal.hide) {
    setTimeout(() => aiProgressModal.hide(), 1500);
  }
}

export async function generateContentFromUrl(
  url: string,
  keywordsOverride?: string,
  toneOverride?: string,
  suppressModal?: boolean,
  contentModeOverride?: string,
  articleTypeOverride?: string,
  useUrlTabTitle?: boolean // true = pressed on the URL tab: read its title field in every content mode
): Promise<void> {
  // ✅ 기존 콘텐츠 및 이미지 완전 초기화 (이전 글 데이터 충돌 방지)
  clearSemiAutoFieldsBeforeGeneration(); // 화면 입력칸도 함께 비운다 (이전 글 잔존 방지)
  appendLog('🔄 기존 콘텐츠를 초기화하고 새로운 콘텐츠를 생성합니다...');
  currentStructuredContent = null;
  (window as any).currentStructuredContent = null;
  generatedImages = [];
  (window as any).generatedImages = []; // ✅ [2026-01-21] 연속 발행용 이미지 변수도 초기화
  (window as any).imageManagementGeneratedImages = [];
  ImageManager.clear(); // ✅ ImageManager 초기화 (이전 글의 이미지 매핑 제거)
  currentPostId = null; // 새 URL 글이 이전 글을 덮어쓰지 않도록 편집 ID 초기화
  // ✅ [v2.10.26] 글생성 취소 플래그 초기화 (이전 취소 상태 잔존 방지)
  (window as any)._contentGenerationCancelled = false;
  // ✅ 활성 모달 결정 (suppressModal이면 메인 진행 모달 사용, 아니면 개별 모달)
  const activeModal: any = suppressModal ? getProgressModal() : aiProgressModal;

  // ✅ AI 글생성 진행률 모달 표시 (suppressModal이 아닐 때만)
  if (!suppressModal) {
    const contentGenSteps = [
      { percent: 10, step: '📝 키워드 분석 중...' },
      { percent: 25, step: '🔍 경쟁 블로그 분석 중...' },
      { percent: 45, step: '✍️ AI 글 작성 중...' },
      { percent: 70, step: '📄 콘텐츠 구조화 중...' },
      { percent: 85, step: '🔗 내부링크 삽입 중...' },
      { percent: 95, step: '✨ 글 마무리 중...' },
    ];

    aiProgressModal.show('🔄 AI 글 생성 중...', {
      autoAnimate: true,
      icon: '📝',
      initialLog: `URL: ${url.substring(0, 60)}${url.length > 60 ? '...' : ''}`,
      steps: contentGenSteps
    });
  }

  // ✅ 로그는 항상 활성 모달에 기록 (풀오토 시에도 진행상황 보이도록)
  if (activeModal.addLog) activeModal.addLog('🔄 URL 크롤링 시작...');

  // ✅ 진행률 표시 시작
  showUnifiedProgress(0, '🔄 URL 크롤링 시작...', `URL: ${url.substring(0, 50)}...`);
  appendLog('🔄 URL에서 콘텐츠 크롤링 및 AI 글 생성 시작...');

  // ✅ UI에서 선택된 생성기 사용 (UnifiedDOMCache에서 가져옴)
  const generator = UnifiedDOMCache.getGenerator();
  console.log(`[Unified] 사용할 AI 엔진: ${generator}`);
  // ✅ [v2.11.139] 진행 로그에 실제 사용 모델을 시작 시점부터 표기 (사용자 요청)
  if (activeModal.addLog) activeModal.addLog(`🧠 사용 모델: ${selectedModelLabel(generator)}`);
  // ✅ 에이전트 모드 사전 가드 — 미설치/미로그인이면 차단형 모달 후 중단 (silent 폴백 없음)
  if (!(await ensureAgentEngineReady(generator))) { try { hideUnifiedProgress(); } catch { /* ignore */ } return; }
  const targetAge = 'all'; // 고정

  // ✅ Override 우선 사용
  const toneStyle = toneOverride || (window as any)._toneOverride || UnifiedDOMCache.getToneStyle();
  const contentMode = contentModeOverride || (document.getElementById('unified-content-mode') as HTMLInputElement)?.value || 'seo';
  let articleType = articleTypeOverride || (document.getElementById('unified-article-type') as HTMLSelectElement)?.value || 'general';
  // ✅ 쇼핑커넥트 모드일 때 글형식 선택 UI에서 articleType 읽기
  if (isShoppingConnectModeActive()) {
    const scFormat = (document.getElementById('shopping-connect-review-format') as HTMLSelectElement)?.value;
    if (scFormat) articleType = scFormat;
  }

  const minChars = parseInt((document.getElementById('unified-min-chars') as HTMLInputElement)?.value) || 2000;

  const keywordInputEl = document.getElementById('unified-keywords') as HTMLInputElement;
  // ✅ [2026-03-15 FIX] keywordsOverride가 URL이면 무시 (제목/이미지에 URL 각인 방지)
  const rawKeywordsOverride = (keywordsOverride ?? '');
  const safeKeywordsOverride = /^https?:\/\//i.test(rawKeywordsOverride) ? '' : rawKeywordsOverride;
  const keywords = (safeKeywordsOverride || keywordInputEl?.value)?.trim() || '';
  if (keywordInputEl && safeKeywordsOverride) {
    keywordInputEl.value = safeKeywordsOverride;
  }
  const keywordList = keywords ? keywords.split(',').map(k => k.trim()).filter(k => k.length > 0) : [];
  await augmentKeywordListWithBlueOcean(keywordList);

  // ✅ [2026-07-25] 사용자 후킹 도입부 (선택, 최대 3줄·글자수 제한 없음). 개행 보존 —
  // 줄 분리/자르기의 최종 정규화는 main측 contentHookIntroPolicy가 담당.
  const hookInputEl = document.getElementById('unified-hook-sentence') as HTMLTextAreaElement | null;
  const hookHint = (hookInputEl?.value || '').replace(/\r\n/g, '\n').trim().slice(0, 1500) || undefined;

  // ✅ 리뷰형/정보형 선택 확인
  const selectedContentType = (window as any).selectedContentType || 'info';
  const isReviewType = selectedContentType === 'review';

  // articleType -> Korean category hint (single source of truth).
  // A slug missing from the map yields '', which leaves source.categoryHint as
  // sourceAssembler's keywords[0] fallback (main.ts:5776 guards with `if`).
  const categoryHint = resolveArticleTypeHint(articleType);
  const manualTitleOverride = readManualTitleOverrideForContent(contentMode, useUrlTabTitle);
  if (manualTitleOverride) appendLog(`📌 입력한 제목으로 고정합니다: ${manualTitleOverride}`);
  const businessInfo = withBusinessAngle(collectBusinessInfo(contentMode), keywordList);
  // [2026-08-05] SEO·홈판에도 경험 메모를 연다(선택형).
  //   13개 카테고리 프롬프트가 "사용자 메모가 있을 때만 1인칭"을 계약하는데,
  //   메모를 받을 경로가 쇼핑커넥트뿐이라 SEO·홈판에서는 영구히 거짓인 조건이었다.
  //   뒷단은 이미 열려 있다 — main.ts 는 모드 조건 없이 받아 rawText 에
  //   "=== 작성자 직접 사용 메모 ===" 마커로 덧붙이고, evidenceIntegrity 도 그 마커를
  //   1차 경험으로 인정한다. 막고 있던 것은 이 게이트뿐이었다.
  //   비워두면 undefined 라 main.ts 의 `if (personalExperience)` 에 진입하지 않는다
  //   = 기존 동작과 동일. 완전 옵트인이다.
  const personalExperience = (window as any).isContinuousMode ? undefined : (
    (contentMode === 'affiliate' ? (document.getElementById('shopping-connect-personal-experience') as HTMLTextAreaElement | null)?.value : '')
    || (document.getElementById('unified-personal-experience') as HTMLTextAreaElement | null)?.value
    || ''
  ).trim().slice(0, 4000) || undefined;

  // [2026-09-01] AI 경험 생성 — 위 메모가 비었을 때의 대안이다.
  //   리빙 글에는 필요하고 정보 글에는 아니라서 전역 설정이 아니라 생성 옵션으로 받는다.
  //   토글이 없거나 꺼져 있으면 false — 기존 동작과 같다.
  const aiExperienceGeneration = (document.getElementById('ai-experience-generation') as HTMLInputElement | null)?.checked === true;
  const contentPolicyContext = buildRendererContentPolicyContext({
    title: manualTitleOverride || keywordList[0] || url,
    content: '',
    keywords: keywordList,
    businessInfo,
    contentMode,
  });

  // ✅ 리뷰형이면 로그 출력
  if (isReviewType) {
    appendLog('📦 리뷰형 글 생성 모드 - 구매전환 유도 글 작성');
  }

  const payload = {
    assembly: {
      accountId: contentGenerationSelectedAccountId(),
      generator: generator as 'gemini' | 'openai' | 'claude' | 'perplexity',
      rssUrl: url,
      keywords: keywordList,
      targetAge: targetAge as '20s' | '30s' | '40s' | '50s' | 'all',
      minChars,
      articleType,
      toneStyle,
      contentMode: contentMode as 'seo' | 'homefeed' | 'affiliate' | 'custom' | 'business' | 'mate', // ✅ [FIX] 쇼핑커넥트(affiliate) 모드 타입 추가
      categoryHint, // ✅ 카테고리 힌트 전달 (2축 분리 프롬프트)
      isReviewType, // ✅ 리뷰형 여부 전달
      // ✅ [2026-02-09 v2] 연속발행 시 이전 제목 히스토리 전달 (중복 방지)
      previousTitles: ((window as any)._previousTitles as string[]) || undefined,
      businessInfo,
      contentPolicyContext,
      hookHint, // ✅ [2026-04-20 SPEC-HOMEFEED-100 W2] 사용자 후킹 1문장 (선택)
      // [2026-08-19] 노출된 글에서 뽑은 구조 수치(선택). 원문 문장은 들어 있지 않다.
      structureGuideBlock: ((window as any).getExposedStructureBlock?.() || '') || undefined,
      manualTitleOverride,
      personalExperience,
      aiExperienceGeneration,
      homefeedSeo: readHomefeedSeoChoice(contentMode, !!(window as any).isContinuousMode),
      includeSummaryTable: readSummaryTableOptionFromUi(),
      // [2026-09-08] URL 경로에는 customPrompt 필드 자체가 없어서, 개인 프롬프트를 켜고
      //   써도 통째로 무시됐다(키워드 경로에만 있었다 — 사용자 실측 "적용이 안 된다").
      customPrompt: readCustomPromptFromUi(),
    }
  };

  try {
    const apiClient = EnhancedApiClient.getInstance();

    // ✅ 진행률 업데이트 - 크롤링 중
    showUnifiedProgress(15, '📡 URL 크롤링 중...', 'URL에서 콘텐츠를 가져오고 있습니다');
    appendLog('📡 URL 크롤링 중...');

    // ✅ 진행률 업데이트 - AI 생성 중
    showUnifiedProgress(30, '🤖 AI 글 생성 중...', `${selectedModelLabel(generator)} 모델로 콘텐츠 생성 중`);
    appendLog(`🤖 ${selectedModelLabel(generator)} 모델로 AI 글 생성 중...`);
    if (activeModal.addLog) activeModal.addLog(`🤖 ${selectedModelLabel(generator)} 모델로 콘텐츠 생성 중...`);
    appendContentGenerationRetryNotice(activeModal);

    const apiResponse = await apiClient.call(
      'generateStructuredContent',
      [payload],
      {
        retryCount: CONTENT_GENERATION_RETRY_COUNT,
        retryDelay: 3000,
        timeout: resolveContentGenerationTimeoutMs(generator) // ✅ 6분(구독 CLI 엔진 15분) 타임아웃 + timeout 시 main 요청 abort
      }
    );

    if (apiResponse?.success && isPaywallPayload(apiResponse.data)) {
      activatePaywall(apiResponse.data);
      return;
    }

    if (!apiResponse.success || !apiResponse.data?.success) {
      const errorMsg = apiResponse.data?.message || apiResponse.error || '콘텐츠 생성 실패';
      console.error('[GenerateContent] ❌ 생성 실패:', errorMsg);
      throw new Error(errorMsg);
    }

    // ✅ [v2.10.26] 글생성 취소 플래그 체크 — 응답 받은 직후 사용자가 취소했으면 후속 단계 차단.
    if ((window as any)._contentGenerationCancelled === true) {
      (window as any)._contentGenerationCancelled = false;
      appendLog('⏹️ 글 생성이 사용자에 의해 취소되었습니다. 응답은 폐기됩니다.');
      throw new Error('글 생성이 취소되었습니다.');
    }

    // ✅ 진행률 업데이트 - 응답 처리
    showUnifiedProgress(70, '📝 응답 처리 중...', `${engineLabel(generator)} 엔진 응답을 분석하고 있습니다`);

    const result = apiResponse.data;
    let structuredContent = result.content;
    applyManualTitleOverrideToContent(structuredContent, manualTitleOverride);

    // ✅ [2026-03-07 FIX] 스크래핑된 콘텐츠에서 원본 블로거 메타데이터 제거
    sanitizeScrapedContent(structuredContent);

    try {
      const seed = getReviewHeadingSeed('', keywords, structuredContent);
      applyReviewHeadingPrefix(structuredContent, seed);
    } catch {
    }

    // ✅ [2026-03-15 FIX] coreKeyword가 URL이면 빈 문자열로 처리
    const _rawCoreKeyword = (keywords || '').split(',').map((k) => k.trim()).filter(Boolean)[0] || '';
    const coreKeyword = /^https?:\/\//i.test(_rawCoreKeyword) ? '' : _rawCoreKeyword;
    // [2026-12-26] A homefeed title keeps its own opening: the generator already made sure it names the subject (contentKeywordPrefix.ts).
    if (!manualTitleOverride && coreKeyword && !isShoppingConnectModeActive() && contentMode !== 'homefeed') {
      const currentTitle = String(structuredContent.selectedTitle || structuredContent.title || '');
      // ✅ [2026-03-10 FIX] currentTitle이 URL이면 키워드 접두사 적용 건너뛰
      if (/^https?:\/\//i.test(currentTitle.trim())) {
        console.warn(`[GenerateContent] ⚠️ currentTitle이 URL이므로 키워드 접두사 건너뛰: "${currentTitle.substring(0, 60)}"`);
      } else {
        structuredContent.selectedTitle = applyKeywordPrefixToTitle(currentTitle, coreKeyword);
        console.log('[GenerateContent] 키워드 접두사/중복 정규화:', { coreKeyword, result: structuredContent.selectedTitle });
      } // ✅ [2026-03-10] URL 방어 블록 닫는 괄호
      // titleAlternatives와 titleCandidates는 중복 체크 없이 그대로 유지 (contentGenerator.ts에서 이미 처리됨)
    }

    // ✅ [2026-02-08] 쇼핑커넥트 모드: 글 생성 시에도 SEO 100점 제목 적용
    // (풀오토뿐 아니라 일반 글 생성 버튼에서도 자동완성 키워드 3개 이상 조합)
    if (!manualTitleOverride && isShoppingConnectModeActive() && structuredContent) {
      // ✅ [2026-03-10 FIX] title이 URL이면 productName으로 사용하지 않음
      const _rawTitleForSeo = String(structuredContent.title || structuredContent.selectedTitle || '').trim();
      const _titleIsSeoUrl = /^https?:\/\//i.test(_rawTitleForSeo);
      const productName = _titleIsSeoUrl ? '' : _rawTitleForSeo;
      const evidenceBoundTitle = String(structuredContent.selectedTitle || '').trim();
      const hasEvidenceBoundTitle = evidenceBoundTitle.length >= 3 && !/^https?:\/\//i.test(evidenceBoundTitle);
      if (!hasEvidenceBoundTitle && productName && productName.length >= 3) {
        try {
          appendLog(`📝 SEO 100점 제목 생성 중... (자동완성 키워드 3개 이상)`);
          const seoResult = await (window as any).api.generateSeoTitle(productName);
          if (seoResult?.success && seoResult.title && seoResult.title !== productName) {
            const originalTitle = structuredContent.selectedTitle || '';
            const normalizedSeoTitle = applyKeywordPrefixToTitle(seoResult.title, coreKeyword);
            structuredContent.selectedTitle = normalizedSeoTitle;
            // ✅ UI 필드도 동시 업데이트
            try {
              const titleInput1 = document.getElementById('unified-generated-title') as HTMLInputElement;
              if (titleInput1) titleInput1.value = normalizedSeoTitle;
              const titleInput2 = document.getElementById('unified-title') as HTMLInputElement;
              if (titleInput2) titleInput2.value = normalizedSeoTitle;
            } catch { }
            appendLog(`✅ SEO 제목: "${originalTitle}" → "${normalizedSeoTitle}"`);
          }
        } catch (seoErr) {
          console.warn('[GenerateContent] SEO 제목 생성 실패:', seoErr);
        }
      }
    }

    // ✅ 진행률 업데이트 - 필드 채움
    showUnifiedProgress(80, '✏️ 필드 자동 입력 중...', '제목, 본문, 해시태그 입력');

    // ✅ [2026-01-20 버그수정] 생성된 콘텐츠를 전역 상태에 저장 (필수!)
    // 이 저장이 누락되면 풀오토 발행에서 콘텐츠를 찾을 수 없어 실패함
    structuredContent = applyPendingArticleTablesToGeneratedContent(structuredContent);
    currentStructuredContent = structuredContent;
    (window as any).currentStructuredContent = structuredContent;
    console.log('[GenerateContent] currentStructuredContent 저장 완료:', structuredContent?.selectedTitle);

    // 미리보기 업데이트 (소제목 없이)
    updateUnifiedPreview(structuredContent);

    // 필드 자동 채움
    fillSemiAutoFields(structuredContent);
    const urlPhotoDraft = (window as any).currentStructuredContent; // the filled fields replaced the object: this one is on screen
    let urlHeadingsAnalyzed = false;

    // ✅ [v2.10.27] CTA/소제목 분석/이미지 수집 진입 전 취소 재확인.
    if ((window as any)._contentGenerationCancelled === true) {
      (window as any)._contentGenerationCancelled = false;
      appendLog('⏹️ 글 생성이 사용자에 의해 취소되었습니다. 후속 단계를 건너뜁니다.');
      throw new Error('글 생성이 취소되었습니다.');
    }

    // ✅ CTA 자동 생성
    showUnifiedProgress(85, '🔗 CTA 자동 생성 중...', '관련 링크 생성');
    autoGenerateCTA(structuredContent);

    // ✅ 진행률 업데이트 - 소제목 분석
    showUnifiedProgress(90, '🔍 소제목 분석 중...', '이미지 배치 준비');
    appendLog('🎨 글 생성 완료! 소제목 분석을 자동으로 시작합니다...');

    // 소제목이 있으면 자동으로 분석 실행
    if (structuredContent && structuredContent.headings && structuredContent.headings.length > 0) {
      try {
        appendLog('🔍 소제목 분석 자동 실행 중...');
        await autoAnalyzeHeadings(structuredContent);
        urlHeadingsAnalyzed = true;
        appendLog('✅ 소제목 분석 완료! 이미지 생성이 준비되었습니다.');
      } catch (error) {
        appendLog(`⚠️ 소제목 자동 분석 실패: ${(error as Error).message}`);
      }

      // ✅ [2026-02-12] 소제목별 이미지 자동 수집 (체크박스 ON일 때만, 네이버 → 구글 폴백)
      // ✅ [v2.7.77] 풀오토/연속/다계정에서 force 옵션 주입 (window._publishForceOptions)
      // ✅ [v2.7.97] DOM 폴백 제거 — 글생성 URL이 옵트인으로 오인되던 회귀 차단
      try {
        const _rawMainKw = keywords || structuredContent?.selectedTitle || '';
        const mainKw = /^https?:\/\//i.test(_rawMainKw) ? (structuredContent?.selectedTitle || '') : _rawMainKw;
        const forceOpts = (window as any)._publishForceOptions;
        await autoSearchAndPopulateImages(structuredContent, mainKw, suppressModal, forceOpts);
      } catch (imgErr) {
        console.warn('[GenerateContentUrl] 이미지 자동 수집 실패 (무시):', imgErr);
      }
    } else {
      appendLog('⚠️ 소제목이 없어 자동 분석을 건너뜁니다.');
    }

    // ✅ 완료!
    showUnifiedProgress(100, '✅ 글 생성 완료!', `${structuredContent.bodyPlain?.length || 0}자 생성됨`);
    appendLog('✅ URL 기반 콘텐츠 생성 완료');

    // ✅ [v2.11.140] 생성 즉시 글 목록에 저장 — 발행 안 해도 남아야 함(사용자 요청).
    //   saveGeneratedPost가 currentPostId를 설정하므로 이후 발행/수정 시 같은 글로 업데이트(중복 없음).
    try { saveGeneratedPost(structuredContent, false); } catch (e) { console.warn('[GenerateContentUrl] 목록 저장 실패(무시):', e); }

    // ✅ AI 글생성 진행률 모달 완료 표시
    if (!suppressModal && aiProgressModal.update) {
      aiProgressModal.update(100, '✅ 글 생성 완료!');
    }
    if (activeModal.addLog) activeModal.addLog(`✅ 콘텐츠 생성 완료 (${structuredContent.bodyPlain?.length || 0}자)`);

    // ✅ 위험 지표 업데이트 (AI탐지, 법적위험, SEO점수)
    updateRiskIndicators(structuredContent);

    await finishDraftWithPhotos({
      content: urlPhotoDraft, keyword: coreKeyword || structuredContent.selectedTitle || '', contentMode, suppressModal, analyzed: urlHeadingsAnalyzed,
    }, structuredContent.selectedTitle);

    toastManager.success('✅ AI 글 생성이 완료되었습니다!');

    // ✅ 발행 모드 상태 업데이트 (syncPublishMode에서 관리됨 — markContentGenerated가 처리)
  } catch (error) {
    // ✅ [v1.4.33] 에러 메시지가 잘리지 않고 표시되도록 + 풀 에러 직렬화로 콘솔 출력
    const errMsg = (error as Error).message || String(error);
    appendLog(`❌ URL 기반 콘텐츠 생성 실패: ${errMsg}`);
    // 에러 로그는 항상 기록
    if (activeModal.addLog) activeModal.addLog(`❌ 오류: ${errMsg}`);
    // ✅ [v1.4.33] 디버그용 풀 에러 직렬화 (사장님이 콘솔 캡처만 받아도 진단 가능)
    try {
      console.error('[GenerateContent] 풀 에러 직렬화:',
        JSON.stringify(error, Object.getOwnPropertyNames(error as object), 2));
    } catch { /* 직렬화 실패는 무시 */ }

    // ✅ [2026-03-22 FIX] 에러 표시 후 3초 뒤 통합 진행률 모달 자동 숨김 (재시도 가능하도록)
    setTimeout(() => {
      try { hideUnifiedProgress(); } catch (e) { /* ignore */ }
    }, 3000);

    // 개별 모달인 경우에만 닫기
    if (!suppressModal && aiProgressModal.hide) {
      aiProgressModal.hide();
    }
    throw error;
  }
}

// 키워드,제목으로 AI 글 생성하기
// [2026-11-08] primaryFromInput = the primary came from the keyword field. false means it fell back to the title,
//   which is fine for generation but must never be tracked as a real keyword (see analytics/trackingKeyword.ts).
export async function normalizeKeywordsForGeneration(title: string, rawKeywords: string): Promise<{ primaryKeyword: string; keywordList: string[]; changed: boolean; reason: string; primaryFromInput: boolean }> {
  const raw = String(rawKeywords || '').trim();
  const normalized = raw
    .replace(/[\n\r]+/g, ',')
    .replace(/[|｜;]+/g, ',')
    .replace(/[#]+/g, ',')
    .replace(/\s+,/g, ',')
    .replace(/,\s+/g, ',');

  const candidates = normalized
    .split(',')
    .map((s) => String(s || '').trim())
    .filter(Boolean);

  const dedupe = (arr: string[]) => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const v of arr) {
      const key = v.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(v);
    }
    return out;
  };

  const heuristicPrimary = (): string => {
    const first = String(candidates[0] || raw || title || '').trim();
    if (!first) return '';
    const words = first.split(/\s+/).filter(Boolean);
    let v = words.length > 10 ? words.slice(0, 10).join(' ') : first;
    if (v.length > 50) v = v.slice(0, 50).trim();
    return v;
  };

  // [2027-01-01] "키워드를 제목으로 사용": the box holds a finished title, and nobody searches for a sentence.
  const titleOption = (window as any)._keywordTitleOptions;
  const rawIsTitle = titleOption?.useKeywordAsTitle === true && raw.replace(/\s+/g, ' ') === titleOption.keyword && raw.length > 20;

  const needsAutoPick = (() => {
    if (!raw) return false;
    if (rawIsTitle) return true;
    // A list of short words is already the answer: the first one leads and the engine must not swap the person's words for its own.
    if (!candidates.some((part) => part.length > 20)) return false;
    if (candidates.length >= 3) return true;
    if (raw.length >= 60) return true;
    if ((raw.match(/,/g) || []).length >= 1 && raw.split(',').some((p) => String(p).trim().length > 25)) return true;
    return false;
  })();

  if (!needsAutoPick || typeof (window.api as any)?.generateContent !== 'function') {
    const primary = heuristicPrimary();
    const list = dedupe([primary, ...candidates.slice(1, 6)].filter(Boolean));
    return { primaryKeyword: primary, keywordList: list, changed: false, reason: primary ? 'heuristic' : 'empty', primaryFromInput: matchesTypedKeyword(primary, candidates) };
  }

  try {
    const prompt = `You are a Korean SEO blog editor.

[Input]
Title (optional): ${String(title || '').trim()}
Raw keywords (may contain multiple unrelated topics): ${raw}

[Task]
1) Choose ONLY ONE main topic keyword phrase that best represents what the user likely wants.${rawIsTitle ? `
   The raw keywords are ONE finished article title. Answer with the 2-4 words a person would type into Naver to find this article: its subject (product, person, policy) plus what is told about it. Never the title itself, never a hook phrase.` : ''}
2) Provide 3-6 supporting keywords that are tightly related to that ONE main topic.
3) Do NOT mix unrelated topics.

[Output]
Return ONLY valid JSON like:
{"primary":"...","keywords":["...","..."]}`;

    const res = await (window.api as any).generateContent(prompt);
    const text = String(res?.content || '').trim();
    if (!res?.success || !text) {
      throw new Error('keyword_normalize_failed');
    }

    const jsonMatch = text.match(/\{[\s\S]*\}/);
    const jsonText = jsonMatch ? jsonMatch[0] : text;
    const parsed = JSON.parse(jsonText);
    const primaryRaw = String(parsed?.primary || '').trim();
    const listRaw = Array.isArray(parsed?.keywords) ? parsed.keywords.map((x: any) => String(x || '').trim()).filter(Boolean) : [];
    const primary = primaryRaw || heuristicPrimary();
    const list = dedupe([primary, ...listRaw].filter(Boolean)).slice(0, 6);
    return { primaryKeyword: primary, keywordList: list, changed: true, reason: 'ai_select', primaryFromInput: matchesTypedKeyword(primary, candidates) };
  } catch {
    const primary = heuristicPrimary();
    const list = dedupe([primary, ...candidates.slice(1, 6)].filter(Boolean));
    return { primaryKeyword: primary, keywordList: list, changed: true, reason: 'fallback', primaryFromInput: matchesTypedKeyword(primary, candidates) };
  }
}

export async function generateContentFromKeywords(
  title: string,
  requestedKeywords: string,
  toneOverride?: string,
  suppressModal?: boolean,
  contentModeOverride?: string,
  articleTypeOverride?: string
): Promise<void> {
  // 검색 중 요청사항이 바뀌어도 자료와 본문에는 같은 요청을 사용한다.
  const promptSnapshot = { customPrompt: readCustomPromptFromUi() };
  const contentMode = contentModeOverride || (document.getElementById('unified-content-mode') as HTMLInputElement)?.value || 'seo';
  const manualTitleOverride = readManualTitleOverrideForContent(contentMode);
  let keywords = requestedKeywords;
  if (!suppressModal) {
    const titleLocked = !!title || !!manualTitleOverride || ['keyword-as-title', 'keyword-title-prefix']
      .some(id => (document.getElementById(id) as HTMLInputElement | null)?.checked);
    const resolvedKeyword = resolveLewordGenerationKeyword(keywords, promptSnapshot.customPrompt, titleLocked, window);
    if (resolvedKeyword === null) {
      (window as any)._keywordTitleOptions = null;
      return;
    }
    if (resolvedKeyword !== keywords) {
      keywords = resolvedKeyword;
      const input = document.getElementById('unified-keywords') as HTMLInputElement | null;
      if (input) {
        input.value = keywords;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
  }

  // ✅ 기존 콘텐츠 및 이미지 완전 초기화 (이전 글 데이터 충돌 방지)
  clearSemiAutoFieldsBeforeGeneration(); // 화면 입력칸도 함께 비운다 (이전 글 잔존 방지)
  appendLog('🔄 기존 콘텐츠를 초기화하고 새로운 콘텐츠를 생성합니다...');
  currentStructuredContent = null;
  (window as any).currentStructuredContent = null;
  generatedImages = [];
  (window as any).generatedImages = []; // ✅ [2026-01-21] 연속 발행용 이미지 변수도 초기화
  (window as any).imageManagementGeneratedImages = [];
  ImageManager.clear(); // ✅ ImageManager 초기화 (이전 글의 이미지 매핑 제거)
  currentPostId = null; // ✅ 새 글이므로 postId 초기화
  // ✅ [v2.10.26] 글생성 취소 플래그 초기화 (이전 취소 상태 잔존 방지)
  (window as any)._contentGenerationCancelled = false;

  // [2026-08-06] 키워드 제목 옵션 배선 — 일반 키워드 발행.
  //   후처리(아래 _keywordTitleOptions 소비)는 있었는데 이 경로에서 체크박스를 읽어
  //   옵션을 세팅하는 코드가 없어, 체크해도 아무 데도 전달되지 않았다(사용자 실측).
  //   연속발행·풀오토·다중계정은 각자 전용 체크박스를 이미 읽고 세팅하므로,
  //   그 경로(suppressModal=true)에서는 덮어쓰지 않는다.
  if (!suppressModal) {
    const keywordAsTitleEl = document.getElementById('keyword-as-title') as HTMLInputElement | null;
    const keywordTitlePrefixEl = document.getElementById('keyword-title-prefix') as HTMLInputElement | null;
    const useKeywordAsTitle = keywordAsTitleEl?.checked === true;
    const useKeywordTitlePrefix = keywordTitlePrefixEl?.checked === true;
    // [2026-09-05] "제목으로 사용"은 입력 전체가 제목이다. split(',')로 자르면 쉼표가 든
    //   문장형 제목("한 번 입은 옷, 옷장에 …" 실사고)이 앞토막만 잠기고, 뒷부분 의도가
    //   유실된 채 검색·생성이 앞토막 기준으로 흘러 본문까지 주제가 밀린다.
    //   앞배치(prefix)는 기존대로 첫 키워드만 쓴다 — 문장 전체를 접두로 붙이면 제목이 깨진다.
    const wholeInputTitle = String(keywords || '').replace(/\s+/g, ' ').trim();
    const firstKeyword = String(keywords || '').split(',')[0].trim();
    const keywordForTitle = useKeywordAsTitle ? wholeInputTitle : firstKeyword;

    if ((useKeywordAsTitle || useKeywordTitlePrefix) && keywordForTitle) {
      (window as any)._keywordTitleOptions = {
        keyword: keywordForTitle,
        useKeywordAsTitle,
        // 두 옵션은 동시 선택 불가 — "그대로 사용"이 우선한다(UI 안내와 동일).
        useKeywordTitlePrefix: useKeywordAsTitle ? false : useKeywordTitlePrefix,
      };
      appendLog(useKeywordAsTitle
        ? `📌 키워드 그대로 제목 사용: "${keywordForTitle}"`
        : `🔝 키워드 앞배치: "${keywordForTitle}"`);
    } else {
      (window as any)._keywordTitleOptions = null;
    }
  }

  // ✅ 활성 모달 결정 (suppressModal이면 메인 진행 모달 사용, 아니면 개별 모달)
  const activeModal: any = suppressModal ? getProgressModal() : aiProgressModal;

  // ✅ AI 글생성 진행률 모달 표시 (suppressModal이 아닐 때만)
  if (!suppressModal) {
    const contentGenSteps = [
      { percent: 10, step: '📝 키워드 분석 중...' },
      { percent: 25, step: '🔍 경쟁 블로그 분석 중...' },
      { percent: 45, step: '✍️ AI 글 작성 중...' },
      { percent: 70, step: '📄 콘텐츠 구조화 중...' },
      { percent: 85, step: '🔗 내부링크 삽입 중...' },
      { percent: 95, step: '✨ 글 마무리 중...' },
    ];

    aiProgressModal.show('✏️ AI 글 생성 중...', {
      autoAnimate: true,
      icon: '📝',
      initialLog: `키워드: ${keywords.substring(0, 30)}...`,
      steps: contentGenSteps
    });
    // 진행률 표시 시작 (단일 생성 모드일 때만)
    showUnifiedProgress(0, '✏️ 키워드 기반 글 생성 시작...', `제목: ${title?.substring(0, 30) || '자동 생성'}...`);
  }
  appendLog('✏️ 키워드 기반 AI 글 생성 시작...');

  const generator = UnifiedDOMCache.getGenerator();
  // ✅ [v2.11.139] 진행 로그에 실제 사용 모델을 시작 시점부터 표기 (사용자 요청)
  if (activeModal.addLog) activeModal.addLog(`🧠 사용 모델: ${selectedModelLabel(generator)}`);
  // ✅ 에이전트 모드 사전 가드 — 미설치/미로그인이면 차단형 모달 후 중단 (silent 폴백 없음)
  if (!(await ensureAgentEngineReady(generator))) { try { hideUnifiedProgress(); } catch { /* ignore */ } return; }
  const targetAge = 'all'; // 고정

  // ✅ Override 우선 사용
  const toneStyle = toneOverride || (window as any)._toneOverride || UnifiedDOMCache.getToneStyle();
  let articleType = articleTypeOverride || (document.getElementById('unified-article-type') as HTMLSelectElement)?.value || 'general';
  // ✅ 쇼핑커넥트 모드일 때 글형식 선택 UI에서 articleType 읽기
  if (isShoppingConnectModeActive()) {
    const scFormat = (document.getElementById('shopping-connect-review-format') as HTMLSelectElement)?.value;
    if (scFormat) articleType = scFormat;
  }

  const minChars = parseInt((document.getElementById('unified-min-chars') as HTMLInputElement)?.value) || 2000;

  // ✅ [2026-03-10 CLEANUP] full-auto-realtime-crawl, semi-auto-realtime-crawl → unified-realtime-crawl 단일 참조
  const realtimeCrawlCheckbox = document.getElementById('unified-realtime-crawl') as HTMLInputElement;
  const useRealtimeCrawl = realtimeCrawlCheckbox?.checked ?? true; // 기본값: 켜짐

  // ✅ 발행 날짜 가져오기 (예약 발행인 경우)
  const publishMode = (document.getElementById('unified-publish-mode') as HTMLInputElement)?.value || 'publish'; // ✅ [2026-03-10 FIX] 기본값을 즉시발행으로 변경
  const scheduleDateInput = document.getElementById('unified-schedule-date') as HTMLInputElement;
  const scheduleDate = publishMode === 'schedule' && scheduleDateInput?.value ? scheduleDateInput.value : undefined;

  let crawledText = ''; // 크롤링된 텍스트

  // [2026-12-29] The keyword box can hold a finished title from 「오늘의 홈판」: the research goes by the word behind it.
  const normalizedKeywords = await normalizeKeywordsForGeneration(title, todayHomeSearchWord(keywords) || keywords);
  if (normalizedKeywords.primaryKeyword) {
    appendLog(`🔎 주제 고정 키워드: ${normalizedKeywords.primaryKeyword}${normalizedKeywords.changed ? ` (자동정제: ${normalizedKeywords.reason})` : ''}`);
  }

  // ✅ 실시간 정보 수집 (체크박스가 켜져 있을 때) - URL 기반과 동등한 품질 보장
  // ✅ 주제 일탈 방지를 위해 대표 키워드(1개)로만 검색
  const searchQuery = normalizedKeywords.primaryKeyword || title;

  // ✅ [2026-03-05 FIX] 크롤링 타임아웃 래퍼 — 무한 대기 방지
  const withTimeout = <T>(promise: Promise<T>, ms: number, label: string): Promise<T> => {
    return Promise.race([
      promise,
      new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`[${label}] ${ms / 1000}초 타임아웃 초과`)), ms))
    ]);
  };

  // [2026-09-22 audit P0] structured sources + honest search status travel with the payload.
  let collectedSourceDocuments: unknown[] | undefined;
  let collectedSearchStatus: { overall: string; summary: string; perSource?: unknown[] } | undefined;
  const noteCrawlResult = (result: any): void => {
    if (Array.isArray(result?.sourceDocuments) && result.sourceDocuments.length > 0) {
      collectedSourceDocuments = result.sourceDocuments;
    }
    if (result?.searchStatus && typeof result.searchStatus === 'object') {
      collectedSearchStatus = result.searchStatus;
      const overall = String(result.searchStatus.overall || '');
      const summary = String(result.searchStatus.summary || '');
      if (overall && overall !== 'SEARCH_OK') {
        appendLog(`🔎 검색 상태: ${overall}${summary ? ` — ${summary}` : ''}`);
      }
    }
  };

  if (useRealtimeCrawl && searchQuery) {
    try {
      showUnifiedProgress(5, '🌐 실시간 정보 수집 중...', '네이버 뉴스, 블로그, 카페, 구글 뉴스에서 최신 정보 검색');
      appendLog('🌐 실시간 정보 수집 시작 - URL 기반과 동등한 품질 보장을 위해 다양한 소스 검색 중...');

      // ✅ 더 많은 소스에서 수집하여 URL 기반과 동등한 품질 보장
      const todayDate = new Date().toISOString().split('T')[0]; // YYYY-MM-DD 형식
      const targetCrawlDate = scheduleDate || todayDate; // 예약 발행 날짜가 있으면 그걸 사용, 없으면 오늘
      const crawlOptions: any = { maxPerSource: 10, targetDate: targetCrawlDate };
      // [2026-11-05] 업체 모드: 키워드 상위 블로그는 대부분 다른 업체의 홍보글이다 — 본문을 재료로 받지 않는다(지식iN 질문은 따로 수집).
      if (contentMode === 'business') crawlOptions.skipBlogBodies = true;
      // [2026-09-22 audit H8] The old log claimed "최근 30일 이내 자료만 수집" — the Naver search API
      //   ignores date parameters. Freshness is applied per document downstream (applyFreshnessPolicy).
      appendLog(`📅 ${scheduleDate ? '발행 날짜' : '오늘 날짜'} 기준: ${targetCrawlDate} (자료 게시일은 수집 후 개별 표시·필터)`);
      // [2026-10-13 심층 리서치 A1] 30초 → 60초: 메인의 본문 수집 예산(FULLTEXT_COLLECT_BUDGET_MS 45초)보다 넉넉히 길어야
      //   모은 자료가 여기서 통째로 버려지지 않는다(realtimeCrawlPartialResult 불변식: 차이 ≥ 5초).
      const crawlResult = await withTimeout(window.api.collectContentFromPlatforms(searchQuery, crawlOptions), 60000, '실시간 크롤링');
      noteCrawlResult(crawlResult);

      if (crawlResult.success && crawlResult.collectedText) {
        crawledText = crawlResult.collectedText;
        const charCount = crawledText.length;
        appendLog(`✅ 실시간 정보 수집 완료: ${crawlResult.sourceCount}개 소스에서 ${charCount.toLocaleString()}자 수집`);
        showUnifiedProgress(15, '✅ 실시간 정보 수집 완료', `${crawlResult.sourceCount}개 소스에서 ${charCount.toLocaleString()}자 수집됨`);

        // ✅ 수집량이 충분한지 확인 (URL 기반과 동등한 품질을 위해 최소 2000자 권장)
        if (charCount < 2000) {
          appendLog(`⚠️ 수집된 정보가 적습니다 (${charCount}자). 추가 검색을 시도합니다...`);
          // 제목으로도 추가 검색 시도
          if (title) {
            try {
              const additionalResult = await withTimeout(window.api.collectContentFromPlatforms(title, { maxPerSource: 5 }), 20000, '추가 크롤링');
              if (additionalResult.success && additionalResult.collectedText) {
                if (Array.isArray(additionalResult.sourceDocuments) && additionalResult.sourceDocuments.length > 0) {
                  collectedSourceDocuments = [...(collectedSourceDocuments || []), ...additionalResult.sourceDocuments];
                }
                crawledText += '\n\n[추가 수집 정보]\n' + additionalResult.collectedText;
                appendLog(`✅ 추가 정보 수집: ${additionalResult.sourceCount}개 소스에서 ${additionalResult.collectedText.length}자 추가`);
              }
            } catch (e) {
              console.warn('[Crawl] 추가 수집 실패:', e);
            }
          }
        }
      } else {
        appendLog(`⚠️ 실시간 정보 수집 실패: ${crawlResult.message || '관련 글을 찾을 수 없음'}`);
        // ✅ 폴백: 제목으로 다시 시도
        if (title) {
          appendLog('🔄 제목으로 재시도 중...');
          try {
            const fallbackResult = await withTimeout(window.api.collectContentFromPlatforms(title, { maxPerSource: 8 }), 25000, '폴백 크롤링');
            noteCrawlResult(fallbackResult);
            if (fallbackResult.success && fallbackResult.collectedText) {
              crawledText = fallbackResult.collectedText;
              appendLog(`✅ 제목 기반 수집 성공: ${fallbackResult.sourceCount}개 소스에서 ${crawledText.length}자 수집`);
            } else {
              // ✅ 같은 키워드로 재시도 (관련 없는 결과 방지 - 다른 키워드 사용 금지!)
              appendLog('🔄 [재시도] 같은 키워드로 다시 검색합니다 (소스 수 증가)...');
              try {
                const retryResult = await withTimeout(window.api.collectContentFromPlatforms(searchQuery, { maxPerSource: 15 }), 25000, '재시도 크롤링');
                noteCrawlResult(retryResult);
                if (retryResult.success && retryResult.collectedText && retryResult.collectedText.length >= 300) {
                  crawledText = retryResult.collectedText;
                  appendLog(`✅ 재시도 성공: ${retryResult.sourceCount}개 소스에서 ${crawledText.length}자 수집`);
                } else {
                  appendLog('⚠️ 재시도도 실패 - 수집된 정보가 부족합니다.');
                  toastManager.warning('⚠️ 실시간 정보 수집 결과가 부족합니다. 정확도가 낮을 수 있습니다.', 5000);
                  // 부족해도 있는 정보로 계속 진행
                  if (retryResult.collectedText) {
                    crawledText = retryResult.collectedText;
                  }
                }
              } catch (retryError) {
                console.warn('[Crawl] 재시도 실패:', retryError);
                appendLog('⚠️ 재시도 중 오류 - 가능한 정보로 계속합니다.');
              }
            }
          } catch (fallbackError) {
            console.warn('[Crawl] 폴백 시도 실패:', fallbackError);
            appendLog('⚠️ 정보 수집 중 오류 발생 - 가능한 정보로 계속합니다.');
          }
        } else {
          // 제목도 없는 경우 - 경고만 표시하고 계속
          appendLog('⚠️ 검색 키워드 부족 - 가능한 정보로 글을 생성합니다.');
          toastManager.warning('⚠️ 실시간 정보가 부족할 수 있습니다.', 3000);
        }
      }
    } catch (crawlError) {
      console.warn('[Crawl] 실시간 정보 수집 오류:', crawlError);
      appendLog('⚠️ 정보 수집 중 오류 발생 - 가능한 정보로 계속합니다.');
      toastManager.warning('⚠️ 일부 정보 수집 실패, 가능한 정보로 계속합니다.', 3000);
    }
  }

  // ✅ 환각 방지 경고 (중단하지 않고 경고만)
  // ✅ [2026-02-04] 방어 코드 추가: crawledText가 undefined인 경우 처리
  const crawledTextLength = crawledText?.length || 0;
  if (useRealtimeCrawl && crawledTextLength < 300) {
    appendLog(`⚠️ [경고] 수집된 정보가 적음 (${crawledTextLength}자) - 정확도가 낮을 수 있습니다.`);
    toastManager.warning(`⚠️ 수집된 정보가 적습니다 (${crawledTextLength}자). 정확도가 낮을 수 있습니다.`, 5000);
  }

  // ✅ URL 기반과 동등한 품질을 위한 payload 구성
  // ✅ [2026-02-04] 방어 코드 추가: keywordList가 undefined인 경우 빈 배열로 처리
  const keywordList = normalizedKeywords?.keywordList || [];
  await augmentKeywordListWithBlueOcean(keywordList); // ✅ 블루오션 자동선정 (옵트인) — 키워드 생성 경로

  const referenceDate = (() => {
    const raw = scheduleDate || '';
    if (raw) {
      const d = new Date(raw);
      if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
    }
    return new Date().toISOString().slice(0, 10);
  })();

  // ✅ [2026-01-21 FIX] 연도를 동적으로 계산하여 AI가 올바른 연도 사용
  const currentYear = new Date().getFullYear(); // 2026
  const lastYear = currentYear - 1; // 2025
  const twoYearsAgo = currentYear - 2; // 2024

  const recencyDirective = `[최신성 규칙]
- 기준일: ${referenceDate} (현재 ${currentYear}년)
- 작성 내용은 기준일 기준 최신 정보(최근 동향/최근 발표/최근 이슈)를 우선 반영하세요.
- 연말정산/종합소득세 등 세금 관련 내용은 ${lastYear}년 귀속 기준으로 작성하세요. (${currentYear}년 초에 신고하는 것은 ${lastYear}년 소득에 대한 것입니다)
- ${twoYearsAgo}년/${twoYearsAgo - 1}년 등 과거 연도를 언급해야 한다면 반드시 맥락(최근 업데이트/비교/통계 출처 등)을 함께 제시하세요.
- '최근' 또는 '올해'라고 할 때는 ${currentYear}년을 의미합니다.
- 확실하지 않은 과거 수치/사실은 단정하지 말고 일반적인 설명으로 처리하세요.
`;

  // articleType -> Korean category hint (single source of truth).
  // A slug missing from the map yields '', which leaves source.categoryHint as
  // sourceAssembler's keywords[0] fallback (main.ts:5776 guards with `if`).
  const categoryHint = resolveArticleTypeHint(articleType);
  const businessInfo = withBusinessAngle(collectBusinessInfo(contentMode), keywordList);
  // [2026-08-05] SEO·홈판에도 경험 메모를 연다(선택형).
  //   13개 카테고리 프롬프트가 "사용자 메모가 있을 때만 1인칭"을 계약하는데,
  //   메모를 받을 경로가 쇼핑커넥트뿐이라 SEO·홈판에서는 영구히 거짓인 조건이었다.
  //   뒷단은 이미 열려 있다 — main.ts 는 모드 조건 없이 받아 rawText 에
  //   "=== 작성자 직접 사용 메모 ===" 마커로 덧붙이고, evidenceIntegrity 도 그 마커를
  //   1차 경험으로 인정한다. 막고 있던 것은 이 게이트뿐이었다.
  //   비워두면 undefined 라 main.ts 의 `if (personalExperience)` 에 진입하지 않는다
  //   = 기존 동작과 동일. 완전 옵트인이다.
  const personalExperience = (window as any).isContinuousMode ? undefined : (
    (contentMode === 'affiliate' ? (document.getElementById('shopping-connect-personal-experience') as HTMLTextAreaElement | null)?.value : '')
    || (document.getElementById('unified-personal-experience') as HTMLTextAreaElement | null)?.value
    || ''
  ).trim().slice(0, 4000) || undefined;

  // [2026-09-01] AI 경험 생성 — 위 메모가 비었을 때의 대안이다.
  //   리빙 글에는 필요하고 정보 글에는 아니라서 전역 설정이 아니라 생성 옵션으로 받는다.
  //   토글이 없거나 꺼져 있으면 false — 기존 동작과 같다.
  const aiExperienceGeneration = (document.getElementById('ai-experience-generation') as HTMLInputElement | null)?.checked === true;
  const contentPolicyContext = buildRendererContentPolicyContext({
    title: manualTitleOverride || title || keywordList[0] || keywords,
    content: crawledText || '',
    keywords: keywordList,
    keywordsFromUserInput: normalizedKeywords.primaryFromInput,
    titleFromKeywordPlaceholder: !manualTitleOverride && !title && !suppressModal && !(window as any).isContinuousMode,
    businessInfo,
    contentMode,
  });

  // ✅ 리뷰형/정보형 선택 확인 (키워드 생성에서도 반영)
  const selectedContentType = (window as any).selectedContentType || 'info';
  const isReviewType = selectedContentType === 'review';
  if (isReviewType) {
    appendLog('📦 리뷰형 글 생성 모드 - 구매 전 제품 분석 가이드 작성');
  }

  const payload = {
    assembly: {
      accountId: contentGenerationSelectedAccountId(),
      generator: generator as 'gemini' | 'openai' | 'claude' | 'perplexity',
      keywords: keywordList,
      targetAge: targetAge as '20s' | '30s' | '40s' | '50s' | 'all',
      minChars,
      articleType,
      toneStyle,
      contentMode: contentMode as 'seo' | 'homefeed' | 'affiliate' | 'custom' | 'business' | 'mate', // ✅ [FIX] 쇼핑커넥트(affiliate) 모드 타입 추가
      categoryHint, // ✅ 카테고리 힌트 전달 (2축 분리 프롬프트)
      isReviewType, // ✅ [FIX] 리뷰형 여부 전달 (키워드 생성에서도 반영)
      title: title || undefined,
      // [2026-11-05] 업체 모드: 업체 정보 창의 홈페이지(리서치 URL)를 수집 파이프라인에 싣는다 — 풀오토와 같은 통로.
      rssUrl: contentMode === 'business' ? (String(businessInfo?.researchUrl || '').trim() || undefined) : undefined,
      // ✅ 크롤링된 텍스트가 있으면 baseText로 전달 (할루시네이션 방지)
      // URL 기반처럼 실제 정보를 기반으로 생성하여 품질 향상
      baseText: crawledText || undefined,
      // ✅ 더 많은 컨텍스트 전달 (최대 10000자)
      draftText: crawledText
        ? `${recencyDirective}\n[주제 고정 규칙]\n- 이 글의 주제는 반드시 "${normalizedKeywords.primaryKeyword || (title || '').trim()}" 하나로만 유지하세요.\n- 키워드 입력에 다른 이슈/사건/인물/회사명이 섞여 있어도 절대 다른 주제로 넘어가지 마세요.\n- 실시간 수집 정보도 위 주제와 직접 관련된 내용만 사용하세요.\n\n[실시간 수집된 최신 정보 - 아래 내용을 반드시 참고하여 정확한 글 작성]\n\n${crawledText.substring(0, 10000)}`
        : `${recencyDirective}\n[주제 고정 규칙]\n- 이 글의 주제는 반드시 "${normalizedKeywords.primaryKeyword || (title || '').trim()}" 하나로만 유지하세요.\n- 키워드 입력에 다른 이슈/사건/인물/회사명이 섞여 있어도 절대 다른 주제로 넘어가지 마세요.\n`,
      // ✅ 실시간 정보가 있으면 더 정확한 글 생성 지시
      useRealTimeInfo: !!crawledText,
      // [2026-09-22 audit P0] structured documents + honest search status + "real-time material was expected"
      sourceDocuments: collectedSourceDocuments,
      searchStatus: collectedSearchStatus,
      realtimeCrawlRequested: useRealtimeCrawl === true,
      sourceInfo: crawledText ? `"${searchQuery}"에 대한 실시간 수집 정보 기반` : undefined,
      // [2026-05-27] 통합 #custom-prompt-input — 모든 모드 공통, 모드별 localStorage 분리 저장.
      //   백엔드 contentGenerator.ts L2164: customPrompt 있으면 모드 무관 사용자 프롬프트 분기 진입.
      //   기존 #unified-custom-prompt도 fallback으로 유지 (호환성).
      ...promptSnapshot,
      // ✅ [2026-02-09 v2] 연속발행 시 이전 제목 히스토리 전달 (제목 다양성 확보)
      previousTitles: ((window as any)._previousTitles as string[]) || undefined,
      // ✅ [2026-02-24] 키워드를 제목으로 그대로 사용 옵션 전달 (메인 프로세스에서 제목 조작 건너뛰기)
      useKeywordAsTitle: (window as any)._keywordTitleOptions?.useKeywordAsTitle || false,
      keywordForTitle: (window as any)._keywordTitleOptions?.keyword || undefined,
      // ✅ [2026-07-25] 후킹 도입부(최대 3줄) — 기존엔 URL 플로우만 읽어 키워드
      // 생성에서는 입력이 조용히 무시되던 갭. 개행 보존해 전달.
      hookHint: ((document.getElementById('unified-hook-sentence') as HTMLTextAreaElement)?.value || '')
        .replace(/\r\n/g, '\n').trim().slice(0, 1500) || undefined,
      // [2026-08-19] 노출된 글에서 뽑은 구조 수치(선택). 원문 문장은 들어 있지 않다.
      structureGuideBlock: ((window as any).getExposedStructureBlock?.() || '') || undefined,
      businessInfo,
      contentPolicyContext,
      manualTitleOverride,
      personalExperience,
      aiExperienceGeneration,
      homefeedSeo: readHomefeedSeoChoice(contentMode, !!(window as any).isContinuousMode),
      includeSummaryTable: readSummaryTableOptionFromUi(),
    }
  };

  try {
    const apiClient = EnhancedApiClient.getInstance();

    // ✅ 진행률 업데이트 - AI 생성 준비
    showUnifiedProgress(20, '📝 키워드 분석 중...', keywords?.substring(0, 50) || '키워드 없음');
    appendLog(`📝 키워드 분석: ${keywords || '(없음)'}`);

    // ✅ 진행률 업데이트 - AI 생성 중
    const crawlStatus = crawledText ? ' (실시간 정보 기반)' : '';
    showUnifiedProgress(35, '🤖 AI 글 생성 중...', `${selectedModelLabel(generator)} 모델로 콘텐츠 생성 중${crawlStatus}`);
    appendLog(`🤖 ${selectedModelLabel(generator)} 모델로 AI 글 생성 중...${crawlStatus}`);
    appendContentGenerationRetryNotice(activeModal);

    const apiResponse = await apiClient.call(
      'generateStructuredContent',
      [payload],
      {
        retryCount: CONTENT_GENERATION_RETRY_COUNT,
        retryDelay: 3000,
        timeout: resolveContentGenerationTimeoutMs(generator) // ✅ 6분(구독 CLI 엔진 15분) 타임아웃 + timeout 시 main 요청 abort
      }
    );

    if (apiResponse?.success && isPaywallPayload(apiResponse.data)) {
      activatePaywall(apiResponse.data);
      return;
    }

    // ✅ 진행률 업데이트 - 응답 처리
    showUnifiedProgress(70, '📝 응답 처리 중...', '생성된 콘텐츠를 분석하고 있습니다');

    if (!apiResponse.success || !apiResponse.data?.success) {
      throw new Error(apiResponse.data?.message || apiResponse.error || '콘텐츠 생성 실패');
    }

    // ✅ [v2.10.26] 글생성 취소 플래그 체크 — 응답 받은 직후 사용자가 취소했으면 후속 단계 차단.
    if ((window as any)._contentGenerationCancelled === true) {
      (window as any)._contentGenerationCancelled = false;
      appendLog('⏹️ 글 생성이 사용자에 의해 취소되었습니다. 응답은 폐기됩니다.');
      throw new Error('글 생성이 취소되었습니다.');
    }

    const result = apiResponse.data;
    let structuredContent = result.content;
    applyManualTitleOverrideToContent(structuredContent, manualTitleOverride);

    // ✅ [2026-02-13] 키워드 제목 옵션 후처리 (AI 생성된 제목을 사용자 설정에 맞게 조정)
    const keywordTitleOpts = (window as any)._keywordTitleOptions;
    if (!manualTitleOverride && keywordTitleOpts && structuredContent) {
      if (keywordTitleOpts.useKeywordAsTitle) {
        // 📌 키워드를 그대로 제목으로 사용
        const originalTitle = structuredContent.selectedTitle;
        const exactTitle = String(keywordTitleOpts.keyword || '').trim();
        structuredContent.title = exactTitle;
        structuredContent.selectedTitle = exactTitle;
        structuredContent.keywordAsTitleLocked = true;
        structuredContent.keywordAsTitleValue = exactTitle;
        structuredContent.titleAlternatives = [exactTitle];
        structuredContent.titleCandidates = [{ text: exactTitle, score: 100, reasoning: '사용자 지정 키워드 제목' }];
        appendLog(`📌 제목 교체: "${originalTitle}" → "${structuredContent.selectedTitle}"`);
      } else if (keywordTitleOpts.useKeywordTitlePrefix) {
        // 🔝 키워드를 제목 맨 앞에 배치
        const keyword = String(keywordTitleOpts.keyword || '').trim();
        const currentTitle = String(structuredContent.selectedTitle || '').trim();

        if (keyword && currentTitle) {
          // [2026-08-26] 키워드가 이미 충분히 들어 있으면 붙이지 않는다.
          //   실측: 100점 제목에 "전현무 즉흥여행 논란"을 앞에 붙여 3점이 됐고,
          //   중복 제거로 73점까지만 회복했다. 기존 중복 제거는 연속 일치만 봐서
          //   토큰이 흩어져 있으면 못 잡는다.
          const prefixDecision = decideKeywordPrefix(keyword, currentTitle, contentMode);
          if (!prefixDecision.shouldPrefix) {
            appendLog(prefixDecision.reason === 'names-subject'
              ? '🔝 키워드 앞배치 건너뜀 (홈판 제목에 주인공 이름이 이미 있어요)'
              : `🔝 키워드 앞배치 건너뜀 (${prefixDecision.reason}`
              + `${prefixDecision.totalTokens > 0 ? `, ${prefixDecision.coveredTokens}/${prefixDecision.totalTokens} 토큰 이미 포함` : ''})`,
            );
          } else {
            // ✅ [2026-03-14] 강화된 키워드 중복 제거 (따옴표/어순 변형/겹치는 접미사 대응)
            const cleaned = cleanKeywordFromTitle(keyword, currentTitle);

            // 4단계: 키워드 + 정리된 제목 조합
            if (cleaned) {
              structuredContent.selectedTitle = `${keyword} ${cleaned}`;
            } else {
              structuredContent.selectedTitle = keyword;
            }
            appendLog(`🔝 키워드 앞배치: "${currentTitle}" → "${structuredContent.selectedTitle}"`);
          }
        }
      }
      // 옵션 사용 후 정리
      (window as any)._keywordTitleOptions = null;
    }

    try {
      const seed = getReviewHeadingSeed(title, keywords, structuredContent);
      applyReviewHeadingPrefix(structuredContent, seed);
    } catch {
    }

    // ✅ 진행률 업데이트 - 필드 채움
    showUnifiedProgress(80, '✏️ 필드 자동 입력 중...', '제목, 본문, 해시태그 입력');

    // ✅ [2026-01-20 버그수정] 생성된 콘텐츠를 전역 상태에 저장 (필수!)
    // generateContentFromUrl과 동일한 버그였음 - 풀오토 키워드 발행 실패 원인
    structuredContent = applyPendingArticleTablesToGeneratedContent(structuredContent);
    currentStructuredContent = structuredContent;
    (window as any).currentStructuredContent = structuredContent;
    console.log('[GenerateContentKeywords] currentStructuredContent 저장 완료:', structuredContent?.selectedTitle);

    // 미리보기 업데이트 (소제목 없이)
    updateUnifiedPreview(structuredContent);

    // fillSemiAutoFields replaces the draft with a normalized copy. Pin that exact
    // reference before heading analysis can yield to an edit or another draft.
    fillSemiAutoFields(structuredContent);
    const keywordPhotoDraft = (window as any).currentStructuredContent;

    // ✅ [v2.10.27] CTA/소제목 분석/이미지 수집 진입 전 취소 재확인.
    if ((window as any)._contentGenerationCancelled === true) {
      (window as any)._contentGenerationCancelled = false;
      appendLog('⏹️ 글 생성이 사용자에 의해 취소되었습니다. 후속 단계를 건너뜁니다.');
      throw new Error('글 생성이 취소되었습니다.');
    }

    // ✅ CTA 자동 생성
    showUnifiedProgress(85, '🔗 CTA 자동 생성 중...', '관련 링크 생성');
    autoGenerateCTA(structuredContent);

    // ✅ 진행률 업데이트 - 소제목 분석
    showUnifiedProgress(90, '🔍 소제목 분석 중...', '이미지 배치 준비');
    appendLog('🎨 글 생성 완료! 소제목 분석을 자동으로 시작합니다...');

    // 소제목이 있으면 자동으로 분석 실행
    // ✅ [2026-02-04] 방어 코드 추가: headings가 undefined인 경우 처리
    const hasHeadings = structuredContent && Array.isArray(structuredContent.headings) && structuredContent.headings.length > 0;
    let keywordHeadingsAnalyzed = false;
    if (hasHeadings) {
      try {
        appendLog('🔍 소제목 분석 자동 실행 중...');
        await autoAnalyzeHeadings(structuredContent);
        keywordHeadingsAnalyzed = true;
        appendLog('✅ 소제목 분석 완료! 이미지 생성이 준비되었습니다.');
      } catch (error) {
        appendLog(`⚠️ 소제목 자동 분석 실패: ${(error as Error).message}`);
      }

      // ✅ [2026-02-12] 소제목별 이미지 자동 수집 (체크박스 ON일 때만, 네이버 → 구글 폴백)
      // ✅ [v2.7.77] 풀오토/연속/다계정에서 force 옵션 주입
      // ✅ [v2.7.97] DOM 폴백 제거 — structuredContent.sourceUrl이 옵트인으로 오인되던 회귀 차단
      try {
        const mainKw = todayHomeSearchWord(keywords) || keywords || structuredContent?.selectedTitle || '';
        const forceOpts = (window as any)._publishForceOptions;
        await autoSearchAndPopulateImages(structuredContent, mainKw, suppressModal, forceOpts);
      } catch (imgErr) {
        console.warn('[GenerateContentKeywords] 이미지 자동 수집 실패 (무시):', imgErr);
      }
    } else {
      appendLog('⚠️ 소제목이 없어 자동 분석을 건너뜁니다.');
    }

    // ✅ 완료!
    showUnifiedProgress(100, '✅ 글 생성 완료!', `${structuredContent.bodyPlain?.length || 0}자 생성됨`);
    appendLog('✅ 키워드 기반 콘텐츠 생성 완료');
    // [2026-10-13 심층 리서치 A5] 자료가 얼마나, 어떻게 뒷받침됐는지 한 줄 — 생성기가 결과에 붙인 값만 그대로 보여 준다.
    const researchLine = String((structuredContent as any)?._researchStats?.line || '').trim();
    if (researchLine) {
      appendLog(researchLine);
      if (activeModal.addLog) activeModal.addLog(researchLine);
    }

    // ✅ [v2.11.140] 생성 즉시 글 목록에 저장 — 발행 안 해도 남아야 함(사용자 요청).
    //   saveGeneratedPost가 currentPostId를 설정하므로 이후 발행/수정 시 같은 글로 업데이트(중복 없음).
    try { saveGeneratedPost(structuredContent, false); } catch (e) { console.warn('[GenerateContentKeywords] 목록 저장 실패(무시):', e); }

    // ✅ 위험 지표 업데이트 (AI탐지, 법적위험, SEO점수)
    updateRiskIndicators(structuredContent);

    // ✅ AI 글생성 진행률 모달 완료 표시
    if (!suppressModal && aiProgressModal.update) {
      aiProgressModal.update(100, '✅ 글 생성 완료!');
    }
    if (activeModal.addLog) activeModal.addLog(`✅ 콘텐츠 생성 완료 (${structuredContent.bodyPlain?.length || 0}자)`);

    await finishDraftWithPhotos({
      content: keywordPhotoDraft, keyword: searchQuery, contentMode, suppressModal, analyzed: keywordHeadingsAnalyzed,
    }, structuredContent.selectedTitle);

    toastManager.success('✅ AI 글 생성이 완료되었습니다!');

    // ✅ 발행 모드 상태 업데이트 (syncPublishMode에서 관리됨 — markContentGenerated가 처리)
  } catch (error) {
    showUnifiedProgress(0, '❌ 오류 발생', (error as Error).message);
    appendLog(`❌ 키워드 기반 콘텐츠 생성 실패: ${(error as Error).message}`);
    // 에러 로그는 항상 기록
    if (activeModal.addLog) activeModal.addLog(`❌ 오류: ${(error as Error).message}`);

    // ✅ [2026-03-22 FIX] 에러 표시 후 3초 뒤 통합 진행률 모달 자동 숨김 (재시도 가능하도록)
    setTimeout(() => {
      try { hideUnifiedProgress(); } catch (e) { /* ignore */ }
    }, 3000);

    // ✅ [2026-03-22 FIX] 글 생성 실패 시 글 생성 상태만 리셋 (세분화 리셋)
    if (typeof (window as any).resetContentGeneration === 'function') {
      (window as any).resetContentGeneration();
    }

    // 개별 모달인 경우에만 닫기
    if (!suppressModal && aiProgressModal.hide) {
      aiProgressModal.hide();
    }
    throw error;
  }
}

// ✅ 풀오토 발행 버튼 비활성화 함수
export function disableFullAutoPublishButton(reason: string): void {
  const fullAutoBtn = document.getElementById('full-auto-publish-btn') as HTMLButtonElement;
  if (fullAutoBtn) {
    fullAutoBtn.disabled = true;
    fullAutoBtn.style.opacity = '0.5';
    fullAutoBtn.style.cursor = 'not-allowed';
    fullAutoBtn.title = reason;
    appendLog(`⚠️ ${reason}`);
  }
}

export function enableFullAutoPublishButton(): void {
  const fullAutoBtn = document.getElementById('full-auto-publish-btn') as HTMLButtonElement;
  if (!fullAutoBtn) return;
  fullAutoBtn.disabled = false;
  fullAutoBtn.style.opacity = '1';
  fullAutoBtn.style.cursor = 'pointer';
  fullAutoBtn.title = '';
}

export function enableSemiAutoPublishButton(): void {
  const semiAutoBtn = document.getElementById('semi-auto-publish-btn') as HTMLButtonElement;
  if (!semiAutoBtn) return;
  semiAutoBtn.disabled = false;
  semiAutoBtn.style.opacity = '1';
  semiAutoBtn.style.cursor = 'pointer';
  semiAutoBtn.title = '';
}

// ✅ CTA 자동 생성 함수 (내 블로그 이전 글만 연결 - 외부 사이트 연결 금지!)
export function autoGenerateCTA(structuredContent: any): void {
  const ctaTextInput = document.getElementById('unified-cta-text') as HTMLInputElement;
  const ctaLinkInput = document.getElementById('unified-cta-link') as HTMLInputElement;

  if (!ctaTextInput || !ctaLinkInput) {
    console.log('[CTA] CTA 입력 필드를 찾을 수 없습니다');
    return;
  }

  try {
    const autoCTA = generateAutoCTA(structuredContent?.selectedTitle || structuredContent?.title || '', '');
    if (autoCTA.ctaLink) {
      markAutomaticPreviousPostCta(ctaLinkInput, autoCTA.ctaLink, ctaTextInput, autoCTA.ctaText);
      appendLog(`🔗 CTA 자동 생성: 내 블로그 이전 글 "${autoCTA.ctaText.replace(/^📖\s*/, '')}"`);
      return;
    }
  } catch (e) {
    console.warn('[CTA] CTA 자동 생성 실패:', e);
  }

  markAutomaticPreviousPostCta(ctaLinkInput, '', ctaTextInput, '');
  appendLog(`ℹ️ 앱에 저장된 이전 글 후보가 없습니다. 이전 글 엮기를 사용하면 발행 시 네이버에서 같은 블로그·카테고리의 최신 글을 조회합니다.`);
}

// ✅ 불러오기/백업 복원 시 CTA 자동 채움
export function autoFillCTAFromContent(): void {
  const titleInput = document.getElementById('unified-title') as HTMLInputElement;
  const bodyInput = document.getElementById('unified-body') as HTMLTextAreaElement;

  if (!titleInput || !bodyInput) return;

  const structuredContent = {
    title: titleInput.value,
    bodyPlain: bodyInput.value
  };

  autoGenerateCTA(structuredContent);
}

// 반자동 모드 필드에 콘텐츠 채우기 (통합 및 강화됨)
/**
 * [2026-09-09] 본문을 채운 뒤 소제목 패널도 다시 그린다.
 *   패널은 본문의 "## " 표기를 읽어 그리므로, 본문이 바뀌면 같이 갱신돼야 한다.
 *   import 순환을 피하려고 전역 창구로 부른다(패널이 스스로 등록해 둔다).
 */
function refreshHeadingPanel(): void {
  try {
    (window as any).renderHeadingList?.();
  } catch { /* 패널이 아직 없으면 무시 */ }
}

export function fillSemiAutoFields(
  structuredContent: any,
  options: FillSemiAutoFieldsOptions = {},
): void {
  // [2026-09-17] 미리보기는 차는데 반자동편집 필드만 비는 사고.
  //   updateUnifiedPreview 바로 다음이 이 함수인데, 첫 줄의 JSON.stringify 가
  //   순환 참조를 만나면 TypeError 를 던지고 필드 채움이 통째로 날아간다.
  //   (structuredContent 는 이미지·소제목·표가 붙으며 커지는 객체다)
  //   로그 100자 찍자고 전체 직렬화할 이유가 없으므로 필요한 필드만 찍는다.
  try {
    console.log('[fillSemiAutoFields] Called with:', {
      title: String(structuredContent?.selectedTitle || structuredContent?.title || '').slice(0, 60),
      bodyChars: String(structuredContent?.bodyPlain || structuredContent?.content || '').length,
      headings: Array.isArray(structuredContent?.headings) ? structuredContent.headings.length : 0,
    });
  } catch {
    /* 로그는 실패해도 본 작업을 막지 않는다 */
  }

  // 반자동 모드 섹션 표시
  const semiAutoSection = document.getElementById('unified-semi-auto-section');
  if (semiAutoSection) {
    console.log('[fillSemiAutoFields] Showing unified-semi-auto-section');
    semiAutoSection.style.display = 'block';
    // 부드러운 애니메이션
    semiAutoSection.style.opacity = '0.5';
    setTimeout(() => {
      semiAutoSection.style.opacity = '1';
      semiAutoSection.style.transition = 'opacity 0.3s ease';
    }, 50);

    // 섹션으로 스크롤
    if (options.scroll !== false) {
      setTimeout(() => {
        semiAutoSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 300);
    }
  } else {
    console.warn('[fillSemiAutoFields] unified-semi-auto-section NOT found in DOM!');
  }

  if (!structuredContent) {
    console.error('[fillSemiAutoFields] structuredContent is null or undefined!');
    return;
  }

  structuredContent = {
    ...structuredContent,
    hashtags: normalizeHashtags(structuredContent.hashtags),
  };

  // 제목 필드 채움 (수정 가능)
  const titleInput = document.getElementById('unified-generated-title') as HTMLInputElement;
  if (titleInput) {
    let val = structuredContent.selectedTitle || structuredContent.title || '';
    // ✅ [2026-03-10 FIX] URL이 제목 필드에 표시되는 것을 방지
    if (/^https?:\/\//i.test(val.trim())) {
      console.warn(`[fillSemiAutoFields] ⚠️ 제목이 URL이므로 빈 문자열로 대체: "${val.substring(0, 60)}"`);
      val = '';
    }
    console.log('[fillSemiAutoFields] Updating title:', val);
    titleInput.value = val;
    titleInput.readOnly = false;
    appendLog(`📝 제목: "${val}"`);
  } else {
    console.error('[fillSemiAutoFields] unified-generated-title NOT found!');
  }
  renderTitleCandidateChips(structuredContent, applyTitleCandidate);

  // 본문 필드 채움 (수정 가능)
  const contentTextarea = document.getElementById('unified-generated-content') as HTMLTextAreaElement;
  if (contentTextarea) {
    let body = structuredContent.bodyPlain || structuredContent.content || '';
    // [2026-09-03 사장님 라이브] 표 적용(applyPendingArticleTables)이 세운 _preferBodyPlain 으로 텍스트 상자가 생성기의
    //   bodyPlain(소제목 제목 줄 없음, 실측 0/5)이 됐고, 발행 해석기가 소제목을 못 찾아 "이미지 넣을 자리 없음" 확인창이 떴다.
    //   제목만 빠진 재조립(내용은 소제목과 같음)이면 bodyPlain 우선을 풀고 소제목에서 다시 조립한다.
    //   페러프레이징은 본문이 진짜 권위라 예외 — 그 경로는 rebuildHeadingsFromPreferredBody 가 맡는다.
    const titlelessReconstruction = structuredContent._source !== 'paraphrase'
      && structuredContent._paraphrased !== true
      && Array.isArray(structuredContent.headings)
      && structuredContent.headings.length > 0
      && bodyIsTitlelessReconstruction(body, structuredContent.headings);
    if (titlelessReconstruction) {
      console.warn('[fillSemiAutoFields] ⚠️ bodyPlain 우선이지만 소제목 제목이 본문에 없는 재조립본 → headings 에서 재구성 (이미지 자리 보존)');
    }
    const preferBodyPlain = !titlelessReconstruction && (
      structuredContent._preferBodyPlain === true ||
      structuredContent._source === 'paraphrase' ||
      structuredContent._paraphrased === true
    );

    // ✅ [핵심 수정] 소제목이 있으면 항상 headings에서 본문 재구성
    // 미리보기(headings)와 편집 필드(bodyPlain)가 다른 내용일 수 있으므로 동기화
    if (!preferBodyPlain && structuredContent.headings && structuredContent.headings.length > 0) {
      console.log('[fillSemiAutoFields] ✅ headings에서 본문 재구성 (미리보기와 동기화)');
      const headings = structuredContent.headings;
      const structuredBlocks: string[] = [];

      // 도입부 있으면 추가
      if (structuredContent.introduction) {
        structuredBlocks.push(structuredContent.introduction);
      }

      // 소제목 + 본문 조합
      headings.forEach((h: any) => {
        if (h.title) {
          structuredBlocks.push(h.title);  // ### 없이 제목만
        }
        if (h.content) {
          structuredBlocks.push(h.content);
        } else if (h.summary) {
          structuredBlocks.push(h.summary);
        }
      });

      // 마무리 있으면 추가
      if (structuredContent.conclusion) {
        structuredBlocks.push(structuredContent.conclusion);
      }

      if (structuredBlocks.length > 0) {
        body = structuredBlocks.join('\n\n');
      }
    }

    const normalized = normalizeReadableBodyText(body);
    // [v2.11.140] Write the reconstructed body (intro + headings + conclusion) back to
    // structuredContent too. Previously only the textarea got it, so saveGeneratedPost
    // persisted the stale bodyPlain (which never contains the introduction) and loading
    // the post from the list showed the body without its intro paragraph.
    // _bodyReconstructedFromHeadings keeps the automation on the accurate
    // heading.content-direct path: bodyPlain now contains heading titles, which would
    // otherwise flip bodyTextHasHeadingMarkers and re-enable the fragile
    // extractBodyForHeading slicing (conclusion double-typing risk).
    const reconstructedFromHeadings = !preferBodyPlain
      && Array.isArray(structuredContent.headings)
      && structuredContent.headings.length > 0;
    structuredContent = {
      ...structuredContent,
      bodyPlain: normalized,
      content: normalized,
      ...(reconstructedFromHeadings ? { _bodyReconstructedFromHeadings: true } : {}),
    };
    console.log('[fillSemiAutoFields] Updating content (length):', normalized.length);
    contentTextarea.value = normalized;
    contentTextarea.readOnly = false;
    appendLog(`📄 본문: ${normalized.length}자`);
  } else {
    console.error('[fillSemiAutoFields] unified-generated-content NOT found!');
  }

  // 해시태그 필드 채움 (수정 가능)
  const hashtagsInput = document.getElementById('unified-generated-hashtags') as HTMLInputElement;
  if (hashtagsInput) {
    // [v2.11.140d] Display with '#' prefix (user request); normalizeHashtags strips it on read.
    const hashtagsStr = structuredContent.hashtags.map((tag: string) => `#${tag}`).join(' ');
    console.log('[fillSemiAutoFields] Updating hashtags:', hashtagsStr);
    hashtagsInput.value = hashtagsStr;
    hashtagsInput.readOnly = false;
    appendLog(`🏷️ 해시태그: ${hashtagsStr}`);
  } else if (!hashtagsInput) {
    console.error('[fillSemiAutoFields] unified-generated-hashtags NOT found!');
  }

  // 소제목 정보 저장
  currentStructuredContent = structuredContent;
  (window as any).currentStructuredContent = structuredContent;


  // ✅ 이미지 관리 탭 제목 필드도 자동으로 채우기
  const imageTitleInput = document.getElementById('image-title') as HTMLInputElement;
  if (imageTitleInput && structuredContent.selectedTitle) {
    imageTitleInput.value = structuredContent.selectedTitle;
    appendLog(`📝 이미지 관리 탭 제목도 자동 입력: "${structuredContent.selectedTitle}"`);
  }

  const shouldPersist = options.persist !== false;
  if (shouldPersist) {
    const postId = saveGeneratedPost(structuredContent);
    if (postId) {
      currentPostId = postId;
      structuredContent = { ...structuredContent, _postId: postId };
    }
  } else {
    const restoredPostId = typeof structuredContent._postId === 'string'
      ? structuredContent._postId.trim()
      : '';
    currentPostId = restoredPostId || null;
  }

  currentStructuredContent = structuredContent;
  (window as any).currentStructuredContent = structuredContent;

  if (shouldPersist) {
    startAutosave();
    startAutoBackup();
    console.debug('[contentGeneration] 자동 저장/백업 시작됨');
    refreshGeneratedPostsList();
  }

  // ✅ [New] 미리보기 즉시 동기화
  syncIntegratedPreviewFromInputs();
  // [2026-09-09] 본문이 바뀌었으니 소제목 패널도 다시 그린다.
  refreshHeadingPanel();
}

// ✅ [2026-03-29] 페러프레이징 모드 100점 개선
// 결함 수정: 다중클릭방지, 원본백업/복원, 응답검증, saveGeneratedPost, 프롬프트이중주입제거, 에러토스트

// ✅ 불용어 목록 (키워드 추출 품질 향상)
const KOREAN_STOP_WORDS = new Set([
  '이', '그', '저', '것', '수', '등', '및', '더', '를', '을', '에서', '으로', '에게', '까지',
  '부터', '대한', '위한', '통한', '따른', '관한', '있는', '없는', '하는', '되는', '같은',
  '모든', '매우', '아주', '정말', '진짜', '완전', '방법', '추천', '후기', '리뷰', '정리',
  '소개', '안내', '가이드', '비교', '분석', '총정리', '핵심', '포인트', '기본',
]);

// ✅ 다중 클릭 방지 플래그
let isParaphrasing = false;

/**
 * 1단 분석 호출. 분석은 보조 단계라 어떤 실패도 페러프레이징을 멈추지 않는다 —
 * 실패하면 재료 없이(=기존 동작) 2단으로 넘어간다. 결과는 로그로만 남긴다.
 */
async function analyzeParaphraseSourceSafely(
  payload: { title: string; body: string; hashtags: string; generator: string },
): Promise<{ analysis?: any; brief?: string } | null> {
  const api = window.api as any;
  if (typeof api?.analyzeParaphraseSource !== 'function') {
    appendLog('ℹ️ 원본 분석 기능을 불러오지 못했습니다 — 분석 없이 재작성합니다.');
    return null;
  }
  try {
    const res = await api.analyzeParaphraseSource(payload);
    if (!res?.success || !res.analysis) {
      const reason = res?.reason === 'no_engine'
        ? '분석에 쓸 API 키나 에이전트가 없습니다'
        : res?.reason === 'unparsable'
          ? '분석 응답을 해석하지 못했습니다'
          : res?.message || '원인 미상';
      appendLog(`⚠️ 원본 노출 분석 실패(${reason}) — 분석 없이 재작성합니다.`);
      return null;
    }
    const analysis = res.analysis;
    appendLog(`🔍 원본 노출 분석 완료 (${res.engine || '엔진 미상'}, ${Math.round((res.durationMs || 0) / 100) / 10}초)`);
    if (analysis.exposureHypothesis) appendLog(`   └ 노출 근거: ${analysis.exposureHypothesis}`);
    if (analysis.clickReason) appendLog(`   └ 클릭 이유: ${analysis.clickReason}`);
    if (Array.isArray(analysis.gaps) && analysis.gaps.length > 0) {
      appendLog(`   └ 상위호환 지점 ${analysis.gaps.length}개: ${analysis.gaps.join(' / ')}`);
    }
    return res;
  } catch (error) {
    appendLog(`⚠️ 원본 노출 분석 오류(${(error as Error)?.message || '알 수 없음'}) — 분석 없이 재작성합니다.`);
    return null;
  }
}

// ✅ 페러프레이징 모드로 글쓰기
export async function paraphraseContent(): Promise<void> {
  console.log('[paraphraseContent] 함수 시작됨');

  // ✅ [결함 #5] 다중 클릭 방지
  if (isParaphrasing) {
    toastManager.warning('⏳ 페러프레이징이 이미 진행 중입니다. 잠시 기다려주세요.', 3000);
    console.warn('[paraphraseContent] 중복 호출 차단됨');
    return;
  }

  const paraphraseBtn = document.getElementById('paraphrase-mode-btn') as HTMLButtonElement | null;

  const titleInput = document.getElementById('unified-generated-title') as HTMLInputElement;
  const contentTextarea = document.getElementById('unified-generated-content') as HTMLTextAreaElement;
  const hashtagsInput = document.getElementById('unified-generated-hashtags') as HTMLInputElement;

  console.log('[paraphraseContent] DOM 요소 확인:', { titleInput: !!titleInput, contentTextarea: !!contentTextarea, hashtagsInput: !!hashtagsInput });

  const title = titleInput?.value.trim() || '';
  const content = contentTextarea?.value.trim() || '';
  const hashtags = hashtagsInput?.value.trim() || '';

  console.log('[paraphraseContent] 입력값:', { titleLen: title.length, contentLen: content.length, hashtagsLen: hashtags.length });

  if (!title && !content) {
    toastManager.warning('⚠️ 제목 또는 본문을 먼저 입력해주세요.', 5000);
    appendLog('⚠️ 페러프레이징 취소: 제목과 본문이 비어있습니다.');
    return;
  }

  // ✅ [결함 #7] 원본 백업 (실패 시 복원용)
  const backupTitle = title;
  const backupContent = content;
  const backupHashtags = hashtags;

  // ✅ 실행 잠금
  isParaphrasing = true;
  if (paraphraseBtn) {
    paraphraseBtn.disabled = true;
    paraphraseBtn.style.opacity = '0.5';
    paraphraseBtn.style.cursor = 'not-allowed';
  }

  try {
    appendLog('✨ 페러프레이징 모드: 글의 퀄리티를 개선하여 새롭게 작성 중...');
    showUnifiedProgress(10, '페러프레이징 시작...', 'AI가 글을 분석하고 개선 중입니다');

    // [v2.10.170] 페러프레이징 진행 모달 표시 — 사용자 보고 "글생성중 모달이 떠야"
    showGenerationModal('✨ 페러프레이징 중...', 'AI가 원본 글을 분석하고 자연스럽게 재작성하는 중입니다', 10);

    // 기존 콘텐츠 초기화
    if (currentStructuredContent) {
      currentStructuredContent = null;
      (window as any).currentStructuredContent = null;
      generatedImages = [];
    }

    const generator = UnifiedDOMCache.getGenerator();
    // ✅ 에이전트 모드 사전 가드 — 미준비면 중단 (finally가 모달/잠금 정리, silent 폴백 없음)
    if (!(await ensureAgentEngineReady(generator))) return;
    const targetAge = 'all';
    const toneStyle = UnifiedDOMCache.getToneStyle();
    const articleType = (document.getElementById('unified-article-type') as HTMLSelectElement)?.value || 'general';
    const minChars = parseInt((document.getElementById('unified-min-chars') as HTMLInputElement)?.value) || 2000;

    // ✅ 원문 구성
    let originalContent = '';
    if (title) originalContent += `제목: ${title}\n\n`;
    if (content) originalContent += `본문:\n${content}\n\n`;
    if (hashtags) originalContent += `해시태그: ${hashtags}`;

    // [2026-08-23] 1단: 원본이 왜 노출됐는지 먼저 읽는다.
    //   원본은 이미 상위노출/홈판노출된 글이다. 그대로 바꿔 쓰는 대신 노출 요인을 읽어
    //   2단 작성의 재료로 넘긴다. 분석이 실패해도 페러프레이징은 그대로 진행한다.
    showUnifiedProgress(20, '원본 노출 분석 중...', '이 글이 왜 떴는지 읽는 중입니다');
    showGenerationModal('🔍 원본 노출 분석 중...', '이 글이 왜 상위노출됐는지 읽고 있습니다', 20);
    const sourceAnalysis = await analyzeParaphraseSourceSafely({ title, body: content, hashtags, generator });
    const upgradeBrief = String(sourceAnalysis?.brief || '');

    // ✅ [결함 #8] 키워드 추출 개선 — 불용어 제거
    // [2026-08-23] 1단 분석이 성공하면 그 메인/서브 키워드를 쓴다. 제목을 띄어쓰기로 잘라
    //   앞 조각을 메인키워드로 삼던 방식은 "9월 30일 청약통장 전환 마감?" 같은 제목에서
    //   메인키워드를 '9월'로 만들었다(실측). 복합어를 만들지 못하고 순서를 중요도로 착각한다.
    const analyzedKeywords: string[] = [
      String(sourceAnalysis?.analysis?.mainKeyword || '').trim(),
      ...(Array.isArray(sourceAnalysis?.analysis?.subKeywords) ? sourceAnalysis.analysis.subKeywords : []),
    ]
      .map((keyword: unknown) => String(keyword || '').trim())
      .filter((keyword: string) => keyword.length > 0)
      .slice(0, 5);
    const paraphraseKeywords = analyzedKeywords.length > 0
      ? analyzedKeywords
      : (title
        ? title.split(/[\s,]+/)
            .filter((w: string) => w.length >= 2 && !KOREAN_STOP_WORDS.has(w))
            .slice(0, 5)
        : []);
    if (analyzedKeywords.length > 0) {
      appendLog(`🎯 메인키워드: ${paraphraseKeywords[0]}${paraphraseKeywords.length > 1 ? ` (서브: ${paraphraseKeywords.slice(1).join(', ')})` : ''}`);
    } else {
      appendLog('⚠️ 분석 키워드를 얻지 못해 제목 기반 키워드로 진행합니다.');
    }

    const paraphrasePrompt = `위 글을 완전히 새롭게 재작성해주세요.
${upgradeBrief ? `
${upgradeBrief}
` : ''}

════════════════════════════════════════
🔥 패러프레이징 100점 공식 🔥
════════════════════════════════════════

[핵심 목표]
1. AI 탐지 100% 회피 (사람이 쓴 것처럼)
2. 네이버 상위노출/홈판노출 최적화
3. 원본 의미는 유지하되 표현은 완전히 새롭게

════════════════════════════════════════
📌 문장 변환 필수 규칙 (AI 탐지 회피)
════════════════════════════════════════

[문장 구조 변환]
- 능동태 ↔ 피동태 전환: "나는 ~했다" → "~가 되었다"
- 문장 순서 변경: 결론 → 과정 또는 과정 → 결론
- 복문 → 단문: 긴 문장을 2~3개로 분리
- 단문 → 복문: 짧은 문장들을 자연스럽게 연결

[어휘 변환 - 동의어 적극 활용]
- "좋다" → "괜찮다/만족스럽다/마음에 들다"
- "나쁘다" → "아쉽다/별로다/기대 이하다"
- "많다" → "꽤 된다/여럿이다/상당하다"
- "중요하다" → "핵심이다/빠지면 안 된다/꼭 알아야 한다"

[AI티 제거 필수]
❌ 절대 금지: "물론", "확실히", "분명히", "~것입니다", "~하겠습니다"
❌ 절대 금지: "살펴보겠습니다", "알아보겠습니다", "정리하자면"
❌ 절대 금지 (정보형 클리셰 — 사용자 보고 자주 나타남):
   "알고보니", "실생활에 적용해보니", "확실히 다르다고 느낀 건"
   "비용 대비 효율을 따지면", "하나하나 뜯어보니", "직접 사용해보니"
   "꼼꼼히 살펴보면", "자세히 분석해보면", "면밀히 검토하면"
✅ 대신 사용: "저도 그랬어요", "솔직히", "근데", "그래서", "아무튼"

[문체 규칙]
- 사용자가 선택한 글톤(STYLE OVERRIDE)에 맞는 어미를 사용하라
- 기본값: 자연스러운 구어체 (사용자 설정이 없을 때만)
- AI 특유의 딱딱한 설명체 금지
- ⚠️ 원본 글의 *주제/장르*를 반드시 유지하라:
  · 스타/연예 이슈 글 → 정보형/리뷰형 표현("비용 대비", "실생활 적용") 절대 금지
  · 정보형 글 → 가십/감정형 표현 절대 금지
  · 원본의 주제와 맞지 않는 클리셰 삽입 = 글 망침. 절대 추가 금지.

════════════════════════════════════════
📌 제목 100점 재작성 — 추론이 먼저다
════════════════════════════════════════

[0단계 — 제목 쓰기 전에 반드시 추론]
① 원본 글에서 독자가 실제로 얻는 답이 무엇인지, 가장 의외이거나 구체적인 지점이
   어디인지 찾는다 (원본에 있는 것만 — 날조 금지).
② 그로부터 clickReason 을 정한다: "지나가던 사람이 이 글을 클릭할 단 하나의 이유".
③ 모든 제목은 그 clickReason 에서 출발한다. 원본 제목을 복사하거나 단어만
   재배열한 제목 = 0점.

[제목 규칙]
- 핵심키워드를 자연스러운 위치에 1회 포함 + clickReason 이 읽히는 구체 상황·판단 기준.
- 요약 명사 종결 금지: "~총정리/~완벽 가이드/~정리/~모음/~현황"으로 끝나면
  보도자료 문형이라 0점 — 궁금증이 남는 서술이나 의문으로 끝낸다.
- 클릭베이트 금지: "충격/소름/경악/난리/울컥" 같은 근거 없는 감정어 0점.
  자극은 원본 속 실제 사실의 의외성에서만 끌어온다.
- [자가검증] 제목을 짓고 "이 제목을 본 사람이 왜 클릭하나?"를 한 문장으로 써 본다.
  자연스럽게 안 써지면 버리고 다시. 제목만 읽고 0.5초 안에 무슨 이야기인지
  파악되지 않으면 0점.

════════════════════════════════════════
📌 도입부 후킹 100점 재작성
════════════════════════════════════════

[첫 문장 — *원본 글 주제/톤에 맞춰 자율 작성*]
⚠️ 하드코딩 금지 — 절대 다음 예시를 *그대로* 사용하지 마라:
  ❌ "솔직히 말하면요", "저도 처음엔 이랬어요" 같은 *고정 문구* 복붙
원칙:
  - 원본 글이 *정보형*이면 → 핵심 결론을 *한 줄로* 던지는 형태
  - 원본 글이 *감성/이슈*이면 → 원본의 *실제 사건/인물*에 대한 자연스러운 반응
  - 원본 글이 *제품 리뷰*이면 → 실사용 후 *구체적 인상*
  → 원본 글 내용 분석 후 *추론*해서 자연스러운 후킹 작성

[도입부 3줄 구성]
1줄: 공감/충격 (15~25자) — 원본 내용 기반, 일반 클리셰 금지
2줄: 상황 설명 (20~30자)
3줄: 본문 유도 (20~30자)

════════════════════════════════════════
📌 본문 변환 규칙
════════════════════════════════════════

[소제목 재작성]
- 원본 소제목 의미 유지하되 표현 완전 변경
- 감정/행동 중심 소제목으로 변환
- 단, *원본 글의 주제/방향성* 보존 — 긍정 글을 부정으로, 정보 글을 가십으로 변형 절대 금지

[문단 재구성]
- 문단 순서 섞기 (논리적 흐름 유지하면서)
- 예시/사례 추가 또는 변경
- 숫자/데이터 표현 방식 변경 (50% → 절반, 2배 → 두 배로)
- ⚠️ 원본에 *없는* 사실/사건/인물 발언 *절대 추가 금지*

[반응 블록 — *원본 글에 있을 때만*]
- 원본 글에 *실제 댓글/반응/사례*가 있으면 그것을 자연스럽게 인용
- 원본에 *없으면* 추가하지 마라. 일반적 "~라는 댓글이 많았어요" 같은 클리셰 환각 금지

════════════════════════════════════════
📌 AI 인용 최적화 (네이버 AI 대응)
════════════════════════════════════════

[인용 가능한 팩트 문장 3개 이상]
- *원본 글에 있는 실제 팩트*를 *자연스러운 형태로* 명료하게 표현
- 하드코딩된 "핵심은 딱 하나예요" 같은 고정 도입어 *복붙 금지*
- AI 추론으로 *원본 글의 핵심 인사이트*를 *각 문장마다 다른 표현*으로 작성

[구조화된 정보]
- 숫자 리스트 1개 이상 (단, 원본에 *없는 숫자* 환각 금지)
- 비교/대조 문장 1개 이상 (원본 내용 기반)

════════════════════════════════════════
📌 원본 해시태그 참고
════════════════════════════════════════
${hashtags ? `원본 해시태그: ${hashtags}\n위 해시태그를 참고하여 유사하지만 더 최적화된 해시태그를 생성하세요.` : '자유롭게 최적 해시태그를 생성하세요.'}

════════════════════════════════════════
⚠️ 최종 체크리스트
════════════════════════════════════════

□ AI 탐지 금지 표현 0개
□ 사용자 선택 글톤에 맞는 어미 통일
□ 제목이 clickReason 에서 출발했고, 원본 제목 복사·재배열이 아님
□ 제목에 총정리/완벽 가이드/충격/소름류 상투 트리거 없음
□ 도입부 3줄 후킹 패턴 적용
□ 소제목 5개 이상
□ 인용 가능한 팩트 문장 3개 이상
□ 원본과 문장 유사도 30% 이하 (완전히 새롭게)

결과물은 AI가 아닌 사람이 직접 쓴 것처럼 자연스러워야 합니다.`;

    showUnifiedProgress(40, 'AI가 상위호환으로 재작성 중...', '분석 결과를 재료로 글을 새로 쓰는 중');
    showGenerationModal('✨ 상위호환으로 재작성 중...', '1단 분석 결과를 재료로 원본보다 한 겹 더 깊게 씁니다', 40);
    appendContentGenerationRetryNotice();

    // ✅ [결함 #3] 프롬프트 이중 주입 제거
    // draftText에는 원문만, customPrompt에만 재작성 규칙 전달
    const payload = {
      assembly: {
        generator: generator as 'gemini' | 'openai' | 'claude' | 'perplexity',
        draftText: originalContent,
        targetAge: targetAge as '20s' | '30s' | '40s' | '50s' | 'all',
        minChars,
        articleType,
        toneStyle,
        contentMode: 'custom' as const,
        customPrompt: paraphrasePrompt,
        keywords: paraphraseKeywords,
      }
    };

    const apiClient = EnhancedApiClient.getInstance();
    const apiResponse = await apiClient.call(
      'generateStructuredContent',
      [payload],
      {
        retryCount: CONTENT_GENERATION_RETRY_COUNT,
        retryDelay: 3000,
        timeout: resolveContentGenerationTimeoutMs(generator) // ✅ 6분(구독 CLI 엔진 15분) 타임아웃 + timeout 시 main 요청 abort
      }
    );

    if (!apiResponse.success || !apiResponse.data?.success) {
      throw new Error(apiResponse.data?.message || apiResponse.error || '페러프레이징 실패');
    }

    showUnifiedProgress(80, '페러프레이징 완료!', '개선된 글을 필드에 채우는 중');
    // [v2.10.170] 모달 progress 업데이트
    showGenerationModal('✨ 페러프레이징 완료!', '개선된 글을 화면에 반영하는 중...', 80);

    const result = apiResponse.data;

    // ✅ [결함 #6] API 응답 구조 검증
    let structuredContent = result.content;
    if (!structuredContent || typeof structuredContent !== 'object') {
      throw new Error('페러프레이징 응답 데이터가 유효하지 않습니다.');
    }
    structuredContent = applyPendingArticleTablesToGeneratedContent(structuredContent);

    // 필드에 개선된 글 채우기 (검증 후 반영)
    if (titleInput && structuredContent.selectedTitle && typeof structuredContent.selectedTitle === 'string') {
      titleInput.value = structuredContent.selectedTitle;
    }
    structuredContent._source = 'paraphrase';
    structuredContent._paraphrased = true;
    structuredContent._preferBodyPlain = true;
    structuredContent._bodyManuallyEdited = true;

    if (contentTextarea && structuredContent.bodyPlain && typeof structuredContent.bodyPlain === 'string') {
      const normalized = normalizeReadableBodyText(structuredContent.bodyPlain);
      structuredContent.bodyPlain = normalized;
      structuredContent.content = normalized;
      contentTextarea.value = normalized;
    } else if (contentTextarea) {
      // bodyPlain이 없으면 원본 유지 (덮어쓰기 방지)
      console.warn('[paraphraseContent] ⚠️ bodyPlain 없음 — 원본 본문 유지');
      appendLog('⚠️ AI 응답에 본문이 없어 원본을 유지합니다.');
    }
    if (hashtagsInput && Array.isArray(structuredContent.hashtags) && structuredContent.hashtags.length > 0) {
      // [v2.11.140d] Display with '#' prefix (user request); normalizeHashtags strips it on read.
      hashtagsInput.value = structuredContent.hashtags.map((tag: string) => `#${tag}`).join(' ');
    }

    // [Phase 1-1/v2.11.0] 통합 post-processing 파이프라인 호출 — 5회 재발 영구 차단.
    //   배경: v2.10.117~122에서 paraphraseContent post-processing 단계(저장/분석/펼치기/마킹/이미지타이틀)를
    //   *하나씩* 추가하다가 5번 fix 반복. D3 진단 결과: generateContent와 분리된 분산 코드가 원인.
    //   해결: applyContentPostProcessing이 모든 단계를 *동일 순서*로 실행 → 누락 불가능.
    rebuildHeadingsFromPreferredBody(structuredContent);
    await applyContentPostProcessing(structuredContent, { source: 'paraphrase', forceNew: true });

    appendLog('✨ 페러프레이징 완료! 필드를 확인해주세요.');
    toastManager.success('✅ 페러프레이징 완료! 개선된 글이 반영되었습니다.', 5000);
  } catch (error: any) {
    console.error('Paraphrase failed:', error);
    appendLog(`❌ 페러프레이징 실패: ${error.message}`);

    // ✅ [결함 #4] catch 블록에 토스트 에러 표시
    toastManager.error(`❌ 페러프레이징 실패: ${error.message}`, 8000);

    // ✅ [결함 #7] 실패 시 원본 복원
    if (backupTitle && document.getElementById('unified-generated-title')) {
      (document.getElementById('unified-generated-title') as HTMLInputElement).value = backupTitle;
    }
    if (backupContent && document.getElementById('unified-generated-content')) {
      (document.getElementById('unified-generated-content') as HTMLTextAreaElement).value = backupContent;
    }
    if (backupHashtags && document.getElementById('unified-generated-hashtags')) {
      (document.getElementById('unified-generated-hashtags') as HTMLInputElement).value = backupHashtags;
    }
    appendLog('🔄 원본 복원됨 — 페러프레이징 전 상태로 돌아갔습니다.');
  } finally {
    hideUnifiedProgress();
    // [v2.10.170] 모달 hide
    hideGenerationModal();

    // ✅ 실행 잠금 해제
    isParaphrasing = false;
    if (paraphraseBtn) {
      paraphraseBtn.disabled = false;
      paraphraseBtn.style.opacity = '1';
      paraphraseBtn.style.cursor = 'pointer';
    }
  }
}

// [v2.10.170] 페러프레이징/글 생성 진행 모달 helper
// [2026-08-23] DOM 제어는 appProgressModal로 옮겼다 — 이미지 관리 탭도 같은 오버레이를 쓴다.
function showGenerationModal(title: string, message: string, percent: number): void {
  showAppProgressModal(title, message, percent);
}

function hideGenerationModal(): void {
  hideAppProgressModal();
}


// ✅ 갤러리 뷰 전환 상태
// ✅ [v1.4.59] let 복원 — postListUI.ts에서 재할당
let isGalleryView = false;



