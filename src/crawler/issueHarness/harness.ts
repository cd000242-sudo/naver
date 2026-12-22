import { canCheckWebFirst, createPhotoWarmup } from './photoWarmup.js';
import { createPostPhotoLoader } from './photoReuse.js';
import { fetchAndValidateCandidate } from './candidateFetcher.js';
// Collect, verify and rank photos for each heading, widening the search for unfilled slots.

import { runPlanStage } from './planStage.js';
import { createLookahead, runTier, type SourceStep } from './photoPipeline.js';
import { filterIssueCandidates } from './urlPolicy.js';
import { admitSourceDiverseCandidates, prioritizeEpisodePhotos } from './candidateAdmission.js';
import { readResearchPhotos } from './researchPhotos.js';
import { prepareBodyPhotos } from './orderedWindow.js';
import { orderSectionPhotos } from './sceneResearch.js';
import { createPhashRegistry, passesScope, rankDistinctCandidates, refineHeadingCandidates, registerPlacedPhotos, scopeSteps, type FunnelOptions } from './funnel.js';
import type { FetchedCandidate } from './candidateFetcher.js';
import { filterByCaptionEvidence } from './captionRelevanceGate.js';
import { createVisionBudget } from './visionGate.js';
import { prefersRecentSources } from './sourceRecency.js';
import { missingRequiredRoles } from './editorialRoles.js';
import { naverApiSource, naverApiDateSource } from './sources/naverApiSource.js';
import { duckduckgoSource } from './sources/duckduckgoSource.js';
import { youtubeThumbSource } from './sources/youtubeThumbSource.js';
import { newsOgImageSource } from './sources/newsOgImageSource.js';
import { dcinsideSource } from './sources/dcinsideSource.js';
import { daumImageSource } from './sources/daumImageSource.js';
import { createYoutubeSceneSource } from './sources/youtubeSceneSource.js';
import { pickSceneCaptureQuery } from './sources/youtubeSceneDocument.js';
import { sceneSourcePlan } from './sources/youtubeScenePlan.js';
import { createInstagramSource } from './sources/instagramSource.js';
import { instagramPersonNames } from '../../social/instagram/instagramPick.js';
import { markPortraitSubstitutes } from './sceneNeed.js';
import type {
  HeadingQuerySet, IssueCandidateImage,
  IssueCollectPayload,
  IssueHarnessOptions,
  IssueHarnessResult, IssueHarnessScope,
} from './types.js';

const LOG = '[IssueHarness]';

/*
 * [2026-12-02 live measurement] Sources taken out of the lists below (their adapter files stay):
 *   google  - every search ends on google.com/sorry (HTTP 429, reCAPTCHA "unusual traffic"): 0 pictures, 4-11s lost per call.
 *   yandex  - the page redirects to /showcaptcha ("requests sent from your device are automated"): 0 pictures every time.
 *   reddit  - search.json answers HTTP 403 "blocked by network security" to the app's own request: 0 pictures every time.
 * All three refuse automated access; getting past that is not something this app does, so they are not asked at all.
 * DuckDuckGo gets the Korean query: for "대학로 백골 28구" it returned 25 pictures (22 claimed 600px+) from Korean press
 * and broadcasters, while the English plan query returned stock photos of forensic anthropology.
 */
const TIER1: SourceStep[] = [
  { adapter: naverApiSource, pickQuery: (q) => q.koreanQuery, maxImages: 30 },
  { adapter: naverApiDateSource, pickQuery: (q) => q.koreanQuery, maxImages: 20 },
  // Fandom/event queries use date sort — issue photos age out fast.
  { adapter: naverApiDateSource, pickQuery: (q) => q.fandomQuery, maxImages: 20 },
  { adapter: naverApiDateSource, pickQuery: (q) => q.eventQuery, maxImages: 15 },
  { adapter: newsOgImageSource, pickQuery: (q) => q.koreanQuery, maxImages: 8 },
  { adapter: duckduckgoSource, pickQuery: (q) => q.koreanQuery, maxImages: 25 },
  { adapter: youtubeThumbSource, pickQuery: (q) => q.koreanQuery, maxImages: 8 },
];

