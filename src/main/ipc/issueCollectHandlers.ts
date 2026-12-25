// src/main/ipc/issueCollectHandlers.ts
// issue:collectImages — 이슈 끝판왕 이미지 수집 IPC.
// Isolated from search-images-for-headings / image:searchNaver on purpose:
// the issue harness has its own URL policy (news CDNs allowed) and must not
// leak behavior into the shopping/full-auto pipelines.

import { ipcMain } from 'electron';
import { loadConfig, applyConfigToEnv } from '../../configManager.js';
import { ensureLicenseValid, enforceFreeTier } from '../utils/authUtils.js';
import { validateIssueCollectPayload } from './validators.js';
import { resolveVisionRouteForMode, resolveIssueVisionKey, isPaidPhotoCheckMode, type IssueVisionRoute, type PhotoCheckMode } from '../../crawler/issueHarness/visionRoute.js';
import { isVisionEngineUnavailableError, buildVisionUnavailableFields } from '../../crawler/issueHarness/visionEngineError.js';

// 키 해석은 수집기 쪽 단일 구현(visionRoute)으로 옮겼다 — 기존 호출부/테스트를 위해 그대로 내보낸다.
export { resolveIssueVisionKey };
import { resolveIssueTextGenerator, type IssuePlanCaller } from '../../crawler/issueHarness/textRoute.js';
import { resolveSelectedEngineRoute } from './paraphraseAnalysisHandlers.js';
import { COLLECT_PHOTOS_SCOPE } from '../services/collectPhotosEngine.js';
import { buildIssueCollectSources } from '../services/issueCollectSources.js';
import { collectWithAutoWiden } from '../services/issueCollectWiden.js';
import { collectComplete } from '../services/issueCollectComplete.js';
import { createIssueCollectLive, readSceneScreen } from '../services/issueCollectLive.js';
import { createCoverBriefPlan } from '../services/issueCoverStage.js';
import { cancelIssueCollect, trackIssueCollect } from '../services/issueCollectCancel.js';
import { createInstagramLoginRecovery } from '../../social/instagram/instagramLoginRecovery.js';

/**
 * The search-plan text engine and the image check the collector uses — both on the engine the owner chose.
 * Paid (API key) vision runs only when this run asked for it; subscription routes cost nothing and stay on.
 */
export function resolveIssueCollectRoutes(config: Awaited<ReturnType<typeof loadConfig>>, paidVisionCheck: boolean, photoCheckMode?: PhotoCheckMode, paidClaudePhotoRetry = false): {
  planCaller?: IssuePlanCaller; planEngineLabel?: string; visionRoute: IssueVisionRoute | null; paidVisionDeclined: boolean;
} {
  // [2026-11-15] When the owner re-runs with the other subscription, the search plan goes with it: left on the
  //   engine that just hit its limit it would fail and drop to the rough heuristic queries.
  const resolved = resolveVisionRouteForMode(photoCheckMode, config);
  const useClaudeRetry = paidClaudePhotoRetry === true && paidVisionCheck === true && photoCheckMode === 'api-claude';
  const generator = useClaudeRetry ? 'claude' : photoCheckMode === 'agent-claude' || photoCheckMode === 'agent-codex'
    ? photoCheckMode
    : resolveIssueTextGenerator(config);
  const planConfig = useClaudeRetry ? { ...config, claudeApiKey: resolved?.apiKey } : config;
  const allowPlan = photoCheckMode !== 'caption' || generator.startsWith('agent-');
  const textRoute = allowPlan && generator ? resolveSelectedEngineRoute(generator, planConfig as unknown as Record<string, unknown>) : null;
  // 구독 CLI는 API 호출보다 훨씬 느리다 — 기다릴 수 있다고 알려 준다.
  const planCaller: IssuePlanCaller | undefined = textRoute
    ? (prompt: string) => textRoute.callModel(prompt, { maxTokens: 4096, timeoutMs: textRoute.subscription ? 300_000 : undefined })
    : undefined;
  // [2026-11-15] A re-run may carry the check way the owner picked; without it this is the text engine's route, as before.
  const paidVisionDeclined = Boolean(resolved && !resolved.free && !paidVisionCheck);
  return { planCaller, planEngineLabel: textRoute?.engine, visionRoute: paidVisionDeclined ? null : resolved, paidVisionDeclined };
}

