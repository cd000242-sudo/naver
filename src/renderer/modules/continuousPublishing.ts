// ============================================
// 연속 발행 모듈 (Continuous Publishing)
// modules/continuousPublishing.ts
// ============================================

import { applyPreviousPostPolicy } from '../../shared/previousPostPolicy.js';
import { imgSyncMarkEnginePicked, imgSyncNotify, imgSyncShoppingEngineFor } from '../../runtime/imageSettingsSync.js';
import { resolveRendererPublicationScope } from '../utils/previousPostScope.js';
import { normalizeRetiredNanoEngine } from '../../runtime/imageProviderMigration.js';
import { createTime24Select, bindTime24Events, setTime24Value, setTime24ValueByIdx } from '../utils/time24Select';
import { applyKeywordPrefixToTitle } from '../utils/titleUtils.js';
import type { ContinuousQueueItem } from '../types/index';
import { GstopHaltedError } from '../../generationStop/stageGate.js';
import { generationStopEndRun, generationStopRunStage } from './generationStopGate.js';
import { continuousStopClear, continuousStopContext, continuousStopRestoreQueue } from './continuousStopResume.js';
import { resolvePublishModeAfterScheduleRemoved } from './continuousPublishModeHelpers';
import {
  resolveShoppingRepresentativeReference,
  resolveUsableShoppingReferenceSource,
} from '../../image/shoppingReferenceGeneration.js';
import { resolvePublishFloorSec, publishIntervalToFields, formatContinuousIntervalLabel, DEFAULT_MIN_PUBLISH_INTERVAL_MINUTES } from '../../automation/publishIntervalPolicy.js';
import { awaitNetworkWaitRecheck, createQueuePublishError, extractAccountStopCode, readAccountPause, requiresAccountStop } from '../../automation/publishFailureClassifier.js';
import { showAccountPauseModal } from './accountPauseModal.js';
import { publishPreflightEnsureReady } from './publishStartPreflight.js';
import { describeFullAutoImagePolicy } from '../../image/fullAuto/fullAutoImagePolicy.js';
import { describeFullAutoImageStage } from '../../image/fullAuto/fullAutoImageSlots.js';
import { describeFullAutoImageReview } from '../../image/fullAuto/fullAutoPublishDecision.js';
import { recheckFullAutoDecisionBeforePublish, runFullAutoImages } from '../../image/fullAuto/fullAutoImageRunner.js';
import { describeFullAutoQueueItem } from '../../image/fullAuto/fullAutoQueueStatus.js';
import { mergeCustomPrompt } from '../../contentRequestSections.js';
import { toneAndEndingLabel } from './sentenceEndingControl.js';
// ✅ [v2.10.288] subImageMode import 제거 — line 10-12에 명시된 패턴 적용.
//   렌더러 빌드 스크립트가 require()를 정규식 삭제 → subImageMode_1 is not defined 회귀 차단.
type SubImageMode = 'ai' | 'collected';
function sanitizeContinuousPostExternalUrl(value: unknown): string {
  const raw = String(value ?? '').trim();
  if (!raw || raw.length > 8_192) return '';
  try {
    const parsed = new URL(raw);
    return /^https?:$/u.test(parsed.protocol) ? parsed.toString() : '';
  } catch {
    return '';
  }
}

function getSubImageMode(): SubImageMode {
  try {
    const mode = resolvePipelineConfig('continuous').shopping.subImageMode;
    if (mode === 'ai' || mode === 'collected') return mode;
  } catch { /* ignore */ }
  return 'collected';
}
function setSubImageMode(mode: SubImageMode): void {
  try {
    const w = (typeof window !== 'undefined' ? (window as any) : null);
    if (w && typeof w.setSubImageMode === 'function') {
      w.setSubImageMode(mode);
      return;
    }
    localStorage.setItem('scSubImageMode', mode);
    localStorage.setItem('scSubImageSource', mode);
  } catch { /* ignore */ }
}

// v2.7.2: 메인 프로세스 모듈 import 제거 — 렌더러 빌드 스크립트가 require()를
// 정규식 삭제하므로 import한 심볼이 undefined로 남는 ReferenceError 발생
// (forbiddenPhrases_1 is not defined). 렌더러 전용 사본을 직접 인라인한다.
// 원본은 src/content/forbiddenPhrases.ts:META_CRITIQUE_PHRASES — 동기화 필요.
const META_CRITIQUE_PHRASES: readonly string[] = [
  '자체비평', '자체 비평', '자기비평', '자기 비평',
  '자가검수', '자가 검수', '자가점검', '자가 점검',
  '자체점검', '자체 점검', '자체검수', '자체 검수',
  '메타 검수', '메타검수',
  '솔직하게 자체', '솔직히 자체',
  '솔직하게 평가하', '솔직히 평가하',
  '평가해보겠', '평가해 보겠',
  '점검해보겠', '점검해 보겠',
  '검수해보겠', '검수해 보겠',
  '자체 평가하', '자체평가하', '자기 평가하', '자기평가하',
  '체크리스트로 확인', '체크리스트로 점검', '체크리스트로 검수',
  '체크리스트를 진행', '체크리스트를 통해 검수',
  '자가검수 체크', '자가점검 체크', '자체비평 체크',
];

// ── 렌더러 전역 변수/함수 선언 (renderer.ts에서 정의) ──
declare const toastManager: { success: (msg: string, duration?: number) => void; error: (msg: string, duration?: number) => void; warning: (msg: string, duration?: number) => void; info: (msg: string, duration?: number) => void };
// ✅ [v2.10.84] openaiImageGuard.js가 빌드 시 같은 스코프에 inline됨 → declare로 호출
declare function runOpenAIImageGuard(imageSource: string): Promise<boolean>;
declare function resolveInterruptedPublishStatus<T extends string>(publishStarted: boolean, beforeCommitStatus: T): 'uncertain' | T;
declare const ImageManager: { getAll: () => any[]; getAllImages: () => any[]; setAll: (imgs: any[]) => void; add: (img: any) => void; clear: () => void; clearAll: () => void; count: () => number; headings: any[]; setImage: (key: string | number, img: any) => void; hasImage: (key: string | number) => boolean; imageMap: Map<string, any[]>; setHeadings: (h: any[]) => void; unsetHeadings: Set<string>; getImagesByHeading: (heading: string) => any[]; removeImage: (key: string | number, idx?: number) => void; addImage: (heading: string, img: any) => void };
declare const UnifiedDOMCache: { getImageSource: () => string; [key: string]: any };
declare const appendLog: (msg: string, logOutputId?: string) => void;
declare let isContinuousMode: boolean;
declare let continuousQueue: string[];
declare let continuousCountdown: number;
declare let continuousInterval: NodeJS.Timeout | null;
// [v2.10.110] Enhanced 큐의 setTimeout ID — stopContinuousMode에서 clearTimeout 필요.
//   미보관 시: 중지 후 7~12분 뒤 processNextInQueueEnhanced 자동 재시작 위험 (Agent K/N 보고).
let _enhancedQueueTimer: ReturnType<typeof setTimeout> | null = null;
declare let currentStructuredContent: any;
declare let currentPostId: string | null;
declare let __continuousV2Initialized: boolean;
declare function escapeHtml(str: string): string;
declare function getFullAutoImageSource(): string;
declare function clearImageGenerationLocks(): void;
declare function applyPresetThumbnailIfExists(mode: string): { applied: boolean; forHeading?: any; forThumbnail?: any };
declare function getScheduleDateFromInput(inputId: string): string | undefined;
declare function generateContentFromUrl(url: string, title?: string, tone?: string, suppressModal?: boolean, contentMode?: string, category?: string): Promise<void>;
declare function generateContentFromKeywords(title: string, keywords?: string, tone?: string, suppressModal?: boolean, contentMode?: string, category?: string): Promise<void>;
declare function generateImagesForAutomation(imageSource: string, headings: any[], title: string, options?: any): Promise<any[]>;
declare function resolveImageProviderFallback(): string;
// [NAVER FULL AUTO] Same inline bundle scope (pipelineConfig / imageGenStudioCore).
declare function resolveFullAutoImagePolicyFromPipeline(config: any, overrides?: any): any;
declare function studioEngineCostKrw(value: string): number | null;
declare function resolvePipelineConfig(flow: 'full-auto' | 'continuous' | 'multi-account'): { flow: string; resolvedAt: number; image: { headingImageMode: string; thumbnailTextInclude: boolean; textOnlyPublish: boolean; imageSource: string; imageModel: string; imageStyle: string; imageRatio: string; thumbnailImageRatio: string; subheadingImageRatio: string; fallbackPolicy: string }; shopping: { subImageMode: 'ai' | 'collected'; aiImageEngine: string; aiImageModel: string; autoThumbnail: boolean } };
declare function readRawPipelineSettings(): { headingImageMode: string | null; thumbnailTextInclude: string | null; textOnlyPublish: string | null; imageStyle: string | null; imageRatio: string | null; thumbnailImageRatio: string | null; subheadingImageRatio: string | null; fullAutoImageSource: string | null; globalImageSource: string | null; imageFallbackPolicy: string | null; scSubImageMode: string | null; scSubImageSource: string | null; scAIImageEngine: string | null; scAutoThumbnailSetting: string | null };
declare function executeUnifiedAutomation(formData: any): Promise<any>;
declare function updateUnifiedPreview(content: any): void;
declare function syncGlobalImagesFromImageManager(): void;
declare function openHeadingImageModal(): void;
declare function showImageModal(imageUrl: string, title?: string): void;
declare function showHeadingImagesModal(encodedHeadingTitle: string, initialImageUrl?: string): void;
declare function loadGeneratedPosts(naverId?: string): any[];
declare function loadAllGeneratedPosts(): any[];
declare function saveGeneratedPostFromData(content: any, images?: any[], opts?: any): string | null;
declare function resolveAffiliateLink(link1?: string, link2?: string): string | undefined;
declare function revokeAllImageDataUrls(): void;

function setContinuousModeState(active: boolean): void {
  isContinuousMode = active;
  (window as any).isContinuousMode = active;
}

// ═══════════════════════════════════════════════════════════════════
// ✅ [2026-03-23] 네이버 캡차 방지 — 강화된 안전 발행 간격 시스템
// 
// 문제: 짧은 간격으로 연속 발행 시 네이버가 봇으로 판정
//       → 캡차 발생 → 캡차 풀어도 로그인 불가 (세션 완전 차단)
// 
// 해결: 4단계 안전 장치
//   1. 최소 발행 간격 5분(300초) 강제
//   2. ±20% 랜덤 jitter로 정형화된 봇 패턴 회피
//   3. 3개 발행마다 7~12분 추가 쿨다운
//   4. 캡차 실패 시 10분 장기 쿨다운 + 점진적 간격 증가
// ═══════════════════════════════════════════════════════════════════

/**
 * ✅ [2026-03-21] 사용자 취소 전용 에러 클래스
 * - 문자열 매칭('취소' 포함?) 대신 instanceof로 정확한 취소 판별
 * - '카테고리 분석 취소' 같은 거짓 양성 방지
 */
class UserCancelledError extends Error {
  readonly operationPending: boolean;

  constructor(message = '사용자가 작업을 취소했습니다.', operationPending = false) {
    super(message);
    this.name = 'UserCancelledError';
    this.operationPending = operationPending;
  }
}

const CONTINUOUS_DRAIN_TIMEOUT_MS = 30_000;
let _continuousDrainPromise: Promise<void> | null = null;

/**
 * ✅ [2026-04-03 FIX] 중지 신호 감지 래퍼 — 장시간 await 중에도 즉시 중단
 *
 * 문제: generateContentFromUrl 등 AI API 호출은 최대 15분 걸림.
 *       중지 버튼 눌러도 await가 완료될 때까지 루프가 못 빠져나옴.
 * 해결: 500ms마다 중지 플래그를 폴링, 감지 즉시 UserCancelledError throw.
 *       원본 Promise는 백그라운드에서 완료되지만 결과는 무시됨.
 */
async function withStopCheck<T>(
  promise: Promise<T>,
  options: { kind?: 'content' | 'publish' } = {},
): Promise<T> {
  let interval: ReturnType<typeof setInterval> | null = null;
  const stopSignal = new Promise<never>((_, reject) => {
    interval = setInterval(() => {
      if (!isContinuousMode || (window as any).stopFullAutoPublish) {
        if (interval) clearInterval(interval);
        interval = null;
        reject(new UserCancelledError());
      }
    }, 500);
  });

  try {
    return await Promise.race([promise, stopSignal]);
  } catch (error) {
    if (!(error instanceof UserCancelledError)) throw error;

    const contentRequestId = String((window as any)._activeContentGenerationRequestId || '') || undefined;
    await Promise.allSettled([
      Promise.resolve().then(() => window.api.cancelAutomation({
        source: 'continuous-stop-check',
        reason: 'continuous mode stopped',
        contentRequestId,
      })),
      Promise.resolve().then(() => (window.api as any).abortImageGeneration?.()),
    ]);

    const settledResult = promise.then(
      value => ({ state: 'fulfilled' as const, value }),
      reason => ({ state: 'rejected' as const, reason }),
    );
    const drain = settledResult.then(() => undefined);
    _continuousDrainPromise = drain;
    void drain.finally(() => {
      if (_continuousDrainPromise === drain) _continuousDrainPromise = null;
    });

    const drained = await Promise.race([
      settledResult,
      new Promise<{ state: 'pending' }>(resolve => {
        setTimeout(() => resolve({ state: 'pending' }), CONTINUOUS_DRAIN_TIMEOUT_MS);
      }),
    ]);

    if (drained.state === 'pending') {
      throw new UserCancelledError(
        '중지 요청을 전달했지만 진행 중인 작업의 결과가 아직 미확정입니다.',
        true,
      );
    }
    if (options.kind === 'publish' && (window as any)._lastPublishOutcome === 'success') {
      if (drained.state === 'fulfilled') return drained.value;
    }

    throw new UserCancelledError();
  } finally {
    if (interval) clearInterval(interval);
  }
}

/**
 * ✅ [2026-04-03 FIX] 중지 가능한 대기 — 500ms마다 중지 체크
 *
 * 문제: 재시도 대기(15초) 중 중지 버튼이 무시됨.
 * 해결: 짧은 간격으로 체크하여 중지 시 즉시 resolve.
 */
function cancellableSleep(ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    let resolved = false;
    const start = Date.now();
    const check = setInterval(() => {
      if (resolved) return;
      if (!isContinuousMode || (window as any).stopFullAutoPublish) {
        clearInterval(check);
        resolved = true;
        resolve(true); // true = cancelled
      } else if (Date.now() - start >= ms) {
        clearInterval(check);
        resolved = true;
        resolve(false); // false = completed normally
      }
    }, 500);
    // ✅ [2026-04-11 FIX] timeout 보험 — 극단적 상황에서 영구 대기 방지
    setTimeout(() => {
      if (!resolved) {
        clearInterval(check);
        resolved = true;
        resolve(false);
      }
    }, ms + 2000);
  });
}

// ═══════════════════════════════════════════════════════════════════════
// 🛡️ [2026-03-23] 끝판왕 캡차 방지 시스템 — 사용자 설정 존중 + 적응형 방어
// ═══════════════════════════════════════════════════════════════════════
const SAFE_PUBLISH_MIN_INTERVAL_SEC = 300; // 🔒 절대 최소 5분 (장기 발행 하드 플로어)
const IMAGE_HEAVY_SAFE_PUBLISH_MIN_INTERVAL_SEC = 420;
const UI_AUTOMATION_SAFE_PUBLISH_MIN_INTERVAL_SEC = 480;
const UI_AUTOMATION_IMAGE_SOURCES = new Set(['dropshot', 'flow', 'imagefx', 'genspark']);
const SLOW_IMAGE_SOURCES = new Set(['nano-banana-pro', 'nano-banana-2', 'openai-image']);
let _continuousPublishCount = 0;           // 현재 세션 발행 횟수 (쿨다운 계산용)
let _consecutiveFailCount = 0;             // ✅ [2026-03-21] 연속 실패 전용 카운터
let _captchaFailCount = 0;                 // ✅ [2026-03-23] 캡차 관련 실패 전용 카운터
let _dailyPublishCount = 0;                // 🔒 하루 발행 횟수 (일일 상한용)
let _lastDailyReset = 0;                   // 마지막 일일 카운터 리셋 시각
const COOLDOWN_EVERY_N = 3;                // 3개마다 쿨다운 (짧은 간격일 때만)
const COOLDOWN_MIN_SEC = 300;              // 쿨다운 최소 5분
const COOLDOWN_MAX_SEC = 600;              // 쿨다운 최대 10분
const CAPTCHA_COOLDOWN_SEC = 900;          // 🔒 캡차 감지 시 15분 쿨다운
const CAPTCHA_LONG_COOLDOWN_SEC = 1800;    // 🔒 캡차 2회 연속 시 30분 장기 쿨다운
const DAILY_POST_LIMIT = 20;               // 🔒 하루 최대 20개 발행
const DAILY_LIMIT_COOLDOWN_SEC = 1800;     // 🔒 일일 상한 초과 시 30분 강제 쿨다운
const LATE_NIGHT_MULTIPLIER = 1.5;         // 🔒 심야 시간(01~06시) 간격 1.5배
// 적응형 방어 임계값
const SAFE_THRESHOLD_SEC = 600;            // 10분 이상이면 "안전" → jitter만 적용
const MODERATE_THRESHOLD_SEC = 420;        // 7분 이상이면 "보통" → 경량 보호

function getCurrentContinuousImageSourceForSafety(): string {
  try {
    const imageSourceSelect = document.getElementById('continuous-image-source-select') as HTMLSelectElement | null;
    const imageSourceRadio = document.querySelector('input[name="continuous-image-source"]:checked') as HTMLInputElement | null;
    return String(
      imageSourceSelect?.value
      || imageSourceRadio?.value
      || readRawPipelineSettings().fullAutoImageSource
      || readRawPipelineSettings().globalImageSource
      || getFullAutoImageSource()
      || ''
    ).trim();
  } catch {
    return '';
  }
}

/**
 * 사용자가 설정한 최소 발행 간격(분). 설정을 못 읽어도 권장값(60분)으로 동작한다 —
 * 로드 실패가 곧 "빠른 발행 허용"이 되면 안 된다.
 */
let _configuredMinIntervalMinutes: number = DEFAULT_MIN_PUBLISH_INTERVAL_MINUTES;

/** 연속 발행 시작 시점에 호출한다. 실패해도 발행을 막지 않는다. */
export async function refreshPublishIntervalSetting(): Promise<void> {
  try {
    const config: any = await window.api.getConfig();
    const value = config?.minPublishIntervalMinutes ?? config?.['min-publish-interval-minutes'];
    if (value !== undefined && value !== null && value !== '') {
      _configuredMinIntervalMinutes = Number(value);
    }
  } catch {
    // 설정을 못 읽으면 권장값을 그대로 쓴다.
  }
}

/** 지금 큐가 어떤 모드로 나가는지 — 임시저장·예약은 1시간 간격 대상이 아니다. */
function getCurrentPublishModeForInterval(): string {
  try {
    return (document.getElementById('unified-publish-mode') as HTMLInputElement)?.value || 'publish';
  } catch {
    return 'publish';
  }
}

function getImageAwareSafePublishFloorSec(requestedIntervalSec?: number): number {
  const imageSource = getCurrentContinuousImageSourceForSafety();
  if (UI_AUTOMATION_IMAGE_SOURCES.has(imageSource)) {
    return resolvePublishFloorSec(UI_AUTOMATION_SAFE_PUBLISH_MIN_INTERVAL_SEC, _configuredMinIntervalMinutes, getCurrentPublishModeForInterval(), requestedIntervalSec);
  }
  if (SLOW_IMAGE_SOURCES.has(imageSource)) {
    return resolvePublishFloorSec(IMAGE_HEAVY_SAFE_PUBLISH_MIN_INTERVAL_SEC, _configuredMinIntervalMinutes, getCurrentPublishModeForInterval(), requestedIntervalSec);
  }
  return resolvePublishFloorSec(SAFE_PUBLISH_MIN_INTERVAL_SEC, _configuredMinIntervalMinutes, getCurrentPublishModeForInterval(), requestedIntervalSec);
}

function normalizeSafePublishInterval(userInterval: number): number {
  const safeFloor = getImageAwareSafePublishFloorSec(userInterval);
  const parsed = Number.isFinite(userInterval) && userInterval > 0 ? Math.floor(userInterval) : safeFloor;
  return Math.max(safeFloor, Math.min(86400, parsed));
}

/**
 * 🛡️ [2026-03-23] 끝판왕 안전 발행 간격 계산 — 사용자 설정 존중 + 적응형 방어
 *
 * 핵심 원칙:
 *   - 사용자가 설정한 간격을 최대한 존중합니다!
 *   - 10분+ 설정: ±15% jitter만 (이미 안전)
 *   - 7~10분 설정: jitter + 심야 감지만
 *   - 5~7분 설정: jitter + 심야 + 프로그레시브 + 쿨다운 (보호 필요)
 *   - 5분 미만: 최소 5분으로 강제 + 풀 방어
 *   - 일일 상한(20개)은 모든 경우에 적용
 */
function getSafePublishInterval(userInterval: number, publishIndex: number): { interval: number; logs: string[] } {
  const logs: string[] = [];
  const safeFloor = getImageAwareSafePublishFloorSec(userInterval);

  // 일일 카운터 자동 리셋 (자정 기준)
  const now = Date.now();
  const todayStart = new Date().setHours(0, 0, 0, 0);
  if (_lastDailyReset < todayStart) {
    _dailyPublishCount = 0;
    _lastDailyReset = now;
    logs.push('🔄 [캡차방지] 일일 발행 카운터가 리셋되었습니다.');
  }
  _dailyPublishCount++;

  // === 최소 간격 강제 (5분 하드 플로어) ===
  let interval = normalizeSafePublishInterval(userInterval);
  if (userInterval < safeFloor) {
    logs.push(`[Image Safety] Publish interval adjusted: ${userInterval}s -> ${safeFloor}s (${Math.round(safeFloor / 60)}min).`);
  }

  // === 방어 수준 결정 ===
  const isAlreadySafe = interval >= SAFE_THRESHOLD_SEC;       // 10분+ → jitter만
  const isModerate = interval >= MODERATE_THRESHOLD_SEC;       // 7분+ → 경량 보호
  const protectionLevel = isAlreadySafe ? '안전' : isModerate ? '보통' : '주의';
  logs.push(`📊 사용자 설정: ${Math.round(interval/60)}분${interval % 60 > 0 ? ` ${interval%60}초` : ''} → 방어 수준: [${protectionLevel}]`);

  // === Jitter (모든 수준에 적용, 크기만 다름) ===
  const jitterPct = isAlreadySafe ? 0.15 : 0.20; // 안전: ±15%, 그 외: ±20%
  const jitterRange = interval * jitterPct;
  const jitter = Math.round((Math.random() * jitterRange * 2) - jitterRange);
  interval = Math.round(interval + jitter);
  logs.push(`🎲 랜덤 Jitter: ${jitter >= 0 ? '+' : ''}${jitter}초 (±${Math.round(jitterPct*100)}%)`);

  // === 프로그레시브 간격 증가 (주의 수준에서만, 사용자가 짧게 설정했을 때) ===
  if (!isModerate && publishIndex > 1) {
    const progressiveAdd = Math.min((publishIndex - 1) * 15, 120); // 최대 2분 추가
    if (progressiveAdd > 0) {
      interval += progressiveAdd;
      logs.push(`📈 피로 시뮬레이션: +${progressiveAdd}초 (${publishIndex}번째 발행)`);
    }
  }

  // === 정기 쿨다운 (주의 수준에서만) ===
  if (!isModerate && publishIndex > 0 && publishIndex % COOLDOWN_EVERY_N === 0) {
    const cooldown = COOLDOWN_MIN_SEC + Math.floor(Math.random() * (COOLDOWN_MAX_SEC - COOLDOWN_MIN_SEC));
    interval += cooldown;
    logs.push(`🧊 쿨다운: +${Math.round(cooldown/60)}분 (${publishIndex}건 완료 → 잠시 휴식)`);
  }

  // === 심야 시간대 감지 (보통/주의 수준에서 적용) ===
  const currentHour = new Date().getHours();
  if (!isAlreadySafe && currentHour >= 1 && currentHour < 6) {
    const before = interval;
    interval = Math.round(interval * LATE_NIGHT_MULTIPLIER);
    logs.push(`🌙 심야 시간(${currentHour}시): ×${LATE_NIGHT_MULTIPLIER} (${Math.round(before/60)}분 → ${Math.round(interval/60)}분)`);
  }

  // === 일일 상한 (모든 수준에 적용) ===
  if (_dailyPublishCount > DAILY_POST_LIMIT) {
    interval += DAILY_LIMIT_COOLDOWN_SEC;
    logs.push(`🚨 일일 상한 초과! (${_dailyPublishCount}/${DAILY_POST_LIMIT}건) → +${DAILY_LIMIT_COOLDOWN_SEC/60}분 대기`);
  }

  interval = Math.max(safeFloor, Math.min(86400, interval));

  // 최종 요약
  logs.push(`🛡️ → 다음 발행까지 ${Math.round(interval/60)}분 ${interval % 60}초 대기 (오늘 ${_dailyPublishCount}/${DAILY_POST_LIMIT}건)`);

  // console에도 출력
  logs.forEach(l => console.log(`[AntiCaptcha] ${l}`));

  return { interval, logs };
}
// 외부유입 탭 전환 함수
export function switchExternalLinksTab(tabName: string) {
  console.log('[Tab] 외부유입 탭 전환:', tabName);

  // 모든 탭 버튼에서 active 제거
  const tabButtons = document.querySelectorAll('.external-links-tabs .tab-btn');
  tabButtons.forEach(btn => {
    btn.classList.remove('active');
    (btn as HTMLElement).style.background = 'var(--bg-tertiary)';
    (btn as HTMLElement).style.color = 'var(--text-strong)';
    (btn as HTMLElement).style.borderBottom = 'none';
  });

  // 선택된 탭 버튼 활성화
  const activeButton = document.querySelector(`.tab-btn[data-tab="${tabName}"]`) as HTMLElement;
  if (activeButton) {
    activeButton.classList.add('active');
    activeButton.style.background = 'var(--primary)';
    activeButton.style.color = 'white';
  }

  // 모든 탭 내용 숨김
  const tabContents = document.querySelectorAll('.links-container .tab-content');
  tabContents.forEach(content => {
    (content as HTMLElement).style.display = 'none';
  });

  // 선택된 탭 내용 표시
  const activeContent = document.getElementById(`${tabName}-content`) as HTMLElement;
  if (activeContent) {
    activeContent.style.display = 'block';
    console.log('[Tab] 탭 내용 표시됨:', tabName);
  }
}

// 연속 발행 기능 함수들
/** Puts the queue of a saved stop record back (finished posts stay "completed") and returns how many items came back. */
export function restoreContinuousQueueFromStop(record: any): number {
  const count = continuousStopRestoreQueue(continuousQueueV2 as any, record);
  if (count > 0) requestAnimationFrame(() => renderQueueListV2());
  return count;
}

export function startContinuousMode(urls: string[]): void {
  void refreshPublishIntervalSetting();   // 최소 발행 간격 설정 반영 (실패해도 권장값 60분)
  console.log('[Continuous] startContinuousMode 호출됨');
  console.log('[Continuous] 입력받은 URL들:', urls);

  if (urls.length === 0) {
    console.log('[Continuous] URL이 없어서 중단');
    appendLog('❌ 연속 발행할 URL이 없습니다.');
    return;
  }

  console.log('[Continuous] 연속 발행 모드 시작 준비');
  setContinuousModeState(true);
  // ✅ [2026-03-11 FIX] 새 연속발행 시작 시 이전 중지 플래그 초기화
  (window as any).stopFullAutoPublish = false;
  (window as any).stopBatchPublish = false;
  _continuousPublishCount = 0; // ✅ [2026-03-20] 캡차 방지 카운터 리셋
  _consecutiveFailCount = 0;   // ✅ [2026-04-11 FIX] 이전 세션 연속 실패 카운터 잔존 방지
  _captchaFailCount = 0;       // ✅ [2026-04-11 FIX] 이전 세션 캡차 실패 카운터 잔존 방지
  continuousQueue = [...urls];
  console.log('[Continuous] 큐에 저장된 URL들:', continuousQueue);
  appendLog(`🚀 연속 발행 모드 시작: ${urls.length}개 포스팅`);

  // ✅ [2026-01-20] 연속발행 프리셋 썸네일 적용
  const continuousPreset = applyPresetThumbnailIfExists('continuous');
  if (continuousPreset.applied) {
    // 전역 변수에 프리셋 썸네일 저장 (발행 시 사용)
    (window as any).continuousPresetThumbnail = continuousPreset.forHeading;
    (window as any).continuousPresetThumbnailPath = continuousPreset.forThumbnail;
    appendLog('🎨 미리 세팅된 썸네일이 연속발행에 적용됩니다!');
  }

  console.log('[Continuous] processNextInQueue 호출');
  processNextInQueue();
}

function processNextInQueue(): void {
  if (!isContinuousMode) return;

  let item: any = continuousQueueV2.find(i => i.status === 'pending');
  if (!item && continuousQueue.length > 0) {
    // ✅ 현재 UI에서 선택된 발행 모드 가져오기 (버그 수정: 'publish' 하드코딩 → 실제 선택값)
    const currentPublishMode = (document.getElementById('unified-publish-mode') as HTMLInputElement)?.value || 'publish';
    console.log('[ContinuousPublishing] 🔍 발행 모드 읽기:', currentPublishMode);
    // ✅ [2026-02-07 FIX] getScheduleDateFromInput 사용 (T→space 변환)
    const currentScheduleDate = getScheduleDateFromInput('unified-schedule-date');
    item = {
      type: 'url',
      value: continuousQueue[0],
      status: 'pending',
      imageSource: getFullAutoImageSource(), // ✅ [2026-02-11 FIX] V1 레거시 큐에도 imageSource 추가
      publishMode: currentPublishMode || 'publish', // ✅ [2026-04-11 FIX] undefined 방지
      scheduleDate: currentPublishMode === 'schedule' ? currentScheduleDate : undefined
    };
  }

  if (!item) {
    console.log('[Continuous] 모든 포스팅 완료');
    appendLog('✅ 모든 포스팅 발행 완료!');
    stopContinuousMode('complete');
    return;
  }

  // V1 처리용 (큐에서 제거)
  if (continuousQueue.length > 0 && item.value === continuousQueue[0]) {
    continuousQueue.shift();
  } else {
    // V2 처리용 (상태 변경)
    item.status = 'processing';
    renderQueueListV2();
  }

  const nextUrl = item.value;
  console.log('[Continuous] 다음 포스팅 처리 시작:', nextUrl, `(${item.publishMode})`);
  appendLog(`📝 다음 포스팅 처리: ${nextUrl} (${item.publishMode})`);

  // ✅ UI 동기화 (발행 모드 및 예약 설정)
  try {
    // 1. URL 입력
    const urlInputs = document.querySelectorAll('.unified-url-input') as NodeListOf<HTMLInputElement>;
    urlInputs.forEach(input => {
      input.value = nextUrl;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });

    // 2. 발행 모드 동기화
    const modeBtn = document.querySelector(`.publish-mode-btn[data-mode="${item.publishMode}"]`) as HTMLElement;
    if (modeBtn) {
      modeBtn.click();
    }

    // 3. 예약 날짜/시간 동기화
    if (item.publishMode === 'schedule' && item.scheduleDate) {
      const dateInput = document.getElementById('unified-schedule-date') as HTMLInputElement;
      if (dateInput) {
        dateInput.value = item.scheduleDate;
        dateInput.dispatchEvent(new Event('change', { bubbles: true }));
      }

      const scheduleTypeInput = document.getElementById('unified-schedule-type') as HTMLInputElement;
      if (scheduleTypeInput) scheduleTypeInput.value = item.scheduleType || 'naver-server';
    }

    // 4. 이미지 소스 동기화 (있는 경우)
    // ✅ [2026-02-11 FIX] localStorage('fullAutoImageSource')도 반드시 동기화
    // UnifiedDOMCache.getImageSource()가 localStorage를 우선 읽으므로 select만 바꾸면 무시됨
    if (item.imageSource) {
      // ✅ [2026-02-13 FIX] 'saved'는 AI 엔진이 아니므로 fullAutoImageSource에 저장하지 않음
      const INVALID_AI_SOURCES = ['saved', 'skip'];
      if (!INVALID_AI_SOURCES.includes(item.imageSource)) {
        // ✅ [2026-02-18 FIX] null/undefined 방지 — item.imageSource가 null이면 "null" 문자열이 저장되는 버그
        if (item.imageSource && item.imageSource !== 'null' && item.imageSource !== 'undefined') {
          // ✅ [v2.10.335] 나노바나나 3종 분리 — nano-banana-2 통합 정규화 제거 (각각 별개 모델)
          // [2026-10-10] 큐에 남은 옛 나노바나나 프로·2.5 값은 나노바나나2로 이관
          item.imageSource = normalizeRetiredNanoEngine(item.imageSource) as typeof item.imageSource;
          localStorage.setItem('fullAutoImageSource', item.imageSource);
          console.log(`[Continuous] ✅ fullAutoImageSource localStorage 동기화: "${item.imageSource}"`);
        } else {
          console.warn(`[Continuous] ⚠️ item.imageSource가 유효하지 않음("${item.imageSource}") → fullAutoImageSource 변경 안 함`);
        }        // ✅ [2026-02-11 FIX] dispatchEvent('change') 제거!
        // select의 change 이벤트 → 버튼 click 핸들러 → localStorage.setItem('fullAutoImageSource', 'nano-banana-pro')
        // 이 연쇄 반응으로 위에서 올바르게 설정한 localStorage 값이 덮어써지는 버그 발생
        // select는 UI 표시용으로만 업데이트하고, 이벤트는 발생시키지 않음
        const imgSourceSelect = document.getElementById('unified-image-source') as HTMLSelectElement;
        if (imgSourceSelect) {
          const hasOption = Array.from(imgSourceSelect.options).some(opt => opt.value === item.imageSource);
          if (hasOption) {
            imgSourceSelect.value = item.imageSource;
          }
        }
      } else {
        console.log(`[Continuous] ⚠️ imageSource="${item.imageSource}"는 AI 엔진이 아님 → fullAutoImageSource 변경 안 함`);
      }
    }
  } catch (e) {
    console.warn('[Continuous] UI 동기화 중 오류 (무시 가능):', e);
  }

  // 풀오토 발행 자동 시작 (약간의 지연)
  console.log('[Continuous] 1.5초 후 풀오토 발행 시작');
  setTimeout(() => {
    // ✅ [2026-03-11 FIX] 대기 중 취소 플래그 체크 (경쟁 조건 방지)
    if (!isContinuousMode || (window as any).stopFullAutoPublish === true) {
      console.log('[Continuous] 발행 시작 전 취소 감지 → 건너뜀');
      return;
    }
    const fullAutoPublishBtn = document.getElementById('full-auto-publish-btn') as HTMLButtonElement | null;
    if (fullAutoPublishBtn) {
      const finalEngine = readRawPipelineSettings().fullAutoImageSource;
      console.log(`[Continuous] 🎨 발행 직전 이미지 엔진 확인: "${finalEngine}" (localStorage.fullAutoImageSource)`);
      console.log('[Continuous] 풀오토 발행 실행 버튼 클릭!');
      fullAutoPublishBtn.click();
    } else {
      console.log('[Continuous] 풀오토 발행 실행 버튼을 찾을 수 없음');
      toastManager.error('발행 버튼을 찾을 수 없어 중단되었습니다.');
      stopContinuousMode();
    }
  }, 1500);
}

let _isStoppingInProgress = false; // ✅ [2026-04-11] 더블클릭 방지 가드
export function stopContinuousMode(reason: 'manual' | 'complete' = 'manual'): void {
  if (_isStoppingInProgress) {
    console.log('[Continuous] stopContinuousMode 중복 호출 무시');
    return;
  }
  _isStoppingInProgress = true;
  console.log(`[Continuous] stopContinuousMode 호출됨 (사유: ${reason})`);

  // ✅ [2026-01-21] 이미지 생성 락 즉시 해제 - 중단 후 재시작 시 락 충돌 방지
  clearImageGenerationLocks();

  // [v2.10.110] Enhanced 큐 타이머 정리 — 중지 후 자동 재시작 위험 차단 (Agent K/N)
  if (_enhancedQueueTimer) {
    clearTimeout(_enhancedQueueTimer);
    _enhancedQueueTimer = null;
  }

  setContinuousModeState(false);

  // ✅ [FIX] 전역 중지 플래그 설정 - 진행 중인 모든 발행 중지
  (window as any).stopFullAutoPublish = true;
  (window as any).stopBatchPublish = true;

  // ✅ [FIX] 현재 진행 중인 자동화 작업 취소
  try {
    window.api.cancelAutomation({
      source: 'continuous-stop',
      reason: `continuous mode ${reason}`,
      contentRequestId: String((window as any)._activeContentGenerationRequestId || '') || undefined,
    }).catch((err: any) => {
      console.warn('[Continuous] 자동화 취소 중 오류 (무시 가능):', err);
    });
  } catch (e) {
    console.warn('[Continuous] cancelAutomation 호출 실패:', e);
  }
  try {
    (window.api as any).abortImageGeneration?.().catch((err: any) => {
      console.warn('[Continuous] 이미지 생성 취소 중 오류:', err);
    });
  } catch (e) {
    console.warn('[Continuous] abortImageGeneration 호출 실패:', e);
  }

  // ✅ [FIX] 중지 시 큐를 초기화하지 않음 - 대기 중인 항목은 유지
  // continuousQueue = [];
  // continuousQueueV2 = [];

  // ✅ [2026-04-03 FIX] 전역 콘텐츠/이미지 상태 즉시 클리어
  // withStopCheck로 루프는 빠져나오지만, 백그라운드 AI API 호출이 완료되면서
  // currentStructuredContent 등을 다시 설정할 수 있음 → 중지 시 먼저 null로 밀어놓기
  (window as any).currentStructuredContent = null;
  currentStructuredContent = null;
  (window as any).generatedImages = [];
  (window as any).imageManagementGeneratedImages = [];
  // ✅ [2026-04-11 FIX] 중지 시 전체 전역 상태 클리어 — 다음 발행 오염 방지
  (window as any).collectedImages = [];
  (window as any).crawledImages = [];
  (window as any).headingImageMap = new Map();
  (window as any).selectedThumbnail = null;
  (window as any).manualThumbnailPath = null;
  (window as any).currentHeadings = [];
  (window as any).currentKeyword = '';
  (window as any).currentTitle = '';
  (window as any).currentSourceUrl = '';
  (window as any)._keywordTitleOptions = null;
  (window as any)._toneOverride = null;
  (window as any).selectedContentType = null;
  (window as any).customBannerPath = null;
  (window as any).continuousPresetThumbnail = null;
  (window as any).continuousPresetThumbnailPath = null;
  // ✅ [2026-04-11 FIX] ImageManager + blob URL 메모리 해제
  try {
    if (typeof ImageManager !== 'undefined' && typeof ImageManager.clearAll === 'function') {
      ImageManager.clearAll();
    }
    try { revokeAllImageDataUrls(); } catch (e) { /* ignore */ }
  } catch (e) {
    console.warn('[Continuous] 중지 시 ImageManager 정리 오류 (무시):', e);
  }
  // ✅ [2026-04-11 FIX] 연속 실패 카운터 리셋 — 중지 후 재시작 시 잔존 방지
  _consecutiveFailCount = 0;
  _captchaFailCount = 0;

  // ✅ [FIX] 진행 중(processing)이던 항목을 'cancelled' 상태로 변경
  continuousQueueV2.forEach(item => {
    if (item.status === 'processing') {
      item.status = (item as any)._publishStarted ? 'uncertain' : 'cancelled';
    }
  });

  currentQueuePageV2 = 0;

  // UI 요소 복구
  const startBtn = document.getElementById('continuous-start-btn');
  const stopBtn = document.getElementById('continuous-stop-btn');
  const statusIndicator = document.getElementById('continuous-status-indicator');
  const statusText = document.getElementById('continuous-status-text');

  if (startBtn) (startBtn as HTMLElement).style.display = 'flex';
  if (stopBtn) (stopBtn as HTMLElement).style.display = 'none';

  // ✅ 상태 표시 업데이트
  if (statusIndicator) {
    statusIndicator.style.background = reason === 'complete' ? '#22c55e' : 'var(--text-muted)';
  }
  if (statusText) {
    statusText.textContent = reason === 'complete' ? '발행 완료' : '중지됨';
  }

  // 진행 모달 닫기
  const progressModal = document.getElementById('continuous-progress-modal');
  if (progressModal) progressModal.style.display = 'none';

  // ✅ [v2.7.37] 발행 종료 시 floating 버튼도 제거
  hideProgressFloatingButton();

  if (continuousInterval) {
    clearInterval(continuousInterval);
    continuousInterval = null;
  }
  continuousCountdown = 0;

  const countdownElement = document.getElementById('continuous-countdown');
  if (countdownElement) {
    countdownElement.style.display = 'none';
  }

  if (reason === 'complete') {
    appendLog('✅ 모든 연속 발행 작업이 완료되었습니다.');
    toastManager.success('✅ 모든 발행이 완료되었습니다!');
  } else {
    appendLog('⏹️ 연속 발행 모드 중단됨');
    toastManager.info('🛑 연속 발행이 중지되었습니다.');
  }

  // ✅ [2026-03-11 FIX] 발행 "완료" 시에만 상태 초기화 — 수동 중지 시에는 중지 플래그 유지
  if (reason === 'complete') {
    if (typeof (window as any).resetAfterPublish === 'function') {
      (window as any).resetAfterPublish();
      console.log('[Continuous] ✅ 발행 완료 → 상태 초기화 완료');
    }
  } else {
    console.log('[Continuous] 🛑 수동 중지 → 발행 상태만 부분 리셋');
    // ✅ [2026-03-22 FIX] 수동 중지에서도 isPublishing/isGenerating 플래그는 리셋
    // 중지 후 재시도 시 "이미 실행 중" 오류 방지
    (window as any).isPublishing = false;
    (window as any).isGeneratingContent = false;
    (window as any).isGeneratingImages = false;
  }

  renderQueueListV2(); // 큐 리스트 갱신
  _isStoppingInProgress = false; // ✅ [2026-04-11] 가드 해제
}

export function scheduleNextPosting(): void {
  console.log('[Continuous] scheduleNextPosting 호출됨');
  if (!isContinuousMode) {
    console.log('[Continuous] 연속 모드가 아니어서 중단');
    return;
  }

  // 🛡️ [끝판왕] 사용자 가시 로그 + 안전 간격 적용
  // ✅ [2026-04-01 FIX] 존재하지 않는 'continuous-interval-seconds' 대신 실제 UI 요소 참조
  // 이전: continuous-interval-seconds (DOM에 미존재) → null → 폴백 420초(7분) 강제 적용
  // 수정: continuous-interval-value(숫자) × continuous-interval-unit(단위 배수) = 실제 사용자 설정 반영
  const intervalValEl = document.getElementById('continuous-interval-value') as HTMLInputElement;
  const intervalUnitEl = document.getElementById('continuous-interval-unit') as HTMLSelectElement;
  const userInterval = (parseInt(intervalValEl?.value || '7') || 7) * (parseInt(intervalUnitEl?.value || '60') || 60);
  _continuousPublishCount++;
  const result = getSafePublishInterval(userInterval, _continuousPublishCount);
  // 이미 사용자 간격·이미지 하한·24시간 상한을 적용한 결과다.
  continuousCountdown = result.interval;

  // 🛡️ 캡차 방지 레이어 상세 로그 출력 (사용자에게 보임)
  appendLog(``);
  appendLog(`═══ 🛡️ 끝판왕 캡차방지 [발행#${_continuousPublishCount}] ═══`);
  result.logs.forEach(msg => appendLog(msg));
  appendLog(`══════════════════════════════`);

  console.log(`[Continuous] ${continuousCountdown}초 카운트다운 시작 (안전 간격 적용, 발행#${_continuousPublishCount})`);

  const countdownElement = document.getElementById('continuous-countdown');
  console.log('[Continuous] 카운트다운 엘리먼트 찾음:', countdownElement ? '있음' : '없음');

  if (countdownElement) {
    countdownElement.style.display = 'block';
    countdownElement.textContent = `다음 포스팅까지 ${continuousCountdown}초 남음`;
    console.log('[Continuous] 카운트다운 표시 시작');
  }

  if (continuousInterval) {
    console.log('[Continuous] 기존 인터벌 정리');
    clearInterval(continuousInterval);
  }

  continuousInterval = setInterval(() => {
    continuousCountdown--;
    // [Phase 0/v2.11.0] 초당 console.log 제거 — D6 진단: 발행 중 초당 1회 노이즈 + 미세 lag.

    if (countdownElement) {
      countdownElement.textContent = `다음 포스팅까지 ${continuousCountdown}초 남음`;
    }

    if (continuousCountdown <= 0) {
      console.log('[Continuous] 카운트다운 완료, 다음 포스팅 처리');
      if (continuousInterval) {
        clearInterval(continuousInterval);
        continuousInterval = null;
      }
      if (countdownElement) {
        countdownElement.style.display = 'none';
        console.log('[Continuous] 카운트다운 표시 숨김');
      }
      processNextInQueue();
    }
  }, 1000);
}

// 연속 발행 URL 입력 모달 토글
export function toggleContinuousModeModal(): void {
  console.log('[Continuous] toggleContinuousModeModal 호출됨');
  const modal = document.getElementById('continuous-mode-modal') as HTMLDivElement;
  if (!modal) {
    console.log('[Continuous] 모달 엘리먼트를 찾을 수 없음');
    return;
  }

  // ✅ [v2.11.49] 발행 서브탭으로 인라인된 경우: 오버레이 대신 서브탭 표시 + 배선(상세설정/큐추가 등)은 그대로 실행.
  const isInlined = modal.dataset.inlined === 'true';
  let isOpening = true;
  if (isInlined) {
    if (typeof (window as any).__showPublishMode === 'function') {
      document.querySelector('[data-tab="unified"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      (window as any).__showPublishMode('continuous');
    }
    modal.setAttribute('aria-hidden', 'false');
  } else {
    if (modal.parentElement !== document.body) document.body.appendChild(modal);
    const currentDisplay = modal.style.display;
    isOpening = currentDisplay === 'none' || currentDisplay === '';
    if (!isOpening) {
      modal.style.display = 'none';
      modal.setAttribute('aria-hidden', 'true');
      return;
    }
  }

  if (isOpening) {
    if (!isInlined) {
    // ✅ 모달 열기 - 모든 필수 스타일 명시적 설정 (인라인은 오버레이 미적용)
    modal.style.cssText = `
      display: flex !important;
      position: fixed !important;
      top: 0 !important;
      left: 0 !important;
      width: 100vw !important;
      height: 100vh !important;
      background: var(--nv-scrim);
      z-index: 10006 !important;
      justify-content: center !important;
      align-items: center !important;
      visibility: visible !important;
      opacity: 1 !important;
    `;
    modal.setAttribute('aria-hidden', 'false');
    console.log('[Continuous] 모달 열림, V2 초기화');
    console.log('[Continuous] 모달 cssText:', modal.style.cssText);

    // ✅ 닫기 버튼 이벤트 직접 연결 (body로 이동되면서 기존 위임 끊어짐)
    const closeBtn = modal.querySelector('.modal-close, [data-close-continuous]') as HTMLButtonElement;
    if (closeBtn) {
      closeBtn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        console.log('[Continuous] 닫기 버튼 클릭');
        modal.style.display = 'none';
        modal.setAttribute('aria-hidden', 'true');
      };
    }

    // ✅ 배경 클릭 시 닫기
    modal.onclick = (e) => {
      if (e.target === modal) {
        console.log('[Continuous] 배경 클릭 - 모달 닫기');
        modal.style.display = 'none';
        modal.setAttribute('aria-hidden', 'true');
      }
    };
    } // end if(!isInlined) — 오버레이/닫기 배선은 모달 모드 전용

    // ✅ 상세 설정 버튼 클릭 이벤트 직접 연결 (인라인·모달 공통)
    const openSettingsBtn = modal.querySelector('#continuous-open-settings-modal-btn, [id*="settings-modal-btn"]') as HTMLButtonElement;
    if (openSettingsBtn) {
      openSettingsBtn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        console.log('[Continuous] 상세 설정 버튼 클릭');
        const settingsModal = document.getElementById('continuous-settings-modal');
        if (settingsModal) {
          // settings 모달도 body로 이동
          if (settingsModal.parentElement !== document.body) {
            document.body.appendChild(settingsModal);
          }
          settingsModal.style.cssText = `
            display: flex !important;
            position: fixed !important;
            top: 0 !important;
            left: 0 !important;
            width: 100vw !important;
            height: 100vh !important;
            background: var(--nv-scrim);
            z-index: 10007 !important;
            justify-content: center !important;
            align-items: center !important;
          `;
          settingsModal.setAttribute('aria-hidden', 'false');
        }
      };
    }

    initContinuousPublishingV2();
  } else {
    // ✅ 모달 닫기
    modal.style.display = 'none';
    modal.setAttribute('aria-hidden', 'true');
  }
}


// 연속 발행 URL 필드 관리
function initContinuousUrlFields(): void {
  const addBtn = document.getElementById('continuous-add-url-field-btn') as HTMLButtonElement;
  const container = document.getElementById('continuous-url-fields-container') as HTMLDivElement;

  if (addBtn && container) {
    addBtn.addEventListener('click', () => {
      const urlItems = container.querySelectorAll('.continuous-url-field-item');
      const newIndex = urlItems.length;

      const newItem = document.createElement('div');
      newItem.className = 'continuous-url-field-item';
      newItem.style.cssText = 'display: flex; gap: 0.5rem; align-items: center; margin-bottom: 0.5rem;';
      newItem.innerHTML = `
        <input type="url" class="continuous-url-field-input" placeholder="https://example.com/article${newIndex + 1}" style="flex: 1; background: var(--bg-secondary); border: 1px solid var(--border-medium); border-radius: 8px; color: var(--text-strong); padding: 0.75rem;" data-url-index="${newIndex}">
        <button type="button" class="continuous-url-field-remove" style="padding: 0.25rem 0.5rem; background: #ef4444; color: white; border: none; border-radius: 4px; cursor: pointer;" title="삭제">×</button>
      `;

      container.appendChild(newItem);
      updateContinuousUrlFieldRemoveButtons();

      // 새로 추가된 입력 필드에 포커스
      const newInput = newItem.querySelector('.continuous-url-field-input') as HTMLInputElement;
      if (newInput) {
        setTimeout(() => newInput.focus(), 100);
      }
    });
  }

  // 이벤트 위임으로 삭제 버튼 처리
  container.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (target.classList.contains('continuous-url-field-remove')) {
      const urlItems = container.querySelectorAll('.continuous-url-field-item');
      if (urlItems.length > 1) {
        target.closest('.continuous-url-field-item')?.remove();
        updateContinuousUrlFieldRemoveButtons();
      }
    }
  });

  // ✅ 연속발행 예약 발행 모드 이벤트 처리
  initContinuousScheduleEvents();

  // ✅ 키워드 필드 추가 버튼
  initContinuousKeywordFields();
}

// ✅ 연속발행 키워드 필드 관리
function initContinuousKeywordFields(): void {
  const addBtn = document.getElementById('continuous-add-keyword-field-btn') as HTMLButtonElement;
  const container = document.getElementById('continuous-keyword-fields-container') as HTMLDivElement;

  if (addBtn && container) {
    addBtn.addEventListener('click', () => {
      const keywordItems = container.querySelectorAll('.continuous-keyword-field-item');
      const newIndex = keywordItems.length;

      const newItem = document.createElement('div');
      newItem.className = 'continuous-keyword-field-item';
      newItem.style.cssText = 'display: flex; gap: 0.5rem; align-items: center; margin-bottom: 0.5rem;';
      newItem.innerHTML = `
        <input type="text" class="continuous-keyword-field-input" placeholder="키워드 입력 ${newIndex + 1}" style="flex: 1; background: var(--bg-secondary); border: 1px solid var(--border-medium); border-radius: 8px; color: var(--text-strong); padding: 0.75rem;" data-keyword-index="${newIndex}">
        <button type="button" class="continuous-keyword-field-remove" style="padding: 0.25rem 0.5rem; background: #ef4444; color: white; border: none; border-radius: 4px; cursor: pointer;" title="삭제">×</button>
      `;

      container.appendChild(newItem);
      updateContinuousKeywordFieldRemoveButtons();

      const newInput = newItem.querySelector('.continuous-keyword-field-input') as HTMLInputElement;
      if (newInput) {
        setTimeout(() => newInput.focus(), 100);
      }
    });
  }

  // 이벤트 위임으로 삭제 버튼 처리
  if (container) {
    container.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      if (target.classList.contains('continuous-keyword-field-remove')) {
        const keywordItems = container.querySelectorAll('.continuous-keyword-field-item');
        if (keywordItems.length > 1) {
          target.closest('.continuous-keyword-field-item')?.remove();
          updateContinuousKeywordFieldRemoveButtons();
        }
      }
    });
  }
}

function updateContinuousKeywordFieldRemoveButtons(): void {
  const container = document.getElementById('continuous-keyword-fields-container') as HTMLDivElement;
  const keywordItems = container?.querySelectorAll('.continuous-keyword-field-item');

  if (keywordItems) {
    keywordItems.forEach((item, index) => {
      const removeBtn = item.querySelector('.continuous-keyword-field-remove') as HTMLButtonElement;
      if (removeBtn) {
        removeBtn.style.display = index === 0 ? 'none' : 'inline-block';
      }
    });
  }
}

// ✅ 연속발행 제목 필드 관리
function initContinuousTitleFields(): void {
  return;
}

function updateContinuousTitleFieldRemoveButtons(): void {
  return;
}

// ✅ 연속발행 예약 발행 이벤트 초기화
function initContinuousScheduleEvents(): void {
  const publishModeRadios = document.querySelectorAll('input[name="continuous-publish-mode"]') as NodeListOf<HTMLInputElement>;
  const scheduleContainer = document.getElementById('continuous-schedule-container');
  const scheduleInput = document.getElementById('continuous-schedule-date') as HTMLInputElement;
  const schedulePreview = document.getElementById('continuous-schedule-preview');
  const confirmBtn = document.getElementById('continuous-schedule-confirm-btn') as HTMLButtonElement;

  // 발행 모드 변경 시 예약 컨테이너 표시/숨김
  publishModeRadios.forEach(radio => {
    radio.addEventListener('change', () => {
      if (scheduleContainer) {
        if (radio.value === 'schedule' && radio.checked) {
          scheduleContainer.style.display = 'block';

          // 최소 예약 시간 설정 (현재 시간 + 5분)
          if (scheduleInput) {
            const now = new Date();
            const minDate = new Date(now.getTime() + 5 * 60000); // 5분 후
            const year = minDate.getFullYear();
            const month = String(minDate.getMonth() + 1).padStart(2, '0');
            const day = String(minDate.getDate()).padStart(2, '0');
            const hours = String(minDate.getHours()).padStart(2, '0');
            const minutes = String(Math.ceil(minDate.getMinutes() / 10) * 10 % 60).padStart(2, '0'); // 10분 단위 올림
            const formattedDateTime = `${year}-${month}-${day}T${hours}:${minutes}`;
            scheduleInput.min = formattedDateTime;
            scheduleInput.value = formattedDateTime;

            // 달력 자동 열기
            setTimeout(() => {
              scheduleInput.showPicker?.();
            }, 200);
          }
        } else if (radio.value !== 'schedule') {
          scheduleContainer.style.display = 'none';
        }
      }
    });
  });

  // 날짜/시간 선택 시 미리보기 및 확인 버튼 활성화
  if (scheduleInput) {
    scheduleInput.addEventListener('change', () => {
      if (scheduleInput.value) {
        const selectedDate = new Date(scheduleInput.value);
        const formattedDate = selectedDate.toLocaleString('ko-KR', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
          weekday: 'short',
          hour: '2-digit',
          minute: '2-digit',
        });

        // 미리보기 표시
        if (schedulePreview) {
          schedulePreview.innerHTML = `📅 첫 글: <strong>${formattedDate}</strong><br>💡 이후 글은 30분 간격`;
          schedulePreview.style.display = 'block';
        }

        // 확인 버튼 활성화
        if (confirmBtn) {
          confirmBtn.disabled = false;
          confirmBtn.style.background = 'linear-gradient(135deg, #10b981, #059669)';
          confirmBtn.style.cursor = 'pointer';
          confirmBtn.innerHTML = `
            <span style="display: flex; align-items: center; justify-content: center; gap: 0.5rem;">
              <span>✅</span>
              <span>예약 설정 완료</span>
            </span>
          `;
        }

        // ✅ [2026-02-14] 자동 확인 제거 — 사용자가 시간까지 설정한 후 직접 확인 버튼 클릭
        // (이전: 0.5초 후 confirmBtn.click() → 시간 설정 전에 발행으로 넘어가는 버그)
      } else {
        // 값이 없으면 비활성화
        if (schedulePreview) {
          schedulePreview.style.display = 'none';
        }
        if (confirmBtn) {
          confirmBtn.disabled = true;
          confirmBtn.style.background = 'linear-gradient(135deg, #9ca3af, #6b7280)';
          confirmBtn.style.cursor = 'not-allowed';
          confirmBtn.innerHTML = `
            <span style="display: flex; align-items: center; justify-content: center; gap: 0.5rem;">
              <span>⏰</span>
              <span>날짜와 시간을 선택하세요</span>
            </span>
          `;
        }
      }
    });
  }

  // 확인 버튼 클릭 시
  if (confirmBtn) {
    confirmBtn.addEventListener('click', () => {
      if (scheduleInput?.value) {
        const selectedDate = new Date(scheduleInput.value);
        const formattedDate = selectedDate.toLocaleString('ko-KR', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
          weekday: 'short',
          hour: '2-digit',
          minute: '2-digit',
        });

        toastManager.success(`✅ 예약 설정 완료! 첫 글: ${formattedDate}`);

        // 버튼 상태 변경 (설정 완료 표시)
        confirmBtn.innerHTML = `
          <span style="display: flex; align-items: center; justify-content: center; gap: 0.5rem;">
            <span>🎉</span>
            <span>예약 완료! (${selectedDate.getMonth() + 1}/${selectedDate.getDate()} ${String(selectedDate.getHours()).padStart(2, '0')}:${String(selectedDate.getMinutes()).padStart(2, '0')})</span>
          </span>
        `;
        confirmBtn.style.background = 'linear-gradient(135deg, #3b82f6, #2563eb)';
      }
    });
  }
}

function updateContinuousUrlFieldRemoveButtons(): void {
  const container = document.getElementById('continuous-url-fields-container') as HTMLDivElement;
  const urlItems = container?.querySelectorAll('.continuous-url-field-item');

  if (urlItems) {
    urlItems.forEach((item, index) => {
      const removeBtn = item.querySelector('.continuous-url-field-remove') as HTMLButtonElement;
      if (removeBtn) {
        // 첫 번째 항목은 삭제 불가, 나머지는 삭제 가능
        removeBtn.style.display = index === 0 ? 'none' : 'inline-block';
      }
    });
  }
}

function getContinuousUrls(): string[] {
  const container = document.getElementById('continuous-url-fields-container') as HTMLDivElement;
  if (!container) return [];

  const urlInputs = container.querySelectorAll('.continuous-url-field-input') as NodeListOf<HTMLInputElement>;
  return Array.from(urlInputs)
    .map(input => input.value.trim())
    .filter(url => url.length > 0 && /^https?:\/\//i.test(url));
}

// 연속 발행 시작
export function startContinuousPublishing(): void {
  void refreshPublishIntervalSetting();   // 최소 발행 간격 설정 반영 (실패해도 권장값 60분)
  console.log('[Continuous] startContinuousPublishing 시작');
  // [2026-08-05] 기능 잠금은 startContinuousPublishingV2 본문으로 옮겼다.
  //   이 래퍼에만 게이트가 있었는데 UI 버튼(index.html "연속 발행 시작")은
  //   window.startContinuousPublishingV2()를 직접 호출한다 — 즉 잠금이 한 번도
  //   작동한 적이 없다. 게이트를 실제 진입점으로 내려 실효화했다.
  startContinuousPublishingV2().catch((error) => {
    appendLog(`❌ 연속 발행 시작 실패: ${(error as Error).message}`);
  });
}

/**
 * [2026-08-05] 연속 발행 Pro 잠금.
 *
 * 무료 체험은 단일 발행과 반자동 다중계정 발행을 하루 3회까지 쓸 수 있고,
 * 연속 발행과 풀오토 다중계정은 유료 기능이다.
 *
 * 체크 실패 시 진행시키는 것은 의도다 — 라이선스 IPC가 일시적으로 실패했을 때
 * 정당한 유료 사용자가 막히는 쪽이 무료 사용자 1회를 놓치는 것보다 나쁘다.
 * (featureLockModal이 실패를 'free'로 간주해 차단하는 반대 패턴이 이미 있고,
 *  그 패턴은 확산시키지 않는다.)
 */
async function isContinuousPublishingUnlocked(): Promise<boolean> {
  try {
    const unlocked = await (window as any).checkFeatureLockAndShow?.('continuous');
    return unlocked !== false;
  } catch (e) {
    console.warn('[Continuous] feature lock check failed:', e);
    return true;
  }
}

// ✅ 연속 발행 키워드 수집 (개별 필드 방식)
function getContinuousKeywords(): string[] {
  const container = document.getElementById('continuous-keyword-fields-container') as HTMLDivElement;
  if (!container) return [];

  const keywordInputs = container.querySelectorAll('.continuous-keyword-field-input') as NodeListOf<HTMLInputElement>;
  return Array.from(keywordInputs)
    .map(input => input.value.trim())
    .filter(keyword => keyword.length > 0);
}

// ✅ 연속 발행 제목 수집 (개별 필드 방식)
function getContinuousTitles(): string[] {
  return [];
}



export let continuousQueueV2: ContinuousQueueItem[] = [];
let continuousPublishQueue: Array<{ type: 'url' | 'keyword'; value: string; publishMode: string; scheduleDate?: string; toneStyle?: string }> = [];


export function applyKeywordPrefixToTitleContinuous(title: string, keyword: string): string {
  return applyKeywordPrefixToTitle(title, keyword);
}

// ✅ [2026-02-13] 키워드 제목 옵션 체크박스 상호 배타 헬퍼
export function setupMutualExclusiveCheckboxes(id1: string, id2: string): void {
  const cb1 = document.getElementById(id1) as HTMLInputElement;
  const cb2 = document.getElementById(id2) as HTMLInputElement;
  if (cb1 && !cb1.hasAttribute('data-mutual-exclusive')) {
    cb1.setAttribute('data-mutual-exclusive', 'true');
    cb1.addEventListener('change', () => { if (cb1.checked && cb2) cb2.checked = false; });
  }
  if (cb2 && !cb2.hasAttribute('data-mutual-exclusive')) {
    cb2.setAttribute('data-mutual-exclusive', 'true');
    cb2.addEventListener('change', () => { if (cb2.checked && cb1) cb1.checked = false; });
  }
}

// ✅ [2026-02-13] 키워드 제목 옵션을 window._keywordTitleOptions에 세팅하는 헬퍼
export function setKeywordTitleOptionsFromItem(keyword: string, keywordAsTitle?: boolean, keywordTitlePrefix?: boolean): void {
  if (keywordAsTitle || keywordTitlePrefix) {
    (window as any)._keywordTitleOptions = {
      useKeywordAsTitle: keywordAsTitle || false,
      useKeywordTitlePrefix: keywordTitlePrefix || false,
      keyword
    };
    console.log('[KeywordTitleOpts] 세팅:', { keyword: keyword.substring(0, 30), keywordAsTitle, keywordTitlePrefix });
  } else {
    (window as any)._keywordTitleOptions = null;
  }
}

/**
 * [NAVER FULL AUTO] Hold one queued article for image review: keep the article and its good images
 * (saved to the post list), record why, leave it unpublished. Two posts in a row with NO image at all
 * mean the engine itself is down (login / quota / key) — stop instead of paying for more articles.
 */
function holdContinuousItemForImageReview(
  item: ContinuousQueueItem,
  imageRun: any,
  decision: any,
  structuredContent: any,
  meta: { category?: string; progressLabel: string },
): void {
  item.status = 'image-review';
  item.imageReviewReasons = [...(decision?.reasons || [])];
  const images = Array.isArray(imageRun?.images) ? imageRun.images : [];
  try {
    saveGeneratedPostFromData(structuredContent, images, {
      category: meta.category,
      toneStyle: item.toneStyle,
      ctaText: item.ctaText || '',
      ctaLink: item.ctaUrl || '',
    });
  } catch (saveErr) {
    console.warn('[Continuous] 이미지 검토 글 저장 오류:', saveErr);
  }
  appendLog(`🖼️ ${meta.progressLabel} ${describeFullAutoImageReview(decision).replace(/\n/g, ' ')}`);
  updateContinuousProgressModal({
    step: '이미지 검토 필요 — 발행하지 않음',
    log: `${meta.progressLabel} ${item.imageReviewReasons.join(' / ')}`,
  });
  if (Number(imageRun?.readiness?.summary?.done || 0) > 0) {
    (window as any).__continuousImgFailStreak = 0;
    return;
  }
  const streak = ((window as any).__continuousImgFailStreak || 0) + 1;
  (window as any).__continuousImgFailStreak = streak;
  if (streak >= 2) {
    (window as any).stopFullAutoPublish = true;
    (window as any).__continuousImgFailStreak = 0;
    appendLog(`⛔ ${streak}개 글 연속으로 이미지가 한 장도 만들어지지 않아 연속발행을 멈춥니다. 이미지 엔진(로그인·쿼터·키)을 확인한 뒤 다시 시작하세요.`);
    updateContinuousProgressModal({ log: '⛔ 이미지 엔진 연속 실패 — 연속발행 중단' });
  }
}

/**
 * [NAVER FULL AUTO] Keyword placement at the front of the title is an SEO rule (키워드 끝판왕 SPEC:
 * search modes only). A homefeed / business / custom item keeps its own title unless the user ticked
 * "키워드 앞 붙이기" for it.
 */
function continuousItemUsesKeywordPrefix(item: ContinuousQueueItem): boolean {
  if (item.keywordTitlePrefix === true) return true;
  const mode = String(item.contentMode || 'seo');
  return mode === 'seo' || mode === 'mate' || mode === 'affiliate';
}

function applyContinuousTitleOverrides(item: ContinuousQueueItem, structuredContent: any): void {
  if (!structuredContent) return;

  // ✅ [2026-03-24 FIX] keywordAsTitle=true → 키워드 그대로 보존 (제목 변형 방지)
  // ContinuousQueueItem.keywordAsTitle가 true이면 모든 제목 조작/접두사를 건너뜀
  if (item.keywordAsTitle && item.value) {
    const kwTitle = item.value.trim();
    structuredContent.title = kwTitle;
    structuredContent.selectedTitle = kwTitle;
    structuredContent.keywordAsTitleLocked = true;
    structuredContent.keywordAsTitleValue = kwTitle;
    if (Array.isArray(structuredContent.titleAlternatives)) {
      structuredContent.titleAlternatives = [kwTitle];
    }
    if (Array.isArray(structuredContent.titleCandidates)) {
      structuredContent.titleCandidates = [{ text: kwTitle, score: 100, reasoning: '사용자 지정 키워드 제목' }];
    }
    const titleInput = document.getElementById('unified-generated-title') as HTMLInputElement;
    if (titleInput) {
      titleInput.value = kwTitle;
      titleInput.readOnly = false;
    }
    console.log('[ContinuousTitle] ✅ keywordAsTitle=true → 키워드 그대로 보존:', kwTitle);
    return;
  }

  const keyword = (item.customKeyword || '').trim();
  // Only search-mode items (or an explicit tick) get the keyword glued to the front of the title.
  const prefixKeyword = continuousItemUsesKeywordPrefix(item) ? keyword : '';
  const requestedTitle = (item.customTitle || '').trim();

  // ✅ [2026-03-10 FIX] selectedTitle이 URL이면 빈 문자열로 대체하여 URL이 제목으로 사용되는 것을 방지
  const _rawCurrentTitle = String(structuredContent.selectedTitle || structuredContent.title || '').trim();
  let currentTitle = /^https?:\/\//i.test(_rawCurrentTitle) ? '' : _rawCurrentTitle;
  
  if (_rawCurrentTitle && !currentTitle) {
    console.warn(`[ContinuousTitle] ⚠️ selectedTitle이 URL이므로 제거됨: "${_rawCurrentTitle.substring(0, 60)}"`);
  }

  // ✅ [2026-03-13 FIX] 제목이 비어있을 경우 폴백 적용 (URL이 제거되었거나 AI가 제목을 생성하지 못한 경우)
  if (!currentTitle) {
    appendLog(`⚠️ 제목이 없거나 URL입니다. 글 내용에서 대체 제목을 찾습니다...`);
    // 1순위: titleCandidates
    if (Array.isArray(structuredContent.titleCandidates) && structuredContent.titleCandidates.length > 0 && structuredContent.titleCandidates[0]?.text) {
      currentTitle = structuredContent.titleCandidates[0].text;
    }
    // 2순위: titleAlternatives
    else if (Array.isArray(structuredContent.titleAlternatives) && structuredContent.titleAlternatives.length > 0 && structuredContent.titleAlternatives[0]) {
      currentTitle = structuredContent.titleAlternatives[0];
    }
    // 3순위: 첫 번째 소제목
    else if (Array.isArray(structuredContent.headings) && structuredContent.headings.length > 0 && structuredContent.headings[0]?.title) {
      currentTitle = structuredContent.headings[0].title;
    }
    // 4순위: 최후의 보루
    else {
      const today = new Date();
      currentTitle = `정보성 포스팅 - ${today.getFullYear()}.${today.getMonth() + 1}.${today.getDate()}`;
    }
    
    // 만약 폴백으로 가져온 제목도 URL이라면 다시 초기화
    if (/^https?:\/\//i.test(currentTitle)) {
      const today = new Date();
      currentTitle = `정보성 포스팅 - ${today.getFullYear()}.${today.getMonth() + 1}.${today.getDate()}`;
    }
    
    appendLog(`✅ 대체 제목 적용: "${currentTitle}"`);
  }

  let finalTitle = currentTitle;

  if (requestedTitle) {
    finalTitle = requestedTitle;
  }

  if (prefixKeyword) {
    finalTitle = applyKeywordPrefixToTitle(finalTitle, prefixKeyword);
    console.log('[ContinuousTitle] 키워드 접두사/중복 정규화:', { keyword: prefixKeyword, finalTitle });
  } else if (keyword) {
    console.log(`[ContinuousTitle] ${item.contentMode} 모드 — 키워드 앞 붙이기 생략(검색 모드 규칙). 제목 유지: ${finalTitle}`);
  }

  // ✅ [2026-03-10 FIX] 최종 방어선: finalTitle이 여전히 URL이면 적용하지 않음
  if (/^https?:\/\//i.test(finalTitle)) {
    console.warn(`[ContinuousTitle] ⚠️ finalTitle이 여전히 URL입니다. 최후 폴백을 적용합니다: "${finalTitle.substring(0, 60)}"`);
    // ✅ [2026-03-13 FIX] 여기서 return해버리면 selectedTitle이 비어있어 발행 실패로 이어지므로 최후 폴백 적용
    const today = new Date();
    finalTitle = keyword || requestedTitle || `정보성 포스팅 - ${today.getFullYear()}.${today.getMonth() + 1}.${today.getDate()}`;
  }

  if (!finalTitle) {
    // 이론상 도달 불가능한 최후의 방어선
    const today = new Date();
    finalTitle = `정보성 포스팅 - ${today.getFullYear()}.${today.getMonth() + 1}.${today.getDate()}`;
  }

  structuredContent.selectedTitle = finalTitle;
  if (Array.isArray(structuredContent.titleAlternatives) && structuredContent.titleAlternatives.length > 0) {
    structuredContent.titleAlternatives = structuredContent.titleAlternatives.map((t: string) => applyKeywordPrefixToTitleContinuous(String(t || ''), prefixKeyword)).filter(Boolean);
  }
  if (Array.isArray(structuredContent.titleCandidates) && structuredContent.titleCandidates.length > 0) {
    structuredContent.titleCandidates = structuredContent.titleCandidates.map((c: any) => ({
      ...c,
      text: applyKeywordPrefixToTitleContinuous(String(c?.text || ''), prefixKeyword),
    }));
  }

  const titleInput = document.getElementById('unified-generated-title') as HTMLInputElement;
  if (titleInput) {
    titleInput.value = finalTitle;
    titleInput.readOnly = false;
  }

  (window as any).currentStructuredContent = structuredContent;
  updateUnifiedPreview(structuredContent);
}

// ✅ 연속 발행 V2 초기화
export function initContinuousPublishingV2(): void {
  if (__continuousV2Initialized) {
    console.log('[Continuous] V2 이미 초기화됨, 건너뜀');
    return;
  }
  __continuousV2Initialized = true;
  console.log('[Continuous] V2 초기화 시작');
  // 탭 전환 이벤트
  const tabs = document.querySelectorAll('.continuous-input-tab');
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const tabName = (tab as HTMLElement).dataset.tab;

      // 모든 탭 비활성화
      tabs.forEach(t => {
        (t as HTMLElement).style.background = 'transparent';
        (t as HTMLElement).style.color = 'var(--text-muted)';
        t.classList.remove('active');
      });

      // 선택한 탭 활성화
      (tab as HTMLElement).style.background = 'var(--primary)';
      (tab as HTMLElement).style.color = 'white';
      tab.classList.add('active');

      // 입력 섹션 전환
      document.querySelectorAll('.continuous-input-section').forEach(section => {
        (section as HTMLElement).style.display = 'none';
      });
      const activeSection = document.getElementById(`continuous-${tabName}-input-section`);
      if (activeSection) activeSection.style.display = 'block';
    });
  });

  // ✅ 상세 설정 모달 열기 버튼
  const openSettingsModalBtn = document.getElementById('continuous-open-settings-modal-btn');
  const settingsModal = document.getElementById('continuous-settings-modal');

  if (openSettingsModalBtn && settingsModal) {
    // 모달 열기
    // ✅ [NEW] 연속발행 설정 동기화 함수
    function syncContinuousSettings(source: 'main' | 'modal') {
      const fields = [
        { main: 'continuous-content-mode-select', modal: 'continuous-modal-content-mode' },
        { main: 'continuous-tone-style-select', modal: 'continuous-modal-tone-style' },
        { main: 'continuous-image-source-select', modal: 'continuous-modal-image-source' },
        { main: 'continuous-cta-type', modal: 'continuous-modal-cta-type' },
        { main: 'continuous-cta-url', modal: 'continuous-modal-cta-url' },
        { main: 'continuous-cta-text', modal: 'continuous-modal-cta-text' },
        { main: 'continuous-interval-value', modal: 'continuous-modal-interval-value' },
        { main: 'continuous-interval-unit', modal: 'continuous-modal-interval-unit' },
        { main: 'continuous-include-thumbnail-text', modal: 'continuous-modal-include-thumbnail-text' },
        // ✅ [2026-02-19] 쇼핑커넥트 필드 동기화 (서브탭 ↔ 메인)
        { main: 'continuous-affiliate-link', modal: 'continuous-modal-shopping-affiliate-link' },
        { main: 'continuous-video-option', modal: 'continuous-modal-shopping-video-option' }
      ];

      fields.forEach(f => {
        const mainEl = document.getElementById(f.main) as any;
        const modalEl = document.getElementById(f.modal) as any;
        if (!mainEl || !modalEl) return;

        if (source === 'main') {
          if (mainEl.type === 'checkbox') modalEl.checked = mainEl.checked;
          else modalEl.value = mainEl.value;
        } else {
          if (mainEl.type === 'checkbox') mainEl.checked = modalEl.checked;
          else mainEl.value = modalEl.value;
        }
      });

      // 카테고리 동기화 (Hidden input 및 텍스트)
      const mainCatInput = document.getElementById('continuous-category-select') as HTMLInputElement;
      const modalCatInput = document.getElementById('continuous-modal-category-select') as HTMLInputElement;
      const mainCatText = document.getElementById('continuous-category-text');
      const modalCatText = document.getElementById('continuous-modal-category-text');

      if (source === 'main' && mainCatInput && modalCatInput) {
        modalCatInput.value = mainCatInput.value;
        if (modalCatText) modalCatText.textContent = mainCatText?.textContent || '일반';
      } else if (source === 'modal' && mainCatInput && modalCatInput) {
        mainCatInput.value = modalCatInput.value;
        if (mainCatText) mainCatText.textContent = modalCatText?.textContent || '일반';
      }

      // 실제 블로그 카테고리 동기화
      const mainRealCat = document.getElementById('continuous-real-category-select') as HTMLSelectElement;
      const modalRealCat = document.getElementById('continuous-modal-real-category') as HTMLSelectElement;
      if (source === 'main' && mainRealCat && modalRealCat) {
        modalRealCat.innerHTML = mainRealCat.innerHTML;
        modalRealCat.value = mainRealCat.value;
        const container = document.getElementById('continuous-modal-real-category-container');
        if (container) container.style.display = mainRealCat.value ? 'block' : 'none';
      } else if (source === 'modal' && mainRealCat && modalRealCat) {
        mainRealCat.innerHTML = modalRealCat.innerHTML;
        mainRealCat.value = modalRealCat.value;
      }

      // 발행 모드 (라디오 버튼)
      if (source === 'main') {
        const checked = document.querySelector('input[name="continuous-publish-mode"]:checked') as HTMLInputElement;
        if (checked) {
          const modalRadio = document.querySelector(`input[name="continuous-modal-publish-mode"][value="${checked.value}"]`) as HTMLInputElement;
          if (modalRadio) modalRadio.checked = true;
          const modalSchedule = document.getElementById('continuous-modal-schedule-container');
          if (modalSchedule) modalSchedule.style.display = checked.value === 'schedule' ? 'block' : 'none';
        }
      } else {
        const checked = document.querySelector('input[name="continuous-modal-publish-mode"]:checked') as HTMLInputElement;
        if (checked) {
          const mainRadio = document.querySelector(`input[name="continuous-publish-mode"][value="${checked.value}"]`) as HTMLInputElement;
          if (mainRadio) mainRadio.checked = true;
        }
      }
    }

    // ✅ 메인 UI 이벤트 리스너 등록 (변경 시 모달로 동기화)
    ['continuous-content-mode-select', 'continuous-tone-style-select', 'continuous-image-source-select',
      'continuous-cta-type', 'continuous-cta-url', 'continuous-cta-text',
      'continuous-interval-value', 'continuous-interval-unit', 'continuous-include-thumbnail-text',
      'continuous-category-select'].forEach(id => {
        document.getElementById(id)?.addEventListener('change', () => syncContinuousSettings('main'));
      });

    // [v2.11.133] Persist the engine choice the moment the user changes it.
    // The selects only synced main<->modal DOM, so the choice never reached
    // localStorage and queue items / other flows kept publishing with the
    // previous engine (user report: picked GPT image, published via dropshot).
    // Pending items still on the previous default migrate together; items with
    // a per-item engine (edited individually) are left untouched.
    ['continuous-image-source-select', 'continuous-modal-image-source'].forEach(id => {
      document.getElementById(id)?.addEventListener('change', (e) => {
        const value = ((e.target as HTMLSelectElement)?.value || '').trim();
        if (['', 'skip', 'saved', 'null', 'undefined'].includes(value)) return;
        // Item-edit mode: the modal select edits one queue item only — do not
        // touch the global engine or other items.
        if (id === 'continuous-modal-image-source') {
          const editingIndexInput = document.getElementById('continuous-settings-editing-index') as HTMLInputElement | null;
          if (parseInt(editingIndexInput?.value || '-1', 10) >= 0) return;
        }
        // [2026-12-01] A hand pick of the default engine (respected over the real-photo-first default).
        if (e.isTrusted) imgSyncMarkEnginePicked(localStorage, value);
        const prevDefault = getFullAutoImageSource();
        try {
          localStorage.setItem('fullAutoImageSource', value);
          localStorage.setItem('globalImageSource', value);
        } catch { /* localStorage unavailable — select value still wins at add time */ }
        let migrated = 0;
        continuousQueueV2.forEach((item, idx) => {
          if (item.status === 'pending' && item.imageSource === prevDefault && prevDefault !== value) {
            continuousQueueV2[idx] = { ...item, imageSource: value };
            migrated++;
          }
        });
        if (migrated > 0) {
          renderQueueListV2();
          console.log(`[Continuous] 🎨 이미지 엔진 변경 "${prevDefault}" → "${value}" — 대기 항목 ${migrated}개 동기화`);
        } else {
          console.log(`[Continuous] 🎨 이미지 엔진 선택 영속화: "${value}"`);
        }
      });
    });
    document.querySelectorAll('input[name="continuous-publish-mode"]').forEach(el => {
      el.addEventListener('change', () => syncContinuousSettings('main'));
    });

    // 메인 UI 카테고리 버튼 리스너
    document.getElementById('continuous-category-btn')?.addEventListener('click', () => {
      (window as any).openCategoryModalInContinuousMode?.('main');
    });

    // ✅ [2026-01-19] 배너 커스터마이징 바로가기 버튼들 - 이벤트 위임 방식 (동적 버튼 지원)
    document.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const btn = target.closest('#continuous-open-banner-settings-btn, #fullauto-open-banner-settings-btn, #ma-open-banner-settings-btn, #ma-shopping-goto-banner-btn') as HTMLElement;

      if (!btn) return;

      const btnId = btn.id;
      console.log('[BannerNav] 배너 버튼 클릭됨:', btnId);

      // ✅ [2026-01-21] 모든 관련 모달 강제 닫기 (display + aria-hidden)
      // ✅ [2026-01-27] ma-fullauto-setting-modal, multi-account-modal 추가
      const modalsToClose = ['continuous-mode-modal', 'ma-publish-modal', 'continuous-settings-modal', 'ma-account-edit-modal', 'ma-fullauto-setting-modal', 'multi-account-modal'];
      modalsToClose.forEach(modalId => {
        const modal = document.getElementById(modalId);
        if (modal) {
          modal.style.display = 'none';
          modal.setAttribute('aria-hidden', 'true');
        }
      });

      // 썸네일/배너 생성기 탭으로 이동
      const imageToolsTab = document.querySelector('[data-tab="image-tools"]') as HTMLElement;
      console.log('[BannerNav] imageToolsTab 찾기:', !!imageToolsTab);
      if (imageToolsTab) {
        imageToolsTab.click();

        // 쇼핑커넥트 배너 서브탭으로 이동
        setTimeout(() => {
          const bannerSubtab = document.querySelector('[data-subtab="shopping-banner"]') as HTMLElement;
          console.log('[BannerNav] bannerSubtab 찾기:', !!bannerSubtab);
          if (bannerSubtab) {
            bannerSubtab.click();
            toastManager.info('🎨 배너 설정 화면입니다.');
          }
        }, 150);
      }
    });

    // ✅ [2026-01-20] 수동 썸네일 커스터마이징 버튼들 - 이벤트 위임 방식
    document.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const btn = target.closest('#continuous-goto-thumbnail-btn, #continuous-modal-goto-thumbnail-btn, #ma-shopping-goto-thumbnail-btn, #fullauto-open-thumbnail-settings-btn, #ma-setting-goto-thumbnail-btn') as HTMLElement;

      if (!btn) return;

      const btnId = btn.id;
      console.log('[ThumbnailNav] 썸네일 버튼 클릭됨:', btnId);

      // ✅ [2026-01-21] 모든 관련 모달 강제 닫기 (display + aria-hidden)
      // ✅ [2026-01-27] ma-fullauto-setting-modal, multi-account-modal 추가
      const modalsToClose = ['continuous-mode-modal', 'ma-publish-modal', 'continuous-settings-modal', 'ma-account-edit-modal', 'ma-fullauto-setting-modal', 'multi-account-modal'];
      console.log('[ThumbnailNav] 모달들 닫기 시작:', modalsToClose);
      modalsToClose.forEach(modalId => {
        const modal = document.getElementById(modalId);
        console.log(`[ThumbnailNav] 모달 "${modalId}" 찾기:`, !!modal, modal?.style?.display);
        if (modal) {
          modal.style.display = 'none';
          modal.setAttribute('aria-hidden', 'true');
          console.log(`[ThumbnailNav] 모달 "${modalId}" 닫힘 완료`);
        }
      });

      // 썸네일/배너 생성기 탭으로 이동
      const imageToolsTab = document.querySelector('[data-tab="image-tools"]') as HTMLElement;
      console.log('[ThumbnailNav] imageToolsTab 찾기:', !!imageToolsTab);
      if (imageToolsTab) {
        imageToolsTab.click();

        // 썸네일 서브탭으로 이동 (기본 서브탭)
        setTimeout(() => {
          const thumbnailSubtab = document.querySelector('[data-subtab="thumbnail-generator"]') as HTMLElement;
          console.log('[ThumbnailNav] thumbnailSubtab 찾기:', !!thumbnailSubtab);
          if (thumbnailSubtab) {
            thumbnailSubtab.click();
            toastManager.info('🎨 썸네일 생성기 화면입니다.');
          }
        }, 150);
      }
    });

    openSettingsModalBtn.addEventListener('click', () => {
      // 편집 인덱스 초기화 (-1 = 새 항목용)
      const editingIndexInput = document.getElementById('continuous-settings-editing-index') as HTMLInputElement;
      if (editingIndexInput) editingIndexInput.value = '-1';

      const modal = document.getElementById('continuous-settings-modal');
      if (modal) {
        // 모달 제목 및 버튼 텍스트 원복
        const titleEl = modal.querySelector('h3');
        if (titleEl) titleEl.innerHTML = '⚙️ 상세 설정 (연속 발행)';
        const saveBtn = document.getElementById('continuous-settings-modal-save');
        if (saveBtn) saveBtn.innerHTML = '💾 설정 저장 및 닫기';
      }

      // ✅ 예약 날짜 기본값 설정 (오늘 날짜로)
      const scheduleDateInput = document.getElementById('continuous-modal-schedule-date') as HTMLInputElement;
      if (scheduleDateInput && !scheduleDateInput.value) {
        const today = new Date();
        const yyyy = today.getFullYear();
        const mm = String(today.getMonth() + 1).padStart(2, '0');
        const dd = String(today.getDate()).padStart(2, '0');
        scheduleDateInput.value = `${yyyy}-${mm}-${dd}`;
      }

      // ✅ [2026-03-29] 예약 시간 10분 단위 선택기 — 최초 1회만 렌더링
      const timeWrap = document.getElementById('continuous-modal-schedule-time-wrap');
      if (timeWrap && !timeWrap.querySelector('.time24-select-wrap')) {
        timeWrap.innerHTML = createTime24Select({
          id: 'continuous-modal-schedule-time',
          defaultValue: '09:00',
          step: 10,
          style: 'width: 100%;',
          selectStyle: 'width: 48%; padding: 0.5rem; border-radius: 6px; border: 1px solid var(--border-medium); background: var(--bg-secondary); color: var(--text-strong); font-size: 0.85rem; color-scheme: light; cursor: pointer;',
        });
        bindTime24Events(timeWrap);
      }

      // 열 때 현재 메인 UI 값을 모달에 반영
      syncContinuousSettings('main');

      settingsModal.style.display = 'flex';
      settingsModal.setAttribute('aria-hidden', 'false');
    });

    // ✅ 발행 모드 라디오 버튼 변경 시 예약 컨테이너 토글
    document.querySelectorAll('input[name="continuous-modal-publish-mode"]').forEach(radio => {
      radio.addEventListener('change', (e) => {
        const target = e.target as HTMLInputElement;
        const scheduleContainer = document.getElementById('continuous-modal-schedule-container');
        if (scheduleContainer) {
          scheduleContainer.style.display = target.value === 'schedule' ? 'block' : 'none';
        }
      });
    });

    // ✅ [2026-01-20] 서브탭 전환 이벤트 핸들러
    document.querySelectorAll('.continuous-modal-subtab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const subtab = (btn as HTMLElement).dataset.subtab;
        if (!subtab) return;

        // 모든 버튼 비활성화
        document.querySelectorAll('.continuous-modal-subtab-btn').forEach(b => {
          (b as HTMLElement).style.borderBottomColor = 'transparent';
          (b as HTMLElement).style.color = 'var(--text-muted)';
          b.classList.remove('active');
        });

        // 클릭한 버튼 활성화
        (btn as HTMLElement).style.borderBottomColor = 'var(--primary)';
        (btn as HTMLElement).style.color = 'var(--primary)';
        btn.classList.add('active');

        // 모든 서브탭 콘텐츠 숨기기
        document.querySelectorAll('.continuous-modal-subtab-content').forEach(c => {
          (c as HTMLElement).style.display = 'none';
        });

        // 선택한 서브탭 콘텐츠 표시
        const content = document.getElementById(`continuous-modal-subtab-${subtab}-content`);
        if (content) content.style.display = 'block';

        // ✅ [2026-02-19] 쇼핑커넥트 서브탭 클릭 시 → 콘텐츠 모드 자동 전환
        if (subtab === 'shopping' && !(window as any)._syncingShoppingTab) {
          (window as any)._syncingShoppingTab = true;
          const modalContentMode = document.getElementById('continuous-modal-content-mode') as HTMLSelectElement;
          if (modalContentMode) {
            // affiliate 옵션 표시
            const affiliateOption = document.getElementById('continuous-modal-affiliate-option') as HTMLOptionElement;
            if (affiliateOption) affiliateOption.style.display = '';
            modalContentMode.value = 'affiliate';
            modalContentMode.dispatchEvent(new Event('change'));
            console.log('[연속발행모달] 🛒 쇼핑커넥트 서브탭 클릭 → contentMode 자동 전환: affiliate');
          }
          // 메인 콘텐츠 모드도 동기화
          const mainContentMode = document.getElementById('continuous-content-mode-select') as HTMLSelectElement;
          if (mainContentMode) {
            mainContentMode.value = 'affiliate';
            mainContentMode.dispatchEvent(new Event('change'));
          }

          // ✅ [2026-02-19] localStorage → 서브탭 UI 복원
          // ✅ [2026-05-18] mode='ai'면 라디오의 엔진명(저장된 scAIImageEngine)에 매칭, 'collected'면 그대로
          const shoppingPipelineCfg = resolvePipelineConfig('continuous').shopping;
          const scSubMode = shoppingPipelineCfg.subImageMode;
          const restoredRadioValue = scSubMode === 'collected'
            ? 'collected'
            : shoppingPipelineCfg.aiImageEngine;
          document.querySelectorAll('input[name="continuous-modal-shopping-subimage-source"]').forEach(r => {
            (r as HTMLInputElement).checked = (r as HTMLInputElement).value === restoredRadioValue;
          });
          const autoThumb = document.getElementById('continuous-modal-shopping-auto-thumbnail') as HTMLInputElement;
          if (autoThumb) autoThumb.checked = shoppingPipelineCfg.autoThumbnail;
          const subAutoBanner = document.getElementById('continuous-modal-shopping-auto-random-banner') as HTMLInputElement;
          const mainBannerEl = document.getElementById('continuous-auto-banner-generate') as HTMLInputElement;
          if (subAutoBanner && mainBannerEl) subAutoBanner.checked = mainBannerEl.checked;

          (window as any)._syncingShoppingTab = false;
        }

        console.log(`[연속발행모달] 서브탭 전환: ${subtab}`);
      });
    });

    // ✅ [2026-01-20] 썸네일 커스터마이징 버튼 → 썸네일 생성기 탭으로 이동
    document.getElementById('continuous-modal-goto-thumbnail-btn')?.addEventListener('click', () => {
      const modal = document.getElementById('continuous-settings-modal');
      if (modal) modal.style.display = 'none';

      // 이미지 도구 탭으로 이동
      const imageToolsTab = document.querySelector('[data-tab="image-tools"]') as HTMLElement;
      if (imageToolsTab) {
        imageToolsTab.click();
        setTimeout(() => {
          const thumbnailSubtab = document.querySelector('[data-subtab="thumbnail"]') as HTMLElement;
          if (thumbnailSubtab) {
            thumbnailSubtab.click();
            toastManager.info('🎨 썸네일 커스터마이징 화면입니다. 설정 후 연속발행으로 돌아가세요.');
          }
        }, 150);
      }
    });

    // ✅ [2026-04-02] 연속발행 상세설정 모달 — 다중 CTA 항목 관리
    {
      const modalCtaContainer = document.getElementById('continuous-modal-cta-items-container') as HTMLDivElement | null;
      const modalAddCtaBtn = document.getElementById('continuous-modal-add-cta-btn') as HTMLButtonElement | null;

      const appendModalCtaRow = (preset?: { text?: string; link?: string }) => {
        if (!modalCtaContainer) return;
        const row = document.createElement('div');
        row.className = 'continuous-modal-cta-item';
        row.style.cssText = 'display:flex; gap:0.4rem; align-items:center;';
        const presetText = String(preset?.text || '').trim();
        const presetLink = String(preset?.link || '').trim();
        row.innerHTML = `
          <input type="text" class="cm-cta-text" placeholder="CTA 텍스트" value="${presetText.replace(/"/g, '&quot;')}"
            style="flex:1; padding:0.45rem; border-radius:6px; border:1px solid var(--border-medium); background:var(--bg-secondary); color:var(--text-strong); font-size:0.82rem;">
          <input type="url" class="cm-cta-link" placeholder="링크 URL" value="${presetLink.replace(/"/g, '&quot;')}"
            style="flex:1; padding:0.45rem; border-radius:6px; border:1px solid var(--border-medium); background:var(--bg-secondary); color:var(--text-strong); font-size:0.82rem;">
          <button type="button" class="cm-cta-remove" style="padding:0.35rem 0.6rem; background:rgba(239,68,68,0.15); color:#ef4444; border:1px solid rgba(239,68,68,0.35); border-radius:6px; cursor:pointer; font-size:0.8rem;">✕</button>
        `;
        modalCtaContainer.appendChild(row);
      };

      const ensureModalCtaRow = () => {
        if (!modalCtaContainer) return;
        if (modalCtaContainer.querySelectorAll('.continuous-modal-cta-item').length === 0) {
          appendModalCtaRow();
        }
      };

      // 초기 1개 행 보장
      if (modalCtaContainer) ensureModalCtaRow();

      // 추가 버튼
      if (modalAddCtaBtn && !modalAddCtaBtn.hasAttribute('data-listener-added')) {
        modalAddCtaBtn.setAttribute('data-listener-added', 'true');
        modalAddCtaBtn.addEventListener('click', () => appendModalCtaRow());
      }

      // 삭제 위임
      if (modalCtaContainer && !modalCtaContainer.hasAttribute('data-cta-delegation')) {
        modalCtaContainer.setAttribute('data-cta-delegation', 'true');
        modalCtaContainer.addEventListener('click', (e) => {
          const target = e.target as HTMLElement | null;
          if (target?.classList.contains('cm-cta-remove')) {
            const row = target.closest('.continuous-modal-cta-item') as HTMLElement | null;
            if (row) row.remove();
            ensureModalCtaRow();
          }
        });
      }

      // 글로벌 헬퍼: 모달 CTA 아이템 읽기
      (window as any)._getModalCtaItems = (): Array<{ text: string; link?: string }> => {
        if (!modalCtaContainer) return [];
        const items: Array<{ text: string; link?: string }> = [];
        modalCtaContainer.querySelectorAll('.continuous-modal-cta-item').forEach(row => {
          const text = (row.querySelector('.cm-cta-text') as HTMLInputElement)?.value?.trim() || '';
          const link = (row.querySelector('.cm-cta-link') as HTMLInputElement)?.value?.trim() || '';
          // [2026-10-13] Link-only rows keep a default label — downstream filters drop CTAs with empty text.
          if (text || link) items.push({ text: text || '자세히 보러가기', link: link || undefined });
        });
        return items;
      };

      // 글로벌 헬퍼: 모달 CTA 아이템 세팅
      (window as any)._setModalCtaItems = (items: Array<{ text: string; link?: string }>) => {
        if (!modalCtaContainer) return;
        modalCtaContainer.innerHTML = '';
        if (!items || items.length === 0) {
          appendModalCtaRow();
          return;
        }
        items.forEach(item => appendModalCtaRow({ text: item.text, link: item.link }));
      };
    }

    // ✅ [2026-01-27] 연속발행/다중계정 이미지 설정 버튼 → 자동완성 이미지 설정 모달 열기 (이벤트 위임)
    document.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const btn = target.closest('#continuous-open-image-settings-btn, #continuous-modal-open-image-settings-btn, #ma-open-image-settings-btn') as HTMLElement;

      if (!btn) return;

      console.log('[ImageSettings] 이미지 설정 버튼 클릭됨:', btn.id);

      // ✅ [2026-02-02] 기존 모달들을 숨김 처리하여 z-index 충돌 방지
      const modalsToHide = ['continuous-settings-modal', 'continuous-mode-modal', 'ma-fullauto-setting-modal', 'ma-publish-modal', 'multi-account-modal'];
      modalsToHide.forEach(modalId => {
        const modal = document.getElementById(modalId);
        if (modal && modal.style.display !== 'none') {
          modal.setAttribute('data-was-visible', 'true');
          modal.style.visibility = 'hidden';
          console.log(`[ImageSettings] 임시 숨김: ${modalId}`);
        }
      });

      // openHeadingImageModal 함수 호출 (./components/HeadingImageSettings.js에서 import됨)
      if (typeof openHeadingImageModal === 'function') {
        openHeadingImageModal();
        console.log('[ImageSettings] ✅ 자동완성 이미지 설정 모달 열기 완료');
      } else {
        console.warn('[ImageSettings] ⚠️ openHeadingImageModal 함수를 찾을 수 없습니다');
        toastManager.warning('이미지 설정 모달을 열 수 없습니다. 앱을 새로고침해주세요.');
      }
    });


    // ✅ [2026-01-27] 배너 커스터마이징 버튼들 → 배너 생성기 탭으로 이동 (이벤트 위임)
    document.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const btn = target.closest('#continuous-modal-goto-banner-btn, #ma-shopping-goto-banner-btn') as HTMLElement;

      if (!btn) return;

      console.log('[BannerNav] 배너 버튼 클릭됨:', btn.id);

      // ✅ [2026-01-27] 모든 관련 모달 강제 닫기 (multi-account-modal 추가)
      const modalsToClose = ['continuous-settings-modal', 'continuous-mode-modal', 'ma-fullauto-setting-modal', 'ma-publish-modal', 'multi-account-modal'];
      modalsToClose.forEach(modalId => {
        const modal = document.getElementById(modalId);
        if (modal) {
          modal.style.display = 'none';
          modal.setAttribute('aria-hidden', 'true');
        }
      });

      const imageToolsTab = document.querySelector('[data-tab="image-tools"]') as HTMLElement;
      if (imageToolsTab) {
        imageToolsTab.click();
        setTimeout(() => {
          const bannerSubtab = document.querySelector('[data-subtab="shopping-banner"]') as HTMLElement;
          if (bannerSubtab) {
            bannerSubtab.click();
            toastManager.info('🎨 배너 커스터마이징 화면입니다.');
          }
        }, 150);
      }
    });

    // ✅ [2026-02-07] 예약 설정 서브탭 - 랜덤 예약 배분 모달 열기
    document.getElementById('open-random-schedule-modal-btn')?.addEventListener('click', () => {
      showRandomScheduleModal();
    });

    // ✅ [2026-02-07] 예약 설정 서브탭 - 개별 예약 설정 모달 열기
    document.getElementById('open-individual-schedule-modal-btn')?.addEventListener('click', () => {
      showIndividualScheduleModal();
    });

    // 예약 상태 요약 업데이트
    updateScheduleStatusSummary();

    // 모달 닫기 버튼
    document.getElementById('continuous-settings-modal-close')?.addEventListener('click', () => {
      settingsModal.style.display = 'none';
      settingsModal.setAttribute('aria-hidden', 'true');
    });

    document.getElementById('continuous-settings-modal-cancel')?.addEventListener('click', () => {
      settingsModal.style.display = 'none';
      settingsModal.setAttribute('aria-hidden', 'true');
    });

    // 모달 저장 버튼
    document.getElementById('continuous-settings-modal-save')?.addEventListener('click', () => {
      const editingIndexInput = document.getElementById('continuous-settings-editing-index') as HTMLInputElement;
      const editingIndex = parseInt(editingIndexInput?.value || '-1', 10);

      // 모달에서 설정값 읽기
      const categorySelect = document.getElementById('continuous-modal-category-select') as HTMLInputElement;
      const contentModeSelect = document.getElementById('continuous-modal-content-mode') as HTMLSelectElement;
      const toneStyleSelect = document.getElementById('continuous-modal-tone-style') as HTMLSelectElement;
      const imageSourceSelect = document.getElementById('continuous-modal-image-source') as HTMLSelectElement;
      const ctaTypeSelect = document.getElementById('continuous-modal-cta-type') as HTMLSelectElement;
      const ctaUrlInput = document.getElementById('continuous-modal-cta-url') as HTMLInputElement;
      const ctaTextInput = document.getElementById('continuous-modal-cta-text') as HTMLInputElement;
      const intervalValueInput = document.getElementById('continuous-modal-interval-value') as HTMLInputElement;
      const intervalUnitSelect = document.getElementById('continuous-modal-interval-unit') as HTMLSelectElement;
      const publishModeRadio = document.querySelector('input[name="continuous-modal-publish-mode"]:checked') as HTMLInputElement;
      const includeThumbnailTextCheck = document.getElementById('continuous-modal-include-thumbnail-text') as HTMLInputElement;
      const useAiImageCheck = document.getElementById('continuous-modal-use-ai-image') as HTMLInputElement;
      const createThumbnailCheck = document.getElementById('continuous-modal-create-product-thumbnail') as HTMLInputElement;
      // ✅ [v2.7.76] URL 자동 수집 + 부족분 AI 생성
      const urlAutoCollectCheck = document.getElementById('continuous-modal-url-auto-collect') as HTMLInputElement;
      const fillGapAiCheck = document.getElementById('continuous-modal-fillgap-ai') as HTMLInputElement;
      // 설정값 즉시 localStorage 영속화 (다음 모달 진입 시 복원)
      try {
        if (urlAutoCollectCheck) localStorage.setItem('continuous_urlAutoCollect', urlAutoCollectCheck.checked ? '1' : '0');
        if (fillGapAiCheck) localStorage.setItem('continuous_fillGapAi', fillGapAiCheck.checked ? '1' : '0');
      } catch { /* ignore */ }

      if (editingIndex >= 0) {
        // ✅ [항목 수정 모드] 큐 항목 업데이트
        const item = continuousQueueV2[editingIndex];
        if (item) {
          const realCategorySelect = document.getElementById('continuous-modal-real-category') as HTMLSelectElement;
          const realCategory = realCategorySelect?.value || '';
          const realCategoryName = (realCategorySelect?.selectedIndex >= 0) ? realCategorySelect.options[realCategorySelect.selectedIndex].text : '';

          // 예약 날짜/시간
          // [NAVER FULL AUTO] Store date and time the way new items do (separate fields). Before, an edit
          //   wrote only "dateTtime" into scheduleDate and kept the OLD scheduleTime, which the run reads
          //   first — the edited reservation time was silently ignored.
          let scheduleDate = item.scheduleDate;
          let scheduleTime = item.scheduleTime;
          if (publishModeRadio?.value === 'schedule') {
            const dateVal = (document.getElementById('continuous-modal-schedule-date') as HTMLInputElement).value;
            const timeVal = (document.getElementById('continuous-modal-schedule-time') as HTMLInputElement).value;
            if (dateVal && timeVal) {
              scheduleDate = dateVal;
              scheduleTime = timeVal;
            }
          }

          // ✅ [2026-04-02] 다중 CTA 항목 + 위치 수집
          const modalCtas = (window as any)._getModalCtaItems?.() || [];
          const ctaPositionEl = document.getElementById('continuous-modal-cta-position') as HTMLSelectElement | null;
          const firstCta = modalCtas[0] || {};

          continuousQueueV2[editingIndex] = {
            ...item,
            // Empty means "no category chosen" -> resolveCategory('') = general
            // (no category prompt). Defaulting to a real category mislabels
            // every item the user never opened the picker for.
            category: categorySelect?.value || '',
            contentMode: (contentModeSelect?.value || 'seo') as any,
            toneStyle: toneStyleSelect?.value || 'professional',
            imageSource: imageSourceSelect?.value || getFullAutoImageSource(),
            ctaType: resolveQueueCtaType(ctaTypeSelect?.value, modalCtas.length, ctaUrlInput?.value, ctaTextInput?.value),
            ctaUrl: firstCta.link || ctaUrlInput?.value || '',
            ctaText: firstCta.text || ctaTextInput?.value || '',
            ctas: modalCtas.length > 0 ? modalCtas : undefined,
            ctaPosition: (ctaPositionEl?.value as any) || 'bottom',
            publishMode: (publishModeRadio?.value || 'publish') as any,
            interval: normalizeSafePublishInterval(parseInt(intervalValueInput?.value || '30') * parseInt(intervalUnitSelect?.value || '1')),
            realCategory,
            realCategoryName,
            scheduleDate,
            scheduleTime,
            // ✅ [2026-01-28 FIX] localStorage 설정 우선 적용
            // [Phase 7.1-e] 단일 해석처 경유 (아이템 편집 시점 스냅샷)
            includeThumbnailText: resolvePipelineConfig('continuous').image.thumbnailTextInclude,
            useAiImage: useAiImageCheck?.checked ?? true,
            createProductThumbnail: createThumbnailCheck?.checked ?? false
          };
          renderQueueListV2();
          toastManager.success('✅ 항목이 수정되었습니다.');
        }
      } else {
        // ✅ [일반 설정 저장 모드] 메인 UI로 동기화
        syncContinuousSettings('modal');
        toastManager.success('✅ 설정이 저장되었습니다.');
      }

      settingsModal.style.display = 'none';
      settingsModal.setAttribute('aria-hidden', 'true');
    });

    // 발행 간격 프리셋 버튼
    document.querySelectorAll('.continuous-modal-interval-preset').forEach(btn => {
      btn.addEventListener('click', () => {
        const value = (btn as HTMLButtonElement).dataset.value || '30';
        const unit = (btn as HTMLButtonElement).dataset.unit || '1';
        const valueInput = document.getElementById('continuous-modal-interval-value') as HTMLInputElement;
        const unitSelect = document.getElementById('continuous-modal-interval-unit') as HTMLSelectElement;
        if (valueInput) valueInput.value = value;
        if (unitSelect) unitSelect.value = unit;
      });
    });

    // ✅ 일괄 예약 자동 시간 세팅 버튼
    document.getElementById('continuous-modal-auto-schedule-btn')?.addEventListener('click', () => {
      const startDateInput = document.getElementById('continuous-modal-schedule-date') as HTMLInputElement;
      const startTimeInput = document.getElementById('continuous-modal-schedule-time') as HTMLInputElement;
      const intervalInput = document.getElementById('continuous-modal-schedule-interval') as HTMLInputElement;
      const intervalUnitSelect = document.getElementById('continuous-modal-schedule-interval-unit') as HTMLSelectElement;

      // 큐에 있는 항목 개수 확인
      const queue = continuousQueueV2;
      const queueCount = queue.length;

      if (queueCount === 0) {
        toastManager.warning('⚠️ 먼저 발행 대기열에 항목을 추가해주세요.');
        return;
      }

      if (!startDateInput?.value || !startTimeInput?.value) {
        toastManager.warning('⚠️ 시작 날짜와 시간을 선택해주세요.');
        return;
      }

      // 시작 시간 파싱
      const startDate = new Date(`${startDateInput.value}T${startTimeInput.value}`);
      const avgIntervalMinutes = parseInt(intervalInput?.value || '1') * parseInt(intervalUnitSelect?.value || '60');

      console.log(`[AutoSchedule] 자동 예약 시간 생성: ${queueCount}개 항목, 평균 간격 ${avgIntervalMinutes}분`);

      // ✅ [2026-03-17 MOD] scheduleDistributor 모듈로 위임 (70줄 → 10줄)
      const distributed = (window as any).distributeByInterval(queueCount, {
        baseDate: startDateInput.value,
        baseTime: startTimeInput.value,
        intervalMinutes: avgIntervalMinutes,
        firstItemRandomOffset: true, // ✅ [2026-03-17] 원래 동작 보존: 첫 항목에 랜덤 오프셋
      });

      // 각 큐 항목에 예약 시간 적용
      queue.forEach((item, index) => {
        item.scheduleDate = distributed[index].date;
        item.scheduleTime = distributed[index].time;
        item.publishMode = 'schedule';
        item.scheduleUserModified = true; // ✅ [2026-04-01 BUG-7 FIX] 자동 생성 시에도 true 설정 (distributeWithProtection 재분배 방지)
        console.log(`[AutoSchedule] ${index + 1}번 항목: ${item.scheduleDate} ${item.scheduleTime}`);
      });

      // UI 업데이트
      (window as any).renderContinuousQueue?.();

      // 성공 메시지
      const firstSlot = distributed[0];
      const lastSlot = distributed[distributed.length - 1];
      toastManager.success(`✅ ${queueCount}개 항목에 랜덤 예약 시간 설정 완료!\n${firstSlot.time} ~ ${lastSlot.time}`);
    });
    document.getElementById('continuous-modal-category-btn')?.addEventListener('click', () => {
      (window as any).openCategoryModalInContinuousMode?.('continuous-settings');
    });

    // ✅ 모달 블로그 카테고리 분석 버튼 이벤트
    document.getElementById('continuous-modal-analyze-category-btn')?.addEventListener('click', async () => {
      const btn = document.getElementById('continuous-modal-analyze-category-btn') as HTMLButtonElement;
      if (!btn) return;

      try {
        btn.disabled = true;
        btn.innerHTML = '⏳ 분석중...';

        // 스마트 자동발행 탭에서 선택된 계정 정보 가져오기
        const naverIdInput = document.getElementById('naver-id') as HTMLInputElement;
        const naverPasswordInput = document.getElementById('naver-password') as HTMLInputElement;

        let naverId = naverIdInput?.value?.trim() || '';
        let naverPassword = naverPasswordInput?.value?.trim() || '';

        if (!naverId || !naverPassword) {
          const config = await window.api.getConfig();
          if (!naverId && (config as any)?.savedNaverId) {
            naverId = (config as any).savedNaverId;
          }
          if (!naverPassword && (config as any)?.savedNaverPassword) {
            naverPassword = (config as any).savedNaverPassword;
          }
        }

        if (!naverId) {
          toastManager.warning('스마트 자동발행 탭에서 네이버 계정을 먼저 설정해주세요.');
          return;
        }

        const categoryLookupBlogId = resolveRendererPublicationScope({ naverId }).blogId;
        const response = await (window.api as any).fetchBlogCategories({
          naverId: categoryLookupBlogId || naverId,
          blogId: categoryLookupBlogId,
          naverPassword
        });

        if (response.success && response.categories && response.categories.length > 0) {
          const realCatContainer = document.getElementById('continuous-modal-real-category-container');
          const realCatSelect = document.getElementById('continuous-modal-real-category') as HTMLSelectElement;

          if (realCatContainer && realCatSelect) {
            realCatSelect.replaceChildren(...response.categories.map((cat: any) =>
              new Option(String(cat.categoryName || cat.name || ''), String(cat.categoryNo || cat.id || ''))
            ));
            realCatContainer.style.display = 'block';
          }

          toastManager.success(`✅ ${response.categories.length}개의 블로그 카테고리 분석 완료`);
        } else {
          toastManager.error(response.message || '카테고리 분석 실패');
        }
      } catch (err) {
        console.error('카테고리 분석 오류:', err);
        toastManager.error('분석 중 오류 발생');
      } finally {
        btn.disabled = false;
        btn.innerHTML = '<span style="font-size: 1rem;">🔍</span> <span>블로그 카테고리 분석하기</span>';
      }
    });
  }

  // ✅ [2026-01-22] 리뷰형 글쓰기가 가능한 카테고리 목록 (쇼핑커넥트 모드 활성화)
  // 모든 상품 리뷰/추천이 가능한 카테고리를 포함하도록 확장
  const AFFILIATE_ENABLED_CATEGORIES = [
    // ===== 기존 카테고리 =====
    'it_computer',        // IT/컴퓨터 (가전, 디지털)
    'shopping_review',    // 상품리뷰
    'fashion',            // 패션/뷰티
    'food_recipe',        // 요리/레시피
    'tasty_restaurant',   // 맛집
    'parenting',          // 육아/결혼 (유아용품)
    'interior',           // 인테리어/DIY (가구, 소품)
    'pet',                // 반려동물 (펫용품)
    'car',                // 자동차 (자동차용품)
    'game',               // 게임 (게임기, 주변기기)
    'hobby',              // 취미 (취미용품)
    'travel_domestic',    // 국내여행 (여행용품)
    'travel_world',       // 세계여행 (여행용품)

    // ===== 추가 카테고리 (2026-01-22) =====
    'health',             // 건강/의학 (건강식품, 운동기구)
    'sports',             // 스포츠 (스포츠용품)
    'gardening',          // 원예/재배 (원예용품)
    'photo',              // 사진 (카메라, 촬영장비)
    'business_economy',   // 비즈니스/경제 (사무용품, 책)
    'education_scholarship', // 교육/학문 (교재, 학습기기)
    'language',           // 어학/외국어 (어학교재)
    'realestate',         // 부동산 (인테리어, 가구)
    'self_dev',           // 자기계발 (도서, 강의)
    'general',            // 일상/생각 (일상용품)
    'literature',         // 문학/책 (도서)
    'movie',              // 영화 (영화용품, DVD)
    'art_design',         // 미술/디자인 (미술용품)
    'music',              // 음악 (악기, 음향기기)
    'good_writing',       // 좋은글/이미지 (인테리어소품)
    'cartoon',            // 만화/애니 (피규어, 굿즈)
  ];

  // 카테고리에 따라 쇼핑커넥트 옵션 표시/숨김
  function updateAffiliateOptionVisibility(categoryValue: string, modeSelectId: string) {
    const affiliateOption = document.querySelector(`#${modeSelectId} option[value="affiliate"]`) as HTMLOptionElement;
    if (affiliateOption) {
      const isAffiliateEnabled = AFFILIATE_ENABLED_CATEGORIES.includes(categoryValue);
      affiliateOption.style.display = isAffiliateEnabled ? 'block' : 'none';
      // 쇼핑커넥트가 선택된 상태에서 비활성화되면 SEO로 변경
      const modeSelect = document.getElementById(modeSelectId) as HTMLSelectElement;
      if (modeSelect && modeSelect.value === 'affiliate' && !isAffiliateEnabled) {
        modeSelect.value = 'seo';
      }
    }
  }

  // 전역에 함수 등록
  (window as any).updateAffiliateOptionVisibility = updateAffiliateOptionVisibility;
  (window as any).AFFILIATE_ENABLED_CATEGORIES = AFFILIATE_ENABLED_CATEGORIES;

  // ✅ 연속발행 콘텐츠 모드 변경 시 쇼핑 커넥트 설정 UI 토글
  const continuousContentModeSelect = document.getElementById('continuous-content-mode-select') as HTMLSelectElement;
  if (continuousContentModeSelect) {
    continuousContentModeSelect.addEventListener('change', () => {
      const mode = continuousContentModeSelect.value;
      const isAffiliateMode = mode === 'affiliate';
      const isBusinessMode = mode === 'business';
      const shoppingConnectSettings = document.getElementById('continuous-shopping-connect-settings');
      if (shoppingConnectSettings) {
        shoppingConnectSettings.style.display = isAffiliateMode ? 'block' : 'none';
      }
      // ✅ [v1.4.20] business 모드 선택 시 업체 정보 패널 표시
      const businessInfoPanel = document.getElementById('business-info-panel');
      if (businessInfoPanel) {
        businessInfoPanel.style.display = isBusinessMode ? 'block' : 'none';
      }
    });

    // ✅ [v1.4.22] 서비스 범위 라디오 변경 시 지역 필드 토글
    const updateServiceArea = () => {
      const nationwide = (document.getElementById('business-service-nationwide') as HTMLInputElement)?.checked;
      const regionInput = document.getElementById('business-info-region') as HTMLInputElement;
      if (regionInput) {
        if (nationwide) {
          regionInput.disabled = true;
          regionInput.placeholder = '🌏 전국 서비스 — 지역 입력 불필요';
          regionInput.value = '';
          regionInput.style.opacity = '0.4';
        } else {
          regionInput.disabled = false;
          regionInput.placeholder = '🗺️ 지역 (예: 부산진구, 연제구)';
          regionInput.style.opacity = '1';
        }
      }
    };
    document.getElementById('business-service-nationwide')?.addEventListener('change', updateServiceArea);
    document.getElementById('business-service-regional')?.addEventListener('change', updateServiceArea);

    // ✅ [v1.4.20] 의료 키워드 자동 감지 → 경고 모달 표시
    const checkMedicalKeyword = () => {
      const isBusinessMode = continuousContentModeSelect.value === 'business';
      const warning = document.getElementById('business-medical-warning');
      if (!warning || !isBusinessMode) {
        if (warning) warning.style.display = 'none';
        return;
      }
      const keywordInput = document.getElementById('continuous-keyword-input') as HTMLTextAreaElement
        || document.getElementById('continuous-keywords-input') as HTMLTextAreaElement;
      const businessName = (document.getElementById('business-info-name') as HTMLInputElement)?.value || '';
      const businessExtra = (document.getElementById('business-info-extra') as HTMLTextAreaElement)?.value || '';
      const allText = `${keywordInput?.value || ''} ${businessName} ${businessExtra}`.toLowerCase();
      const medicalKeywords = ['병원', '한의원', '피부과', '치과', '성형외과', '정형외과', '비뇨기과', '이비인후과', '안과', '소아과', '내과', '의원', '클리닉', '한방', '양방', '의료', '진료', '시술', '수술'];
      const hasMedical = medicalKeywords.some(kw => allText.includes(kw));
      warning.style.display = hasMedical ? 'block' : 'none';
    };
    ['continuous-keyword-input', 'continuous-keywords-input', 'business-info-name', 'business-info-extra'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('input', checkMedicalKeyword);
    });
    continuousContentModeSelect.addEventListener('change', checkMedicalKeyword);
  }

  // ✅ [2026-02-19] 상세 설정 모달의 콘텐츠 모드 변경 시 쇼핑커넥트 서브탭 자동 이동
  const continuousModalContentModeSelect = document.getElementById('continuous-modal-content-mode') as HTMLSelectElement;
  if (continuousModalContentModeSelect) {
    continuousModalContentModeSelect.addEventListener('change', () => {
      const mode = continuousModalContentModeSelect.value;
      const isAffiliateMode = mode === 'affiliate';
      const isBusinessMode = mode === 'business';
      // ✅ [2026-02-19] 쇼핑커넥트 모드 선택 시 → 쇼핑커넥트 서브탭으로 자동 이동
      if (isAffiliateMode && !(window as any)._syncingShoppingTab) {
        (window as any)._syncingShoppingTab = true;
        const shoppingTabBtn = document.querySelector('.continuous-modal-subtab-btn[data-subtab="shopping"]') as HTMLElement;
        if (shoppingTabBtn) {
          shoppingTabBtn.click();
          console.log('[연속발행모달] 🛒 콘텐츠 모드 affiliate 선택 → 쇼핑커넥트 서브탭 자동 이동');
        }
        (window as any)._syncingShoppingTab = false;
      }
      // ✅ [v1.4.29] 인라인 패널 항상 숨김 (글로벌 모달로 통일)
      const businessPanel = document.getElementById('continuous-modal-business-info-panel');
      if (businessPanel) businessPanel.style.display = 'none';
      // ✅ [v1.4.28] 글로벌 모달 자동 열기 (이미 정보 있으면 skip)
      if (isBusinessMode && !(window as any)._businessInfo) {
        setTimeout(() => (window as any).openBusinessGlobalModal?.(), 200);
      }
      // ✅ [v1.4.56] custom 모드 선택 시 사용자 정의 프롬프트 panel 표시
      const customPromptPanel = document.getElementById('continuous-modal-custom-prompt-panel');
      if (customPromptPanel) {
        customPromptPanel.style.display = mode === 'custom' ? 'block' : 'none';
      }
    });

    // 서비스 범위 라디오 + 의료 키워드 감지 (연속발행 모달)
    const updateContinuousModalServiceArea = () => {
      const nationwide = (document.getElementById('continuous-modal-business-service-nationwide') as HTMLInputElement)?.checked;
      const regionInput = document.getElementById('continuous-modal-business-info-region') as HTMLInputElement;
      if (regionInput) {
        regionInput.disabled = nationwide;
        regionInput.placeholder = nationwide ? '🌏 전국' : '🗺️ 지역 (예: 부산진구, 연제구)';
        if (nationwide) regionInput.value = '';
        regionInput.style.opacity = nationwide ? '0.4' : '1';
      }
    };
    document.getElementById('continuous-modal-business-service-nationwide')?.addEventListener('change', updateContinuousModalServiceArea);
    document.getElementById('continuous-modal-business-service-regional')?.addEventListener('change', updateContinuousModalServiceArea);

    const checkContinuousModalMedical = () => {
      const warning = document.getElementById('continuous-modal-business-medical-warning');
      if (!warning) return;
      const isBiz = continuousModalContentModeSelect.value === 'business';
      if (!isBiz) { warning.style.display = 'none'; return; }
      const fields = ['continuous-modal-business-info-name', 'continuous-modal-business-info-extra'];
      let allText = '';
      fields.forEach(id => {
        const el = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement;
        if (el) allText += ' ' + (el.value || '');
      });
      const medical = ['병원', '한의원', '피부과', '치과', '성형외과', '정형외과', '비뇨기과', '이비인후과', '안과', '소아과', '내과', '의원', '클리닉', '한방', '양방', '의료', '진료', '시술', '수술'];
      warning.style.display = medical.some(k => allText.includes(k)) ? 'block' : 'none';
    };
    ['continuous-modal-business-info-name', 'continuous-modal-business-info-extra'].forEach(id => {
      document.getElementById(id)?.addEventListener('input', checkContinuousModalMedical);
    });
  }

  // ✅ [v1.4.27] 다중계정 풀오토 모달 - 업체 홍보 패널 라디오/의료 핸들러
  // (모드 select 핸들러는 아래쪽 기존 코드에 통합)
  {
    const updateMaServiceArea = () => {
      const nationwide = (document.getElementById('ma-business-service-nationwide') as HTMLInputElement)?.checked;
      const regionInput = document.getElementById('ma-business-info-region') as HTMLInputElement;
      if (regionInput) {
        regionInput.disabled = nationwide;
        regionInput.placeholder = nationwide ? '🌏 전국' : '🗺️ 지역 (예: 부산진구, 연제구)';
        if (nationwide) regionInput.value = '';
        regionInput.style.opacity = nationwide ? '0.4' : '1';
      }
    };
    document.getElementById('ma-business-service-nationwide')?.addEventListener('change', updateMaServiceArea);
    document.getElementById('ma-business-service-regional')?.addEventListener('change', updateMaServiceArea);

    const checkMaMedical = () => {
      const warning = document.getElementById('ma-business-medical-warning');
      if (!warning) return;
      const maSel = document.getElementById('ma-setting-content-mode') as HTMLSelectElement;
      if (maSel?.value !== 'business') { warning.style.display = 'none'; return; }
      let allText = '';
      ['ma-business-info-name', 'ma-business-info-extra'].forEach(id => {
        const el = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement;
        if (el) allText += ' ' + (el.value || '');
      });
      const medical = ['병원', '한의원', '피부과', '치과', '성형외과', '정형외과', '비뇨기과', '이비인후과', '안과', '소아과', '내과', '의원', '클리닉', '한방', '양방', '의료', '진료', '시술', '수술'];
      warning.style.display = medical.some(k => allText.includes(k)) ? 'block' : 'none';
    };
    ['ma-business-info-name', 'ma-business-info-extra'].forEach(id => {
      document.getElementById(id)?.addEventListener('input', checkMaMedical);
    });
  }

  // ✅ [2026-02-19] 쇼핑커넥트 서브탭 필드 → 메인 UI 필드 동기화
  const modalShoppingAffiliateLink = document.getElementById('continuous-modal-shopping-affiliate-link') as HTMLInputElement;
  if (modalShoppingAffiliateLink) {
    modalShoppingAffiliateLink.addEventListener('input', () => {
      const mainAffiliateLink = document.getElementById('continuous-affiliate-link') as HTMLInputElement;
      if (mainAffiliateLink) {
        mainAffiliateLink.value = modalShoppingAffiliateLink.value;
        console.log('[연속발행모달] 🔗 서브탭 제휴링크 → 메인 필드 동기화:', modalShoppingAffiliateLink.value);
      }
    });
  }

  // ✅ [2026-02-19] 쇼핑커넥트 서브탭 → localStorage/메인UI 동기화 (Bug 1, 3 수정)
  // ✅ [v1.6.3] AI 엔진(nano-banana-pro/openai-image) 선택 시 반자동 드롭다운과 양방향 sync
  // (1) 소제목 이미지 소스 라디오 → localStorage
  document.querySelectorAll('input[name="continuous-modal-shopping-subimage-source"]').forEach(radio => {
    radio.addEventListener('change', (e) => {
      const value = (e.target as HTMLInputElement).value;
      // ✅ [v2.10.335] 나노바나나 3종 분리 — 통합 정규화 제거, 3종 모두 AI 엔진으로 인식
      const normalizedValue = value === 'dall-e-3' ? 'openai-image' : value;
      // ✅ [2026-05-18] mode 분리: 'collected'만 collected, 그 외는 AI 엔진 선택으로 간주
      setSubImageMode(normalizedValue === 'collected' ? 'collected' : 'ai');
      // [2026-11-05] The engine list lives in one place (IMG_SYNC_SHOPPING_ENGINES), so the radios and the image tab agree.
      if (imgSyncShoppingEngineFor(normalizedValue)) {
        // AI 엔진 선택 — 전역 AI 이미지 소스와 sync (반자동 드롭다운도 업데이트)
        localStorage.setItem('scAIImageEngine', normalizedValue);
        localStorage.setItem('fullAutoImageSource', normalizedValue);
        localStorage.setItem('globalImageSource', normalizedValue);
        imgSyncNotify('globalImageSource', normalizedValue, 'shopping-subtab');
        (window as any).globalImageSource = normalizedValue;
        const mainSel = document.getElementById('image-source-select') as HTMLSelectElement | null;
        if (mainSel && mainSel.value !== value) mainSel.value = value;
        console.log(`[쇼핑커넥트 서브탭] 🍌🦆 AI 엔진 선택 → 전역 sync: ${value}`);
      }
      console.log('[쇼핑커넥트 서브탭] 📷 이미지 소스 → localStorage:', value);
    });
  });

  // (2) 자동 썸네일 체크박스 → localStorage
  const modalAutoThumbnail = document.getElementById('continuous-modal-shopping-auto-thumbnail') as HTMLInputElement;
  if (modalAutoThumbnail) {
    modalAutoThumbnail.addEventListener('change', () => {
      localStorage.setItem('scAutoThumbnailSetting', String(modalAutoThumbnail.checked));
      console.log('[쇼핑커넥트 서브탭] 🖼️ 자동 썸네일 → localStorage:', modalAutoThumbnail.checked);
    });
  }

  // (3) 배너 자동 랜덤 체크박스 → 메인 UI 체크박스 양방향 동기화
  const modalAutoBanner = document.getElementById('continuous-modal-shopping-auto-random-banner') as HTMLInputElement;
  if (modalAutoBanner) {
    modalAutoBanner.addEventListener('change', () => {
      const mainBanner = document.getElementById('continuous-auto-banner-generate') as HTMLInputElement;
      if (mainBanner) {
        mainBanner.checked = modalAutoBanner.checked;
        console.log('[쇼핑커넥트 서브탭] 🎲 배너 자동 생성 → 메인 동기화:', modalAutoBanner.checked);
      }
    });
  }

  // ✅ 풀오토 다중계정 세팅 모달의 콘텐츠 모드 변경 시 쇼핑 커넥트 이미지 옵션 토글
  const maContentModeSelect = document.getElementById('ma-setting-content-mode') as HTMLSelectElement;
  if (maContentModeSelect) {
    maContentModeSelect.addEventListener('change', () => {
      const mode = maContentModeSelect.value;
      const isAffiliateMode = mode === 'affiliate';
      const isBusinessMode = mode === 'business';
      // 수집 이미지 기반 AI 생성 옵션 (쇼핑커넥트 전용)
      const maImageOptions = document.getElementById('ma-shopping-connect-image-options');
      if (maImageOptions) {
        maImageOptions.style.display = isAffiliateMode ? 'grid' : 'none';
      }
      // 쇼핑 커넥트 설정 섹션 (제휴 링크 등)
      const maShoppingConnectSettings = document.getElementById('ma-shopping-connect-settings');
      if (maShoppingConnectSettings) {
        maShoppingConnectSettings.style.display = isAffiliateMode ? 'block' : 'none';
      }
      // ✅ [v1.4.29] 인라인 패널 항상 숨김 (글로벌 모달로 통일)
      const maBizPanel = document.getElementById('ma-business-info-panel');
      if (maBizPanel) maBizPanel.style.display = 'none';
      // ✅ [v1.4.28] 글로벌 모달 자동 열기
      if (isBusinessMode && !(window as any)._businessInfo) {
        setTimeout(() => (window as any).openBusinessGlobalModal?.(), 200);
      }
    });
  }

  // ✅ 이전글 선택 모달 표시 함수
  function showContinuousPrevPostModal(): void {
    try {
      // 생성된 포스트 목록 로드
      const posts = loadGeneratedPosts();
      const publishedPosts = posts.filter((p: any) => sanitizeContinuousPostExternalUrl(p.publishedUrl));

      if (publishedPosts.length === 0) {
        toastManager.warning('발행된 이전 글이 없습니다. 먼저 글을 발행한 뒤 다시 시도하세요.');
        return;
      }

      // 포스트 선택 모달 생성
      const modalHtml = `
        <div id="prev-post-selection-modal" class="modal-backdrop" style="display: flex; z-index: 30000; backdrop-filter: blur(8px);">
          <div class="modal-panel" style="max-width: 600px; width: 95%; max-height: 80vh; overflow: hidden; background: var(--bg-primary); border-radius: 16px; border: 2px solid rgba(59, 130, 246, 0.4);">
            <div style="padding: 1.25rem; border-bottom: 1px solid var(--border-light); background: linear-gradient(135deg, rgba(59, 130, 246, 0.15), rgba(0,0,0,0)); display: flex; align-items: center; justify-content: space-between;">
              <h3 style="margin: 0; color: #3b82f6; font-size: 1.1rem; display: flex; align-items: center; gap: 0.5rem;">
                <span style="font-size: 1.3rem;">📋</span> 이전글 선택
              </h3>
              <button type="button" id="prev-post-modal-close" style="font-size: 1.5rem; border: none; background: transparent; color: var(--text-muted); cursor: pointer;">&times;</button>
            </div>
            <div style="padding: 1rem; max-height: 50vh; overflow-y: auto;">
              ${publishedPosts.map((post: any) => {
                const safeUrl = sanitizeContinuousPostExternalUrl(post.publishedUrl);
                const safeTitle = escapeHtml(post.title || '무제');
                const safeCategory = escapeHtml(categoryNames[post.category] || post.category || '일반');
                return `
                <div class="prev-post-item" data-url="${escapeHtml(safeUrl)}" data-title="${safeTitle}"
                  style="padding: 0.75rem; margin-bottom: 0.5rem; background: rgba(255,255,255,0.03); border: 1px solid var(--border-light); border-radius: 8px; cursor: pointer; transition: all 0.2s;"
                  onmouseover="this.style.borderColor='#3b82f6'; this.style.background='rgba(59, 130, 246, 0.1)';"
                  onmouseout="this.style.borderColor='var(--border-light)'; this.style.background='rgba(255,255,255,0.03)';">
                  <div style="font-weight: 600; color: var(--text-strong); font-size: 0.9rem; margin-bottom: 0.25rem;">
                    📄 ${safeTitle}
                  </div>
                  <div style="font-size: 0.75rem; color: var(--text-muted);">
                    ${post.publishedAt ? new Date(post.publishedAt).toLocaleDateString('ko-KR') : '발행일 없음'} | ${safeCategory}
                  </div>
                </div>
              `;
              }).join('')}
            </div>
          </div>
        </div>
      `;

      // 모달 추가
      document.body.insertAdjacentHTML('beforeend', modalHtml);
      const modal = document.getElementById('prev-post-selection-modal');
      if (!modal) return;

      // 닫기 버튼
      document.getElementById('prev-post-modal-close')?.addEventListener('click', () => {
        modal.remove();
      });

      // 배경 클릭으로 닫기
      modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.remove();
      });

      // 포스트 선택
      modal.querySelectorAll('.prev-post-item').forEach(item => {
        item.addEventListener('click', () => {
          const url = (item as HTMLElement).dataset.url || '';
          const title = (item as HTMLElement).dataset.title || '';

          // 모달 상태에 따라 다른 입력 필드에 값 설정
          const modalCtaUrl = document.getElementById('continuous-modal-cta-url') as HTMLInputElement;
          const modalCtaText = document.getElementById('continuous-modal-cta-text') as HTMLInputElement;
          const mainCtaUrl = document.getElementById('continuous-cta-url') as HTMLInputElement;
          const mainCtaText = document.getElementById('continuous-cta-text') as HTMLInputElement;

          if (modalCtaUrl) modalCtaUrl.value = url;
          if (modalCtaText) modalCtaText.value = `📖 ${title}`;
          if (mainCtaUrl) mainCtaUrl.value = url;
          if (mainCtaText) mainCtaText.value = `📖 ${title}`;

          toastManager.success(`✅ "${title}" 이전글이 선택되었습니다.`);
          modal.remove();
        });
      });

    } catch (error) {
      console.error('[showContinuousPrevPostModal] 오류:', error);
      toastManager.error('포스팅 목록을 불러오지 못했습니다.');
    }
  }

  // 이전 글 선택 버튼 (메인 설정)
  const prevPostBtn = document.getElementById('continuous-select-prevpost-btn');
  if (prevPostBtn) {
    prevPostBtn.addEventListener('click', showContinuousPrevPostModal);
  }

  // 이전 글 선택 버튼 (모달 상세 설정)
  const modalPrevPostBtn = document.getElementById('continuous-modal-select-prevpost-btn');
  if (modalPrevPostBtn) {
    modalPrevPostBtn.addEventListener('click', showContinuousPrevPostModal);
  }

  // 큐에 추가 버튼 — v2.6.9: clone-replace로 중복 리스너 누적 차단
  // initContinuousPublishingV2 가드를 우회한 재진입에서도 N배 큐잉이 일어나지 않게
  // 기존 노드를 복제 교체해 모든 prior listener를 제거한 뒤 새로 1회만 부착한다.
  const oldAddBtn = document.getElementById('continuous-add-to-queue-btn');
  if (oldAddBtn) {
    const fresh = oldAddBtn.cloneNode(true) as HTMLElement;
    oldAddBtn.parentNode?.replaceChild(fresh, oldAddBtn);
    fresh.addEventListener('click', addItemToQueueV2);
  }

  // 전체 삭제 버튼
  const clearBtn = document.getElementById('continuous-clear-queue-btn');
  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      if (confirm('대기열의 모든 항목을 삭제하시겠습니까?')) {
        continuousQueueV2.splice(0, continuousQueueV2.length);
        currentQueuePageV2 = 0;
        renderQueueListV2();
      }
    });
  }

  // ✅ [NEW] 페이지네이션 이벤트
  document.getElementById('queue-page-prev')?.addEventListener('click', () => {
    if (currentQueuePageV2 > 0) {
      currentQueuePageV2--;
      renderQueueListV2();
    }
  });

  document.getElementById('queue-page-next')?.addEventListener('click', () => {
    const totalPages = Math.ceil(continuousQueueV2.length / QUEUE_PAGE_SIZE);
    if (currentQueuePageV2 < totalPages - 1) {
      currentQueuePageV2++;
      renderQueueListV2();
    }
  });

  // ✅ [NEW] 전체 보기 모달
  document.getElementById('continuous-queue-fullview-btn')?.addEventListener('click', showQueueFullViewModal);

  // 전체 보기 모달 내 전체 삭제 버튼
  document.getElementById('continuous-clear-queue-fullview-btn')?.addEventListener('click', () => {
    if (confirm('대기열의 모든 항목을 삭제하시겠습니까?')) {
      continuousQueueV2 = [];
      showQueueFullViewModal();
      renderQueueListV2();
    }
  });

  // ✅ [v2.11.49] 앱 사용법 영상(close-browser-session-btn) 핸들러는 renderer.ts
  //   initPurchaseInquiryButton(앱 init에서 항상 실행)으로 이관 — 연속발행 열기 전에도 동작하도록.

  // ✅ LEWORD 황금키워드 실행 버튼 이벤트 리스너는 DOMContentLoaded에서 전역 등록 (아래 참조)

  // 모달 닫기 버튼들 (data-close-fullview 속성)
  document.querySelectorAll('[data-close-fullview]').forEach(btn => {
    btn.addEventListener('click', () => {
      const modal = document.getElementById('continuous-queue-fullview-modal');
      if (modal) modal.style.display = 'none';
    });
  });
}


// ✅ 이전 글 선택 모달
async function showContinuousPrevPostModal(): Promise<void> {
  try {
    const modal = document.createElement('div');
    modal.className = 'unified-modal-overlay';
    modal.style.cssText = `position: fixed; top: 0; left: 0; width: 100 %; height: 100 %; background: var(--nv-scrim); z - index: 20000; display: flex; align - items: center; justify - content: center; `;

    modal.innerHTML = `
                < div style = "background: var(--bg-primary); border-radius: 12px; padding: 1.5rem; max-width: 600px; width: 95%; max-height: 80vh; overflow-y: auto;" >
                  <h3 style="margin: 0 0 1rem 0; color: var(--text-strong);" >🔗 이전 글에서 CTA 데이터 가져오기 </h3>
                    < p style = "font-size: 0.85rem; color: var(--text-muted); margin-bottom: 1rem;" > 현재 선택된 계정의 최근 글 목록입니다.링크를 가져올 글을 선택하세요.</p>
                      < div id = "prev-post-list-container" style = "min-height: 200px; display: flex; align-items: center; justify-content: center;" >
                        <div class="loader-small" > </div>
                          </div>
                          < div style = "margin-top: 1.5rem; display: flex; justify-content: flex-end;" >
                            <button type="button" id = "prev-post-modal-cancel" style = "padding: 0.6rem 1.2rem; background: var(--bg-tertiary); color: var(--text-muted); border: 1px solid var(--border-light); border-radius: 6px; cursor: pointer;" > 취소 </button>
                              </div>
                              </div>
                                `;

    document.body.appendChild(modal);

    const closeModal = () => {
      document.body.removeChild(modal);
    };

    modal.querySelector('#prev-post-modal-cancel')?.addEventListener('click', closeModal);

    // ✅ 로컬에 저장된 생성된 글 목록에서 이전글 가져오기 (계정 무관)
    const listContainer = modal.querySelector('#prev-post-list-container')!;
    listContainer.innerHTML = '<div style="color: var(--text-muted);">저장된 글 목록을 불러오는 중...</div>';

    // loadGeneratedPosts()로 로컬 저장된 글 가져오기
    const allPosts = loadGeneratedPosts();
    // 발행된 글만 필터링 (publishedUrl이 있는 글)
    const publishedPosts = allPosts.filter((p: any) => sanitizeContinuousPostExternalUrl(p.publishedUrl));

    if (publishedPosts.length === 0) {
      // 발행된 글이 없으면 모든 글 표시
      if (allPosts.length === 0) {
        listContainer.innerHTML = '<div style="color: var(--text-muted);">저장된 글이 없습니다. 먼저 글을 생성해주세요.</div>';
        return;
      }
      listContainer.innerHTML = '<div style="color: var(--nv-amber);">⚠️ 발행된 글이 없습니다. 아래에서 생성된 글을 선택하세요.</div>';
    }

    // 발행된 글 우선, 없으면 전체 글 표시
    const postsToShow = publishedPosts.length > 0 ? publishedPosts : allPosts;

    listContainer.innerHTML = `
                              < div style = "width: 100%;" >
                                <div style="padding: 0.5rem; background: var(--bg-tertiary); border-radius: 6px; margin-bottom: 0.75rem; font-size: 0.85rem; color: var(--text-muted);" >
              📝 총 ${allPosts.length}개 글(발행됨: ${publishedPosts.length}개)
                </div>
            ${postsToShow.slice(0, 20).map((p: any) => {
              const safeUrl = sanitizeContinuousPostExternalUrl(p.publishedUrl);
              const safeTitle = escapeHtml(p.title || '(제목 없음)');
              return `
                <div style="padding: 0.75rem; border-bottom: 1px solid var(--border-light); cursor: pointer; transition: background 0.2s;" class="prev-post-row" data-url="${escapeHtml(safeUrl)}" data-title="${safeTitle}">
                    <div style="font-weight: 600; font-size: 0.9rem; color: var(--text-strong);">${safeTitle}</div>
                    <div style="font-size: 0.75rem; color: var(--text-muted);">
                      ${safeUrl ? '✅ 발행됨' : '⏳ 미발행'} | ${new Date(p.createdAt || Date.now()).toLocaleDateString('ko-KR')}
                    </div>
                    ${safeUrl ? `<div style="font-size: 0.7rem; color: var(--primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(safeUrl)}</div>` : ''}
                </div>
            `;
            }).join('')
      }
              </div>
                `;

    modal.querySelectorAll('.prev-post-row').forEach(row => {
      row.addEventListener('click', () => {
        const url = (row as HTMLElement).dataset.url || '';
        const title = (row as HTMLElement).dataset.title || '';

        const ctaUrlInput = document.getElementById('continuous-cta-url') as HTMLInputElement;
        const ctaTextInput = document.getElementById('continuous-cta-text') as HTMLInputElement;
        const ctaTypeSelect = document.getElementById('continuous-cta-type') as HTMLSelectElement;

        if (ctaUrlInput) ctaUrlInput.value = url;
        if (ctaTextInput) ctaTextInput.value = `이전 글: ${title} `;
        if (ctaTypeSelect) ctaTypeSelect.value = 'previous-post';

        toastManager.success('이전 글 링크가 CTA 설정에 반영되었습니다.');
        closeModal();
      });
    });

  } catch (error) {
    console.error('showContinuousPrevPostModal Error:', error);
    toastManager.error('포스팅 목록을 불러오는데 실패했습니다.');
  }
}

// v2.6.9: 큐 추가 단일 실행 락 — 더블 클릭/이벤트 리스너 중복 등록으로 인한
// 큐 항목 N배 폭증을 차단한다. 사용자 제보 "20개 입력 → 40개 이상 배치"는
// addItemToQueueV2가 한 클릭에 두 번 이상 실행됐을 때만 가능한 패턴.
let __addToQueueInFlight = false;

// ✅ 큐에 항목 추가
function addItemToQueueV2(): void {
  if (__addToQueueInFlight) {
    console.warn('[연속발행][큐가드] ⚠️ addItemToQueueV2 동시 호출 차단 — 더블 클릭/리스너 중복 의심');
    return;
  }
  __addToQueueInFlight = true;
  try {
    addItemToQueueV2Impl();
  } finally {
    // 다음 사용자 클릭이 즉시 받아지도록 microtask로 해제
    queueMicrotask(() => { __addToQueueInFlight = false; });
  }
}

function addItemToQueueV2Impl(): void {
  const activeTab = document.querySelector('.continuous-input-tab.active') as HTMLElement;
  const tabType = activeTab?.dataset.tab || 'url';

  let rawInputValue = '';

  if (tabType === 'url') {
    rawInputValue = (document.getElementById('continuous-url-input') as HTMLInputElement)?.value?.trim() || '';
  } else if (tabType === 'keyword') {
    rawInputValue = (document.getElementById('continuous-keyword-input') as HTMLInputElement)?.value?.trim() || '';
  }

  if (!rawInputValue) {
    toastManager.warning('입력값을 입력해주세요.');
    return;
  }

  // ✅ 줄바꿈(\n)으로만 입력값 분리 (벌크 추가 지원) - 콤마는 키워드에 포함될 수 있으므로 제외
  const rawCandidates = rawInputValue.split(/\n+/).map((v: string) => v.trim()).filter((v: string) => v.length > 0);

  // v2.7.0: textarea의 진짜 내용을 push 직전에 통째로 덤프.
  // 사용자가 "키워드를 넣었는데 비평 문구가 들어간다"라고 보고하는 경우,
  // 실제 textarea 내용이 critique 텍스트였는지 사용자 본인이 확인할 수 있게 한다.
  console.group('[연속발행][큐가드] 📋 입력 텍스트 진단');
  console.log('탭 타입:', tabType);
  console.log('rawInputValue 길이:', rawInputValue.length);
  console.log('rawInputValue 전문:', JSON.stringify(rawInputValue));
  console.table(
    rawCandidates.map((v, i) => ({
      idx: i + 1,
      preview: v.length > 60 ? v.substring(0, 60) + '…' : v,
      length: v.length,
      suspicious_long: v.length > 80 ? '⚠️ 키워드치고 길다' : '',
    })),
  );
  console.groupEnd();

  if (rawCandidates.length === 0) {
    toastManager.warning('유효한 입력값이 없습니다.');
    return;
  }

  // v2.6.8: 큐 추가 시점 메타-비평 방어 가드
  // 사용자 제보: 큐 카드 키워드 자리에 "비평하겠습니다" 등 메타 문구가 박힘.
  // addItemToQueueV2 본체엔 LLM 호출이 없는데 그런 텍스트가 들어가는 건 외부 경로
  // (클립보드 자동 붙여넣기, AI 어시스턴트 자동 입력, 음성 인식 등)에서 유입됐을
  // 가능성이 높음. 코드 추적만으론 출처 식별이 불가하므로 수신단에서 거부 + 콘솔
  // 진단 덤프 + 토스트 경고로 사용자에게 가시화한다.
  const inputValues: string[] = [];
  const rejected: { value: string; matched: string[] }[] = [];
  for (const candidate of rawCandidates) {
    const matches = META_CRITIQUE_PHRASES.filter((p) => candidate.includes(p));
    if (matches.length > 0) {
      rejected.push({ value: candidate, matched: matches });
      console.warn('[연속발행][큐가드] 🚫 메타-비평 입력 거부:', {
        value: candidate,
        length: candidate.length,
        matched: matches,
        firstCharCodes: Array.from(candidate.slice(0, 20)).map((c) => c.charCodeAt(0)),
      });
    } else {
      inputValues.push(candidate);
    }
  }

  if (rejected.length > 0) {
    const sampleMatch = rejected[0].matched[0];
    toastManager.warning(
      `🚫 ${rejected.length}개 입력이 거부됨 — 자가검수/자체비평 같은 메타 문구가 포함됨 (예: "${sampleMatch}"). 클립보드/AI 어시스턴트 자동입력 의심. 콘솔 로그 확인 요망.`,
    );
  }

  if (inputValues.length === 0) {
    toastManager.warning('유효한 입력값이 없습니다. (모두 메타-비평 가드에 의해 거부됨)');
    return;
  }

  // ✅ [2026-03-07 FIX] 텍스트만 발행 설정 시 이미지 소스를 'skip'으로 설정
  // [Phase 7.1-e] 단일 해석처 경유 (아이템 생성 시점 스냅샷)
  const textOnlyPublish = resolvePipelineConfig('continuous').image.textOnlyPublish;
  // [v2.11.133] Snapshot the visible engine select first. Reading only
  // localStorage here let a stale globalImageSource (e.g. 'dropshot') silently
  // override the engine the user just picked in the continuous UI.
  const imageSourceSelectEl = document.getElementById('continuous-image-source-select') as HTMLSelectElement | null;
  const imageSourceRadioEl = document.querySelector('input[name="continuous-image-source"]:checked') as HTMLInputElement | null;
  const imageSource = textOnlyPublish
    ? 'skip'
    : (imageSourceSelectEl?.value || imageSourceRadioEl?.value || getFullAutoImageSource());
  // 🛡️ [2026-03-23] 끝판왕: 기본값 7(분 단위)로 변경
  const intervalValue = parseInt((document.getElementById('continuous-interval-value') as HTMLInputElement)?.value || '7');
  const intervalUnit = parseInt((document.getElementById('continuous-interval-unit') as HTMLSelectElement)?.value || '60');
  const interval = intervalValue * intervalUnit;
  const publishModeRadio = document.querySelector('input[name="continuous-publish-mode"]:checked') as HTMLInputElement;
  const publishMode = (publishModeRadio?.value || 'publish') as 'publish' | 'draft' | 'schedule';

  // CTA 정보 수집
  const ctaUrl = (document.getElementById('continuous-cta-url') as HTMLInputElement)?.value?.trim() || '';
  const ctaText = (document.getElementById('continuous-cta-text') as HTMLInputElement)?.value?.trim() || '';
  // [2026-10-13] CTA rows typed into the detail modal used to be discarded whenever the type select stayed 'none'.
  const modalCtaCountForType = (((window as any)._getModalCtaItems?.() || []) as unknown[]).length;
  const ctaType = resolveQueueCtaType(
    (document.getElementById('continuous-cta-type') as HTMLSelectElement)?.value,
    modalCtaCountForType,
    ctaUrl,
    ctaText,
  );

  // ✅ 카테고리 및 콘텐츠 모드 수집
  // [FIX] 카테고리는 상세설정 모달의 hidden input에서 가져오기 (continuous-category-select는 존재하지 않음)
  const category = (document.getElementById('continuous-modal-category-select') as HTMLInputElement)?.value ||
    (document.getElementById('continuous-category-select') as HTMLInputElement)?.value ||
    '';
  // ✅ [FIX] select 요소에서 콘텐츠 모드 가져오기 (라디오 버튼이 아닌 select 사용)
  const contentModeSelect = document.getElementById('continuous-content-mode-select') as HTMLSelectElement;
  const contentMode = (contentModeSelect?.value || 'seo') as 'seo' | 'homefeed' | 'affiliate' | 'custom' | 'business' | 'mate';

  // [FIX] 실제 블로그 카테고리는 메인 폼 또는 모달에서 가져오기
  const realCatSelect = document.getElementById('continuous-real-category-select') as HTMLSelectElement ||
    document.getElementById('continuous-modal-real-category') as HTMLSelectElement;
  const realCategory = realCatSelect?.value || '';
  const realCategoryName = (realCatSelect?.options && realCatSelect.selectedIndex >= 0)
    ? realCatSelect.options[realCatSelect.selectedIndex]?.text || ''
    : '';

  let addedCount = 0;

  // ✅ 예약 발행 모드인 경우 시작 시간 가져오기
  let nextScheduleDate: Date | null = null;
  if (publishMode === 'schedule') {
    const modalDateInput = document.getElementById('continuous-modal-schedule-date') as HTMLInputElement;
    const modalTimeInput = document.getElementById('continuous-modal-schedule-time') as HTMLInputElement;

    if (modalDateInput?.value && modalTimeInput?.value) {
      nextScheduleDate = new Date(`${modalDateInput.value}T${modalTimeInput.value}`);
    } else if (modalDateInput?.value) {
      nextScheduleDate = new Date(`${modalDateInput.value}T09:00`);
    } else {
      nextScheduleDate = new Date(Date.now() + 10 * 60000); // 기본 10분 후
    }

    // 이미 큐에 예약된 항목이 있다면 그 이후부터 예약
    const lastScheduledItem = [...continuousQueueV2].reverse().find(i => i.publishMode === 'schedule' && i.scheduleDate);
    if (lastScheduledItem && lastScheduledItem.scheduleDate) {
      // ✅ [2026-03-11 FIX] scheduleTime도 합쳐서 파싱 — 날짜만 파싱하면 midnight UTC로 시간 누락
      const lastDateStr = lastScheduledItem.scheduleTime
        ? `${lastScheduledItem.scheduleDate!.split(/[T ]/)[0]}T${lastScheduledItem.scheduleTime}`
        : lastScheduledItem.scheduleDate!;
      const lastDate = new Date(lastDateStr);
      if (!isNaN(lastDate.getTime())) {
        nextScheduleDate = new Date(lastDate.getTime() + 30 * 60000); // 30분 간격
      }
    }
  }

  for (const val of inputValues) {
    let itemScheduleDate: string | undefined = undefined;
    let itemScheduleTime: string | undefined = undefined;
    if (publishMode === 'schedule' && nextScheduleDate) {
      // YYYY-MM-DD 형식으로 날짜 저장
      const yyyy = nextScheduleDate.getFullYear();
      const mm = String(nextScheduleDate.getMonth() + 1).padStart(2, '0');
      const dd = String(nextScheduleDate.getDate()).padStart(2, '0');
      const hh = String(nextScheduleDate.getHours()).padStart(2, '0');
      const mi = String(nextScheduleDate.getMinutes()).padStart(2, '0');
      itemScheduleDate = `${yyyy}-${mm}-${dd}`;
      itemScheduleTime = `${hh}:${mi}`;
      // 다음 항목을 위해 30분 추가
      nextScheduleDate = new Date(nextScheduleDate.getTime() + 30 * 60000);
    }

    const newItem: ContinuousQueueItem = {
      id: `item - ${Date.now()} -${Math.random().toString(36).substr(2, 9)} `,
      type: tabType as 'url' | 'keyword',
      value: val,
      customTitle: undefined,
      customKeyword: (tabType === 'keyword') ? val : undefined,
      imageSource,
      interval: normalizeSafePublishInterval(interval), // 장기 발행 안전 간격 적용, 최대 24시간
      publishMode,
      scheduleDate: itemScheduleDate,
      scheduleTime: itemScheduleTime,  // ✅ 예약 시간 별도 저장
      scheduleType: 'naver-server', // 연속 발행 예약은 네이버 서버 예약이 기본
      status: 'pending',
      ctaType,
      ctaUrl,
      ctaText,
      // ✅ [2026-04-02] 다중 CTA + 위치 (모달에서 수집)
      ctas: (() => {
        const modalCtas = (window as any)._getModalCtaItems?.() || [];
        if (modalCtas.length > 0) return modalCtas;
        if (ctaType !== 'none' && (ctaUrl || ctaText)) return [{ text: ctaText || '자세히 보러가기', link: ctaUrl || undefined }];
        return undefined;
      })(),
      ctaPosition: (document.getElementById('continuous-modal-cta-position') as HTMLSelectElement | null)?.value || 'bottom',
      category,       // ✅ 카테고리 추가
      contentMode,    // ✅ 콘텐츠 모드 추가
      toneStyle: (document.getElementById('continuous-tone-style-select') as HTMLSelectElement)?.value || 'professional', // ✅ 글톤 추가
      realCategory,   // ✅ 실제 블로그 카테고리 추가
      realCategoryName, // ✅ 실제 블로그 카테고리 이름 추가
      includeThumbnailText: resolvePipelineConfig('continuous').image.thumbnailTextInclude,
      // [v2.11.x] URL 이미지 자동 수집 기능 제거 — 항상 비활성 (UI 삭제, stale localStorage 무시)
      urlAutoCollect: false,
      fillGapWithAI: false,
      // ✅ [2026-02-19] 제휴링크 자동 감지: URL 입력이 제휴 URL이면 별도 필드 없이도 자동 적용
      affiliateLink: resolveAffiliateLink(
        contentMode === 'affiliate' ? ((document.getElementById('continuous-affiliate-link') as HTMLInputElement)?.value?.trim() || '') : undefined,
        tabType === 'url' ? val : undefined
      ),
      videoOption: contentMode === 'affiliate' ? ((document.getElementById('continuous-video-option') as HTMLInputElement)?.checked || false) : undefined,
      // ✅ [2026-02-13] 키워드 제목 옵션
      keywordAsTitle: (tabType === 'keyword') ? ((document.getElementById('continuous-keyword-as-title') as HTMLInputElement)?.checked || false) : undefined,
      keywordTitlePrefix: (tabType === 'keyword') ? ((document.getElementById('continuous-keyword-title-prefix') as HTMLInputElement)?.checked || false) : undefined,
      // [v1.4.56 / 2026-05-27 작업 13-A] 모든 모드에서 개인 프롬프트 수집 — custom 모드 조건 제거.
      //   우선순위: 1) 연속발행 모달 전용, 2) 통합 #custom-prompt-input (작업 12), 3) 메인 #unified-custom-prompt
      //   custom 모드일 때만 비어있으면 alert (필수 검증)
      customPrompt: (() => {
        // [2026-10-22] 화면의 "추가 요청사항"을 큐 저장 때 항목에 합쳐 둔다 — 예전엔 첫 글에만 실리고
        //   첫 생성 뒤 입력칸이 비워져 나머지 항목엔 빠졌다.
        const extraRequest = (document.getElementById('unified-extra-request') as HTMLTextAreaElement | null)?.value?.trim();
        const modalPrompt = (document.getElementById('continuous-modal-custom-prompt') as HTMLTextAreaElement | null)?.value?.trim();
        if (modalPrompt) return mergeCustomPrompt(modalPrompt, extraRequest);
        const unifiedPrompt = (document.getElementById('custom-prompt-input') as HTMLTextAreaElement | null)?.value?.trim();
        if (unifiedPrompt) return mergeCustomPrompt(unifiedPrompt, extraRequest);
        const mainPrompt = (document.getElementById('unified-custom-prompt') as HTMLTextAreaElement | null)?.value?.trim();
        if (mainPrompt) return mergeCustomPrompt(mainPrompt, extraRequest);
        if (extraRequest && contentMode !== 'custom') return extraRequest;
        if (contentMode === 'custom') {
          alert('✏️ 사용자 정의 모드 필수:\n\n개인 프롬프트를 입력해주세요.');
          throw new Error('customPrompt 누락 — custom 모드 선택 시 필수');
        }
        return undefined;
      })(),
      // ✅ [v1.4.28] window._businessInfo 우선
      businessInfo: contentMode === 'business' ? (() => {
        const globalInfo = (window as any)._businessInfo;
        if (globalInfo && globalInfo.name) {
          return globalInfo;
        }
        const get = (id: string) => (document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement)?.value?.trim() || undefined;
        const tryGet = (suffix: string) =>
          get('continuous-modal-business-info-' + suffix) ||
          get('unified-business-info-' + suffix) ||
          get('ma-business-info-' + suffix) ||
          get('business-info-' + suffix);
        const nationwide =
          (document.getElementById('continuous-modal-business-service-nationwide') as HTMLInputElement)?.checked ||
          (document.getElementById('unified-business-service-nationwide') as HTMLInputElement)?.checked ||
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
        // 사전 검증
        const missing: string[] = [];
        if (!info.name) missing.push('업체명');
        if (!info.phone && !info.kakao) missing.push('전화번호 또는 카카오톡');
        if (info.serviceArea === 'regional' && !info.region) missing.push('서비스 지역');
        if (missing.length > 0) {
          alert(`🏢 업체 홍보 모드 필수 정보 누락:\n\n• ${missing.join('\n• ')}\n\n발행 전 입력해주세요.`);
          throw new Error(`업체 정보 누락: ${missing.join(', ')}`);
        }
        return info;
      })() : undefined,
    };
    // ✅ [2026-02-19] 제휴 URL 자동 감지 시 contentMode 자동 전환
    if (newItem.affiliateLink && newItem.contentMode !== 'affiliate') {
      newItem.contentMode = 'affiliate';
      console.log(`[연속발행] 🔗 제휴 URL 감지 → contentMode 자동 전환: affiliate`);
    }
    continuousQueueV2.push(newItem);
    addedCount++;
  }

  renderQueueListV2();

  // [NAVER FULL AUTO] Never let an old "이미지 없음" silently strip the images of posts queued now (spec §14).
  try {
    const queueGlobalImage = resolvePipelineConfig('continuous').image;
    if (addedCount > 0 && (queueGlobalImage.textOnlyPublish || queueGlobalImage.headingImageMode === 'none')) {
      toastManager.warning('현재 "이미지 없음/글만 발행" 설정이 켜져 있어 방금 넣은 글은 이미지 없이 발행됩니다. 이미지 설정에서 바꿀 수 있습니다.');
    }
  } catch { /* the warning is best-effort */ }

  // 입력 필드 초기화 (제목/키워드는 유지할지 말지 고민되나, 일단 값만 초기화)
  if (tabType === 'url') {
    (document.getElementById('continuous-url-input') as HTMLInputElement).value = '';
    // 키워드/제목은 대량 등록 시 공유할 수 있으므로 명시적으로 초기화하지 않음 (사용자 편의)
  } else if (tabType === 'keyword') {
    (document.getElementById('continuous-keyword-input') as HTMLInputElement).value = '';
  }

  // v2.6.9: 입력 vs 적재 비율 진단 — N배 폭증 감지 시 콘솔에 경고
  console.log('[연속발행][큐가드] 적재 비율:', {
    rawInputLines: rawCandidates.length,
    rejectedByGuard: rejected.length,
    actuallyAdded: addedCount,
    queueTotal: continuousQueueV2.length,
  });
  if (addedCount > rawCandidates.length) {
    console.error('[연속발행][큐가드] 🚨 비정상 폭증 감지!', {
      expected: rawCandidates.length,
      actual: addedCount,
      ratio: (addedCount / Math.max(1, rawCandidates.length)).toFixed(2),
      hint: '리스너 중복 또는 N배 확장 경로 의심 — addItemToQueueV2가 한 클릭에 여러 번 실행됨',
    });
  }

  // v2.7.0: 적재 후 큐의 실제 내용 덤프 — UI 표시와 데이터가 일치하는지 사용자가 확인 가능
  console.group('[연속발행][큐가드] ✅ 큐 적재 결과 (마지막 ' + addedCount + '건)');
  console.table(
    continuousQueueV2.slice(-addedCount).map((it, i) => ({
      idx: continuousQueueV2.length - addedCount + i + 1,
      type: it.type,
      value: it.value.length > 60 ? it.value.substring(0, 60) + '…' : it.value,
      value_length: it.value.length,
      keywordAsTitle: !!(it as any).keywordAsTitle,
    })),
  );
  console.groupEnd();

  // 입력한 키워드/URL은 비평/검수 없이 입력 순서 그대로 큐에 적재한다.
  toastManager.success(`${addedCount}개 항목이 큐에 추가되었습니다. (총 ${continuousQueueV2.length}개)`);
}

let currentQueuePageV2 = 0;
const QUEUE_PAGE_SIZE = 5;

// ✅ [v2.7.37] 연속발행 진행 모달이 닫혀도 다시 띄울 수 있는 floating 버튼
//   사용자 보고: "프로세스 창을 닫기하면 발행은 계속되는데 다시 띄울 수가 없음"
//   해결: 발행 시작 시 메인 우상단에 항상 보이는 버튼 추가. 클릭 시 모달 재표시.
const PROGRESS_FLOATING_BTN_ID = 'continuous-progress-reopen-btn';

function showProgressFloatingButton(): void {
  if (document.getElementById(PROGRESS_FLOATING_BTN_ID)) return;
  const btn = document.createElement('button');
  btn.id = PROGRESS_FLOATING_BTN_ID;
  btn.type = 'button';
  btn.title = '연속 발행 진행 모달 다시 열기';
  btn.innerHTML = '🪟 발행 진행 보기';
  btn.style.cssText = [
    'position: fixed',
    'top: 16px',
    'right: 16px',
    'z-index: 29999',
    'padding: 10px 16px',
    'background: linear-gradient(135deg, #3b82f6, #2563eb)',
    'color: white',
    'border: none',
    'border-radius: 999px',
    'font-size: 13px',
    'font-weight: 700',
    'cursor: pointer',
    'box-shadow: 0 8px 24px rgba(59, 130, 246, 0.4)',
    'animation: pulse 2s infinite',
  ].join(';');
  btn.addEventListener('click', () => {
    const modal = document.getElementById('continuous-progress-modal');
    if (modal) modal.style.display = 'flex';
  });
  document.body.appendChild(btn);
}

function hideProgressFloatingButton(): void {
  const btn = document.getElementById(PROGRESS_FLOATING_BTN_ID);
  if (btn) btn.remove();
}

const imageSourceNames: Record<string, string> = {
  'nano-banana-2': '🍌 나노바나나3 (Nano Banana 3, 1K 출력 약 ₩46/장) ★',
  // [2026-10-10] 옛 큐에 남은 프로 값은 나노바나나2로 이관되어 실행된다
  'nano-banana-pro': '🍌 나노바나나3 (Nano Banana 3, 1K 출력 약 ₩46/장) ★',
  'naver': '🔍 네이버 검색',
  'pollinations': '🌸 Pollinations (무료)',
  'openai-image': '🦆 덕트테이프 (gpt-image-2.6)',
  'dall-e-3': '🦆 GPT 이미지 시리즈 (레거시 설정)',
  'imagefx': '✨ ImageFX (Google Labs, 제한 가능)',
  'flow': '🍌 Flow (Nano Banana 2)', // ✅ [v1.4.80]
  'local-folder': '📂 내 폴더',
  'collect-photos': '📷 관련 사진 찾기 (뉴스·웹 사진 · 무료)',
  'codex-image': '🐙 Codex 구독 이미지 (GPT 이미지 · 별도 비용 없음)',
  'muse-web-image': '🎨 Muse 이미지',
  'gemini-cli-image': '✨ Gemini 구독 이미지 (Gemini CLI · 별도 비용 없음)',
  'skip': '🚫 없음'
};

/**
 * ✅ [2026-02-02] 생성된 이미지를 그리드 형식으로 표시하는 모달
 */
function showImageGridModal(images: any[], sourceLabel: string): void {
  // 기존 모달 제거
  const existingModal = document.getElementById('image-grid-result-modal');
  if (existingModal) existingModal.remove();

  const modal = document.createElement('div');
  modal.id = 'image-grid-result-modal';
  modal.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background: var(--nv-scrim);
    z-index: 10000;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    box-sizing: border-box;
    animation: fadeIn 0.3s ease;
  `;

  const validImages = images.filter((img: any) => img && (img.previewDataUrl || img.filePath || img.url));

  modal.innerHTML = `
    <div style="background: var(--nv-card); border-radius: 16px; max-width: 900px; width: 100%; max-height: 90vh; overflow-y: auto; padding: 24px; box-shadow: var(--shadow-md);">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; padding-bottom: 16px; border-bottom: 1px solid var(--nv-line);">
        <div>
          <h2 style="margin: 0; font-size: 1.5rem; color: var(--nv-ink);">🎨 이미지 생성 완료</h2>
          <p style="margin: 8px 0 0 0; font-size: 0.9rem; color: var(--nv-ink-2);">
            ${sourceLabel}으로 ${validImages.length}개 이미지 생성됨
          </p>
        </div>
        <button id="close-image-grid-modal" style="background: var(--nv-sunken); border: none; width: 40px; height: 40px; border-radius: 10px; cursor: pointer; font-size: 1.5rem; color: var(--nv-ink); transition: all 0.2s;">×</button>
      </div>
      
      <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 16px;">
        ${validImages.map((img: any, idx: number) => {
    const imgUrl = img.previewDataUrl || img.filePath || img.url || '';
    const heading = img.heading || `이미지 ${idx + 1}`;
    return `
            <div style="background: var(--nv-sunken); border-radius: 12px; overflow: hidden; border: 1px solid var(--nv-line); transition: all 0.2s;">
              <div style="position: relative; padding-top: 100%; background: var(--nv-card);">
                <img src="${imgUrl}" alt="${heading}" 
                     style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; object-fit: cover;"
                     onerror="this.src='data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><rect fill=%22%23333%22 width=%22100%22 height=%22100%22/><text x=%2250%22 y=%2255%22 text-anchor=%22middle%22 fill=%22%23666%22 font-size=%2212%22>로드 실패</text></svg>'">
                <div style="position: absolute; top: 8px; left: 8px; background: var(--nv-card); color: var(--nv-ink); padding: 4px 10px; border-radius: 20px; font-size: 0.75rem; font-weight: 600;">
                  #${idx + 1}
                </div>
              </div>
              <div style="padding: 12px;">
                <p style="margin: 0; font-size: 0.85rem; color: var(--nv-ink); line-height: 1.4; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${heading}">
                  ${heading.length > 25 ? heading.substring(0, 25) + '...' : heading}
                </p>
              </div>
            </div>
          `;
  }).join('')}
      </div>
      
      <div style="margin-top: 20px; text-align: center;">
        <button id="confirm-image-grid-modal" style="background: var(--nv-fill); border: none; padding: 12px 32px; border-radius: 10px; color: var(--text-white); font-weight: 600; cursor: pointer; font-size: 1rem; transition: all 0.2s;">
          ✅ 확인
        </button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  // 닫기 이벤트
  const closeBtn = document.getElementById('close-image-grid-modal');
  const confirmBtn = document.getElementById('confirm-image-grid-modal');

  const closeModal = () => modal.remove();

  closeBtn?.addEventListener('click', closeModal);
  confirmBtn?.addEventListener('click', closeModal);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });
}

const typeIcons: Record<string, string> = {
  'url': '🔗',
  'keyword': '🏷️'
};

const publishModeNames: Record<string, string> = {
  'publish': '🚀 즉시',
  'draft': '📝 임시',
  'schedule': '📅 예약'
};

const statusColors: Record<string, string> = {
  'pending': 'var(--text-muted)',
  'processing': '#f59e0b',
  'completed': '#10b981',
  'failed': '#ef4444',
  'cancelled': '#f97316',  // 주황색 - 중지됨
  'uncertain': '#facc15',
  'image-review': '#fb923c', // [NAVER FULL AUTO] 글은 준비됐지만 이미지 검토 필요 (발행 안 함)
};

const toneStyleNames: Record<string, string> = {
  'friendly': '😊 친근한',
  'professional': '💼 전문적',
  'casual': '🎒 캐주얼',
  'formal': '🎩 격식체',
  'humorous': '😄 유머',
  'community_fan': '🔥 찐팬',
  'mom_cafe': '👩‍👧 맘카페',
  'storyteller': '📖 스토리텔러',
  'expert_review': '🔬 전문 리뷰',
  'calm_info': '🍃 차분한 정보체',
  'text_hip': '🖤 텍스트힙',
  'sincere_exposure': '🔍 솔직 폭로형',
  'data_verified': '📊 데이터 검증형',
  'mentor': '🧑‍🏫 멘토',
  'self_interview': '💬 셀프 인터뷰'
};

const contentModeNames: Record<string, string> = {
  'seo': '🔍 SEO',
  'homefeed': '🏠 홈판',
  'mate': '🏅 메이트',
  'affiliate': '💰 제휴',
  'business': '🏢 업체',
  'custom': '✏️ 커스텀'
};

// ✅ 카테고리 이름 맵핑 (영어 → 한국어)
const categoryNames: Record<string, string> = {
  'general': '일반',
  'entertainment': '연예/이슈',
  'celebrity': '스타·연예인',
  'broadcast': '방송',
  'drama': '드라마',
  'health': '건강/의학',
  'finance': '경제/금융',
  'it_computer': 'IT/컴퓨터',
  'it_review': 'IT 리뷰',
  'shopping_review': '상품리뷰',
  'fashion': '패션/미용',
  'food_recipe': '요리/레시피',
  'tasty_restaurant': '맛집',
  'travel_domestic': '국내여행',
  'travel_world': '세계여행',
  'parenting': '육아/결혼',
  'pet': '반려동물',
  'interior': '인테리어/DIY',
  'car': '자동차',
  'game': '게임',
  'sports': '스포츠',
  'hobby': '취미',
  'movie': '영화',
  'music': '음악',
  'literature': '문학/책',
  'art_design': '미술/디자인',
  'performance': '공연/전시',
  'cartoon': '만화/애니',
  'tips': '생활 꿀팁',
  'good_writing': '좋은글/이미지',
  'gardening': '원예/재배',
  'photo': '사진',
  'society_politics': '사회/정치',
  'business_economy': '비즈니스/경제',
  'language': '어학/외국어',
  'education_scholarship': '교육/학문',
  'realestate': '부동산',
  'self_dev': '자기계발'
};

// ✅ window에 노출 (renderQueueListV2에서 사용)
(window as any).categoryNames = categoryNames;

// ✅ 큐 리스트 렌더링
function renderQueueListV2(): void {
  const container = document.getElementById('continuous-queue-list');
  if (!container) return;
  const totalItems = continuousQueueV2.length;
  const totalPages = Math.ceil(totalItems / QUEUE_PAGE_SIZE) || 1;

  // 페이지 범위 보정
  if (currentQueuePageV2 >= totalPages) currentQueuePageV2 = totalPages - 1;
  if (currentQueuePageV2 < 0) currentQueuePageV2 = 0;

  const startIdx = currentQueuePageV2 * QUEUE_PAGE_SIZE;
  const pageItems = continuousQueueV2.slice(startIdx, startIdx + QUEUE_PAGE_SIZE);

  // 페이지네이션 UI 업데이트
  const paginationEl = document.getElementById('continuous-queue-pagination');
  const pageInfoEl = document.getElementById('queue-page-info');
  const prevBtn = document.getElementById('queue-page-prev') as HTMLButtonElement;
  const nextBtn = document.getElementById('queue-page-next') as HTMLButtonElement;

  const clearBtn = document.getElementById('continuous-clear-queue-btn');

  if (paginationEl) paginationEl.style.display = totalItems > 0 ? 'block' : 'none';
  if (pageInfoEl) pageInfoEl.textContent = `${currentQueuePageV2 + 1} / ${totalPages}`;
  if (prevBtn) prevBtn.disabled = currentQueuePageV2 === 0;
  if (nextBtn) nextBtn.disabled = currentQueuePageV2 === totalPages - 1;
  if (clearBtn) clearBtn.style.display = totalItems > 0 ? 'block' : 'none';

  // [NAVER FULL AUTO] Rows show the image settings the run reads (이미지 전략 · 소제목 이미지 선택), read now.
  //   "글만 발행" / "이미지 없음" is the master off switch at run time — shown on waiting rows.
  const queueImageView = (() => {
    try {
      const queuePipelineCfg = resolvePipelineConfig('continuous');
      const queueImagePolicy = resolveFullAutoImagePolicyFromPipeline(queuePipelineCfg);
      return {
        imagesOff: queuePipelineCfg.image.textOnlyPublish === true || queuePipelineCfg.image.headingImageMode === 'none',
        labels: { imageStrategy: queueImagePolicy.strategy, headingImageScope: queueImagePolicy.sections.scope },
      };
    } catch {
      return { imagesOff: false, labels: {} };
    }
  })();

  container.innerHTML = pageItems.map((item, localIdx) => {
    const globalIndex = startIdx + localIdx;
    // [NAVER FULL AUTO] One status line per reservation: when · writing mode · image strategy · text · images · final.
    const rowItem = { ...item, ...queueImageView.labels };
    const rowStatus = describeFullAutoQueueItem(queueImageView.imagesOff && item.status === 'pending' ? { ...rowItem, imageSource: 'skip' } : rowItem);
    const rowToneColor = rowStatus.tone === 'ok' ? '#10b981'
      : rowStatus.tone === 'warn' ? '#fb923c'
        : rowStatus.tone === 'error' ? '#ef4444'
          : rowStatus.tone === 'active' ? '#f59e0b'
            : 'var(--text-muted)';
    return `
    <div class="continuous-queue-item" data-id="${item.id}" style="background: var(--bg-primary); border-radius: 8px; padding: 0.75rem; margin-bottom: 0.5rem; border-left: 3px solid ${statusColors[item.status]};">
      <div style="display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.5rem;">
        <span style="font-size: 0.9rem;">${typeIcons[item.type]}</span>
        <span style="flex: 1; font-size: 0.85rem; color: var(--text-strong); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${item.value}">${item.value.length > 30 ? item.value.substring(0, 30) + '...' : item.value}</span>
        <span style="font-size: 0.7rem; color: var(--text-muted);">#${globalIndex + 1}</span>
      </div>
      <div style="font-size: 0.75rem; color: var(--text-muted); margin-bottom: 0.5rem; line-height: 1.4;">
        ${(item.customTitle || item.customKeyword) ? `
          <div style="margin-bottom: 2px;">
            ${item.customKeyword ? `<span style="color: var(--text-strong);">🔑 ${item.customKeyword}</span>` : ''}
            ${item.customKeyword && item.customTitle ? ' • ' : ''}
            ${item.customTitle ? `<span>✍️ ${item.customTitle}</span>` : ''}
          </div>
        ` : ''}
        <div style="display: flex; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 4px; align-items: center;">
           <span style="color: #3b82f6; font-weight: 700; background: rgba(59, 130, 246, 0.1); padding: 1px 4px; border-radius: 4px;">📂 ${categoryNames[item.category || 'general'] || item.category || '일반'}</span>
           ${item.realCategoryName ? `<span style="color: #10b981; font-weight: 600; font-size: 0.7rem; border-left: 1px solid var(--border-light); padding-left: 4px;">🏷️ ${item.realCategoryName}</span>` : ''}
           <span style="color: #8b5cf6;">🎯 ${contentModeNames[item.contentMode || 'seo'] || '🔍 SEO'}</span>
           <span style="color: #f59e0b;">✍️ ${toneAndEndingLabel(toneStyleNames, item.toneStyle || 'professional', '전문적')}</span>
        </div>
        ${item.ctaType && item.ctaType !== 'none' ? `
          <div style="color: #60a5fa;">📢 CTA: ${item.ctaType === 'previous-post' ? '이전글' : '커스텀'}</div>
        ` : ''}
        <div class="continuous-queue-fa-status" style="display: flex; gap: 0.35rem; flex-wrap: wrap; margin-top: 4px; font-size: 0.72rem;" title="${rowStatus.detail.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')}">
          <span style="color: #a78bfa;">🖼️ ${rowStatus.imageStrategyLabel}</span>
          <span>·</span><span>${rowStatus.textStatus}</span>
          <span>·</span><span>${rowStatus.imageStatus}</span>
          <span>·</span><span style="color: ${rowToneColor}; font-weight: 700;">${rowStatus.finalStatus}</span>
        </div>
      </div>
      <div style="display: flex; align-items: center; gap: 0.5rem; font-size: 0.75rem; color: var(--text-muted);">
        <span style="${item.publishMode === 'schedule'
          ? 'color: #fbbf24; font-weight: 700; padding: 2px 8px; background: rgba(251, 191, 36, 0.15); border: 1px solid rgba(251, 191, 36, 0.4); border-radius: 4px;'
          : 'color: #f3f4f6; font-weight: 500;'}">
          ${publishModeNames[item.publishMode] || '🚀 즉시'}
          ${item.publishMode === 'schedule' ? ` (${rowStatus.when})` : ''}
        </span>
        <span>•</span>
        <span>${imageSourceNames[item.imageSource] || item.imageSource}</span>
        <span>•</span>
        <span>${formatContinuousIntervalLabel(item.interval)}</span>
        ${item.status === 'pending' ? `
          <div style="margin-left: auto; display: flex; gap: 0.25rem;">
            ${item.type === 'url' ? `<button type="button" class="queue-addurl-btn" data-id="${item.id}" style="padding: 0.25rem 0.5rem; background: rgba(34, 197, 94, 0.1); border: 1px solid rgba(34, 197, 94, 0.3); border-radius: 4px; color: #22c55e; cursor: pointer; font-size: 0.7rem;" title="추가 URL 입력">+URL${item.additionalUrls && item.additionalUrls.length > 0 ? ` (${item.additionalUrls.length})` : ''}</button>` : ''}
            <button type="button" class="queue-schedule-btn" data-id="${item.id}" style="padding: 0.25rem 0.5rem; background: ${item.publishMode === 'schedule' ? 'rgba(59, 130, 246, 0.15)' : 'rgba(245, 158, 11, 0.1)'}; border: 1px solid ${item.publishMode === 'schedule' ? 'rgba(59, 130, 246, 0.4)' : 'rgba(245, 158, 11, 0.3)'}; border-radius: 4px; color: ${item.publishMode === 'schedule' ? '#60a5fa' : '#f59e0b'}; cursor: pointer; font-size: 0.7rem;" title="예약 시간 설정">⏰</button>
            <button type="button" class="queue-edit-btn" data-id="${item.id}" style="padding: 0.25rem 0.5rem; background: var(--bg-tertiary); border: 1px solid var(--border-light); border-radius: 4px; color: var(--text-muted); cursor: pointer; font-size: 0.7rem;">✏️</button>
            <button type="button" class="queue-delete-btn" data-id="${item.id}" style="padding: 0.25rem 0.5rem; background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.3); border-radius: 4px; color: #ef4444; cursor: pointer; font-size: 0.7rem;">🗑️</button>
          </div>
        ` : `
          <span style="margin-left: auto; font-size: 0.7rem; color: ${rowToneColor};">
            ${rowStatus.finalStatus}
          </span>
        `}
      </div>
    </div>
  `;
  }).join('');

  // 삭제 버튼 이벤트
  container.querySelectorAll('.queue-delete-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = (btn as HTMLElement).dataset.id;
      const idx = continuousQueueV2.findIndex(item => item.id === id);
      if (idx !== -1) continuousQueueV2.splice(idx, 1);
      renderQueueListV2();
    });
  });

  // 수정 버튼 이벤트
  container.querySelectorAll('.queue-edit-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = (btn as HTMLElement).dataset.id;
      const item = continuousQueueV2.find(i => i.id === id);
      if (item) showEditQueueItemModal(item);
    });
  });

  // ✅ [2026-02-07] 개별 예약 시간 설정 버튼 이벤트
  container.querySelectorAll('.queue-schedule-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = (btn as HTMLElement).dataset.id;
      const item = continuousQueueV2.find(i => i.id === id);
      if (item) showItemScheduleModal(item);
    });
  });

  // ✅ [2026-01-21] URL 추가 버튼 이벤트 (다중 소스 지원)
  container.querySelectorAll('.queue-addurl-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = (btn as HTMLElement).dataset.id;
      const item = continuousQueueV2.find(i => i.id === id);
      if (!item) return;

      // 기존 추가 URL 목록 표시
      const existingUrls = item.additionalUrls || [];
      const existingList = existingUrls.length > 0
        ? `\n\n현재 추가된 URL (${existingUrls.length}개):\n${existingUrls.map((u, i) => `${i + 1}. ${u}`).join('\n')}`
        : '';

      const newUrl = prompt(`추가할 URL을 입력하세요:\n(여러 개를 한 번에 추가하려면 줄바꿈으로 구분)${existingList}`);

      if (newUrl && newUrl.trim()) {
        // 줄바꿈으로 구분된 여러 URL 처리
        const urls = newUrl.split('\n')
          .map(u => u.trim())
          .filter(u => u.length > 0 && /^https?:\/\//i.test(u));

        if (urls.length > 0) {
          if (!item.additionalUrls) item.additionalUrls = [];
          item.additionalUrls.push(...urls);
          console.log(`[Continuous] ✅ ${urls.length}개 URL 추가됨 (총 ${item.additionalUrls.length}개)`);
          toastManager.success(`✅ ${urls.length}개 URL이 추가되었습니다!`);
          renderQueueListV2();
        } else {
          toastManager.warning('⚠️ 유효한 URL이 없습니다. http:// 또는 https://로 시작해야 합니다.');
        }
      }
    });
  });
}

// v2.7.5: 덕트테이프(gpt-image-2.6) 사용 시 OpenAI Organization 미인증 안내 모달
// 단일 인스턴스 가드 — 연속 발행 중 N건 연속 실패해도 모달 1개만 표시
let __openaiOrgVerifyModalShown = false;
function showOpenAIOrgVerifyModal(): void {
  if (__openaiOrgVerifyModalShown) return;
  __openaiOrgVerifyModalShown = true;
  document.getElementById('openai-org-verify-modal')?.remove();

  const overlay = document.createElement('div');
  overlay.id = 'openai-org-verify-modal';
  overlay.style.cssText = `
    position: fixed; inset: 0; background: var(--nv-scrim); backdrop-filter: blur(8px);
    z-index: 60000; display: flex; align-items: center; justify-content: center; padding: 20px;
  `;
  overlay.innerHTML = `
    <div style="background: var(--nv-card); border: 2px solid var(--nv-select-line); border-radius: 18px; max-width: 560px; width: 100%; padding: 24px; box-shadow: var(--shadow-md);">
      <div style="display: flex; align-items: flex-start; gap: 12px; margin-bottom: 16px;">
        <div style="font-size: 2rem;">🔒</div>
        <div style="flex: 1;">
          <h2 style="margin: 0 0 4px; font-size: 1.2rem; color: var(--nv-ink);">덕트테이프 사용 — OpenAI 인증 필요</h2>
          <p style="margin: 0; font-size: 0.85rem; color: var(--nv-ink-2); line-height: 1.5;">
            <strong style="color: var(--nv-select-ink);">덕트테이프(gpt-image-2.6)</strong>는 계정에 따라 OpenAI Organization 인증이 필요할 수 있습니다(403 시). 인증은 5~15분 정도 걸리고, 한 번만 하면 영구입니다.
          </p>
        </div>
      </div>

      <div style="background: var(--nv-select-bg); border: 1px solid var(--nv-select-line); border-radius: 12px; padding: 14px; margin-bottom: 16px;">
        <div style="font-size: 0.8rem; font-weight: 700; color: #c4b5fd; margin-bottom: 8px;">📋 인증 절차 (한 번만)</div>
        <ol style="margin: 0; padding-left: 18px; color: var(--nv-ink-2); font-size: 0.82rem; line-height: 1.7;">
          <li>아래 [OpenAI 인증 페이지 열기] 클릭</li>
          <li><strong>Verify Organization</strong> 버튼 클릭</li>
          <li>신분증(여권/운전면허) 사진 + 셀카 업로드</li>
          <li>거주국 선택 → 제출</li>
          <li>약 5~15분 자동 검토 → "Verified" 표시되면 완료</li>
          <li>완료 후 추가 15분 모델 접근 권한 전파 대기</li>
        </ol>
      </div>

      <div style="background: var(--nv-green-soft); border: 1px solid var(--nv-green-line); border-radius: 12px; padding: 12px; margin-bottom: 16px;">
        <div style="font-size: 0.8rem; color: var(--nv-ink-2); line-height: 1.6;">
          💡 <strong style="color: #86efac;">참고</strong> — 인증 대기 중에는 다른 이미지 엔진(나노바나나/Flow/ImageFX)으로 임시 전환해 발행을 계속할 수 있습니다.
        </div>
      </div>

      <div style="display: flex; gap: 10px; justify-content: flex-end;">
        <button type="button" id="openai-verify-modal-close" style="padding: 10px 18px; background: var(--nv-sunken); color: var(--nv-ink-2); border: 1px solid var(--nv-line); border-radius: 10px; cursor: pointer; font-size: 0.85rem; font-weight: 600;">나중에</button>
        <button type="button" id="openai-verify-modal-open" style="padding: 10px 22px; background: linear-gradient(135deg, #a855f7, #7c3aed); color: white; border: none; border-radius: 10px; cursor: pointer; font-weight: 700; font-size: 0.9rem; box-shadow: 0 6px 18px rgba(168, 85, 247, 0.35);">🚀 OpenAI 인증 페이지 열기</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  const close = () => { overlay.remove(); __openaiOrgVerifyModalShown = false; };
  document.getElementById('openai-verify-modal-close')?.addEventListener('click', close);
  document.getElementById('openai-verify-modal-open')?.addEventListener('click', () => {
    try {
      (window as any).api?.openExternalUrl?.('https://platform.openai.com/settings/organization/general');
    } catch (e) {
      console.warn('[Continuous] openExternalUrl 실패:', e);
    }
    close();
  });
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
}

// ✅ [2026-02-07] 개별 큐 아이템 예약 시간 설정 모달
function showItemScheduleModal(item: any): void {
  // 기존 모달 제거
  document.getElementById('item-schedule-modal-overlay')?.remove();

  // 현재 설정된 값 파싱
  let currentDate = '';
  let currentTime = '';
  if (item.scheduleDate) {
    // ✅ [2026-03-11 FIX] 모든 포맷 대응: 'YYYY-MM-DD', 'YYYY-MM-DDTHH:mm', 'YYYY-MM-DD HH:mm'
    currentDate = item.scheduleDate.split(/[T ]/)[0];
    const embeddedTime = item.scheduleDate.includes('T')
      ? item.scheduleDate.split('T')[1]?.substring(0, 5)
      : item.scheduleDate.includes(' ')
        ? item.scheduleDate.split(' ')[1]?.substring(0, 5)
        : '';
    currentTime = item.scheduleTime || embeddedTime || '';
  }

  const overlay = document.createElement('div');
  overlay.id = 'item-schedule-modal-overlay';
  overlay.style.cssText = 'position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: var(--nv-scrim); z-index: 50000; display: flex; align-items: center; justify-content: center; backdrop-filter: blur(6px);';

  overlay.innerHTML = `
    <div style="background: var(--nv-card); border: 2px solid var(--nv-select-line); border-radius: 16px; padding: 1.5rem; max-width: 420px; width: 90%; box-shadow: var(--shadow-md);">
      <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 1rem;">
        <h3 style="margin: 0; color: var(--nv-blue); font-size: 1.1rem; font-weight: 700;">⏰ 예약 시간 설정</h3>
        <button type="button" id="item-schedule-close" style="background: none; border: none; color: var(--nv-ink-3); font-size: 1.5rem; cursor: pointer; line-height: 1;">&times;</button>
      </div>
      
      <div style="margin-bottom: 1rem; padding: 0.6rem; background: var(--nv-sunken); border-radius: 8px; border: 1px solid var(--nv-line);">
        <div style="font-size: 0.75rem; color: var(--nv-ink-3); margin-bottom: 0.25rem;">📄 대상 항목</div>
        <div style="font-size: 0.85rem; color: var(--nv-ink); font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${item.value}</div>
      </div>

      <div style="margin-bottom: 0.5rem; padding: 0.5rem; background: var(--nv-amber-soft); border: 1px solid var(--nv-amber-line); border-radius: 6px;">
        <span style="font-size: 0.7rem; color: var(--nv-amber);">⚠️ 현재 시간 기준 15분 이후부터 예약 가능합니다</span>
      </div>
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; margin-bottom: 1rem;">
        <div>
          <label style="font-size: 0.75rem; color: var(--nv-ink-3); display: block; margin-bottom: 0.25rem;">📅 날짜</label>
          <input type="date" id="item-schedule-date" value="${currentDate}" min="${new Date().toISOString().split('T')[0]}"
            style="width: 100%; padding: 0.6rem; border-radius: 8px; border: 1px solid var(--nv-select-line); background: var(--nv-sunken); color: var(--nv-ink); font-size: 0.85rem; color-scheme: light;">
        </div>
        <div>
          <label style="font-size: 0.75rem; color: var(--nv-ink-3); display: block; margin-bottom: 0.25rem;">🕐 시간</label>
          ${createTime24Select({ id: 'item-schedule-time', defaultValue: currentTime || '09:00', step: 10, style: 'width: 100%;', selectStyle: 'padding: 0.6rem; border-radius: 8px; border: 1px solid var(--nv-select-line); background: var(--nv-sunken); color: var(--nv-ink); font-size: 0.85rem; color-scheme: light; cursor: pointer; flex: 1;' })}
        </div>
      </div>

      ${currentDate ? `<div style="margin-bottom: 1rem; text-align: center;">
        <button type="button" id="item-schedule-clear" style="padding: 0.5rem 1rem; background: var(--nv-red-soft); border: 1px solid var(--nv-red-line); border-radius: 8px; color: var(--nv-red); cursor: pointer; font-size: 0.8rem; font-weight: 600;">🗑️ 예약 해제 (즉시 발행으로 변경)</button>
      </div>` : ''}

      <div style="display: flex; gap: 0.5rem;">
        <button type="button" id="item-schedule-cancel" style="flex: 1; padding: 0.7rem; background: var(--nv-sunken); color: var(--nv-ink-3); border: 1px solid var(--nv-line); border-radius: 8px; font-weight: 600; cursor: pointer; font-size: 0.85rem;">취소</button>
        <button type="button" id="item-schedule-save" style="flex: 2; padding: 0.7rem; background: var(--nv-fill); color: var(--text-white); border: none; border-radius: 8px; font-weight: 700; cursor: pointer; font-size: 0.85rem; box-shadow: var(--shadow-md);">📅 예약 설정</button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
  bindTime24Events(overlay);

  // 닫기
  const closeModal = () => overlay.remove();
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeModal(); });
  document.getElementById('item-schedule-close')?.addEventListener('click', closeModal);
  document.getElementById('item-schedule-cancel')?.addEventListener('click', closeModal);

  // 예약 해제 버튼
  document.getElementById('item-schedule-clear')?.addEventListener('click', () => {
    // Keep a user-selected 'draft' mode intact when only the schedule is removed.
    item.publishMode = resolvePublishModeAfterScheduleRemoved(item.publishMode);
    item.scheduleDate = undefined;
    item.scheduleTime = undefined;
    item.scheduleUserModified = undefined; // ✅ [2026-03-17] 예약 해제 시 수동 플래그 초기화
    toastManager.info(item.publishMode === 'draft'
      ? '📝 임시저장 모드로 유지됩니다.'
      : '🚀 즉시 발행으로 변경되었습니다.');
    renderQueueListV2();
    closeModal();
  });

  // 저장
  document.getElementById('item-schedule-save')?.addEventListener('click', () => {
    const dateVal = (document.getElementById('item-schedule-date') as HTMLInputElement)?.value;
    const timeVal = (document.getElementById('item-schedule-time') as HTMLInputElement)?.value || '09:00';

    if (!dateVal) {
      toastManager.warning('📅 예약 날짜를 선택해주세요.');
      return;
    }

    // ✅ 15분 미래 검증
    const scheduledTime = new Date(`${dateVal}T${timeVal}`);
    const minAllowed = new Date(Date.now() + 15 * 60 * 1000);
    if (scheduledTime.getTime() < minAllowed.getTime()) {
      toastManager.error('❌ 현재 시간 기준 15분 이후부터 예약 가능합니다!');
      return;
    }

    item.publishMode = 'schedule';
    item.scheduleDate = dateVal;        // ✅ [2026-03-11 FIX] 'YYYY-MM-DD' 날짜만 저장 (기존: 'YYYY-MM-DDTHH:mm'으로 중복 저장 → 실행 시 이중 합성 버그)
    item.scheduleTime = timeVal;        // 'HH:mm' 시간만 저장
    item.scheduleUserModified = true;   // ✅ [2026-03-17] 사용자 수동 설정 플래그
    // ✅ [2026-02-08 FIX] item.interval = 600 제거 — 사용자 설정 간격 유지
    // 기존: 예약 전환 시 강제 10분(600초) 덮어쓰기 → 사용자 설정 무시됨
    toastManager.success(`✅ 예약 설정 완료: ${dateVal} ${timeVal}`);
    renderQueueListV2();
    closeModal();
  });

  // ESC 키
  const handleEsc = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      closeModal();
      document.removeEventListener('keydown', handleEsc);
    }
  };
  document.addEventListener('keydown', handleEsc);
}

// ✅ [2026-02-07] 예약 상태 요약 업데이트
function updateScheduleStatusSummary(): void {
  const statusText = document.getElementById('schedule-status-text');
  if (!statusText) return;

  if (!continuousQueueV2 || continuousQueueV2.length === 0) {
    statusText.textContent = '📭 대기열이 비어있습니다.';
    return;
  }

  const scheduledCount = continuousQueueV2.filter((item: any) => item.publishMode === 'schedule' && item.scheduleDate).length;
  const total = continuousQueueV2.length;

  if (scheduledCount === 0) {
    statusText.innerHTML = `총 <strong style="color: #60a5fa;">${total}</strong>개 항목 | 예약 설정된 항목 없음`;
  } else {
    statusText.innerHTML = `총 <strong style="color: #60a5fa;">${total}</strong>개 항목 | <strong style="color: #10b981;">${scheduledCount}</strong>개 예약 설정됨`;
  }
}

// ✅ [2026-02-07] 랜덤 예약 배분 모달
function showRandomScheduleModal(): void {
  document.getElementById('random-schedule-modal-overlay')?.remove();

  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  // ✅ [2026-02-08 FIX] 현재 시간 기준 기본값 설정 — 10분 단위 올림 (네이버 서버 예약 10분 단위 제한)
  const startDefault = new Date(Date.now() + 20 * 60 * 1000); // 현재 + 20분
  const roundedStartMin = Math.ceil(startDefault.getMinutes() / 10) * 10;
  startDefault.setMinutes(roundedStartMin, 0, 0);
  if (roundedStartMin >= 60) { startDefault.setMinutes(0); startDefault.setHours(startDefault.getHours() + 1); }
  const startHH = String(startDefault.getHours()).padStart(2, '0');
  const startMM = String(startDefault.getMinutes()).padStart(2, '0');
  const defaultStartTime = `${startHH}:${startMM}`;

  // 마감 시간: 시작시간 + 9시간 (자정 넘으면 다음날)
  const endDefault = new Date(startDefault.getTime() + 9 * 60 * 60 * 1000);
  const endDateStr2 = `${endDefault.getFullYear()}-${String(endDefault.getMonth() + 1).padStart(2, '0')}-${String(endDefault.getDate()).padStart(2, '0')}`;
  const endHH = String(endDefault.getHours()).padStart(2, '0');
  const endMM = String(endDefault.getMinutes()).padStart(2, '0');
  const defaultEndTime = `${endHH}:${endMM}`;

  const overlay = document.createElement('div');
  overlay.id = 'random-schedule-modal-overlay';
  overlay.style.cssText = 'position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: var(--nv-scrim); z-index: 50000; display: flex; align-items: center; justify-content: center; backdrop-filter: blur(6px);';

  overlay.innerHTML = `
    <div style="background: var(--nv-card); border: 2px solid var(--nv-select-line); border-radius: 16px; padding: 1.5rem; max-width: 480px; width: 92%; box-shadow: var(--shadow-md); max-height: 85vh; overflow-y: auto;">
      <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 1rem;">
        <h3 style="margin: 0; color: var(--nv-blue); font-size: 1.1rem; font-weight: 700;">🎲 랜덤 예약 배분</h3>
        <button type="button" id="random-schedule-close" style="background: none; border: none; color: var(--nv-ink-3); font-size: 1.5rem; cursor: pointer; line-height: 1;">&times;</button>
      </div>

      <p style="margin: 0 0 1rem 0; font-size: 0.8rem; color: var(--text-muted); line-height: 1.5;">
        시작~마감 시간 범위 내에서 대기열 항목들에 <strong style="color: var(--nv-green-text);">랜덤 예약 시간</strong>을 자동 배분합니다.
      </p>

      <!-- 시작 시간 -->
      <div style="margin-bottom: 1rem;">
        <label style="color: var(--nv-green-text); font-size: 0.85rem; font-weight: 700; display: block; margin-bottom: 0.5rem;">🟢 시작 시간</label>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem;">
          <div>
            <label style="font-size: 0.7rem; color: var(--text-muted); display: block; margin-bottom: 0.25rem;">날짜 (비워두면 오늘)</label>
            <input type="date" id="rnd-schedule-start-date" value="${todayStr}"
              style="width: 100%; padding: 0.6rem; border-radius: 8px; border: 1px solid var(--nv-green-line); background: var(--nv-sunken); color: var(--nv-ink); font-size: 0.85rem; color-scheme: light;">
          </div>
          <div>
            <label style="font-size: 0.7rem; color: var(--text-muted); display: block; margin-bottom: 0.25rem;">시간</label>
            ${createTime24Select({ id: 'rnd-schedule-start-time', defaultValue: defaultStartTime, step: 10, style: 'width: 100%;', selectStyle: 'padding: 0.6rem; border-radius: 8px; border: 1px solid var(--nv-green-line); background: var(--nv-sunken); color: var(--nv-ink); font-size: 0.85rem; color-scheme: light; cursor: pointer; flex: 1;' })}
          </div>
        </div>
      </div>

      <!-- 마감 시간 -->
      <div style="margin-bottom: 1rem;">
        <label style="color: var(--nv-red); font-size: 0.85rem; font-weight: 700; display: block; margin-bottom: 0.5rem;">🔴 마감 시간</label>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem;">
          <div>
            <label style="font-size: 0.7rem; color: var(--text-muted); display: block; margin-bottom: 0.25rem;">날짜 (비워두면 시작일과 동일)</label>
            <input type="date" id="rnd-schedule-end-date" value="${endDateStr2}"
              style="width: 100%; padding: 0.6rem; border-radius: 8px; border: 1px solid var(--nv-red-line); background: var(--nv-sunken); color: var(--nv-ink); font-size: 0.85rem; color-scheme: light;">
          </div>
          <div>
            <label style="font-size: 0.7rem; color: var(--text-muted); display: block; margin-bottom: 0.25rem;">시간</label>
            ${createTime24Select({ id: 'rnd-schedule-end-time', defaultValue: defaultEndTime, step: 10, style: 'width: 100%;', selectStyle: 'padding: 0.6rem; border-radius: 8px; border: 1px solid var(--nv-red-line); background: var(--nv-sunken); color: var(--nv-ink); font-size: 0.85rem; color-scheme: light; cursor: pointer; flex: 1;' })}
          </div>
        </div>
      </div>

      <!-- 빠른 프리셋 -->
      <div style="margin-bottom: 1rem;">
        <label style="color: var(--text-muted); font-size: 0.8rem; font-weight: 600; display: block; margin-bottom: 0.5rem;">⚡ 빠른 시간대 설정</label>
        <div style="display: flex; gap: 0.35rem; flex-wrap: wrap;">
          <button type="button" class="rnd-preset" data-start="09:00" data-end="18:00" style="padding: 0.4rem 0.6rem; background: var(--nv-select-bg); border: 1px solid var(--nv-select-line); border-radius: 6px; color: var(--nv-blue); cursor: pointer; font-size: 0.75rem; font-weight: 600;">🌅 9-18시</button>
          <button type="button" class="rnd-preset" data-start="08:00" data-end="22:00" style="padding: 0.4rem 0.6rem; background: var(--nv-select-bg); border: 1px solid var(--nv-select-line); border-radius: 6px; color: var(--nv-select-ink); cursor: pointer; font-size: 0.75rem; font-weight: 600;">📅 8-22시</button>
          <button type="button" class="rnd-preset" data-start="10:00" data-end="14:00" style="padding: 0.4rem 0.6rem; background: var(--nv-amber-soft); border: 1px solid var(--nv-amber-line); border-radius: 6px; color: var(--nv-amber); cursor: pointer; font-size: 0.75rem; font-weight: 600;">☀️ 10-14시</button>
          <button type="button" class="rnd-preset" data-start="18:00" data-end="23:00" style="padding: 0.4rem 0.6rem; background: var(--nv-green-soft); border: 1px solid var(--nv-green-line); border-radius: 6px; color: var(--nv-green-text); cursor: pointer; font-size: 0.75rem; font-weight: 600;">🌙 18-23시</button>
        </div>
      </div>

      <!-- 미리보기 영역 -->
      <div id="rnd-schedule-preview" style="display: none; margin-bottom: 1rem; padding: 0.75rem; background: var(--nv-sunken); border: 1px solid var(--nv-line); border-radius: 8px; max-height: 150px; overflow-y: auto;">
        <div style="font-size: 0.8rem; color: var(--text-muted); margin-bottom: 0.5rem; font-weight: 600;">📊 배분 미리보기</div>
        <div id="rnd-schedule-preview-content" style="font-size: 0.75rem; color: var(--text-strong); line-height: 1.6; font-family: monospace;"></div>
      </div>

      <div style="display: flex; gap: 0.5rem;">
        <button type="button" id="rnd-schedule-cancel" style="flex: 1; padding: 0.7rem; background: var(--nv-sunken); color: var(--nv-ink-3); border: 1px solid var(--nv-line); border-radius: 8px; font-weight: 600; cursor: pointer; font-size: 0.85rem;">취소</button>
        <button type="button" id="rnd-schedule-apply" style="flex: 2; padding: 0.7rem; background: var(--nv-fill); color: var(--text-white); border: none; border-radius: 8px; font-weight: 700; cursor: pointer; font-size: 0.85rem; box-shadow: var(--shadow-md);">🎲 랜덤 예약 적용</button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
  bindTime24Events(overlay);

  // 프리셋 버튼
  overlay.querySelectorAll('.rnd-preset').forEach(btn => {
    btn.addEventListener('click', () => {
      const s = (btn as HTMLElement).dataset.start || '09:00';
      const e = (btn as HTMLElement).dataset.end || '18:00';
      setTime24Value('rnd-schedule-start-time', s);
      setTime24Value('rnd-schedule-end-time', e);
      toastManager.info(`⏰ ${s} ~ ${e} 시간대가 설정되었습니다.`);
    });
  });

  // 닫기
  const closeModal = () => overlay.remove();
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeModal(); });
  document.getElementById('random-schedule-close')?.addEventListener('click', closeModal);
  document.getElementById('rnd-schedule-cancel')?.addEventListener('click', closeModal);

  // 적용
  document.getElementById('rnd-schedule-apply')?.addEventListener('click', () => {
    const today = new Date();
    const todayStr2 = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const startDateStr = (document.getElementById('rnd-schedule-start-date') as HTMLInputElement)?.value || todayStr2;
    const startTimeStr = (document.getElementById('rnd-schedule-start-time') as HTMLInputElement)?.value || '09:00';
    const endDateStr = (document.getElementById('rnd-schedule-end-date') as HTMLInputElement)?.value || startDateStr;
    const endTimeStr = (document.getElementById('rnd-schedule-end-time') as HTMLInputElement)?.value || '18:00';

    const startTime = new Date(`${startDateStr}T${startTimeStr}`);
    const endTime = new Date(`${endDateStr}T${endTimeStr}`);

    // ✅ 15분 미래 검증
    const minAllowed = new Date(Date.now() + 15 * 60 * 1000);
    if (startTime.getTime() < minAllowed.getTime()) {
      toastManager.error('❌ 시작 시간은 현재 시간 기준 15분 이후여야 합니다!');
      return;
    }

    if (endTime.getTime() <= startTime.getTime()) {
      toastManager.error('❌ 마감 시간이 시작 시간보다 이후여야 합니다!');
      return;
    }

    const rangeMs = endTime.getTime() - startTime.getTime();
    if (rangeMs < 600000) {
      toastManager.error('❌ 시작~마감 시간 범위가 최소 10분 이상이어야 합니다.');
      return;
    }

    if (!continuousQueueV2 || continuousQueueV2.length === 0) {
      toastManager.warning('📋 대기열에 항목이 없습니다.');
      return;
    }

    const itemCount = continuousQueueV2.length;
    // ✅ [2026-03-17 FIX] 순수 Math.random() → Stratified Sampling 교체
    // scheduleDistributor.ts의 distributeByRandomRange 사용
    // → 범위를 N등분하고 각 구간에서 1개씩 선택, 10분 반올림 + 충돌 회피 내장
    const distributeByRandomRange = (window as any).distributeByRandomRange;
    if (!distributeByRandomRange) {
      toastManager.error('❌ 시간 분산 모듈을 찾을 수 없습니다. 새로고침 후 다시 시도해주세요.');
      return;
    }

    const distributed = distributeByRandomRange(itemCount, {
      startDate: startDateStr,
      startTime: startTimeStr,
      endDate: endDateStr,
      endTime: endTimeStr,
      roundingMinutes: 10,
    });

    continuousQueueV2.forEach((item: any, i: number) => {
      item.scheduleDate = distributed[i].date;   // 'YYYY-MM-DD'
      item.scheduleTime = distributed[i].time;   // 'HH:mm'
      item.publishMode = 'schedule';
      // ✅ [2026-04-01 BUG-7 FIX] 랜덤 배분 후 수동 설정 플래그 부여 (재분배 방지)
      item.scheduleUserModified = true;
    });

    // 미리보기
    const previewEl = document.getElementById('rnd-schedule-preview');
    const previewContent = document.getElementById('rnd-schedule-preview-content');
    if (previewEl && previewContent) {
      previewEl.style.display = 'block';
      previewContent.innerHTML = continuousQueueV2.map((item: any, i: number) => {
        const dateStr = item.scheduleDate?.split(/[T ]/)[0] || '';
        const timeStr = item.scheduleTime || item.scheduleDate?.split('T')[1] || '';
        return `<div style="display: flex; gap: 0.5rem; padding: 2px 0;">
          <span style="color: #60a5fa; min-width: 25px;">#${i + 1}</span>
          <span style="color: #10b981; font-weight: 600;">${dateStr} ${timeStr}</span>
          <span style="color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${item.value?.substring(0, 20) || ''}...</span>
        </div>`;
      }).join('');
    }

    toastManager.success(`✅ ${itemCount}개 항목에 랜덤 예약 적용! (${startTimeStr}~${endTimeStr})`);
    renderQueueListV2?.();
    updateScheduleStatusSummary();
  });

  // ESC
  const handleEsc = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { closeModal(); document.removeEventListener('keydown', handleEsc); }
  };
  document.addEventListener('keydown', handleEsc);
}

// ✅ [2026-02-07] 개별 예약 설정 모달 (대기열 전체 + 체크박스 + 날짜/시간)
function showIndividualScheduleModal(): void {
  document.getElementById('individual-schedule-modal-overlay')?.remove();

  if (!continuousQueueV2 || continuousQueueV2.length === 0) {
    toastManager.warning('📋 대기열에 항목이 없습니다. 먼저 항목을 추가해주세요.');
    return;
  }

  const overlay = document.createElement('div');
  overlay.id = 'individual-schedule-modal-overlay';
  overlay.style.cssText = 'position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: var(--nv-scrim); z-index: 50000; display: flex; align-items: center; justify-content: center; backdrop-filter: blur(6px);';

  const itemRows = continuousQueueV2.map((item: any, i: number) => {
    let curDate = '';
    let curTime = '';
    if (item.scheduleDate) {
      curDate = item.scheduleDate.split(/[T ]/)[0];
      curTime = item.scheduleTime || item.scheduleDate.split('T')[1]?.substring(0, 5) || '';
    }
    const isScheduled = item.publishMode === 'schedule' && curDate;
    const label = item.value || `항목 ${i + 1}`;
    const shortLabel = label.length > 22 ? label.substring(0, 22) + '...' : label;

    return `
      <div style="display: grid; grid-template-columns: 30px 1fr auto auto; gap: 0.5rem; align-items: center; padding: 0.5rem 0.6rem; background: var(--nv-sunken); border: 1px solid var(--nv-line); border-radius: 8px;" data-idx="${i}">
        <input type="checkbox" class="indv-check" data-idx="${i}" ${isScheduled ? 'checked' : ''} style="width: 18px; height: 18px; accent-color: var(--nv-fill); cursor: pointer;">
        <div style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.8rem; color: var(--nv-ink);" title="${label}">${shortLabel}</div>
        <input type="date" class="indv-date" data-idx="${i}" value="${curDate}" style="padding: 0.35rem; border-radius: 6px; border: 1px solid var(--nv-select-line); background: var(--nv-sunken); color: var(--nv-ink); font-size: 0.8rem; color-scheme: light; width: 130px;">
        ${createTime24Select({ className: 'indv-time', dataIdx: i, defaultValue: curTime || '09:00', step: 10, style: 'width: 100px;', selectStyle: 'padding: 0.35rem; border-radius: 6px; border: 1px solid var(--nv-select-line); background: var(--nv-sunken); color: var(--nv-ink); font-size: 0.75rem; color-scheme: light; cursor: pointer;' })}
      </div>`;
  }).join('');

  overlay.innerHTML = `
    <div style="background: var(--nv-card); border: 2px solid var(--nv-green-line); border-radius: 16px; max-width: 620px; width: 95%; box-shadow: var(--shadow-md); max-height: 85vh; display: flex; flex-direction: column; overflow: hidden;">
      <!-- 헤더 -->
      <div style="padding: 1rem 1.5rem; border-bottom: 1px solid var(--nv-line); display: flex; align-items: center; justify-content: space-between;">
        <h3 style="margin: 0; color: var(--nv-green-text); font-size: 1.1rem; font-weight: 700;">📋 개별 예약 설정</h3>
        <button type="button" id="indv-schedule-close" style="background: none; border: none; color: var(--nv-ink-3); font-size: 1.5rem; cursor: pointer; line-height: 1;">&times;</button>
      </div>

      <!-- 전체 선택/해제 + 일괄 설정 -->
      <div style="padding: 0.75rem 1.5rem; border-bottom: 1px solid var(--nv-line); display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap;">
        <label style="display: flex; align-items: center; gap: 0.4rem; cursor: pointer; font-size: 0.8rem; color: var(--text-muted);">
          <input type="checkbox" id="indv-select-all" style="width: 16px; height: 16px; accent-color: var(--nv-fill);">
          <span>전체 선택</span>
        </label>
        <div style="margin-left: auto; display: flex; align-items: center; gap: 0.4rem;">
          <span style="font-size: 0.75rem; color: var(--text-muted);">선택 항목 일괄:</span>
          <input type="date" id="indv-bulk-date" style="padding: 0.3rem; border-radius: 6px; border: 1px solid var(--nv-select-line); background: var(--nv-sunken); color: var(--nv-ink); font-size: 0.75rem; color-scheme: light;">
          ${createTime24Select({ id: 'indv-bulk-time', defaultValue: '09:00', step: 10, selectStyle: 'padding: 0.3rem; border-radius: 6px; border: 1px solid var(--nv-select-line); background: var(--nv-sunken); color: var(--nv-ink); font-size: 0.7rem; color-scheme: light; cursor: pointer;' })}
          <button type="button" id="indv-bulk-apply" style="padding: 0.3rem 0.6rem; background: var(--nv-select-bg); border: 1px solid var(--nv-select-line); border-radius: 6px; color: var(--nv-blue); cursor: pointer; font-size: 0.75rem; font-weight: 600;">적용</button>
        </div>
      </div>

      <!-- 헤더 라벨 -->
      <div style="padding: 0.4rem 1.5rem; display: grid; grid-template-columns: 30px 1fr auto auto; gap: 0.5rem; align-items: center; border-bottom: 1px solid var(--nv-line);">
        <span></span>
        <span style="font-size: 0.7rem; color: var(--text-muted); font-weight: 600;">대기열 항목</span>
        <span style="font-size: 0.7rem; color: var(--text-muted); font-weight: 600; width: 130px; text-align: center;">날짜</span>
        <span style="font-size: 0.7rem; color: var(--text-muted); font-weight: 600; width: 100px; text-align: center;">시간</span>
      </div>

      <!-- 아이템 리스트 (스크롤) -->
      <div style="flex: 1; overflow-y: auto; padding: 0.75rem 1.5rem; display: flex; flex-direction: column; gap: 0.4rem;">
        ${itemRows}
      </div>

      <!-- 푸터 -->
      <div style="padding: 0.75rem 1.5rem; border-top: 1px solid var(--nv-line); display: flex; gap: 0.5rem;">
        <button type="button" id="indv-schedule-cancel" style="flex: 1; padding: 0.7rem; background: var(--nv-sunken); color: var(--nv-ink-3); border: 1px solid var(--nv-line); border-radius: 8px; font-weight: 600; cursor: pointer; font-size: 0.85rem;">취소</button>
        <button type="button" id="indv-schedule-save" style="flex: 2; padding: 0.7rem; background: var(--nv-fill); color: var(--text-white); border: none; border-radius: 8px; font-weight: 700; cursor: pointer; font-size: 0.85rem; box-shadow: var(--shadow-md);">💾 예약 저장</button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
  bindTime24Events(overlay);

  // 전체 선택
  document.getElementById('indv-select-all')?.addEventListener('change', (e) => {
    const checked = (e.target as HTMLInputElement).checked;
    overlay.querySelectorAll('.indv-check').forEach(cb => {
      (cb as HTMLInputElement).checked = checked;
    });
  });

  // 일괄 적용
  document.getElementById('indv-bulk-apply')?.addEventListener('click', () => {
    const bulkDate = (document.getElementById('indv-bulk-date') as HTMLInputElement)?.value;
    const bulkTime = (document.getElementById('indv-bulk-time') as HTMLInputElement)?.value || '09:00';
    if (!bulkDate) {
      toastManager.warning('📅 일괄 적용할 날짜를 선택해주세요.');
      return;
    }
    let appliedCount = 0;
    overlay.querySelectorAll('.indv-check').forEach(cb => {
      if ((cb as HTMLInputElement).checked) {
        const idx = (cb as HTMLElement).dataset.idx;
        if (!idx) return;
        const dateInput = overlay.querySelector(`.indv-date[data-idx="${idx}"]`) as HTMLInputElement;
        if (dateInput) dateInput.value = bulkDate;
        setTime24ValueByIdx(idx, bulkTime, overlay);
        appliedCount++;
      }
    });
    if (appliedCount > 0) {
      toastManager.info(`✅ ${appliedCount}개 항목에 ${bulkDate} ${bulkTime} 일괄 적용됨`);
    } else {
      toastManager.warning('⚠️ 체크된 항목이 없습니다.');
    }
  });

  // 닫기
  const closeModal = () => overlay.remove();
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeModal(); });
  document.getElementById('indv-schedule-close')?.addEventListener('click', closeModal);
  document.getElementById('indv-schedule-cancel')?.addEventListener('click', closeModal);

  // 저장
  document.getElementById('indv-schedule-save')?.addEventListener('click', () => {
    let savedCount = 0;
    overlay.querySelectorAll('.indv-check').forEach(cb => {
      const idx = parseInt((cb as HTMLElement).dataset.idx || '0');
      const checked = (cb as HTMLInputElement).checked;
      const dateInput = overlay.querySelector(`.indv-date[data-idx="${idx}"]`) as HTMLInputElement;
      const timeInput = overlay.querySelector(`.indv-time[data-idx="${idx}"]`) as HTMLInputElement;
      const item = continuousQueueV2[idx];
      if (!item) return;

      if (checked && dateInput?.value) {
        const timeVal = timeInput?.value || '09:00';
        // ✅ 15분 미래 검증
        const scheduledTime = new Date(`${dateInput.value}T${timeVal}`);
        const minAllowed = new Date(Date.now() + 15 * 60 * 1000);
        if (scheduledTime.getTime() < minAllowed.getTime()) {
          const label = item.value?.substring(0, 15) || `#${idx + 1}`;
          toastManager.error(`❌ "${label}..." 예약 시간이 현재 기준 15분 이후여야 합니다!`);
          return;
        }
        item.publishMode = 'schedule';
        item.scheduleDate = dateInput.value;  // ✅ [2026-03-11 FIX] 'YYYY-MM-DD' 날짜만 저장 (기존: 'YYYY-MM-DDTHH:mm'으로 중복 저장 → 실행 시 이중 합성 버그)
        item.scheduleTime = timeVal;          // 'HH:mm' 시간만 저장
        // ✅ [2026-02-08 FIX] item.interval = 600 제거 — 사용자 설정 간격 유지
        savedCount++;
      } else if (!checked) {
        // Unchecking only removes the schedule — preserve a 'draft' selection.
        item.publishMode = resolvePublishModeAfterScheduleRemoved(item.publishMode);
        item.scheduleDate = undefined;
        item.scheduleTime = undefined;
      }
    });

    toastManager.success(`✅ ${savedCount}개 항목 예약 저장 완료!`);
    renderQueueListV2?.();
    updateScheduleStatusSummary();
    closeModal();
  });

  // ESC
  const handleEsc = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { closeModal(); document.removeEventListener('keydown', handleEsc); }
  };
  document.addEventListener('keydown', handleEsc);
}

// ✅ 전체 보기 모달
function showQueueFullViewModal(): void {
  const modal = document.getElementById('continuous-queue-fullview-modal') as HTMLElement;
  const container = document.getElementById('fullview-queue-container') as HTMLElement;
  if (!modal || !container) return;

  if (continuousQueueV2.length === 0) {
    container.innerHTML = `
      <div style="text-align: center; padding: 3rem 1rem; color: var(--text-muted);">
        <div style="font-size: 3rem; margin-bottom: 1rem;">📭</div>
        <div>큐가 비어있습니다</div>
      </div>
    `;
  } else {
    container.innerHTML = continuousQueueV2.map((item, index) => {
      const intervalText = formatContinuousIntervalLabel(item.interval);

      return `
        <div class="fullview-queue-item" style="background: var(--bg-secondary); border-radius: 12px; padding: 1.25rem; border-left: 5px solid ${statusColors[item.status]}; display: flex; align-items: center; gap: 1.25rem; box-shadow: 0 2px 8px rgba(0,0,0,0.15);">
          <div style="font-weight: 800; color: var(--text-muted); width: 40px; font-size: 1.1rem; text-align: center;">#${index + 1}</div>
          <div style="flex: 1; min-width: 0;">
            <div style="display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.25rem;">
              <span style="font-size: 1.1rem;">${typeIcons[item.type]}</span>
              <div style="font-weight: 700; color: var(--text-strong); font-size: 1rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${item.value}</div>
            </div>
            <div style="font-size: 0.85rem; color: var(--text-muted); display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap;">
              <span style="background: rgba(139, 92, 246, 0.15); color: #a78bfa; padding: 0.15rem 0.5rem; border-radius: 6px; font-size: 0.75rem; font-weight: 600;">${imageSourceNames[item.imageSource] || item.imageSource}</span>
              <span style="background: rgba(16, 185, 129, 0.15); color: #34d399; padding: 0.15rem 0.5rem; border-radius: 6px; font-size: 0.75rem; font-weight: 600;">${publishModeNames[item.publishMode] || '🚀 즉시'}</span>
              <span style="background: rgba(59, 130, 246, 0.15); color: #60a5fa; padding: 0.15rem 0.5rem; border-radius: 6px; font-size: 0.75rem; font-weight: 600;">📂 ${(window as any).categoryNames?.[item.category || 'general'] || item.category || '일반'}</span>
              ${item.realCategoryName ? `<span style="background: rgba(16, 185, 129, 0.1); color: #10b981; padding: 0.15rem 0.5rem; border-radius: 6px; font-size: 0.75rem; font-weight: 600;">🏷️ ${item.realCategoryName}</span>` : ''}
              <span style="background: rgba(245, 158, 11, 0.15); color: #f59e0b; padding: 0.15rem 0.5rem; border-radius: 6px; font-size: 0.75rem; font-weight: 600;">🎯 ${contentModeNames[item.contentMode || 'homefeed'] || '홈판'}</span>
              <span style="background: rgba(139, 92, 246, 0.1); color: #a78bfa; padding: 0.15rem 0.5rem; border-radius: 6px; font-size: 0.75rem; font-weight: 600;">✍️ ${toneAndEndingLabel(toneStyleNames, item.toneStyle || 'professional', '전문적')}</span>
              <span>•</span>
              <span>⏱️ ${intervalText}</span>
              <span>•</span>
              <span style="color: ${statusColors[item.status]}; font-weight: 700;">
                ${item.status === 'pending' ? '⏳ 대기 중' : item.status === 'processing' ? '🔄 진행 중' : item.status === 'completed' ? '✅ 완료' : item.status === 'cancelled' ? '🛑 중지됨' : item.status === 'uncertain' ? '결과 확인 필요' : '⚠️ 실패'}
              </span>
            </div>
            ${(item.ctaType && item.ctaType !== 'none') ? `
              <div style="margin-top: 0.5rem; font-size: 0.8rem; color: #60a5fa; display: flex; align-items: center; gap: 0.5rem;">
                <span>📢 CTA: ${item.ctaType === 'previous-post' ? '이전글' : '커스텀'}</span>
                <span style="opacity: 0.6;">|</span>
                <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${item.ctaUrl}</span>
              </div>
            ` : ''}
          </div>
          <div style="display: flex; gap: 0.5rem;">
            ${item.status === 'pending' ? `
              <button type="button" class="fullview-edit-btn" data-id="${item.id}" style="padding: 0.6rem 1rem; background: var(--bg-tertiary); border: 2px solid var(--border-light); border-radius: 8px; color: var(--text-strong); cursor: pointer; font-size: 0.85rem; font-weight: 600; transition: all 0.2s;">✏️ 수정</button>
              <button type="button" class="fullview-delete-btn" data-id="${item.id}" style="padding: 0.6rem 1rem; background: rgba(239, 68, 68, 0.1); border: 2px solid rgba(239, 68, 68, 0.3); border-radius: 8px; color: #ef4444; cursor: pointer; font-size: 0.85rem; font-weight: 600; transition: all 0.2s;">🗑️ 삭제</button>
            ` : ''}
          </div>
        </div>
      `;
    }).join('');
  }

  // 삭제 버튼 이벤트
  container.querySelectorAll('.fullview-delete-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = (btn as HTMLElement).dataset.id;
      if (confirm('이 항목을 삭제하시겠습니까?')) {
        const idx = continuousQueueV2.findIndex(item => item.id === id);
        if (idx !== -1) continuousQueueV2.splice(idx, 1);
        showQueueFullViewModal();
        renderQueueListV2();
      }
    });
  });

  // 수정 버튼 이벤트
  container.querySelectorAll('.fullview-edit-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = (btn as HTMLElement).dataset.id;
      const item = continuousQueueV2.find(i => i.id === id);
      if (item) {
        // 수정 모달을 띄울 때 전체 보기 모달은 숨기지 않고 위에 띄움
        // fromFullView 옵션을 주어 갱신 가능하게 함
        showEditQueueItemModal(item, { fromFullView: true });
      }
    });
  });

  modal.style.display = 'flex';
}

// ✅ 항목 수정 모달 (상세 설정 모달과 동일한 UI)
// ✅ 통합 항목 수정 모달 (기존 상세 설정 모달 재사용)
function showEditQueueItemModal(item: ContinuousQueueItem, options?: { fromFullView?: boolean }): void {
  const modal = document.getElementById('continuous-settings-modal');
  if (!modal) return;

  // 인덱스 찾기
  const idx = continuousQueueV2.findIndex(i => i.id === item.id);
  if (idx === -1) return;

  (window as any).editingIndex = idx;
  const editingIndexInput = document.getElementById('continuous-settings-editing-index') as HTMLInputElement;
  if (editingIndexInput) editingIndexInput.value = String(idx);

  // 모달 제목 및 버튼 변경
  const titleEl = modal.querySelector('h3');
  if (titleEl) titleEl.innerHTML = `✏️ 항목 수정 (#${idx + 1})`;
  const saveBtn = document.getElementById('continuous-settings-modal-save');
  if (saveBtn) saveBtn.innerHTML = '💾 수정사항 적용';

  // 항목 데이터로 모달 필드 채우기 (null 체크 추가)
  const contentModeEl = document.getElementById('continuous-modal-content-mode') as HTMLSelectElement | null;
  if (contentModeEl) contentModeEl.value = item.contentMode || 'seo';

  const toneStyleEl = document.getElementById('continuous-modal-tone-style') as HTMLSelectElement | null;
  if (toneStyleEl) toneStyleEl.value = item.toneStyle || 'professional';

  const imageSourceEl = document.getElementById('continuous-modal-image-source') as HTMLSelectElement | null;
  if (imageSourceEl) imageSourceEl.value = item.imageSource || getFullAutoImageSource();

  const radio = modal.querySelector(`input[name="continuous-modal-publish-mode"][value="${item.publishMode}"]`) as HTMLInputElement;
  if (radio) {
    radio.checked = true;
    const scheduleContainer = document.getElementById('continuous-modal-schedule-container');
    if (scheduleContainer) scheduleContainer.style.display = item.publishMode === 'schedule' ? 'block' : 'none';
  }

  if (item.scheduleDate) {
    const datePart = item.scheduleDate.split(/[T ]/)[0];
    const timePart = item.scheduleTime || item.scheduleDate.split('T')[1]?.substring(0, 5) || '09:00';
    const scheduleDateEl = document.getElementById('continuous-modal-schedule-date') as HTMLInputElement | null;
    if (scheduleDateEl) scheduleDateEl.value = datePart || '';
    const scheduleTimeEl = document.getElementById('continuous-modal-schedule-time') as HTMLInputElement | null;
    if (scheduleTimeEl) {
      scheduleTimeEl.value = timePart;
      // ✅ [2026-03-29] time24Select UI도 동기화
      setTime24Value('continuous-modal-schedule-time', timePart);
    }
  }

  // 카테고리
  const modalCatInput = document.getElementById('continuous-modal-category-select') as HTMLInputElement;
  const modalCatText = document.getElementById('continuous-modal-category-text');
  if (modalCatInput) modalCatInput.value = item.category || 'general';
  if (modalCatText) modalCatText.textContent = categoryNames[item.category || 'general'] || item.category || '일반';

  // 실제 블로그 카테고리
  const modalRealCat = document.getElementById('continuous-modal-real-category') as HTMLSelectElement;
  if (modalRealCat) {
    if (item.realCategory) {
      modalRealCat.innerHTML = `<option value="${item.realCategory}" selected>${item.realCategoryName || item.realCategory}</option>`;
    } else {
      modalRealCat.innerHTML = '';
    }
  }

  // CTA 및 기타 (null 체크 추가)
  const ctaTypeEl = document.getElementById('continuous-modal-cta-type') as HTMLSelectElement | null;
  if (ctaTypeEl) ctaTypeEl.value = item.ctaType || 'none';

  const ctaUrlEl = document.getElementById('continuous-modal-cta-url') as HTMLInputElement | null;
  if (ctaUrlEl) ctaUrlEl.value = item.ctaUrl || '';

  const ctaTextEl = document.getElementById('continuous-modal-cta-text') as HTMLInputElement | null;
  if (ctaTextEl) ctaTextEl.value = item.ctaText || '';

  // ✅ [2026-04-02] 다중 CTA 항목 복원
  if ((window as any)._setModalCtaItems) {
    if (item.ctas && item.ctas.length > 0) {
      (window as any)._setModalCtaItems(item.ctas);
    } else if (item.ctaUrl || item.ctaText) {
      (window as any)._setModalCtaItems([{ text: item.ctaText || '', link: item.ctaUrl || '' }]);
    } else {
      (window as any)._setModalCtaItems([]);
    }
  }

  // CTA 위치 복원
  const ctaPositionEl = document.getElementById('continuous-modal-cta-position') as HTMLSelectElement | null;
  if (ctaPositionEl) ctaPositionEl.value = item.ctaPosition || 'bottom';

  const thumbnailTextEl = document.getElementById('continuous-modal-include-thumbnail-text') as HTMLInputElement | null;
  if (thumbnailTextEl) thumbnailTextEl.checked = resolvePipelineConfig('continuous').image.thumbnailTextInclude; // [2026-11-03] one key, read on open

  // AI 이미지 생성 옵션 (신규)
  const useAiImageCheck = document.getElementById('continuous-modal-use-ai-image') as HTMLInputElement | null;
  if (useAiImageCheck) useAiImageCheck.checked = item.useAiImage ?? true;

  const createThumbnailCheck = document.getElementById('continuous-modal-create-product-thumbnail') as HTMLInputElement | null;
  if (createThumbnailCheck) createThumbnailCheck.checked = !!item.createProductThumbnail;

  const intervalValueEl = document.getElementById('continuous-modal-interval-value') as HTMLInputElement | null;
  const intervalFields = publishIntervalToFields(item.interval);
  if (intervalValueEl) intervalValueEl.value = String(intervalFields.value);

  const intervalUnitEl = document.getElementById('continuous-modal-interval-unit') as HTMLSelectElement | null;
  if (intervalUnitEl) intervalUnitEl.value = String(intervalFields.unit);

  modal.style.display = 'flex';
}

// ✅ 진행 모달 업데이트 헬퍼
// Clears the modal's image preview (large image + thumb grid) — called at
// batch start and at every item boundary so one post's images never bleed
// into the next post's preview (cp-image-preview-wrap).
function resetContinuousImagePreview(): void {
  const wrap = document.getElementById('cp-image-preview-wrap');
  const grid = document.getElementById('cp-image-grid');
  const main = document.getElementById('cp-image-main') as HTMLImageElement | null;
  if (grid) grid.innerHTML = '';
  if (main) main.removeAttribute('src');
  if (wrap) wrap.style.display = 'none';
}

export function updateContinuousProgressModal(data: {
  title?: string;
  step?: string;
  percentage?: number;
  total?: number;
  success?: number;
  fail?: number;
  log?: string;
}) {
  const modal = document.getElementById('continuous-progress-modal');
  if (!modal) return;

  if (data.title !== undefined) {
    const el = document.getElementById('cp-current-item-info');
    if (el) el.textContent = data.title;
  }
  if (data.step !== undefined) {
    const el = document.getElementById('cp-step-text');
    if (el) el.textContent = data.step;
  }
  if (data.percentage !== undefined) {
    const elP = document.getElementById('cp-percentage');
    const elB = document.getElementById('cp-progress-bar');
    if (elP) elP.textContent = `${Math.round(data.percentage)}%`;
    if (elB) elB.style.width = `${data.percentage}%`;
  }
  if (data.total !== undefined) {
    const el = document.getElementById('cp-total-count');
    if (el) el.textContent = String(data.total);
  }
  if (data.success !== undefined) {
    const el = document.getElementById('cp-success-count');
    if (el) el.textContent = String(data.success);
  }
  if (data.fail !== undefined) {
    const el = document.getElementById('cp-fail-count');
    if (el) el.textContent = String(data.fail);
  }
  if (data.log !== undefined) {
    const el = document.getElementById('cp-detail-log');
    if (el) {
      const now = new Date();
      const timeStr = `[${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}]`;
      // ✅ [2026-03-07] 컬러 코딩 + XSS 방지
      let logColor = '#cbd5e1';
      if (data.log.includes('✅') || data.log.includes('완료') || data.log.includes('성공')) logColor = '#10b981';
      else if (data.log.includes('❌') || data.log.includes('실패') || data.log.includes('오류')) logColor = '#ef4444';
      else if (data.log.includes('⚠️') || data.log.includes('건너뛰기')) logColor = '#f59e0b';
      else if (data.log.includes('🤖') || data.log.includes('AI')) logColor = '#8b5cf6';
      else if (data.log.includes('🚀')) logColor = '#3b82f6';
      const safeLog = data.log.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const newLog = document.createElement('p');
      newLog.style.cssText = 'margin: 0 0 0.5rem 0; font-size: 0.85rem; border-left: 2px solid rgba(59, 130, 246, 0.4); padding-left: 0.5rem;';
      newLog.innerHTML = `<span style="color: #60a5fa; font-weight: 600; margin-right: 0.5rem;">${timeStr}</span> <span style="color: ${logColor}">${safeLog}</span>`;
      el.appendChild(newLog);
      // ✅ [2026-02-15] cp-detail-log DOM 노드 150개 제한 — 무한 성장 방지 (UI 깜빡임 원인)
      while (el.children.length > 150) {
        el.removeChild(el.firstChild!);
      }
      // ✅ [2026-02-15] scrollTop은 rAF로 배치하여 layout thrashing 방지
      requestAnimationFrame(() => { el.scrollTop = el.scrollHeight; });
    }
  }
}

// ✅ 연속 발행 모달 숨기기 (발행은 백그라운드에서 계속 진행)
function hideContinuousProgressModal(): void {
  const modal = document.getElementById('continuous-progress-modal');
  if (modal) {
    modal.style.display = 'none';
    toastManager.info('📂 발행이 백그라운드에서 진행 중입니다. 메인 하단 인디케이터에서 상황을 확인할 수 있습니다.', 4000);
  }
}
(window as any).hideContinuousProgressModal = hideContinuousProgressModal;

// ✅ 인터럽트 가능한 대기 함수
async function waitWithInterrupt(seconds: number): Promise<boolean> {
  const start = Date.now();
  const ms = seconds * 1000;
  while (Date.now() - start < ms) {
    if (!isContinuousMode || (window as any).stopFullAutoPublish) return false; // 중지됨

    // 모달 로그 업데이트 (카운트다운 시각화)
    const remaining = Math.max(0, Math.ceil((ms - (Date.now() - start)) / 1000));
    updateContinuousProgressModal({
      step: '다음 항목 대기 중...',
      log: `⏰ ${remaining}초 후 다음 발행을 시작합니다.`
    });

    await new Promise(resolve => setTimeout(resolve, 500)); // 0.5초마다 체크
  }
  return true;
}

// ✅ 연속 발행 V2 시작
async function startContinuousPublishingV2(): Promise<void> {
  // [2026-08-05] Pro 기능 잠금 — 실제 진입점에서 검사한다.
  //   UI 버튼과 window 전역이 이 함수를 직접 호출하므로, 래퍼에 걸려 있던
  //   기존 게이트는 한 번도 실행되지 않았다.
  if (!(await isContinuousPublishingUnlocked())) return;

  if (_continuousDrainPromise) {
    toastManager.warning('중지한 작업의 종료를 확인 중입니다. 완료될 때까지 재시작을 차단합니다.');
    return;
  }
  if (continuousQueueV2.length === 0) {
    toastManager.warning('발행할 항목이 없습니다. 먼저 항목을 추가해주세요.');
    return;
  }

  // [2026-11-07] Readiness check before anything is touched: a missing agent CLI or an expired login (text engine, or
  //   the Codex image engine) used to fail every item one by one. Not ready -> do not start; a short window offers
  //   "연결하기" (publishStartPreflight). Checked before the failed/stopped items are reset so a refusal changes nothing.
  const preflightItems = continuousQueueV2.filter(
    i => i.status === 'pending' || i.status === 'failed' || i.status === 'processing' || i.status === 'cancelled'
  );
  if (preflightItems.length > 0) {
    const preflightSources = resolvePipelineConfig('continuous').image.textOnlyPublish
      ? []
      : Array.from(new Set(preflightItems.map((item: any) => String(item.imageSource || '').trim() || UnifiedDOMCache.getImageSource())));
    if (!(await publishPreflightEnsureReady({ generator: UnifiedDOMCache.getGenerator(), imageSources: preflightSources }))) {
      appendLog('⛔ 글·이미지 엔진 연결이 필요해 연속발행을 시작하지 않았습니다.');
      return;
    }
  }

  // ✅ [v2.7.20 HOTFIX] 재시작 시 이전 실패/중단 항목 자동 복구
  //   사용자 제보: 20개 중 첫 번째 실패 후 재시작하면 19개부터 시작됨
  //   원인: filter(status='pending')만 처리 → status='failed'/'processing'은 제외
  //   수정: 재시작 시 실패/중단 항목을 'pending'으로 리셋해 재시도 대상에 포함
  // [2026-06-11 FIX] 'cancelled' included too: stop paths mark the in-flight item
  // as 'cancelled', so restart skipped the stopped keyword and resumed from the
  // NEXT one. ("skip next 5" removes items via splice, so this cannot resurrect
  // intentionally skipped items.)
  const recoverableItems = continuousQueueV2.filter(
    i => i.status === 'failed' || i.status === 'processing' || i.status === 'cancelled'
  );
  if (recoverableItems.length > 0) {
    recoverableItems.forEach(i => { i.status = 'pending'; });
    console.log(`[Continuous] 🔄 ${recoverableItems.length}개 실패/중단 항목을 pending으로 리셋 (재시도)`);
    toastManager.info(`이전 실패 ${recoverableItems.length}개 항목을 다시 시도합니다`);
  }
  // [NAVER FULL AUTO] The image-failure breaker counts each post once per RUN (a retry inside the run must
  //   not count twice); a new run starts every item uncounted.
  continuousQueueV2.forEach((queued) => { delete (queued as any)._imgFailCounted; });

  const uncertainItems = continuousQueueV2.filter(i => i.status === 'uncertain');
  if (uncertainItems.length > 0) {
    toastManager.warning(`발행 결과 미확정 ${uncertainItems.length}건은 중복 발행 방지를 위해 자동 재시도하지 않습니다.`);
  }

  const pendingItems = continuousQueueV2.filter(i => i.status === 'pending');
  if (pendingItems.length === 0) {
    toastManager.warning('발행 대기 중인 항목이 없습니다.');
    return;
  }

  // ✅ [v2.8.3] 이미지 엔진 사전 차단 가드 — 연속발행도 동일 정책 (폴백 금지)
  // v2.10.84: dynamic import 제거 — 인라인 빌드에서 silent fail 방지.
  try {
    const textOnlyGuard = resolvePipelineConfig('continuous').image.textOnlyPublish;
    if (!textOnlyGuard) {
      const guardSources = Array.from(new Set(
        pendingItems
          .map((item: any) => String(item.imageSource || '').trim())
          .filter((source: string) => !!source && source !== 'skip' && source !== 'saved')
      ));
      if (guardSources.length === 0) guardSources.push(UnifiedDOMCache.getImageSource());

      for (const guardImageSource of guardSources) {
        const passed = await runOpenAIImageGuard(guardImageSource);
        if (!passed) {
          appendLog(`⛔ 이미지 엔진 사전 가드 차단 — 연속발행 중단 (${guardImageSource})`);
          return;
        }
      }
    }
  } catch (guardErr: any) {
    console.warn('[Continuous] 이미지 엔진 가드 실행 실패 (계속 진행):', guardErr?.message);
  }

  setContinuousModeState(true);

  // ✅ [2026-03-11 FIX] 새 연속발행 시작 시 이전 중지 플래그 초기화
  // resetAfterPublish()에서 리셋을 제거했으므로, 새 발행 시작 지점에서 명시적으로 리셋
  // 이전 중지 후 stopFullAutoPublish=true가 남아있으면 즉시 중단되는 버그 방지
  (window as any).stopFullAutoPublish = false;
  (window as any).stopBatchPublish = false;
  _continuousPublishCount = 0; // ✅ [2026-03-20] 캡차 방지 카운터 리셋
  _consecutiveFailCount = 0;   // ✅ [2026-04-11 FIX] 이전 세션 연속 실패 카운터 잔존 방지
  _captchaFailCount = 0;       // ✅ [2026-04-11 FIX] 이전 세션 캡차 실패 카운터 잔존 방지

  // ✅ [FIX] 새로운 배치 시작 시 날짜가 바뀌었으면 일일 카운터 리셋
  const today = new Date().toDateString();
  if ((startContinuousPublishingV2 as any)._lastRunDate !== today) {
    _dailyPublishCount = 0;
    (startContinuousPublishingV2 as any)._lastRunDate = today;
  }

  // ✅ [2026-01-21] 연속 발행 시작 시 락 강제 해제 (이전 세션 잔여 락 제거)
  clearImageGenerationLocks();
  console.log('[Continuous] 🔓 이미지 생성 락 초기화 완료');

  // ✅ 진행 모달 표시
  const progressModal = document.getElementById('continuous-progress-modal');
  if (progressModal) progressModal.style.display = 'flex';

  // Image preview starts empty each batch (stale previews from the previous
  // run would be misread as this run's images).
  resetContinuousImagePreview();

  // ✅ [v2.7.37] 발행 모달이 닫혀도 다시 띄울 수 있도록 floating 버튼 추가
  //   사용자 보고: "닫기하면 다시 띄울 수 없음". 발행은 백그라운드 진행되지만 진행 보기 불가.
  //   해결: 메인 우상단에 항상 보이는 floating 버튼. 발행 종료 시 자동 제거.
  showProgressFloatingButton();

  // 초기화
  let successCount = 0;
  let failCount = 0;
  const totalCount = pendingItems.length;

  updateContinuousProgressModal({
    total: totalCount,
    success: 0,
    fail: 0,
    percentage: 0,
    step: '준비 중...',
    log: '발행 프로세스를 시작합니다.'
  });

  // UI 업데이트 (기존 인디케이터 등)
  const startBtn = document.getElementById('continuous-start-btn');
  const stopBtn = document.getElementById('continuous-stop-btn');
  const statusIndicator = document.getElementById('continuous-status-indicator');
  const statusText = document.getElementById('continuous-status-text');

  if (startBtn) (startBtn as HTMLElement).style.display = 'none';
  if (stopBtn) (stopBtn as HTMLElement).style.display = 'flex';
  if (statusIndicator) statusIndicator.style.background = '#f59e0b';

  appendLog(`🚀 연속 발행 시작: ${pendingItems.length}개 항목`);

  const publishModeLabels: Record<string, string> = {
    'publish': '즉시발행',
    'draft': '임시저장',
    'schedule': '네이버 예약발행'
  };

  // ✅ [2026-01-28 FIX] localStorage 설정 최우선 적용
  // [Phase 7.1-b] 플로우 시작 시 1회 해석 — 루프 내 per-item 스냅샷과 별도
  const startPipelineCfg = resolvePipelineConfig('continuous');
  const includeThumbnailTextEl = document.getElementById('continuous-include-thumbnail-text') as HTMLInputElement | null;
  const includeThumbnailText = startPipelineCfg.image.thumbnailTextInclude;
  console.log(`[Continuous] 🖼️ 썸네일 텍스트 포함: ${includeThumbnailText} (localStorage 또는 체크박스)`);

  // ✅ [2026-01-21] 배너 자동 생성 체크박스 읽기
  const autoBannerGenerateEl = document.getElementById('continuous-auto-banner-generate') as HTMLInputElement | null;
  const autoBannerGenerate = autoBannerGenerateEl?.checked || false;
  console.log(`[Continuous] 🎨 배너 자동 생성 옵션: ${autoBannerGenerate ? '활성화' : '비활성화'}`);

  // ✅ 카테고리 정보 수집
  const selectedCategory = (document.getElementById('real-blog-category-select') as HTMLSelectElement)?.value || undefined;

  // ✅ [2026-02-09 v2] 연속발행 제목 히스토리 (중복 방지)
  const previousTitles: string[] = [];
  (window as any)._previousTitles = previousTitles;

  // [NAVER FULL AUTO] Each item writes its own content mode into the shared hidden inputs below; put the
  //   user's selection back after the run, or the next one-click full auto silently writes in the last
  //   queue item's mode. The image-failure breaker counts items of THIS run only.
  const continuousContentModeSnapshot = {
    unified: (document.getElementById('unified-content-mode') as HTMLInputElement | null)?.value,
    continuous: (document.getElementById('continuous-content-mode-select') as HTMLSelectElement | null)?.value,
  };
  (window as any).__continuousImgFailStreak = 0;
  let heldForImageReviewCount = 0;

  for (let i = 0; i < continuousQueueV2.length; i++) {
    const item = continuousQueueV2[i];
    // Capture this item's actual destination before asynchronous generation.
    const itemPublicationScope = resolveRendererPublicationScope({ categoryId: item.realCategory || '' });
    // [2026-08-05] 무료 한도 소진 시 즉시 중단.
    //   이전에는 남은 항목마다 PAYWALL로 실패하며 연속 실패 5회를 채워야 멈춰서,
    //   사용자가 "5번 실패했다"로 원인을 오해했다.
    if ((window as any).isPaywallActive?.() === true) {
      appendLog('⛔ 오늘 무료 발행 횟수를 모두 사용해 남은 항목을 중단합니다. Pro로 전환하면 제한 없이 이어서 발행할 수 있어요.');
      stopContinuousMode('manual');
      break;
    }
    if (!isContinuousMode) break;
    if (item.status !== 'pending') continue;

    // [2026-10-09 사장님 승인] 계정이 멈춰 있으면 유료 생성 전에 먼저 본다. NETWORK_WAIT(연결 확인)만 main 의 자동 재확인
    //   (2·5·10분, 최대 3번, 비밀번호 입력 없음)을 기다리고, 다른 멈춤은 기다리지 않고 지금처럼 바로 멈춘다.
    {
      let preflightId = String((document.getElementById('naver-id') as HTMLInputElement | null)?.value || '').trim();
      if (!preflightId) {
        try { preflightId = String((await window.api.getConfig())?.savedNaverId || '').trim(); } catch { /* 아이디를 못 구하면 사전 확인을 건너뛴다. */ }
      }
      preflightId = preflightId.toLowerCase();
      if (preflightId) {
        const safetyApi = (id: string, action: string) => (window.api as any).accountSafety(id, action, undefined, undefined, undefined, 'naver-id');
        let preflightPause = await readAccountPause(safetyApi, preflightId);
        if (preflightPause?.code === 'NETWORK_WAIT') {
          const rechecked = await awaitNetworkWaitRecheck(safetyApi, preflightId,
            (at) => cancellableSleep(Math.max(0, at - Date.now())), appendLog);
          if (rechecked === 'cancelled') break;
          preflightPause = rechecked;
        }
        if (preflightPause) {
          appendLog(`⏹️ 계정 확인이 필요해 연속발행을 멈춥니다: ${preflightPause.label}`);
          void showAccountPauseModal({ code: preflightPause.code }, { naverId: preflightId });
          stopContinuousMode('manual');
          break;
        }
      }
    }

    // [Phase 7.1-b] Per-item snapshot — settings changed mid-run apply from
    // the NEXT post, never mid-post (design §2.2).
    const itemPipelineCfg = resolvePipelineConfig('continuous');
    // [NAVER FULL AUTO] Image policy from the settings the queue always used: the image settings window
    //   (이미지 전략 · 소제목 이미지 선택) and the "썸네일 텍스트 포함" checkbox. The writing mode
    //   (item.contentMode) is not an input: an SEO post still gets homefeed images.
    const itemImagePolicy = resolveFullAutoImagePolicyFromPipeline(itemPipelineCfg, {
      thumbnailTextInclude: includeThumbnailText,
    });
    let itemImageRun: any = null;
    // Shopping (affiliate) keeps its own reference-image pipeline; a local folder is the user's own photos.
    const itemUsesImageRunner = item.contentMode !== 'affiliate' && item.imageSource !== 'local-folder';
    item.fullAutoStage = 'writing';
    item.imageProgress = undefined;
    item.imageReviewReasons = undefined;

    const currentIdx = successCount + failCount + 1;
    const progress = ((currentIdx - 0.5) / totalCount) * 100;

    item.status = 'processing';
    // ✅ [2026-02-15] rAF로 배치하여 발행 루프 중 UI 깜빡임 방지
    requestAnimationFrame(() => renderQueueListV2());

    updateContinuousProgressModal({
      title: `${item.value.substring(0, 30)}${item.value.length > 30 ? '...' : ''}`,
      step: '콘텐츠 생성 중...',
      log: `[${currentIdx}/${totalCount}] AI가 콘텐츠를 생성하고 있습니다.`,
      percentage: progress
    });

    // Per-post image preview reset. Continuous generates one image per IPC
    // call (index always 0), so the bridge cannot tell posts apart — the item
    // loop is the only reliable post boundary.
    resetContinuousImagePreview();

    // ✅ [2026-03-07 FIX] 전역 상태 완전 초기화 — resetAfterPublish()와 동일 수준
    // 이전 발행 데이터 잔존으로 인한 상품 불일치/이미지 오염/콘텐츠 타입 오류 방지
    try {
      // ImageManager 초기화 — clearAll 없으면 clear 폴백
      if (typeof ImageManager !== 'undefined') {
        if (typeof ImageManager.clearAll === 'function') ImageManager.clearAll();
        else if (typeof ImageManager.clear === 'function') ImageManager.clear();
      }
      // ✅ [FIX] 이미지 blob URL 메모리 해제 — 장시간 연속발행 시 메모리 누수 방지
      try { revokeAllImageDataUrls(); } catch (e) { console.warn('[Continuous] revokeAllImageDataUrls failed:', e); }
      // 이미지 전역 변수 초기화
      (window as any).generatedImages = [];
      (window as any).imageManagementGeneratedImages = [];
      (window as any).collectedImages = [];
      (window as any).crawledImages = [];
      (window as any).headingImageMap = new Map();
      (window as any).selectedThumbnail = null;
      (window as any).manualThumbnailPath = null;
      // [2026-09-22] 위 두 이름은 아무도 쓰지 않는 유령. 발행이 실제로 읽는 건 window.thumbnailPath 다.
      (window as any).thumbnailPath = null;
      (window as any).selectedThumbnailImage = null;
      // 콘텐츠 전역 변수 초기화
      (window as any).currentStructuredContent = null;
      currentStructuredContent = null;
      currentPostId = null;
      (window as any).currentHeadings = [];
      (window as any).currentKeyword = '';
      (window as any).currentTitle = '';
      (window as any).currentSourceUrl = '';
      // 콘텐츠 생성에 영향을 주는 전역 옵션 초기화
      (window as any)._keywordTitleOptions = null;
      (window as any)._toneOverride = null;
      (window as any).selectedContentType = null;
      // 배너/썸네일 프리셋 초기화
      (window as any).customBannerPath = null;
      (window as any).continuousPresetThumbnail = null;
      (window as any).continuousPresetThumbnailPath = null;
      // ✅ [2026-03-11 FIX] stopFullAutoPublish 리셋 제거
      // 기존: 매 항목마다 false로 리셋 → 중지 버튼 클릭 후에도 플래그 무효화
      // 수정: 리셋하지 않음. fullAutoFlow.ts L278에서 연속발행 모드가 아닐 때만 리셋함.
      // (window as any).stopFullAutoPublish = false; // ❌ 삭제: 중지 버튼 무효화 방지
      console.log(`[Continuous] 🧹 항목 #${currentIdx} 전역 상태 초기화 완료 (20+개 변수)`);
    } catch (e) {
      console.warn('[Continuous] 상태 초기화 중 오류 (무시 가능):', e);
    }


    try {
      const modeLabel = publishModeLabels[item.publishMode] || '즉시발행';
      appendLog(`📝 처리 중: ${item.value.substring(0, 40)}... (${modeLabel})`);

      if (statusText) statusText.textContent = `발행 중... (${currentIdx}/${totalCount})`;

      // ✅ [2026-03-07 FIX] 콘텐츠 모드 UI 동기화 — isShoppingConnectModeActive()가 DOM을 읽으므로
      // 항목별 contentMode를 UI에 반영해야 올바른 SEO 제목/리뷰형 분기 동작
      try {
        const contentModeEl = document.getElementById('unified-content-mode') as HTMLInputElement;
        if (contentModeEl) contentModeEl.value = item.contentMode || 'seo';
        const continuousContentModeEl = document.getElementById('continuous-content-mode-select') as HTMLSelectElement;
        if (continuousContentModeEl) continuousContentModeEl.value = item.contentMode || 'seo';
      } catch (e) { /* DOM sync 실패 무시 */ }

      // ✅ [v1.4.56] 항목별 customPrompt DOM 동기화
      // [2026-09-08] 두 가지를 고친다.
      //   1) 주입 대상: 파이프라인이 실제로 먼저 읽는 것은 hidden #custom-prompt-input 이다
      //      (#unified-custom-prompt 는 화면에 뜨지 않는 죽은 폴백). 둘 다 맞춰 둔다.
      //   2) custom 모드 조건 제거: 개인 프롬프트는 전 모드에서 수집되는데(2970줄) 주입만
      //      custom 으로 잠겨 있어, 다른 모드 항목은 큐의 값이 아니라 메인 폼에 남은 값으로
      //      발행되고 있었다 — 항목별 값이 조용히 무시되던 자리다.
      try {
        const promptEls = [
          document.getElementById('custom-prompt-input') as HTMLTextAreaElement | null,
          document.getElementById('unified-custom-prompt') as HTMLTextAreaElement | null,
        ].filter(Boolean) as HTMLTextAreaElement[];
        const itemPrompt = String(item.customPrompt || '').trim();
        promptEls.forEach((el) => { el.value = itemPrompt; });
        if (itemPrompt) {
          console.log(`[Continuous] ✏️ customPrompt 동기화 (${item.contentMode || 'seo'} 모드, ${itemPrompt.length}자)`);
        }
      } catch (e) { /* customPrompt sync 실패 무시 */ }

      // ✅ [v1.4.56] business 모드 window._businessInfo 동기화
      try {
        if (item.contentMode === 'business' && item.businessInfo) {
          (window as any)._businessInfo = item.businessInfo;
          console.log(`[Continuous] 🏢 businessInfo 동기화: ${item.businessInfo.name || 'unknown'}`);
        }
      } catch (e) { /* businessInfo sync 실패 무시 */ }

      // 콘텐츠 생성
      // ✅ [v2.7.77] 글마다 URL 자동 수집 + 부족분 AI 옵션 주입
      const urlAutoCollect = !!(item as any).urlAutoCollect;
      const fillGapWithAI = !!(item as any).fillGapWithAI;
      if (urlAutoCollect && item.type === 'url') {
        (window as any)._publishForceOptions = {
          sourceUrl: String(item.value || '').split('\n')[0].trim(),
          fillGapWithAI,
        };
        console.log(`[Continuous] 🔗 URL 자동 수집 ON — sourceUrl=${(window as any)._publishForceOptions.sourceUrl.slice(0,60)}, fillgap=${fillGapWithAI}`);
      } else {
        (window as any)._publishForceOptions = null;
      }

      // ✅ [2026-04-03 FIX] withStopCheck 래퍼: 중지 버튼 즉시 반응 (AI API 15분 대기 중에도)
      // [2026-11-24] A finished article is never written again (stop window continue / restart / retry). A writing stop
      //   (limit / login / model) opens the stop window: same engine, another engine, or stop here with the queue left in place.
      if ((item as any)._resumeArticle) {
        (window as any).currentStructuredContent = (item as any)._resumeArticle;
        currentStructuredContent = (item as any)._resumeArticle;
        appendLog('♻️ 멈추기 전에 만들어 둔 글을 그대로 씁니다. 글은 다시 쓰지 않습니다.');
      } else {
        const textEngineNow = (document.querySelector('input[name="primaryGeminiTextModel"]:checked') as HTMLInputElement | null)?.value || UnifiedDOMCache.getGenerator();
        await generationStopRunStage('text', textEngineNow,
          continuousStopContext(item as any, continuousQueueV2 as any, () => undefined, `${currentIdx}/${totalCount}번째 글 · 글 쓰는 중`), async () => {
            (window as any).currentStructuredContent = null;
            currentStructuredContent = null;
            if (item.type === 'url') {
              const customKeyword = item.customKeyword || '';
              // ✅ [2026-01-21] 다중 URL 지원: 메인 URL + additionalUrls 합치기
              let combinedUrls = item.value;
              if (item.additionalUrls && item.additionalUrls.length > 0) {
                combinedUrls = [item.value, ...item.additionalUrls].join('\n');
                console.log(`[Continuous] 📚 다중 URL 사용: ${1 + item.additionalUrls.length}개 소스`);
              }
              await withStopCheck(generateContentFromUrl(combinedUrls, customKeyword, item.toneStyle, true, item.contentMode, item.category));
            } else {
              // ✅ [2026-02-13] V2 큐: 키워드 제목 옵션 적용
              setKeywordTitleOptionsFromItem(item.value, item.keywordAsTitle, item.keywordTitlePrefix);
              await withStopCheck(generateContentFromKeywords(item.customTitle || '', item.value, item.toneStyle, true, item.contentMode, item.category));
            }
          });
      }
      // ✅ [v2.7.77] 다음 항목에 영향 없도록 정리
      (window as any)._publishForceOptions = null;

      if (!isContinuousMode) break;

      // 발행 실행
      const structuredContent = (window as any).currentStructuredContent;
      // ✅ [2026-03-07 FIX] 콘텐츠 유효성 검증 — 이전 항목 잔존 데이터 방지
      if (structuredContent && structuredContent.selectedTitle) {
        // ✅ [2026-03-15 FIX] URL이 keyword로 사용되는 것을 방지
        // item.value가 URL이면 keyword로 사용하지 않음 (제목/이미지에 URL이 각인되는 버그 수정)
        const rawExpectedKeyword = item.customKeyword || item.value || '';
        const expectedKeyword = /^https?:\/\//i.test(rawExpectedKeyword) ? '' : rawExpectedKeyword;
        const generatedTitle = String(structuredContent.selectedTitle || '');
        if (expectedKeyword && expectedKeyword.length >= 2) {
          const tokens = expectedKeyword.split(/[\s,]+/).filter((t: string) => t.length >= 2);
          const titleLower = generatedTitle.toLowerCase();
          const hasMatch = tokens.length === 0 || tokens.some((t: string) => titleLower.includes(t.toLowerCase()));
          if (!hasMatch) {
            console.warn(`[Continuous] ⚠️ 상품 혼선 감지: expected="${expectedKeyword}", got="${generatedTitle}"`);
            appendLog(`⚠️ 상품 불일치 감지 — "${expectedKeyword.substring(0, 20)}" 요청, "${generatedTitle.substring(0, 30)}" 생성됨. 재생성 시도...`);
            try {
              // ✅ [2026-03-11 FIX] 콘텐츠 재생성 전 중지 체크
              if (!isContinuousMode) {
                appendLog('⏹️ 콘텐츠 재생성 전 중지 요청 감지');
                break;
              }
              (window as any).currentStructuredContent = null;
              currentStructuredContent = null;
              (window as any)._keywordTitleOptions = null;
              // ✅ [2026-04-03 FIX] 재생성에도 withStopCheck 적용
              if (item.type === 'url') {
                await withStopCheck(generateContentFromUrl(item.value, expectedKeyword, item.toneStyle, true, item.contentMode, item.category));
              } else {
                setKeywordTitleOptionsFromItem(item.value, item.keywordAsTitle, item.keywordTitlePrefix);
                await withStopCheck(generateContentFromKeywords(item.customTitle || '', item.value, item.toneStyle, true, item.contentMode, item.category));
              }
              const retried = (window as any).currentStructuredContent;
              if (retried && retried.selectedTitle) {
                appendLog(`✅ 재생성 완료: "${retried.selectedTitle.substring(0, 30)}..."`);
              }
            } catch (retryErr) {
              appendLog(`⚠️ 재생성 실패 — 원본으로 진행: ${(retryErr as Error).message}`);
            }
          }
        }
      }
      // 재생성 후 최신 structuredContent 다시 참조
      const finalStructuredContent = (window as any).currentStructuredContent;
      if (!finalStructuredContent || !finalStructuredContent.selectedTitle) {
        throw new Error('콘텐츠 생성에 실패했습니다 (본문이 비어있음). 이 항목을 건너뛰고 다음으로 넘어갑니다.');
      }
      if (finalStructuredContent) {
        // [NAVER FULL AUTO] This is the "final text" point (title / H2 / body fixed); images come next.
        //   It used to say "블로그 발행 중" here, before the images, and the percentage then went backwards.
        item.fullAutoStage = 'content-ready';
        (item as any)._resumeArticle = finalStructuredContent;
        updateContinuousProgressModal({
          step: '최종 글 확정',
          log: `[${currentIdx}/${totalCount}] 제목·소제목·본문을 확정했습니다. 이 글 기준으로 이미지를 만듭니다.`,
          percentage: (currentIdx / totalCount) * 100 - 20
        });

        // ✅ 연속발행: 사용자 지정 제목/키워드가 있으면 최종 제목을 강제 세팅
        applyContinuousTitleOverrides(item, finalStructuredContent);

        // ✅ [2026-02-09 v2] 생성된 제목을 히스토리에 추가 (다음 발행 시 중복 방지)
        if (finalStructuredContent.selectedTitle) {
          previousTitles.push(finalStructuredContent.selectedTitle);
          // Cap previousTitles to prevent prompt size inflation over long runs
          if (previousTitles.length > 50) previousTitles.splice(0, previousTitles.length - 50);
          (window as any)._previousTitles = previousTitles;
          console.log(`[Continuous] 📝 제목 히스토리 누적: ${previousTitles.length}개`);
        }

        // ✅ [2026-03-07 FIX] 이미지 건너뛰기 조건 확장
        // 'skip': 이미지 없이 발행, 'saved': 저장된 이미지 사용 (AI 생성 불필요)
        // "글만 발행" / "이미지 없음" stay the master off switch (650원 과금 제보) even for an item queued with
        //   "소제목 전체"; [NAVER FULL AUTO] the row then shows "이미지 없음(설정)" instead of a plan it will not run.
        const skipImages = item.imageSource === 'skip'
          || item.imageSource === 'saved'
          || itemPipelineCfg.image.textOnlyPublish
          || itemPipelineCfg.image.headingImageMode === 'none';
        if (skipImages) {
          item.imageProgress = { done: 0, planned: 0 };
        }
        if (!skipImages) {
          item.fullAutoStage = 'images';
          requestAnimationFrame(() => renderQueueListV2());
          updateContinuousProgressModal({
            step: '이미지 생성 중...',
            log: `[${currentIdx}/${totalCount}] 이미지를 생성/수집하고 있습니다.`,
            percentage: (currentIdx / totalCount) * 100 - 15
          });

          try {
            // ✅ [2026-02-24 FIX] 서론이 있으면 썸네일 섹션을 맨 앞에 별도 추가
            // 썸네일(index 0)은 소제목이 아닌 별도 항목 → odd/even 필터링이 정확히 동작
            const rawHeadings = finalStructuredContent.headings || [];
            const headings = finalStructuredContent.introduction
              ? [{ title: finalStructuredContent.selectedTitle || '🖼️ 썸네일', content: finalStructuredContent.introduction, isThumbnail: true, isIntro: true }, ...rawHeadings]
              : rawHeadings;

            // ✅ [2026-01-21] 연속 발행: 이미지 생성 전 락 강제 해제 (이전 글 락 잔여 방지)
            clearImageGenerationLocks();

            // ✅ [2026-01-28] 이미지 설정 전역 적용 (localStorage에서 읽음)
            // ✅ [2026-05-18] getSubImageMode가 엔진명을 'ai'로 정규화 — 키 충돌 mismatch 해결
            const scSubImageMode = itemPipelineCfg.shopping.subImageMode;
            const isCollectedMode = item.contentMode === 'affiliate' && scSubImageMode === 'collected';
            const isShoppingAiMode = item.contentMode === 'affiliate' && scSubImageMode === 'ai';

            // ✅ [2026-03-07 FIX] 쇼핑커넥트 수집 이미지 모드일 때 AI 이미지 생성 완전 스킵
            // executeFullAutoFlow의 isCollectedMode 로직(L332-440)이 수집 이미지를 직접 처리함
            let generatedImgs: any[] = [];
            if (isCollectedMode) {
              appendLog('📷 쇼핑커넥트 수집 이미지 모드 — AI 이미지 생성을 건너뜁니다.');
              console.log('[Continuous] 📷 수집 이미지 모드: generateImagesForAutomation 스킵 → executeFullAutoFlow에서 처리');
              updateContinuousProgressModal({
                step: '수집 이미지 사용 중...',
                log: `[${currentIdx}/${totalCount}] 수집된 상품 이미지를 사용합니다.`,
              });
            } else {
              // ✅ [2026-03-12 FIX] thumbnailOnly / headingImageMode=none 체크
              // 이 모드들에서는 generateImagesForAutomation을 건너뛰고
              // fullAutoFlow의 전용 썸네일/thumbnailOnly 로직에 위임
              // [NAVER FULL AUTO] Items on the shared image runner use their own frozen H2 scope (thumbnail
              //   included even in "썸네일만"); the legacy delegation below stays for shopping / local folder.
              const _headingImageMode = itemUsesImageRunner
                ? itemImagePolicy.sections.headingImageMode
                : itemPipelineCfg.image.headingImageMode;
              // Continuous publishing follows headingImageMode only — the
              // legacy 'thumbnailOnly' checkbox key is full-auto-scoped, and a
              // stale 'true' here forced thumbnail-only publishes.
              const _thumbnailOnly = !itemUsesImageRunner && _headingImageMode === 'thumbnail-only';

              if (_thumbnailOnly) {
                appendLog('📷 썸네일만 생성 모드 — 소제목 이미지 생성을 건너뜁니다.');
                console.log('[Continuous] 📷 thumbnailOnly=true: generateImagesForAutomation 스킵 → fullAutoFlow 전용 썸네일에 위임');
              } else if (_headingImageMode === 'none') {
                appendLog('🚫 이미지 없이 모드 — 이미지 생성을 건너뜁니다.');
                console.log('[Continuous] 🚫 headingImageMode=none: generateImagesForAutomation 스킵');
              } else if (item.imageSource === 'local-folder') {
                // ✅ [2026-03-23 REFACTOR] 연속발행 local-folder: 공통 함수로 통합
                // ✅ [2026-03-23 FIX] 동적 import → window 전역 호출 (require is not defined 에러 수정)
                const loadLocalFolderWithFallback = (window as any).loadLocalFolderWithFallback;
                if (!loadLocalFolderWithFallback) throw new Error('loadLocalFolderWithFallback 함수가 아직 로드되지 않았습니다');
                const lfResult = await loadLocalFolderWithFallback({
                  headings,
                  postTitle: finalStructuredContent.selectedTitle,
                  onLog: (msg: string) => appendLog(msg),
                  aiFallbackFn: generateImagesForAutomation,
                  aiOptions: {
                    stopContext: continuousStopContext(item as any, continuousQueueV2 as any, () => finalStructuredContent, `${currentIdx}/${totalCount}번째 글 · 이미지`),
                    headingImageMode: itemPipelineCfg.image.headingImageMode,
                    fallbackProvider: resolveImageProviderFallback(),
                    stopCheck: () => !isContinuousMode,
                    allowThumbnailText: includeThumbnailText,
                  },
                });
                generatedImgs = lfResult.images;
              } else if (itemUsesImageRunner) {
                // [NAVER FULL AUTO] Same runner as the one-click full auto: FINAL article → thumbnail + one
                //   image per H2 in scope, per-slot results, publish decision. A failed slot no longer
                //   aborts the item (and its paid article) — it is held for review below.
                appendLog(`🖼️ 이미지 전략: ${describeFullAutoImagePolicy(itemImagePolicy)} (글쓰기 모드: ${item.contentMode || 'seo'})`);
                const imageRun = await runFullAutoImages({
                  article: finalStructuredContent,
                  provider: item.imageSource,
                  policy: itemImagePolicy,
                  costPerImageKrw: studioEngineCostKrw(item.imageSource),
                  onStage: (stage: any) => {
                    item.imageProgress = { done: Math.max(0, Number(stage?.index || 1) - 1), planned: Number(stage?.total || 0) };
                    updateContinuousProgressModal({ step: describeFullAutoImageStage(stage) });
                    requestAnimationFrame(() => renderQueueListV2());
                  },
                  baseOptions: {
                    stopContext: continuousStopContext(item as any, continuousQueueV2 as any, () => finalStructuredContent, `${currentIdx}/${totalCount}번째 글 · 이미지`),
                    imageModel: itemPipelineCfg.image.imageModel,
                    fallbackProvider: resolveImageProviderFallback(),
                    stopCheck: () => !isContinuousMode,
                    onProgress: (msg: string) => {
                      appendLog(msg);
                      updateContinuousProgressModal({ log: msg });
                    },
                  },
                }, generateImagesForAutomation);
                generatedImgs = imageRun.images;
                itemImageRun = imageRun;
                item.imageProgress = { done: imageRun.readiness.summary.done, planned: imageRun.readiness.summary.planned };
                appendLog(`💰 ${imageRun.costLine}`);
              } else {
                // ✅ [2026-02-20 FIX] structuredContent에서 수집 이미지 우선 참조
                // 전역 배열은 line 6780에서 초기화되므로 비어있음 → structuredContent.collectedImages 우선
                const collectedImgs = (finalStructuredContent?.collectedImages?.length > 0
                  ? finalStructuredContent.collectedImages
                  : (window as any).imageManagementGeneratedImages || (window as any).generatedImages || []);

                const shoppingCollectedImgs = isShoppingAiMode ? collectedImgs : undefined;
                const shoppingReference = isShoppingAiMode
                  ? resolveShoppingRepresentativeReference(shoppingCollectedImgs)
                  : { representative: null, referenceUrl: '', images: [] };
                const representativeImagePath = isShoppingAiMode
                  ? await resolveUsableShoppingReferenceSource(
                      shoppingReference.representative,
                      window.api.checkFileExists,
                    ) || undefined
                  : undefined;
                const effectiveImageSource = isShoppingAiMode
                  ? itemPipelineCfg.shopping.aiImageEngine
                  : item.imageSource;

                generatedImgs = await generateImagesForAutomation(
                  effectiveImageSource,
                  headings,
                  finalStructuredContent.selectedTitle,
                  {
                    stopContext: continuousStopContext(item as any, continuousQueueV2 as any, () => finalStructuredContent, `${currentIdx}/${totalCount}번째 글 · 이미지`),
                    headingImageMode: itemPipelineCfg.image.headingImageMode,
                    imageModel: isShoppingAiMode
                      ? itemPipelineCfg.shopping.aiImageModel
                      : itemPipelineCfg.image.imageModel,
                    fallbackProvider: resolveImageProviderFallback(),
                    stopCheck: () => !isContinuousMode,
                    onProgress: (msg: string) => {
                      appendLog(msg);
                      // 진행 모달에 로그 업데이트 (너무 빈번하면 생략 가능)
                      const modalLog = document.getElementById('continuous-progress-log');
                      if (modalLog) modalLog.textContent = msg;
                    },
                    allowThumbnailText: isShoppingAiMode ? false : includeThumbnailText,
                    thumbnailTextInclude: isShoppingAiMode ? false : includeThumbnailText,
                    isShoppingConnect: item.contentMode === 'affiliate',
                    collectedImages: isShoppingAiMode ? shoppingReference.images : shoppingCollectedImgs,
                    referenceImagePath: representativeImagePath,
                  }
                );
              }
            }

            if (!isContinuousMode) break;

            // 전역 변수 설정 (executeUnifiedAutomation에서 사용)
            (window as any).generatedImages = generatedImgs;

            // ImageManager에도 동기화 (필요시)
            try {
              if (typeof ImageManager !== 'undefined') {
                ImageManager.clearAll(); // ✅ [2026-03-29 FIX] clear→clearAll (currentStructuredContent도 초기화)
                if (headings.length > 0) ImageManager.setHeadings(headings);

                generatedImgs.forEach((img: any) => {
                  const h = img.heading || finalStructuredContent.selectedTitle;
                  if (h) ImageManager.addImage(h, img);
                });
                // ✅ [2026-02-12 P1 FIX #7] syncGlobalImagesFromImageManager 호출
                syncGlobalImagesFromImageManager();
              }
            } catch (e) {
              console.warn('[Continuous] ImageManager 동기화 실패:', e);
            }
            // Image stage succeeded — reset the consecutive-failure breaker.
            // [NAVER FULL AUTO] A runner item whose every slot failed did not succeed (counted below).
            if (!itemImageRun || itemImageRun.readiness.summary.done > 0) {
              (window as any).__continuousImgFailStreak = 0;
            }

          } catch (imgErr) {
            if (imgErr instanceof GstopHaltedError) throw imgErr;
            console.error('[Continuous] 이미지 생성 실패:', imgErr);
            // Circuit breaker: two posts failing image generation in a row
            // means a persistent cause (provider/session/quota) — stop the run
            // loudly instead of silently grinding every queued post.
            // [NAVER FULL AUTO] Count POSTS, not attempts: the one retry of the same post used to be the
            //   "second failure" and one bad post stopped every post queued after it.
            const alreadyCountedThisItem = (item as any)._imgFailCounted === true;
            (item as any)._imgFailCounted = true;
            const imgFailStreak = alreadyCountedThisItem
              ? ((window as any).__continuousImgFailStreak || 0)
              : (((window as any).__continuousImgFailStreak || 0) + 1);
            (window as any).__continuousImgFailStreak = imgFailStreak;
            if (imgFailStreak >= 2) {
              (window as any).stopFullAutoPublish = true;
              (window as any).__continuousImgFailStreak = 0;
              appendLog(`⛔ 이미지 생성이 ${imgFailStreak}개 글 연속 실패 — 같은 원인 반복으로 판단해 연속발행을 중단합니다. 원인: ${(imgErr as Error).message?.substring(0, 160)}`);
              updateContinuousProgressModal({
                log: '⛔ 이미지 생성 연속 실패 — 연속발행 중단 (원인 해결 후 다시 시작하세요)'
              });
            }
            // v2.7.5: OPENAI_ORG_VERIFY_REQUIRED 태그 감지 → 친절 안내 모달
            const errMsgRaw = (imgErr as Error).message || '';
            if (errMsgRaw.includes('OPENAI_ORG_VERIFY_REQUIRED')) {
              showOpenAIOrgVerifyModal();
            }
            appendLog(`❌ 이미지 생성 실패: ${errMsgRaw}`);
            // ✅ [2026-04-03 FIX] 이미지 실패해도 글은 저장 — AI 글 생성 비용 보존
            try {
              saveGeneratedPostFromData(finalStructuredContent, [], {
                category: item.category || selectedCategory,
                toneStyle: item.toneStyle,
                ctaText: item.ctaText || '',
                ctaLink: item.ctaUrl || '',
              });
              appendLog(`💾 이미지 없이 글만 저장되었습니다. (재사용 가능)`);
            } catch (saveErr) {
              console.warn('[Continuous] 실패 글 저장 오류:', saveErr);
            }
            updateContinuousProgressModal({
              log: `❌ 이미지 생성 실패로 이 항목을 건너뜁니다: ${(imgErr as Error).message}`
            });
            throw new Error(`이미지 생성 실패: ${(imgErr as Error).message}`);
          }
        }

        // [NAVER FULL AUTO] Publish decision for this reservation: CONTENT_READY + IMAGE_READY = AUTO_PUBLISH.
        //   Otherwise the article and its good images are saved, the item is marked "이미지 검토 필요" and
        //   NOT published, and the queue moves on — one post never blocks the other four.
        if (itemImageRun) {
          const itemDecision = recheckFullAutoDecisionBeforePublish(itemImageRun, finalStructuredContent);
          if (itemDecision.decision !== 'AUTO_PUBLISH') {
            holdContinuousItemForImageReview(item, itemImageRun, itemDecision, finalStructuredContent, {
              category: item.category || selectedCategory,
              progressLabel: `[${currentIdx}/${totalCount}]`,
            });
            heldForImageReviewCount++;
            requestAnimationFrame(() => renderQueueListV2());
            if ((window as any).stopFullAutoPublish) {
              stopContinuousMode('manual');
              break;
            }
            continue;
          }
          item.fullAutoStage = 'images-ready';
        }

        // ✅ [2026-01-23 FIX] 생성된 글 목록에 저장 (다중계정 발행과 동일한 방식으로 통일)
        // 이미지 생성 후에 저장해야 이미지도 함께 저장됨
        const generatedImgsForSave = (window as any).generatedImages || [];
        const savedPostId = saveGeneratedPostFromData(finalStructuredContent, generatedImgsForSave, {
          category: item.category || selectedCategory,
          toneStyle: item.toneStyle,
          ctaText: item.ctaText || '',
          ctaLink: item.ctaUrl || '',
        });
        if (savedPostId) {
          currentPostId = savedPostId;
          console.log(`[Continuous] 💾 글 저장 완료 (postId: ${savedPostId}, 이미지: ${generatedImgsForSave.length}개)`);
        }

        const formData = {
          postId: savedPostId,
          mode: 'full-auto',
          generator: UnifiedDOMCache.getGenerator(),
          structuredContent: finalStructuredContent,
          // [SPEC-STABILITY-2026 R4] Hand the images generated above to
          // fullAutoFlow explicitly (window.generatedImages is filled right
          // after generation in this iteration). Without this field its entry
          // wipes ImageManager/globals and REGENERATES every heading — the
          // double-generation that burned 237 paid images in a day (S4).
          imageManagementImages: (Array.isArray((window as any).generatedImages) && (window as any).generatedImages.length > 0)
            ? (window as any).generatedImages
            : undefined,
          imageSource: skipImages ? 'skip' : item.imageSource,
          skipImages,
          imageStyle: itemPipelineCfg.image.imageStyle,
          headingImageMode: itemUsesImageRunner ? itemImagePolicy.sections.headingImageMode : itemPipelineCfg.image.headingImageMode,
          imageRatio: itemPipelineCfg.image.imageRatio,
          thumbnailImageRatio: itemPipelineCfg.image.thumbnailImageRatio,
          subheadingImageRatio: itemPipelineCfg.image.subheadingImageRatio,
          scSubImageMode: itemPipelineCfg.shopping.subImageMode,
          scAIImageEngine: itemPipelineCfg.shopping.aiImageEngine,
          publishMode: item.publishMode || 'publish', // ✅ [2026-04-11 FIX] undefined 방지
          // ✅ [2026-03-11 FIX] scheduleDate + scheduleTime → 'YYYY-MM-DD HH:mm' 정규화
          // 방어 로직: scheduleDate에 T나 공백으로 시간이 포함되어 있어도 날짜만 추출 후 scheduleTime과 합성
          scheduleDate: item.publishMode === 'schedule' && item.scheduleDate
            ? (() => {
                const datePart = item.scheduleDate!.split(/[T ]/)[0]; // 'YYYY-MM-DD'
                const timePart = item.scheduleTime
                  || item.scheduleDate!.split(/[T ]/)[1]  // scheduleDate에 포함된 시간 폴백
                  || '09:00';                                // 최종 기본값
                return `${datePart} ${timePart}`;
              })()
            : undefined,
          scheduleType: item.scheduleType || 'naver-server',
          includeThumbnailText,
          keywords: item.customKeyword,
          // ✅ [2026-03-20 FIX] CTA 필드 매핑 — 3개 필드의 역할 구분:
          //   ctaLink: executeBlogPublishing에서 CTA 버튼 렌더링에 사용
          //   ctaUrl:  autoLinkPreviousPost에서 자동검색 스킵 판단에 사용
          //   previousPostUrl: 네이버 에디터의 "이전글 엮기" UI 기능에 사용
          // ctaType='previous-post'일 때: 3개 필드 모두 이전글 URL로 통일
          // ⚠️ URL 유효성 검증: http(s)로 시작하는 URL만 세팅 (빈 문자열/undefined 방지)
          ctaLink: item.ctaType === 'previous-post' && item.previousPostUrl?.startsWith('http')
            ? item.previousPostUrl   // 체이닝된 이전글 URL → CTA 버튼에도 반영
            : item.ctaUrl,           // 기존 커스텀 CTA URL
          ctaText: item.ctaType === 'previous-post' && item.previousPostUrl
            ? (item.previousPostTitle && !item.ctaText?.startsWith('📖') ? `📖 추천 글: ${item.previousPostTitle}` : item.ctaText)
            : item.ctaText,
          // ✅ ctaType에 따른 skipCta 및 ctas 설정 (다중 CTA + 위치 지원)
          // [2026-10-13] Rows the user typed win over a stale 'none' type; per-row position (if any) is kept.
          skipCta: item.ctaType === 'none' && !(Array.isArray(item.ctas) && item.ctas.length > 0),
          ctas: Array.isArray(item.ctas) && item.ctas.length > 0
            ? item.ctas.map(c => ({ link: c.link, text: c.text || '자세히 보러가기', position: (c as { position?: string }).position || item.ctaPosition || 'bottom' }))
            : (item.ctaType === 'custom' && item.ctaUrl ? [{
                link: item.ctaUrl,
                text: item.ctaText || '자세히 보러가기',
                position: item.ctaPosition || 'bottom'
              }] : undefined),
          ctaPosition: item.ctaPosition || 'bottom',
          category: item.category || selectedCategory, // ✅ [2026-01-22 FIX] 연속발행 항목의 콘텐츠 카테고리 우선 사용 (CTA 이전글 찾기용)
          blogId: itemPublicationScope.blogId,
          categoryId: itemPublicationScope.categoryId,
          categoryName: item.realCategoryName, // ✅ [2026-02-03 FIX] 네이버 블로그 카테고리 이름 전달
          contentMode: item.contentMode, // ✅ 콘텐츠 모드 추가
          affiliateLink: item.affiliateLink, // ✅ 제휴 링크 추가
          keepBrowserOpen: true, // ✅ 연속발행 시 항상 브라우저 세션 유지
          autoBannerGenerate, // ✅ [2026-01-21] 배너 자동 생성 옵션
          customBannerPath: (window as any).customBannerPath || undefined, // ✅ [2026-02-19] 커스텀 배너 경로 추가
          // ✅ [2026-02-09 FIX] ctaType 전달 — 이전글 자동 검색 조건에 필수
          ctaType: item.ctaType || 'none',
          // ✅ [2026-03-20 FIX] ctaUrl: autoLinkPreviousPost 자동검색 스킵 판단용
          ctaUrl: item.ctaType === 'previous-post' && item.previousPostUrl
            ? item.previousPostUrl
            : (item.ctaUrl || undefined),
          // ✅ previousPostUrl: 네이버 에디터 "이전글 엮기" UI에 사용
          previousPostUrl: item.previousPostUrl || undefined,
          previousPostTitle: item.previousPostTitle || undefined,
          // Continuous publishing derives thumbnail-only from headingImageMode
          // (the legacy checkbox key is full-auto-scoped).
          thumbnailOnly: itemUsesImageRunner
            ? itemImagePolicy.sections.scope === 'none'
            : itemPipelineCfg.image.headingImageMode === 'thumbnail-only',
        };

        // ✅ [2026-03-11 FIX] 발행 실행 직전 최종 중지 체크 — 어떤 발행 모드든 반드시 적용
        if (!isContinuousMode || (window as any).stopFullAutoPublish) {
          appendLog('⏹️ 발행 전 중지 요청 감지 — 이 항목을 건너뜁니다.');
          throw new UserCancelledError();
        }

        // Reassert both continuous states immediately before the shared
        // full-auto flow. A stale modal must not cancel this handoff after
        // Flow has already completed its images.
        setContinuousModeState(true);
        const preparedImageCount = Array.isArray((window as any).generatedImages)
          ? (window as any).generatedImages.length
          : 0;
        appendLog(`✅ ${skipImages ? '텍스트 콘텐츠' : `이미지 ${preparedImageCount}장`} 준비 완료. 네이버 로그인 및 발행 단계로 이동합니다.`);
        updateContinuousProgressModal({
          step: '네이버 로그인 준비 중...',
          log: `[${currentIdx}/${totalCount}] 발행 브라우저로 작업을 넘기고 있습니다.`,
          percentage: Math.max(0, (currentIdx / totalCount) * 100 - 5),
        });

        // ✅ [2026-04-03 FIX] withStopCheck 래퍼: 발행 중에도 중지 즉시 반응
        (item as any)._publishStarted = true;
        item.fullAutoStage = 'publishing';
        requestAnimationFrame(() => renderQueueListV2());
        const scopedFormData = applyPreviousPostPolicy(formData, loadAllGeneratedPosts(), itemPublicationScope);
        await withStopCheck(executeUnifiedAutomation(scopedFormData), { kind: 'publish' });

        // [2026-07-02 FIX] 발행 실패를 '완료'로 오보하던 버그 차단.
        //   executeUnifiedAutomation은 내부 withErrorHandling이 모든 에러를 삼키고 정상
        //   반환한다(never throws) — 따라서 바로 아래 `item.status = 'completed'`의
        //   "throw 안 함 == 성공" 가정이 항상 참이 되어, 실제 발행 실패
        //   (EDITOR_NOT_READY / POST_CONTENT_APPLIED)도 완료로 찍혔다.
        //   _lastPublishOutcome는 assertAutomationPublishResult(즉시=concrete post URL,
        //   예약=success===true) 통과 후에만 'success'로 세팅되는 실측 성공 신호이므로,
        //   이것으로 판정한다. 미확인이면 throw → 아래 catch로 라우팅되어 기존
        //   재시도(1회)→failed 처리와 상태 정리 경로를 그대로 탄다.
        if ((window as any)._lastPublishOutcome !== 'success') {
          const failure = (window as any)._lastPublishFailure;
          if (failure) throw createQueuePublishError(failure);
          throw new Error('발행 완료가 확인되지 않았습니다 (발행 결과 미확인). 작성중/임시저장/블로그홈 상태를 완료로 처리하지 않습니다.');
        }
      }

      item.status = 'completed';
      continuousStopClear(item as any);
      delete (item as any)._publishStarted;
      // Memory hygiene: drop heavy payload references after success.
      // Queue length is preserved for progress and retry tracking,
      // but the LLM/image/links payload is freed so 1000-queue runs do not retain
      // hundreds of MB of completed items. Callers only check status afterwards.
      (item as any).structuredContent = undefined;
      (item as any).collectedImages = undefined;
      (item as any).additionalUrls = undefined;
      successCount++;
      _consecutiveFailCount = 0; // ✅ 성공 시 연속 실패 카운터 리셋
      _captchaFailCount = 0;     // ✅ [2026-03-23] 성공 시 캡차 실패 카운터도 리셋
      appendLog(`✅ 완료: ${item.value.substring(0, 30)}... (${modeLabel})`);

      // Resolve history afresh for each item; completed posts never overwrite another item's explicit selection.

      updateContinuousProgressModal({
        success: successCount,
        step: '발행 완료',
        log: '성공적으로 발행되었습니다.',
        percentage: (currentIdx / totalCount) * 100
      });

    } catch (error) {
      const errMsg = (error as Error).message || '';
      const publishWasDispatched = (window as any)._publishAutomationDispatched === true;

      // [2026-11-24] "여기서 멈추기" / a run nobody can be asked: the post waits at its place (article and finished images stay on
      //   the item and in the saved record), finished posts stay "completed", the next start continues from this post.
      if (error instanceof GstopHaltedError) {
        item.status = 'pending';
        appendLog(`⏸️ ${error.info.stage === 'text' ? '글 쓰기' : '이미지'} 단계에서 멈췄습니다. 만든 글·이미지는 그대로 두었어요. 다시 시작하면 이 글부터 이어서 합니다.`);
        updateContinuousProgressModal({ step: '멈춤 — 이어서 발행할 수 있어요', log: errMsg, percentage: (currentIdx / totalCount) * 100 });
        stopContinuousMode('manual');
        break;
      }

      // ✅ [2026-04-11 FIX] instanceof + 메시지 텍스트 양쪽으로 사용자 취소 판별
      // 이미지 생성/콘텐츠 생성 등 하위 모듈에서 일반 Error로 취소를 throw하는 경우 대응
      const isUserCancelled = error instanceof UserCancelledError
        || errMsg.includes('취소했습니다')
        || errMsg.includes('취소됨');
      if (isUserCancelled || !isContinuousMode || (window as any).stopFullAutoPublish) {
        item.status = resolveInterruptedPublishStatus(
          Boolean((item as any)._publishStarted && publishWasDispatched),
          'cancelled',
        );
        delete (item as any)._publishStarted;
        appendLog(`⏹️ 사용자 중지 → 발행을 종료합니다.`);
        // ✅ [2026-04-11 FIX] 중지 시에도 메모리 정리 — 이미지/콘텐츠 잔존으로 다음 발행 오염 방지
        try {
          if (typeof ImageManager !== 'undefined' && typeof ImageManager.clearAll === 'function') {
            ImageManager.clearAll();
          }
          try { revokeAllImageDataUrls(); } catch (e) { /* ignore */ }
          (window as any).currentStructuredContent = null;
          (window as any).generatedImages = [];
          (window as any).imageManagementGeneratedImages = [];
          (window as any).headingImageMap = new Map();
          if (typeof clearImageGenerationLocks === 'function') clearImageGenerationLocks();
          console.log('[Continuous] 🧹 중지 후 상태 정리 완료');
        } catch (cleanupErr) {
          console.warn('[Continuous] 중지 후 상태 정리 오류 (무시):', cleanupErr);
        }
        updateContinuousProgressModal({
          step: '사용자 중지',
          log: '사용자가 발행을 중지했습니다.',
          percentage: (currentIdx / totalCount) * 100
        });
        break;
      }

      // ✅ [2026-03-21] 실패 후 전역 상태 정리 (다음 시도 오염 방지)
      // ✅ [2026-03-29 FIX] ImageManager.clearAll() 추가 — imageMap 잔존으로 다음 항목 오염 방지
      try {
        if (typeof ImageManager !== 'undefined' && typeof ImageManager.clearAll === 'function') {
          ImageManager.clearAll();
        }
        // ✅ [FIX] 이미지 blob URL 메모리 해제 — 장시간 연속발행 시 메모리 누수 방지
        try { revokeAllImageDataUrls(); } catch (e) { console.warn('[Continuous] revokeAllImageDataUrls failed:', e); }
        (window as any).currentStructuredContent = null;
        (window as any).generatedImages = [];
        (window as any).imageManagementGeneratedImages = [];
        (window as any).headingImageMap = new Map();
        if (typeof clearImageGenerationLocks === 'function') clearImageGenerationLocks();
        console.log('[Continuous] 🧹 실패 후 상태 정리 완료 (ImageManager + 전역 변수)');
      } catch (cleanupErr) {
        console.warn('[Continuous] 상태 정리 오류 (무시):', cleanupErr);
      }

      // The account is paused (login, challenge, protection, connection, wrong account, unknown outcome):
      // the next post would only fail the same way after paying for its content, so the queue stops here.
      // [2026-10-09 사장님 승인] 연결 확인 멈춤은 대기열을 세우지 않는다 — 다음 글을 만들기 전에 위 사전 확인이 자동 재확인을 기다린다.
      if (extractAccountStopCode(error) === 'NETWORK_WAIT') {
        // [2026-10-09] 마지막 성공 뒤 첫 번째만 넘긴다. 로그인은 살아 있는데 글쓰기만 매번 실패하면(326~332 사례)
        //   글마다 유료 생성만 버리게 되므로, 연속 두 번째부터는 아래 기존 분기로 지금처럼 대기열을 멈춘다.
        if (_consecutiveFailCount < 1) {
          item.status = resolveInterruptedPublishStatus(Boolean((item as any)._publishStarted && publishWasDispatched), 'failed');
          delete (item as any)._publishStarted;
          failCount++;
          _consecutiveFailCount++;
          appendLog(`⏸️ 연결 확인이 필요해 이 글은 실패로 남기고, 다음 글 전에 로그인 상태를 자동으로 다시 확인합니다: ${errMsg}`);
          continue;
        }
      }

      if (requiresAccountStop(error)) {
        item.status = resolveInterruptedPublishStatus(Boolean((item as any)._publishStarted && publishWasDispatched), 'failed');
        delete (item as any)._publishStarted;
        failCount++;
        appendLog(`⏹️ 계정 확인이 필요해 연속발행을 멈춥니다: ${errMsg}`);
        if ((error as any).refusedBeforeStart) appendLog('ℹ️ 이 글은 네이버에 전달되기 전에 거절되어, 다시 시작하면 처음부터 재시도합니다.');
        appendLog('ℹ️ 화면에 열린 안내 창에서 네이버 로그인·본인확인을 마친 뒤 [확인 후 재개]를 누르고 다시 시작하세요.');
        // Already shown by the publish step; the panel is idempotent, so this only covers a stop that surfaced elsewhere.
        void showAccountPauseModal(error);
        updateContinuousProgressModal({ step: '계정 확인 필요 — 중단', log: errMsg, percentage: (currentIdx / totalCount) * 100 });
        stopContinuousMode('manual');
        break;
      }

      // Sent to Naver but the result is unknown: never retried (duplicate risk), but still counted as a failure
      // and followed by the normal publish interval instead of jumping straight to the next post.
      const outcomeUncertain = Boolean((item as any)._publishStarted && publishWasDispatched);
      if (outcomeUncertain) {
        item.status = resolveInterruptedPublishStatus(true, 'failed');
        delete (item as any)._publishStarted;
        appendLog(`⚠️ 발행 호출 이후 결과를 확정하지 못했습니다. 중복 발행 방지를 위해 자동 재시도하지 않습니다.`);
        updateContinuousProgressModal({
          step: '발행 결과 확인 필요',
          log: `네이버 블로그에서 "${item.value.substring(0, 30)}"의 발행 여부를 확인해주세요.`,
          percentage: (currentIdx / totalCount) * 100,
        });
      }

      if ((item as any)._publishStarted) {
        delete (item as any)._publishStarted;
        appendLog('⚠️ 네이버 자동화 호출 전에 발행 준비가 중단되었습니다. 중복 위험이 없어 1회 재시도합니다.');
      }

      _consecutiveFailCount++;

      // ✅ [2026-03-21] 재시도 중간에 사용자가 중지 눌렀을 수 있으므로 재확인
      if (!isContinuousMode || (window as any).stopFullAutoPublish) {
        item.status = 'cancelled' as any;
        appendLog(`⏹️ 사용자 중지 → 발행을 종료합니다.`);
        break;
      }

      // ✅ [2026-04-08 FIX] 재시도 불가능한 에러 판별 — 사용자 입력 부족은 재시도 의미 없음
      const isInputError = errMsg.includes('본문 정보가 없습니다') ||
        errMsg.includes('키워드 또는 초안') ||
        errMsg.includes('콘텐츠를 추출할 수 없습니다') ||
        errMsg.includes('제목이 없습니다') ||
        errMsg.includes('본문 내용이 없습니다') ||
        errMsg.includes('API 키가 설정되지 않았습니다') ||
        errMsg.includes('라이선스');

      // ✅ [2026-03-21] 1회 재시도 (아이템별 _retryCount로 무한루프 완벽 방지)
      // 단, 사용자 입력 오류는 재시도 없이 즉시 실패 처리
      const retryCount = (item as any)._retryCount || 0;
      if (retryCount < 1 && !isInputError && !outcomeUncertain) {
        (item as any)._retryCount = retryCount + 1;
        appendLog(`⚠️ 실패: ${errMsg} — 15초 후 1회 재시도합니다... (${retryCount + 1}/1)`);
        updateContinuousProgressModal({
          step: '실패 → 재시도 중...',
          log: `오류: ${errMsg} → 15초 후 재시도`,
          percentage: (currentIdx / totalCount) * 100
        });
        item.status = 'pending';
        // ✅ [2026-04-03 FIX] cancellableSleep: 대기 중에도 중지 버튼 즉시 반응
        const wasCancelled = await cancellableSleep(15000);
        if (wasCancelled) {
          item.status = 'cancelled' as any;
          appendLog('⏹️ 재시도 대기 중 중지 요청 감지');
          break;
        }
        i--; // 같은 인덱스 재시도 (단, _retryCount로 최대 1회 보장)
        continue;
      }

      // 2회 이상 실패: 건너뛰고 다음으로
      if (!outcomeUncertain) item.status = 'failed';
      failCount++;
      // ✅ _consecutiveFailCount는 리셋하지 않음 — 성공 시에만 리셋 (line 3660)
      appendLog(`❌ 실패 (건너뜀): ${errMsg}`);
      appendLog(`ℹ️ 다음 항목으로 자동 넘어갑니다.`);

      updateContinuousProgressModal({
        fail: failCount,
        step: '실패 → 다음 항목으로 이동',
        log: `오류: ${errMsg}`,
        percentage: (currentIdx / totalCount) * 100
      });

      // ✅ [2026-03-23] 캡차 관련 실패 감지 → 장기 쿨다운 적용
      const isCaptchaError = errMsg.includes('캡차') || errMsg.includes('captcha') ||
        errMsg.includes('CAPTCHA') || errMsg.includes('자동입력 방지') ||
        errMsg.includes('보안문자') || errMsg.includes('로그인에 실패');
      if (isCaptchaError) {
        _captchaFailCount++;
        const captchaCooldown = _captchaFailCount >= 2 ? CAPTCHA_LONG_COOLDOWN_SEC : CAPTCHA_COOLDOWN_SEC;
        appendLog(`🚨 캡차/로그인 관련 실패 감지! (${_captchaFailCount}회) → ${Math.round(captchaCooldown/60)}분 장기 쿨다운 적용`);
        appendLog(`💡 이 시간 동안 네이버 세션이 안정화됩니다.`);
        updateContinuousProgressModal({
          step: `🧊 캡차 쿨다운 (${Math.round(captchaCooldown/60)}분)`,
          log: `캡차 감지 → ${Math.round(captchaCooldown/60)}분 대기 중...`
        });
        const waitOk = await waitWithInterrupt(captchaCooldown);
        if (!waitOk) break;
      }

      // ✅ [2026-03-21] 연속 실패 시 전체 중단 (_consecutiveFailCount 전용 카운터 사용) — 임계값 5회로 상향
      if (_consecutiveFailCount >= 5) {
        appendLog(`🚨 연속 ${_consecutiveFailCount}회 실패 → 안전을 위해 발행을 중단합니다. (일시적 오류가 아닌 지속 장애로 판단)`);
        appendLog(`💡 해결: API 키, 네트워크, AI 설정을 점검해주세요.`);
        updateContinuousProgressModal({
          step: '🚨 연속 실패로 중단',
          log: `연속 ${_consecutiveFailCount}회 실패 → 자동 중단. 설정 확인 필요.`
        });
        // ✅ [2026-04-11 FIX] stopContinuousMode 호출로 UI/상태 정리
        // break만 하면 isContinuousMode=true로 남아 "모든 작업 완료" 메시지가 잘못 표시됨
        stopContinuousMode('manual');
        break;
      }
    }

    // ✅ [2026-02-15] rAF로 배치하여 발행 루프 중 UI 깜빡임 방지
    requestAnimationFrame(() => renderQueueListV2());

    // ✅ [2026-03-20] 안전 발행 간격 적용 (캡차 방지)
    // 예약 발행(네이버 서버)은 네이버가 지정 시간에 발행하므로 봇 감지와 무관 → 간격 스킵
    const nextPending = continuousQueueV2.find(it => it.status === 'pending');
    if (nextPending && isContinuousMode) {
      const isScheduleMode = item.publishMode === 'schedule';
      if (isScheduleMode) {
        // 예약 발행도 앱 내부에서는 콘텐츠/이미지 생성과 네이버 로그인 작업이 이어지므로 안전 간격 적용
        _continuousPublishCount++;
        const rawInterval = Number(item.interval);
        const safeResult = getSafePublishInterval(rawInterval, _continuousPublishCount);
        const safeWait = safeResult.interval;
        safeResult.logs.forEach(msg => appendLog(msg));
        appendLog(`⏰ 예약 발행 모드 → 생성/로그인 보호를 위해 ${safeWait}초(${Math.round(safeWait/60)}분) 후 다음 항목 처리...`);
        const waitOk = await waitWithInterrupt(safeWait);
        if (!waitOk) break;
      } else {
        // 즉시 발행: 안전 간격 적용 (캡차 방지)
        _continuousPublishCount++;
        const rawInterval = Number(item.interval);
        const safeResult = getSafePublishInterval(rawInterval, _continuousPublishCount);
        const safeWait = safeResult.interval;
        if (rawInterval < SAFE_PUBLISH_MIN_INTERVAL_SEC) {
          appendLog(`⚠️ 캡차 방지: 발행 간격 ${rawInterval}초 → ${safeWait}초(${Math.round(safeWait/60)}분)로 자동 조정`);
        }
        // ✅ [2026-03-29 FIX] 캡차방지 상세 로그 출력 (Enhanced 큐와 동일)
        safeResult.logs.forEach(msg => appendLog(msg));
        appendLog(`⏰ 다음 발행까지 ${safeWait}초(${Math.round(safeWait/60)}분) 대기... (발행#${_continuousPublishCount}, ${_continuousPublishCount % COOLDOWN_EVERY_N === 0 ? '🧊 쿨다운 포함' : '일반 대기'})`);
        const waitOk = await waitWithInterrupt(safeWait);
        if (!waitOk) break;
      }
    }
  }

  // [2026-11-24] The engine picked "for this run only" in the stop window ends with the run.
  void generationStopEndRun();

  // [NAVER FULL AUTO] Give the one-click full auto back the writing mode the user selected.
  try {
    const unifiedModeEl = document.getElementById('unified-content-mode') as HTMLInputElement | null;
    if (unifiedModeEl && typeof continuousContentModeSnapshot.unified === 'string') unifiedModeEl.value = continuousContentModeSnapshot.unified;
    const continuousModeEl = document.getElementById('continuous-content-mode-select') as HTMLSelectElement | null;
    if (continuousModeEl && typeof continuousContentModeSnapshot.continuous === 'string') continuousModeEl.value = continuousContentModeSnapshot.continuous;
  } catch { /* DOM restore is best-effort */ }
  requestAnimationFrame(() => renderQueueListV2());

  // 완료 처리
  if (isContinuousMode) {
    setContinuousModeState(false);
    if (startBtn) (startBtn as HTMLElement).style.display = 'flex';
    if (stopBtn) (stopBtn as HTMLElement).style.display = 'none';
    if (statusIndicator) statusIndicator.style.background = '#10b981';
    if (statusText) statusText.textContent = '발행 완료';

    const heldSummary = heldForImageReviewCount > 0 ? `, ${heldForImageReviewCount}개 이미지 검토 필요(발행 안 함)` : '';
    updateContinuousProgressModal({
      step: '🎉 모든 작업 완료',
      log: `총 ${totalCount}개 중 ${successCount}개 성공, ${failCount}개 실패${heldSummary}`,
      percentage: 100
    });

    appendLog('✅ 모든 연속 발행 완료!');
    toastManager.success(`모든 발행이 완료되었습니다! (성공: ${successCount}, 실패: ${failCount}${heldForImageReviewCount > 0 ? `, 이미지 검토 ${heldForImageReviewCount}` : ''})`);

    // ✅ [2026-01-29 개선] 발행 완료 후 전체 상태 초기화
    _consecutiveFailCount = 0; // ✅ [2026-04-11 FIX] 완료 후 연속 실패 카운터 리셋
    _captchaFailCount = 0;     // ✅ [2026-04-11 FIX] 완료 후 캡차 실패 카운터 리셋
    try {
      console.log('[Continuous] 🧹 발행 완료 → 전체 상태 초기화...');

      // ✅ 통합 초기화 함수 호출
      if (typeof (window as any).resetAfterPublish === 'function') {
        (window as any).resetAfterPublish();
      }

      // 추가 정리: 연속발행 특화 상태
      (window as any).imageManagementGeneratedImages = [];
      (window as any).continuousPresetThumbnail = null;
      (window as any).continuousPresetThumbnailPath = null;

      // ImageManager 초기화
      if (typeof ImageManager !== 'undefined') {
        ImageManager.clearAll(); // ✅ [2026-03-29 FIX] clear→clearAll (currentStructuredContent도 초기화)
      }

      // ✅ [2026-04-11 FIX] 완료된 항목의 동적 속성 정리 — 메모리 누적 방지
      continuousQueueV2.forEach((item: any) => {
        delete item._retryCount;
      });

      console.log('[Continuous] ✅ 전체 상태 초기화 완료 → 새 발행 준비 완료');
    } catch (memErr) {
      console.warn('[Continuous] 상태 초기화 중 오류:', memErr);
    }

    // 3초 후 모달 자동 닫기 (사용자가 결과를 볼 수 있게)
    setTimeout(() => {
      const modal = document.getElementById('continuous-progress-modal');
      if (modal) modal.style.display = 'none';
    }, 4000);
  }
}
(window as any).startContinuousPublishingV2 = startContinuousPublishingV2;

// ✅ 다음 5개 건너뛰기
function skipNextFiveItemsV2(): void {
  if (continuousQueueV2.length === 0) {
    toastManager.warning('대기열이 비어있습니다.');
    return;
  }

  // pending 상태인 항목 중 앞에서 5개 제거
  let removedCount = 0;
  for (let i = 0; i < continuousQueueV2.length && removedCount < 5; i++) {
    if (continuousQueueV2[i].status === 'pending') {
      continuousQueueV2.splice(i, 1);
      i--; // 인덱스 조정
      removedCount++;
    }
  }

  if (removedCount > 0) {
    toastManager.success(`${removedCount}개 항목을 건너뛰었습니다.`);
    renderQueueListV2();
  } else {
    toastManager.warning('건너뛸 대기 중인 항목이 없습니다.');
  }
}
(window as any).skipNextFiveItemsV2 = skipNextFiveItemsV2;
(window as any).stopContinuousMode = stopContinuousMode;

export function startContinuousModeEnhanced(queue: typeof continuousPublishQueue): void {
  void refreshPublishIntervalSetting();   // 최소 발행 간격 설정 반영 (실패해도 권장값 60분)
  continuousPublishQueue = [...queue];
  setContinuousModeState(true);
  // ✅ [2026-03-11 FIX] 새 연속발행 시작 시 이전 중지 플래그 초기화
  (window as any).stopFullAutoPublish = false;
  (window as any).stopBatchPublish = false;
  _continuousPublishCount = 0; // ✅ [2026-03-20] 캡차 방지 카운터 리셋
  _consecutiveFailCount = 0;   // ✅ [2026-04-11 FIX] 이전 세션 연속 실패 카운터 잔존 방지
  _captchaFailCount = 0;       // ✅ [2026-04-11 FIX] 이전 세션 캡차 실패 카운터 잔존 방지
  processNextInQueueEnhanced();
}

async function processNextInQueueEnhanced(): Promise<void> {
  if (!isContinuousMode || continuousPublishQueue.length === 0) {
    if (continuousPublishQueue.length === 0) {
      appendLog('✅ 모든 연속 발행 완료!');
      stopContinuousMode('complete');
    }
    return;
  }

  const item = continuousPublishQueue.shift();
  if (!item) return;

  const remaining = continuousPublishQueue.length;
  appendLog(`📝 [${remaining + 1}개 남음] ${item.type === 'url' ? 'URL' : '키워드'}: ${item.value.substring(0, 50)}...`);

  try {
    if (item.type === 'url') {
      // URL 기반 발행 (suppressModal: true)
      await generateContentFromUrl(item.value, undefined, item.toneStyle, true);
    } else if (item.type === 'keyword') {
      // 키워드 기반 발행 (suppressModal: true)
      // ✅ [2026-02-13] Enhanced 큐: 연속발행 체크박스에서 직접 읽기 (하위 호환)
      const enhancedKeywordAsTitle = (document.getElementById('continuous-keyword-as-title') as HTMLInputElement)?.checked || false;
      const enhancedKeywordTitlePrefix = (document.getElementById('continuous-keyword-title-prefix') as HTMLInputElement)?.checked || false;
      setKeywordTitleOptionsFromItem(item.value, enhancedKeywordAsTitle, enhancedKeywordTitlePrefix);
      await generateContentFromKeywords('', item.value, item.toneStyle, true);
    }

    // 콘텐츠 생성 후 발행
    const structuredContent = (window as any).currentStructuredContent;
    if (structuredContent) {
      await executeContinuousPublish(structuredContent, item.publishMode, item.scheduleDate);
    }

    appendLog(`✅ 발행 완료: ${item.value.substring(0, 30)}...`);
  } catch (error) {
    appendLog(`❌ 발행 실패: ${(error as Error).message}`);
  }

  // ✅ [2026-03-20] 안전 발행 간격 적용 (캡차 방지)
  // 예약 발행도 앱 내부 콘텐츠/이미지 생성과 로그인 작업이 이어지므로 안전 대기 적용
  if (continuousPublishQueue.length > 0) {
    // ✅ [2026-05-23 FIX C1] 스케줄 블록 예외 시 큐 유실 방지
    // getSafePublishInterval/DOM 접근이 throw하면 _enhancedQueueTimer가 설정되지 않아
    // 남은 큐 항목이 영구 정지 → 안전 폴백 간격으로 다음 항목을 반드시 예약한다.
    try {
      const isScheduleMode = item?.publishMode === 'schedule';
      if (isScheduleMode) {
        _continuousPublishCount++;
        const intervalValEl = document.getElementById('continuous-interval-value') as HTMLInputElement;
        const intervalUnitEl = document.getElementById('continuous-interval-unit') as HTMLSelectElement;
        const userInterval = (parseInt(intervalValEl?.value || '7') || 7) * (parseInt(intervalUnitEl?.value || '60') || 60);
        const result = getSafePublishInterval(userInterval, _continuousPublishCount);
        appendLog(`⏰ 예약 발행 모드 → 생성/로그인 보호를 위해 ${result.interval}초(${Math.round(result.interval/60)}분) 후 다음 항목 처리...`);
        // [v2.10.110] ID 보관 — stopContinuousMode에서 clearTimeout
        _enhancedQueueTimer = setTimeout(() => { _enhancedQueueTimer = null; processNextInQueueEnhanced(); }, result.interval * 1000);
      } else {
        // 🛡️ [끝판왕] 사용자 가시 로그 + 안전 간격 적용
        // ✅ [2026-04-01 FIX] 존재하지 않는 'continuous-interval-seconds' 대신 실제 UI 요소 참조
        const intervalValEl = document.getElementById('continuous-interval-value') as HTMLInputElement;
        const intervalUnitEl = document.getElementById('continuous-interval-unit') as HTMLSelectElement;
        const userInterval = (parseInt(intervalValEl?.value || '7') || 7) * (parseInt(intervalUnitEl?.value || '60') || 60);
        _continuousPublishCount++;
        const result = getSafePublishInterval(userInterval, _continuousPublishCount);

        // 🛡️ 캡차 방지 레이어 상세 로그 출력 (사용자에게 보임)
        appendLog(``);
        appendLog(`═══ 🛡️ 끝판왕 캡차방지 [발행#${_continuousPublishCount}] ═══`);
        result.logs.forEach(msg => appendLog(msg));
        appendLog(`══════════════════════════════`);

        // [v2.10.110] ID 보관 — stopContinuousMode에서 clearTimeout
        _enhancedQueueTimer = setTimeout(() => { _enhancedQueueTimer = null; processNextInQueueEnhanced(); }, result.interval * 1000);
      }
    } catch (scheduleError) {
      // 스케줄 계산 실패 — 큐를 멈추지 않고 안전 폴백 간격으로 다음 항목 처리
      const fallbackInterval = getImageAwareSafePublishFloorSec();
      appendLog(`⚠️ 발행 간격 계산 오류 — 안전 폴백(${fallbackInterval}초) 후 다음 항목 처리: ${(scheduleError as Error).message}`);
      _enhancedQueueTimer = setTimeout(() => { _enhancedQueueTimer = null; processNextInQueueEnhanced(); }, fallbackInterval * 1000);
    }
  } else {
    appendLog('✅ 모든 연속 발행 완료!');
    stopContinuousMode('complete');
  }
}

// ✅ 연속 발행 실행 (발행 모드 지원)
export async function executeContinuousPublish(structuredContent: any, publishMode: string, scheduleDate?: string): Promise<void> {
  // [Phase 7.1-b] Per-publish snapshot (this function handles one post).
  const pipelineCfg = resolvePipelineConfig('continuous');
  // ✅ 사용자 설정 이미지 소스 가져오기 (리뉴얼 모달: select 우선, 구형 UI: radio fallback)
  const imageSourceSelect = document.getElementById('continuous-image-source-select') as HTMLSelectElement | null;
  const imageSourceRadio = document.querySelector('input[name="continuous-image-source"]:checked') as HTMLInputElement | null;
  const imageSource = imageSourceSelect?.value || imageSourceRadio?.value || getFullAutoImageSource();
  // ✅ [2026-03-07 FIX] 이미지 건너뛰기 조건 확장
  const skipImages = imageSource === 'skip'
    || imageSource === 'saved'
    || pipelineCfg.image.textOnlyPublish
    || pipelineCfg.image.headingImageMode === 'none';

  // ✅ 연속발행: 썸네일 텍스트 포함 옵션
  const includeThumbnailTextEl = document.getElementById('continuous-include-thumbnail-text') as HTMLInputElement | null;
  const includeThumbnailText = resolvePipelineConfig('continuous').image.thumbnailTextInclude; // [2026-11-03] one key

  console.log(`[Continuous] 이미지 소스: ${imageSource}, 이미지 건너뛰기: ${skipImages}, 썸네일 텍스트 포함: ${includeThumbnailText}`);

  const formData = {
    mode: 'full-auto',
    generator: UnifiedDOMCache.getGenerator(), // ✅ [2026-02-22 FIX] perplexity 지원
    toneStyle: (document.getElementById('unified-tone-style') as HTMLInputElement)?.value || 'friendly',
    structuredContent,
    imageSource: skipImages ? 'skip' : imageSource,
    skipImages,
    publishMode, // publish, draft, schedule
    scheduleDate,
    includeThumbnailText,
    categoryName: UnifiedDOMCache.getRealCategoryName(), // ✅ [2026-02-11 FIX] 카테고리 이름(text) 전달 — value(번호) 아닌 name으로 발행 모달에서 매칭
    // ✅ [2026-03-23 FIX] Enhanced 연속발행에서도 이미지 설정 명시적 전달 (localStorage 폴백 의존 제거)
    // [Phase 7.1-b] 진입점 1회 해석 스냅샷 사용
    imageStyle: pipelineCfg.image.imageStyle,
    headingImageMode: pipelineCfg.image.headingImageMode,
    imageRatio: pipelineCfg.image.imageRatio,
    thumbnailImageRatio: pipelineCfg.image.thumbnailImageRatio,
     subheadingImageRatio: pipelineCfg.image.subheadingImageRatio,
     scSubImageMode: pipelineCfg.shopping.subImageMode,
     scAIImageEngine: pipelineCfg.shopping.aiImageEngine,
   };

  await executeUnifiedAutomation(formData);
}

// API 키 및 풀오토 발행 테스트 함수들
export async function testApiKeysAndFullAuto() {
  console.log('[Test] API 키 및 풀오토 발행 테스트 시작');

  try {
    // 1. 현재 설정된 API 키들 확인
    const config = await window.api.getConfig();
    console.log('[Test] 현재 설정:', {
      'gemini-api-key': config['gemini-api-key'] ? '설정됨' : '없음',
      'openai-api-key': config['openai-api-key'] ? '설정됨' : '없음',
      'claude-api-key': config['claude-api-key'] ? '설정됨' : '없음',
      'pexels-api-key': config['pexels-api-key'] ? '설정됨' : '없음'
    });

    appendLog('🔑 API 키 상태 확인 중...');
    appendLog(`🤖 Gemini API: ${config['gemini-api-key'] ? '설정됨' : '미설정'}`);
    appendLog(`🧠 OpenAI API: ${config['openai-api-key'] ? '설정됨' : '미설정'}`);
    appendLog(`🦾 Claude API: ${config['claude-api-key'] ? '설정됨' : '미설정'}`);
    appendLog(`📷 Pexels API: ${config['pexels-api-key'] ? '설정됨' : '미설정'}`);

    // 2. API 키 유효성 간단 테스트 (실제 호출은 하지 않음)
    appendLog('🧪 API 키 유효성 테스트 시작...');

    if (config['gemini-api-key']) {
      appendLog('✅ Gemini API 키가 설정되어 있습니다');
    }
    if (config['openai-api-key']) {
      appendLog('✅ OpenAI API 키가 설정되어 있습니다');
    }
    if (config['claude-api-key']) {
      appendLog('✅ Claude API 키가 설정되어 있습니다');
    }
    if (config['pexels-api-key']) {
      appendLog('✅ Pexels API 키가 설정되어 있습니다');
    }

    // 3. 풀오토 발행 테스트용 데이터 준비
    appendLog('🚀 풀오토 발행 테스트 준비 중...');

    // 테스트용 URL (실제로는 사용자가 입력한 값 사용)
    const testUrls = ['https://example.com/test-article'];
    const testTitle = 'API 테스트용 제목';
    const testKeywords = '테스트, API, 자동화';

    // 4. 풀오토 발행 시뮬레이션 (실제로는 handleFullAutoPublish 호출)
    appendLog('📝 풀오토 발행 시뮬레이션 시작...');

    // 콘텐츠 생성 단계
    appendLog('🔄 콘텐츠 생성 단계...');
    try {
      // 실제로는 generateContentFromUrl 호출
      appendLog('📡 URL에서 콘텐츠 생성 시도...');
      // await generateContentFromUrl(testUrls[0]); // 실제 호출하려면 주석 해제

      appendLog('✅ 콘텐츠 생성 완료 (시뮬레이션)');
    } catch (error) {
      appendLog(`❌ 콘텐츠 생성 실패: ${(error as Error).message}`);
    }

    // 이미지 생성 단계
    appendLog('🎨 이미지 생성 단계...');
    try {
      // 실제로는 이미지 생성 API 호출
      appendLog('🖼️ 이미지 생성 시도...');
      appendLog('✅ 이미지 생성 완료 (시뮬레이션)');
    } catch (error) {
      appendLog(`❌ 이미지 생성 실패: ${(error as Error).message}`);
    }

    // 발행 단계
    appendLog('📤 블로그 발행 단계...');
    try {
      // 실제로는 executeBlogPublishing 호출
      appendLog('📝 블로그 발행 시도...');
      appendLog('✅ 블로그 발행 완료 (시뮬레이션)');
    } catch (error) {
      appendLog(`❌ 블로그 발행 실패: ${(error as Error).message}`);
    }

    appendLog('🎉 API 키 및 풀오토 발행 테스트 완료!');

  } catch (error) {
    console.error('[Test] 테스트 실패:', error);
    appendLog(`❌ 테스트 실패: ${(error as Error).message}`);
  }
}

// 실제 풀오토 발행 테스트 (실제 API 호출)
export async function runRealFullAutoTest() {
  console.log('[RealTest] 실제 풀오토 발행 테스트 시작');

  try {
    appendLog('🔥 실제 풀오토 발행 테스트 시작...');

    // 테스트용 데이터
    const testFormData = {
      mode: 'full-auto',
      generator: UnifiedDOMCache.getGenerator(), // ✅ [2026-03-20 FIX] 하드코딩 제거 → 사용자 설정 존중
      targetAge: 'all',
      toneStyle: 'professional',
      imageSource: 'pollinations',
      skipImages: false,
      publishMode: 'publish',
      scheduleDate: undefined,
      title: 'API 테스트 - 자동화 시스템 확인',
      keywords: '테스트, API, 자동화, 네이버 블로그',
      urls: [] // URL 없이 키워드 기반으로 테스트
    };

    appendLog('📝 테스트용 콘텐츠 생성 시작...');

    // 실제 콘텐츠 생성 호출
    await generateContentFromKeywords(
      testFormData.title,
      testFormData.keywords
    );

    // 생성된 콘텐츠 확인 (전역 변수에서 가져옴)
    const structuredContent = (window as any).currentStructuredContent;

    if (structuredContent) {
      appendLog('✅ 콘텐츠 생성 성공!');
      appendLog(`📄 제목: ${structuredContent.selectedTitle}`);
      appendLog(`📝 본문 길이: ${structuredContent.bodyPlain?.length || 0}자`);
      appendLog(`🏷️ 해시태그: ${structuredContent.hashtags?.join(', ') || '없음'}`);

      // 실제 이미지 생성 테스트 (생략 가능)
      appendLog('🎨 이미지 생성 단계 (테스트에서는 생략)...');

      // 실제 발행 테스트 (주의: 실제로 발행됨)
      const confirmPublish = confirm('⚠️ 실제로 블로그에 발행하시겠습니까? (테스트용)');
      if (confirmPublish) {
        appendLog('📤 실제 블로그 발행 시작...');

        // 실제 발행 실행
        await executeUnifiedAutomation({
          ...testFormData,
          structuredContent
        });

        appendLog('🎉 실제 발행 테스트 완료!');
      } else {
        appendLog('ℹ️ 발행 테스트를 취소했습니다.');
      }
    } else {
      appendLog('❌ 콘텐츠 생성 실패 - 생성된 콘텐츠를 찾을 수 없습니다');
    }

  } catch (error) {
    console.error('[RealTest] 실제 테스트 실패:', error);
    appendLog(`❌ 실제 테스트 실패: ${(error as Error).message}`);
  }
}

// 전역 함수로 등록
(window as any).switchExternalLinksTab = switchExternalLinksTab;
(window as any).toggleContinuousModeModal = toggleContinuousModeModal;
(window as any).startContinuousPublishing = startContinuousPublishing;
(window as any).stopContinuousMode = stopContinuousMode;
(window as any).testApiKeysAndFullAuto = testApiKeysAndFullAuto;
(window as any).runRealFullAutoTest = runRealFullAutoTest;
(window as any).showImageModal = showImageModal; // ✅ 이미지 크게 보기
(window as any).showHeadingImagesModal = showHeadingImagesModal;

/**
 * [2026-10-13] Effective CTA type for a queue item. The detail modal's type select defaults to 'none', and users
 * who typed CTA rows (or a URL/text) without touching it lost every CTA — rows typed are the stronger signal.
 */
function resolveQueueCtaType(selected: string | undefined, modalCtaCount: number, ctaUrl?: string, ctaText?: string): string {
  const type = String(selected || 'none');
  if (type !== 'none') return type;
  const hasInput = modalCtaCount > 0 || Boolean(String(ctaUrl || '').trim()) || Boolean(String(ctaText || '').trim());
  return hasInput ? 'custom' : 'none';
}