const TIER2: SourceStep[] = [
  { adapter: daumImageSource, pickQuery: (q) => q.koreanQuery, maxImages: 15 },
];

const TIER3: SourceStep[] = [
  { adapter: dcinsideSource, pickQuery: (q) => q.fandomQuery || q.koreanQuery, maxImages: 10 },
];

/**
 * [2026-08-17] 티어 승격 기준을 "후보 수"에서 "게이트 통과 수"로 바꾼 이유:
 * 실측(한다감 글)에서 네이버 한 소스가 후보 60장을 채워 티어2·3(구글·다음·커뮤니티)이
 * 아예 실행되지 않았고, 그 60장은 대부분 언론사 워터마크 사진이라 게이트에서 전멸했다.
 * 사용자는 커뮤니티에서 깨끗한 사진을 쉽게 찾는데 앱은 못 찾은 원인이 이것.
 * 이제 라운드마다 [소스 수집 → 정제 깔때기]를 돌려 클린이 목표에 못 미치면 다음 티어로
 * 승격한다. 이미 다운로드 시도한 URL은 재시도하지 않는다.
 */
async function collectCleanForHeading(
  qs: HeadingQuerySet,
  cap: number,
  target: number,
  funnelOptions: Omit<FunnelOptions, 'cleanTarget'>, scope?: IssueHarnessScope, leadSteps: SourceStep[] = [], signal?: AbortSignal,
  firstTier?: () => Promise<IssueCandidateImage[]>,
  quickSourcePass = false,
): Promise<{ clean: FetchedCandidate[]; poolSize: number; duplicates: number; visionUsed: boolean; watermarkRejected: number }> {
  const seenQueries = new Set<string>();
  const attempted = funnelOptions.attemptedUrls ?? new Set<string>();
  const preferRecent = prefersRecentSources(funnelOptions.subjectContext.headingBody);
  const requiredRoles = funnelOptions.subjectContext.requiredRoles;
  const inspectionCeiling = Math.min(funnelOptions.visionBudget.maxImages, funnelOptions.visionInspectionCeiling ?? Infinity);
  // Photos downloaded for THIS heading (all tier rounds + the broad fallback). Post-wide duplicates are only the placed ones.
  const headingPhashRegistry = createPhashRegistry();
  const topic = funnelOptions.subjectContext.originalTopic || '';
  const pool = funnelOptions.visionRoute && topic
    ? [...(funnelOptions.scenePhotos ?? []), ...readResearchPhotos(topic)].filter(c => !scope?.allowedSources || scope.allowedSources.includes(c.sourceName))
    : [];
  let clean: FetchedCandidate[] = [];
  let duplicates = 0;
  let watermarkRejected = 0;
  let visionUsed = false;

  const tiers: Array<{ label: string; steps: SourceStep[] }> = [
    { label: '티어1(방송 장면·인스타·네이버·뉴스·DDG·유튜브)', steps: scopeSteps([...leadSteps, ...TIER1], scope) },
    { label: '티어2(다음)', steps: scopeSteps(TIER2, scope) },
    { label: '티어3(DC)', steps: scopeSteps(TIER3, scope) },
  ];

  const quick = quickSourcePass && firstTier && tiers[0].steps.length > 0;
  for (const tier of quick ? tiers.slice(0, 1) : tiers) {
    if (signal?.aborted || (funnelOptions.visionRoute && funnelOptions.visionBudget.inspected >= inspectionCeiling)) break;
    const incoming = tier === tiers[0] && firstTier ? await firstTier() : await runTier(tier.steps, qs, seenQueries, signal);
    pool.push(...incoming);
    const eligible = pool.filter((c) => !attempted.has(c.url) && !funnelOptions.tooSmall?.has(c.url) && passesScope(c, scope));
    const prioritized = prioritizeEpisodePhotos(eligible, topic, funnelOptions.subjectContext.mainSubject);
    const byScene = orderSectionPhotos(prioritized, funnelOptions.subjectContext.sceneNeed || qs.heading, funnelOptions.inspectedSceneUrls ?? new Set(), funnelOptions.subjectContext.headingBody, topic);
    const fresh = admitSourceDiverseCandidates(byScene, cap, Boolean(funnelOptions.visionRoute));
    console.log(`${LOG} "${qs.heading}" ${tier.label}: 신규 후보 ${fresh.length}장 → 깔때기 투입`);
    if (fresh.length > 0 && !signal?.aborted) {
      const refined = await refineHeadingCandidates(fresh, {
        ...funnelOptions,
        subjectContext: { ...funnelOptions.subjectContext, requiredRoles: missingRequiredRoles(clean, requiredRoles) },
        attemptedUrls: attempted,
        headingPhashRegistry,
        cleanTarget: Math.max(1, target - clean.length, missingRequiredRoles(clean, requiredRoles).length),
      });
      refined.attemptedUrls.forEach((u) => attempted.add(u));
      duplicates += refined.duplicates;
      watermarkRejected += refined.watermarkRejected;
      visionUsed = visionUsed || refined.visionUsed;
      clean = rankDistinctCandidates([...clean, ...refined.clean], preferRecent, requiredRoles, funnelOptions.phashRegistry);
      // Don't pay for another source just to replace a weak optional extra.
      if (refined.weakSectionPhotos && clean.length > 0 && clean.length + refined.weakSectionPhotos >= target
        && missingRequiredRoles(clean, requiredRoles).length === 0) break;
      console.log(`${LOG} "${qs.heading}" ${tier.label} 결과: 클린 누적 ${clean.length}/${target}`);
    }
    if (clean.length >= target && missingRequiredRoles(clean, requiredRoles).length === 0) break;
  }

  // 전 티어를 돌고도 비면 광역 폴백(주체만 검색) 한 번 더. 일반 주체 사진이 구체적 소제목에
  // 들어가지 않도록 엄격 캡션 게이트(주제어+장면 근거)를 통과한 것만 올린다(Vision 모드 포함).
  if (!signal?.aborted && (clean.length === 0 || missingRequiredRoles(clean, requiredRoles).length > 0) && qs.broaderQuery && (!funnelOptions.visionRoute || funnelOptions.visionBudget.inspected < inspectionCeiling)) {
    const found = filterIssueCandidates((await naverApiSource.search(qs.broaderQuery, 30))
      .filter((c) => !attempted.has(c.url) && !funnelOptions.tooSmall?.has(c.url) && passesScope(c, scope)), cap);
    const wide = filterByCaptionEvidence(found, funnelOptions.subjectContext, funnelOptions.sceneTerms);
    if (wide.length > 0) {
      const refined = await refineHeadingCandidates(wide, { ...funnelOptions, attemptedUrls: attempted, headingPhashRegistry,
        subjectContext: { ...funnelOptions.subjectContext, requiredRoles: missingRequiredRoles(clean, requiredRoles) },
        cleanTarget: Math.max(target, missingRequiredRoles(clean, requiredRoles).length) });
      refined.attemptedUrls.forEach((url) => attempted.add(url));
      clean = rankDistinctCandidates([...clean, ...refined.clean], preferRecent, requiredRoles, funnelOptions.phashRegistry);
      duplicates += refined.duplicates;
      watermarkRejected += refined.watermarkRejected;
      visionUsed = visionUsed || refined.visionUsed;
      console.log(`${LOG} "${qs.heading}" 광역 폴백: 장면 근거 ${wide.length}/${found.length}장 → 클린 ${refined.clean.length}`);
    }
  }

  return { clean: rankDistinctCandidates(clean, preferRecent, requiredRoles, funnelOptions.phashRegistry), poolSize: pool.length, duplicates, visionUsed, watermarkRejected };
}