export function registerIssueCollectHandlers(): void {
  // [2026-12-16] The progress window's cancel button: stops the collection that window started. What was already
  //   found comes back through the running issue:collectImages call as a normal result marked `cancelled`.
  ipcMain.handle('issue:cancelCollect', async (event) => ({ cancelled: cancelIssueCollect(event.sender) > 0 }));

  ipcMain.handle('issue:collectImages', async (_event, payload: unknown) => {
    try {
      const v = validateIssueCollectPayload(payload);
      if (!v.ok) {
        console.error(`[Main] 🛡️ issue:collectImages payload 검증 실패: ${v.error}`);
        return { success: false, message: v.error, images: {}, candidates: {} };
      }

      // 실행 직전 최신 설정 동기화 (Naver env 키 포함)
      let visionRoute: IssueVisionRoute | null = null;
      let paidVisionDeclined = false;
      let planCaller: IssuePlanCaller | undefined;
      let planEngineLabel: string | undefined;
      let youtubeSceneCapture = true;
      let instagramPhotoCapture = true;
      // [2026-12-16 사장님 "창을 열고 어느 부분을 캡처하는지 보여줘야"] The scene capture browser opens as a small window unless turned off.
      let sceneCaptureWindowVisible = true;
      let ownBlogId: string | undefined; // the owner's posts are left out of the cover references (issueCoverStage)
      try {
        const config = await loadConfig();
        applyConfigToEnv(config);
        youtubeSceneCapture = config.youtubeSceneCapture !== false;
        instagramPhotoCapture = config.instagramPhotoCapture !== false;
        sceneCaptureWindowVisible = config.sceneCaptureWindowVisible !== false;
        ownBlogId = String(config.savedNaverId || '').trim() || undefined;
        /*
         * 검색어 플랜(텍스트)도 고른 엔진으로 간다 — 예전엔 Gemini 로 박혀 있었다.
         * 에이전트를 골랐으면 구독 CLI라 추가 과금이 없다. 고른 엔진을 쓸 수 없으면
         * 휴리스틱 플랜(무료)으로 내려간다.
         * [2026-09-15 사장님] "지피티면 지피티, 클로드면 클로드, 에이전트면 에이전트로
         * 비전이 돌아가게 해줘야 정상이잖아." 고른 글생성 엔진이 비전 벤더를 정한다.
         * 고른 엔진으로 비전을 못 하면 다른 벤더로 몰래 청구하지 않고 무료 게이트로 간다.
         * [2026-09-17 사장님] "수집하는데 돈이 들면 생성하고 말지 누가 쓰니."
         * 유료(API 키) 비전 검사는 사용자가 이번 수집에서 켰을 때만 돈다. 구독(에이전트) 경로는 과금 0이라
         * 그대로. 안 켰으면 무료 캡션 판정 — 워터마크·구도는 못 보지만 한 푼도 들지 않는다.
         */
        ({ planCaller, planEngineLabel, visionRoute, paidVisionDeclined } = resolveIssueCollectRoutes(config, v.value.paidVisionCheck === true, v.value.photoCheckMode, v.value.paidClaudePhotoRetry));
      } catch (e) {
        console.error('[Main] issue:collectImages - 설정 동기화 실패:', e);
      }
      // [2026-12-05] The owner picked a paid AI at the start window but its key cannot be read: stop and say so.
      //   Going on with the free judgement (or another engine) would be a silent switch.
      if (isPaidPhotoCheckMode(v.value.photoCheckMode) && v.value.paidVisionCheck === true && !visionRoute) {
        return { success: false, message: '고른 유료 AI의 API 키를 찾지 못했습니다. 환경설정에서 키를 확인한 뒤 다시 수집해 주세요.', images: {}, candidates: {} };
      }

      /*
       * [2026-09-12] 경로가 없어도 멈추지 않는다 — 캡션 근거로 판정하는 로컬 게이트가 있다
       * (captionRelevanceGate). 다만 워터마크·구도는 텍스트로 못 보므로 그 사실을 화면에
       * 먼저 알린다. 예전에는 경고가 콘솔에만 찍혀 6분 뒤 "0장" 만 보였다.
       */
      const planNotice = planEngineLabel
        ? `🧠 검색어 플랜: ${planEngineLabel}`
        : '🧠 검색어 플랜: 휴리스틱(무료) — 고른 엔진으로 AI 플랜을 만들 수 없습니다.';
      console.log(`[Main] issue:collectImages — ${planNotice}`);
      const notice = !visionRoute
        ? (v.value.photoCheckMode === 'caption'
          ? '🆓 무료 판정(사진 설명 글 기준)으로 진행합니다 — 워터마크·구도는 확인하지 못해 정확도가 낮습니다.'
          : paidVisionDeclined
          ? '🆓 이미지 검사: 캡션 텍스트 판정(무료) — 유료 AI 검사는 수집 시작 창에서 켤 수 있습니다(워터마크·구도는 확인하지 못합니다).'
          : '⚠️ 고른 AI 엔진으로 이미지 검사를 할 수 없어 캡션 텍스트로만 판정합니다(무료) — 워터마크·구도는 확인하지 못합니다.')
        : visionRoute.free
          ? `🖼️ 이미지 검사: ${visionRoute.label} — 구독으로 돌아가 API 추가 과금이 없습니다.`
          : `🖼️ 이미지 검사: ${visionRoute.label}${visionRoute.fellBack ? ' (고른 엔진이 비전 미지원이라 같은 계열로 대체)' : ''} — API 비용이 발생합니다.`;
      console.log(`[Main] issue:collectImages — ${notice}`);
      try {
        _event.sender.send('issue:collectProgress', { percent: 1, message: notice });
      } catch { /* window may be gone */ }

      if (!(await ensureLicenseValid())) {
        return { success: false, message: '라이선스 인증이 필요합니다.', images: {}, candidates: {} };
      }
      const mediaCheck = await enforceFreeTier('media', 1);
      if (!mediaCheck.allowed) {
        return mediaCheck.response;
      }

      console.log(`[Main] 🏆 issue:collectImages 시작: "${v.value.title}" (${v.value.headings.length}개 소제목)`);
      const { collectIssueImages } = await import('../../crawler/issueHarness/harness.js');
      const { publicSceneResearch } = await import('../../crawler/issueHarness/sceneResearch.js');
      const { runPlanStage } = await import('../../crawler/issueHarness/planStage.js');
      const { createPhashRegistry } = await import('../../crawler/issueHarness/funnel.js');
      // [2026-12-01] One way: the 관련 사진 찾기 scope (news / official / press hosts) first, then only the headings
      //   still empty are searched again with every source (collectWithAutoWiden). No "넓게 찾기" switch any more.
      console.log('[Main] issue:collectImages — 범위: 뉴스·공식 사진 먼저, 빈 소제목만 전체 소스로 넓혀 찾기');
      const controller = new AbortController();
      const cancel = (): void => controller.abort();
      _event.sender.once?.('destroyed', cancel);
      const release = trackIssueCollect(_event.sender, controller);
      // Progress, the collector's log lines and one small picture per captured / placed photo, all on issue:collectProgress.
      const live = createIssueCollectLive(info => _event.sender.send('issue:collectProgress', info));
      const onInstagramLoginRequired = createInstagramLoginRecovery({ signal: controller.signal, notify: live.log });
      const sceneCaptureView = { visible: sceneCaptureWindowVisible, screen: sceneCaptureWindowVisible ? await readSceneScreen() : undefined,
        onScene: live.onScene, notify: live.log };
      // [2026-12-25] Public pages first, photo search with a time limit, then the closest material for what is still empty.
      const result = await collectComplete(v.value, {
        scope: COLLECT_PHOTOS_SCOPE,
        pursueSectionPhotos: Boolean(visionRoute),
        sceneResearch: visionRoute ? publicSceneResearch(ownBlogId) : undefined,
        planCaller,
        planEngineLabel,
        visionRoute,
        youtubeSceneCapture,
        instagramPhotoCapture,
        onInstagramLoginRequired,
        signal: controller.signal,
        sceneCaptureView,
        log: live.log,
        onPhotosPlaced: live.onPhotosPlaced,
        // 진행 상황을 렌더러 진행 모달로 실시간 중계
        onProgress: live.onProgress,
        // [2026-12-16] The plan stage also looks at other blogs' covers once and names the cover scene (issueCoverStage).
      }, { plan: createCoverBriefPlan(runPlanStage, { onReference: live.onReference, ownBlogId }), newRegistry: createPhashRegistry,
        search: (open, limits, plan) => collectWithAutoWiden(open, limits, { collect: collectIssueImages, plan: async () => plan, newRegistry: createPhashRegistry }) })
        .finally(() => { release(); _event.sender.removeListener?.('destroyed', cancel); });
      // Every picture is sent before the answer, so none arrives after the progress window has closed its listener.
      await live.settle();
      const cancelled = controller.signal.aborted;
      if (cancelled) live.log('⏹️ 수집을 취소했습니다 — 찾은 사진은 그대로 둡니다.');

      console.log(
        `[Main] ✅ issue:collectImages 완료: 후보 ${result.stats.totalCandidates} → 필터 ${result.stats.afterFilter}, 소스별 ${JSON.stringify(result.stats.perSource)}`,
      );
      // Publisher name + article page per placed photo (same source line as the 관련 사진 찾기 engine).
      const sources = await buildIssueCollectSources(result.images, result.candidates).catch(() => ({}));
      return { success: true, ...result, sources, ...(cancelled ? { cancelled: true } : {}) };
    } catch (error: any) {
      // [2026-11-15] The picture check could not run (usage limit / login). Report a failure with the reason —
      //   never a "0 photos" success. The renderer shows `message` as the failure log.
      if (isVisionEngineUnavailableError(error)) {
        console.warn(`[Main] ⛔ issue:collectImages 멈춤 — 사진 검사 엔진 사용 불가(${error.reason}): ${error.message}`);
        // [2026-11-15] code + visionUnavailable let the screen offer "check another way" and run the collection again.
        return { success: false, message: error.message, ...buildVisionUnavailableFields(error), images: {}, candidates: {} };
      }
      console.error('[Main] ❌ issue:collectImages 실패:', error);
      return { success: false, message: error?.message || 'unknown', images: {}, candidates: {} };
    }
  });
}