/**
 * Run the issue endgame collection for a whole post.
 * Returns per-heading placed URLs + the surviving candidate pool.
 */
export async function collectIssueImages(
  payload: IssueCollectPayload,
  options: IssueHarnessOptions = {},
): Promise<IssueHarnessResult> {
  // [2026-08-17] 기본 1장, AI가 본문을 보고 2장 이상 필요하다고 판단한 소제목만
  // 그 수만큼 배치 (recommendedImages 1~3). perHeadingTarget은 상한 캡.
  const perHeadingTarget = options.perHeadingTarget ?? 3;
  const cap = options.maxCandidatesPerHeading ?? 60;
  const emit = (percent: number, message: string): void => {
    try { options.onProgress?.({ percent: Math.min(100, Math.round(percent)), message }); } catch { /* UI only */ }
  };

  const plan = options.plan ?? await runPlanStage(payload, options, emit);
  const sceneOptions = { ...sceneSourcePlan(plan, payload.headings, payload), visionRoute: options.visionRoute, signal: options.signal, notify: options.log, view: options.sceneCaptureView };
  const sceneStep: SourceStep | undefined = options.youtubeSceneCapture ? { adapter: options.youtubeSceneSession?.get(sceneOptions) ?? createYoutubeSceneSource(sceneOptions), pickQuery: pickSceneCaptureQuery, maxImages: 3 } : undefined;
  // [2026-12-01] The people's own Instagram posts come right after the broadcast scenes (one source per run: one budget).
  const instagramOptions = { persons: instagramPersonNames(plan.mainSubject, payload.mainKeyword || '', plan.subjectType), signal: options.signal, notify: options.log,
    onInstagramLoginRequired: options.onInstagramLoginRequired, latinNames: plan.romanizedSubject ? [plan.romanizedSubject] : [] };
  const instaStep: SourceStep | undefined = options.instagramPhotoCapture ? { adapter: options.instagramSourceSession?.get(instagramOptions) ?? createInstagramSource(instagramOptions),
    pickQuery: (q) => q.focusedQuery || q.koreanQuery || q.heading, maxImages: 1 } : undefined;
  const leadSteps = [sceneStep, instaStep].filter((step): step is SourceStep => !!step);

  const images: Record<string, string[]> = {};
  const candidates: Record<string, IssueCandidateImage[]> = {};
  const perSource: Record<string, number> = {};
  let totalCandidates = 0;
  let afterFilter = 0;
  let cleanTotal = 0;
  let perceptualDuplicates = 0;
  let watermarkRejectedTotal = 0;
  let visionUsedAny = false;
  const globallyUsed = new Set<string>();
  const visionBudget = options.visionBudget ?? createVisionBudget(120);
  const inspectedAtStart = visionBudget.inspected;
  const phaseLimit = options.visionInspectionLimit;
  const visionInspectionCeiling = typeof phaseLimit === 'number' && Number.isFinite(phaseLimit)
    ? inspectedAtStart + Math.max(0, Math.floor(phaseLimit)) : undefined;
  const attemptedUrlsByHeading = options.attemptedUrlsByHeading ?? new Map<string, Set<string>>();
  const phashRegistry = options.phashRegistry ?? createPhashRegistry();

  // Prepare at most one heading ahead. Login, model calls, deduplication and
  // placement belong to the active heading. A warm browser can reuse picks.
  const search = createLookahead((index:number) =>
    runTier(scopeSteps(TIER1, options.scope), plan.querySets[index], new Set(), options.signal, TIER1), options.signal);
  const sceneSteps = scopeSteps(sceneStep ? [sceneStep] : [], options.scope);
  const instagramSteps = scopeSteps(instaStep ? [instaStep] : [], options.scope);
  const sceneSearch = createLookahead((index:number) =>
    runTier(sceneSteps, plan.querySets[index], new Set(), options.signal), options.signal);
  const instagramSearch = createLookahead((index:number) =>
    runTier(instagramSteps, plan.querySets[index], new Set(), options.signal), options.signal);
  const { loadPhoto, tooSmall } = createPostPhotoLoader(fetchAndValidateCandidate);
  const bodyPhotos = prepareBodyPhotos(payload, plan.querySets, options);
  const warm = createPhotoWarmup(index => instagramSearch.take(index));
  const loadFirstTier = async (index:number, prepareNext:boolean) => {
    // Instagram uses an isolated profile. Login can only start for the current
    // heading. The next video capture still waits for this login flow to finish.
    const current = plan.querySets[index];
    const hasNext = prepareNext && index + 1 < plan.querySets.length && !options.signal?.aborted;
    const scenesPending = sceneSearch.take(index);
    const photosPending = search.take(index);
    warm.start(index);
    const [scenes, photos] = await Promise.all([scenesPending,photosPending]);
    const eligible = photos.filter(photo=>passesScope(photo,options.scope));
    const overlap = options.quickSourcePass && canCheckWebFirst(current,eligible,hasNext);
    const instagram = await warm.take(Boolean(overlap), options.signal?.aborted ? undefined : index);
    if (hasNext && !options.signal?.aborted) {
      search.start(index + 1);
      if (!warm.busy() && instagramSteps[0]?.adapter.canPrepareNext?.()) instagramSearch.start(index + 1);
      if (!warm.busy() && sceneSteps[0]?.adapter.canPrepareNext?.()) sceneSearch.start(index + 1);
    }
    // A slow article source must not hold up the first inspection. Later slots reuse it.
    const articles = await Promise.race([bodyPhotos, Promise.resolve([])]);
    return [...scenes, ...instagram, ...articles, ...photos];
  };
  const totalHeadings = plan.querySets.length || 1;
  try {
    for (let hi = 0; hi < plan.querySets.length && !options.signal?.aborted; hi++) { // [2026-12-16] a cancelled run keeps what it placed and stops here
      const qs = plan.querySets[hi];
      const base = 10 + (hi / totalHeadings) * 82;
      const slice = 82 / totalHeadings;
      emit(base, `🔍 [${hi + 1}/${totalHeadings}] "${qs.heading}" — 티어별 추적 수집 + 검증 중 (방송 장면·네이버·뉴스→다음→커뮤니티)...`);

      // 티어 승격형 라운드: [수집 → 다운로드·중복제거·워터마크·관련성 검증]을 돌려
      // 클린이 목표에 못 미치면 다음 티어 소스로 확장한다.
      const targetForHeading = Math.min(Math.max(qs.recommendedImages ?? 1, qs.requiredRoles?.length ?? 0, 1), perHeadingTarget);
      const headingKey = qs.heading.trim();
      const attemptedUrls = attemptedUrlsByHeading.get(headingKey) ?? new Set<string>();
      attemptedUrlsByHeading.set(headingKey, attemptedUrls);
      // Reserve an equal share for each remaining heading; unused inspections roll forward.
      const remainingInspections = Math.max(0, Math.min(visionBudget.maxImages, visionInspectionCeiling ?? Infinity) - visionBudget.inspected);
      const headingInspectionCeiling = visionBudget.inspected + Math.ceil(remainingInspections / (plan.querySets.length - hi));
      const refined = await collectCleanForHeading(qs, cap, targetForHeading, {
        signal: options.signal,
        visionRoute: options.visionRoute,
        visionBudget, creditedFallbackSink: options.creditedFallbackSink,
        visionInspectionCeiling: headingInspectionCeiling, scenePhotos: options.scenePhotos, inspectedSceneUrls: options.inspectedSceneUrls,
        phashRegistry, loadPhoto, tooSmall, keepDownloadBackups: options.pursueSectionPhotos,
        attemptedUrls,
        sceneTerms: [qs.eventQuery, qs.fandomQuery, plan.programName],
        // 관련성 판정 기준 — 사건 맥락까지 넘겨 "소제목 문구"가 아니라 "무슨 사건인지"로
        // 판정한다. 주체가 비면 게이트가 전량 미배치(빈 슬롯)로 막는다.
        subjectContext: {
          originalTopic: payload.mainKeyword || payload.title,
          mainSubject: plan.mainSubject,
          heading: qs.heading,
          compareShortlist: options.quickSourcePass,
          contextSummary: plan.contextSummary,
          programName: plan.programName,
          subjectType: plan.subjectType,
          headingBody: payload.headings.find((heading) => heading.title.trim() === qs.heading.trim())?.body,
          preferredRoles: qs.preferredRoles,
          requiredRoles: qs.requiredRoles, sceneNeed: qs.sceneNeed,
        },
      }, options.scope, leadSteps, options.signal, options.visionRoute
        ? () => loadFirstTier(hi, remainingInspections > headingInspectionCeiling - visionBudget.inspected)
        : undefined, options.quickSourcePass);
      emit(base + slice * 0.6, `📥 [${hi + 1}/${totalHeadings}] 후보 ${refined.poolSize}장 검토 → 검증 통과 ${refined.clean.length}장`);
      totalCandidates += refined.poolSize;
      afterFilter += refined.poolSize;
      for (const item of refined.clean) {
        const src = item.candidate.sourceName;
        perSource[src] = (perSource[src] || 0) + 1;
      }
      cleanTotal += refined.clean.length;
      perceptualDuplicates += refined.duplicates;
      watermarkRejectedTotal += refined.watermarkRejected;
      visionUsedAny = visionUsedAny || refined.visionUsed;

      const unused = refined.clean.filter((item) => !globallyUsed.has(item.candidate.url));
      const toCandidate = (item: FetchedCandidate) => ({
        ...item.candidate, width: item.width, height: item.height,
        ...(item.relevanceScore !== undefined ? { relevanceScore: item.relevanceScore } : {}),
        ...(item.qualityScore !== undefined ? { qualityScore: item.qualityScore } : {}),
        // Source-adapter metadata is not evidence: only the vision-returned fields may certify a role.
        verifiedRoles: item.verifiedRoles,
        evidenceLevel: item.evidenceLevel,
      });
      const cleanCandidates = unused.map(toCandidate);
      // AI 권장 수(기본 1)만큼 배치 — 상한은 perHeadingTarget (위에서 계산된 targetForHeading).
      const placedItems = markPortraitSubstitutes(qs, unused.slice(0, targetForHeading), unused, options.log); // marks + logs a portrait placed for an unfound scene
      const placed = placedItems.map(toCandidate);
      const judged = placed.filter((candidate) => candidate.relevanceScore !== undefined);
      if (judged.length > 0) options.log?.(`📷 "${qs.heading}" — 문단 적합도 ${judged.map((candidate) => `${candidate.relevanceScore}점`).join(', ')} 후보 선택`);
      placedItems.forEach((item) => globallyUsed.add(item.candidate.url));
      try { options.onPhotosPlaced?.(qs.heading, placedItems); } catch { /* display only */ }
      // [2026-11-15] Only photos really placed block later headings; downloaded-but-unused ones stay available.
      registerPlacedPhotos(phashRegistry, placedItems);

      images[qs.heading] = placed.map((c) => c.url);
      candidates[qs.heading] = cleanCandidates;
      emit(
        base + slice,
        placed.length > 0
          ? `✅ [${hi + 1}/${totalHeadings}] "${qs.heading}" — 클린 ${cleanCandidates.length}장 중 ${placed.length}장 배치`
          : `⚠️ [${hi + 1}/${totalHeadings}] "${qs.heading}" — 깨끗한 이미지 없음, 빈 슬롯 유지`,
      );
      console.log(
        `${LOG} 📸 "${qs.heading}": 후보 ${refined.poolSize} → 클린 ${cleanCandidates.length} → 배치 ${placed.length}`,
      );
    }
  } finally {
    await Promise.all([search.close(), sceneSearch.close(), instagramSearch.close(), bodyPhotos, warm.take(false)]);
    if (!options.youtubeSceneSession) await sceneStep?.adapter.dispose?.();
  }

  emit(95, '🧹 결과 정리 및 저장 준비 중...');
  return {
    images,
    candidates,
    stats: {
      totalCandidates,
      afterFilter,
      perSource,
      aiPlanUsed: plan.aiGenerated,
      planFallbackReason: plan.aiGenerated ? undefined : plan.fallbackReason,
      planEngine: plan.aiGenerated ? options.planEngineLabel : undefined,
      visionUsed: visionUsedAny,
      visionVendor: options.visionRoute?.label,
      visionFree: options.visionRoute?.free === true,
      visionInspected: visionBudget.inspected - inspectedAtStart,
      cleanTotal,
      perceptualDuplicates,
      watermarkRejected: watermarkRejectedTotal,
    },
  };
}
