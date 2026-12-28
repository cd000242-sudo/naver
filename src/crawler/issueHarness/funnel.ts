// src/crawler/issueHarness/funnel.ts
// Refinement funnel for one heading's candidate pool:
//   download+resolution check → perceptual dHash dedupe → Vision gate → rank.
// Cheap stages run first so the expensive Vision stage sees as few images
// as possible; per-heading fetch caps and the shared vision budget bound cost.

import {
  fetchAndValidateCandidate,
  hammingDistance, sharesPanel, type PanelPrint,
  type FetchedCandidate,
} from './candidateFetcher.js';
import { belowSectionMinimum } from './sectionPhotoQuality.js';
import { runVisionGate, VISION_BATCH_SIZE, type VisionGateBudget, type VisionSubjectContext } from './visionGate.js';
import { prioritizeEpisodePhotos, reserveArticleBodyCandidates } from './candidateAdmission.js';
import { orderResearchScenes } from './researchPhotos.js';
import { orderedWindow } from './orderedWindow.js';
import { orderSectionPhotos } from './sceneResearch.js';
import { tellsThisEvent } from './storyQuery.js';
import { overlayOnlyCollector, type CreditedFallbackSink } from './creditedFallback.js';
import { detectWatermark } from './watermarkCheck.js';
import { isPressAgencyHost } from './pressHosts.js';
import { isBroadcastSceneCandidate } from './sceneCaptureFiles.js';
import type { IssueVisionRoute } from './visionRoute.js';
import type { EditorialImageRole, IssueCandidateImage, IssueHarnessScope } from './types.js';
import { prefersRecentSources, sourcePublicationTime } from './sourceRecency.js';
import { missingRequiredRoles } from './editorialRoles.js';
import { diversifyFrames, type Composition } from './photoComposition.js';
import { compareSceneEvidence } from './sceneNeed.js';

const LOG = '[IssueFunnel]';
const MAX_FETCHES_PER_HEADING = 30;
const PHASH_DUP_DISTANCE = 8;

/** Same photo reposted across sources collapses via dHash distance. */
export interface PhashRegistry {
  hashes: bigint[];
  frames?: Composition[];
  panels?: PanelPrint[];
}

export function createPhashRegistry(): PhashRegistry {
  return { hashes: [] };
}

export function isPerceptualDuplicate(registry: PhashRegistry, dhash: bigint): boolean {
  return registry.hashes.some((seen) => hammingDistance(seen, dhash) <= PHASH_DUP_DISTANCE);
}

/**
 * [2026-11-15] The post-wide list holds only photos that were really placed into a heading slot. Registering at
 * download time (the old behaviour) threw away photos an earlier heading downloaded but never used: 2 of 2, then
 * 8 of 9 candidates of the next heading were rejected as "perceptual duplicates" in the live run.
 */
export function registerPlacedPhotos(registry: PhashRegistry, placed: readonly FetchedCandidate[]): void {
  for (const item of placed) {
    registry.hashes.push(item.dhash);
    if (item.panelPrint) registry.panels = [...(registry.panels ?? []), item.panelPrint];
    if (item.composition) registry.frames = [...(registry.frames ?? []), item.composition];
  }
}

/** Higher = more likely to be a clean original photo for issue content. */
const SOURCE_WEIGHT: Record<string, number> = {
  'page-capture': 4, // a public page's own screen captured by us (2026-12-25)
  'youtube-scene': 4, // official broadcast scene captured by us (2026-11-29 사장님: 캡처가 먼저)
  instagram: 3.5, // the person's own verified Instagram account (2026-12-01)
  'news-og': 3,
  naver: 3,
  'naver-date': 3,
  dcinside: 2.5,
  daum: 2.5,
  google: 2.5,
  duckduckgo: 2,
  yandex: 2,
  reddit: 2,
  youtube: 1, // thumbnails are usually text-heavy; Vision rejects most anyway
};

function sourceWeight(name: string): number {
  return SOURCE_WEIGHT[name] ?? 1.5;
}

/** 1 when the candidate comes from a press-agency/broadcaster host (ranked after all others). */
function pressRank(candidate: IssueCandidateImage): number {
  return isPressAgencyHost(candidate.url, candidate.pageUrl) ? 1 : 0;
}

function compareLegacyCandidates(a: IssueCandidateImage, b: IssueCandidateImage): number {
  const byPress = pressRank(a) - pressRank(b);
  if (byPress !== 0) return byPress;
  const byWeight = sourceWeight(b.sourceName) - sourceWeight(a.sourceName);
  if (byWeight !== 0) return byWeight;
  return (b.width || 0) * (b.height || 0) - (a.width || 0) * (a.height || 0);
}

/** Pre-fetch: press hosts last, then source weight and claimed size. Relevance is judged downstream. */
export function orderCandidatesForFetch(pool: IssueCandidateImage[]): IssueCandidateImage[] {
  return [...pool].sort(compareLegacyCandidates);
}

/**
 * Final ranking: verified section fit and visual quality precede portrait/source/size preferences.
 * Scores absent on the free path preserve the existing solo/source/resolution order.
 */
export function rankCleanCandidates(items: FetchedCandidate[], preferRecent = true): FetchedCandidate[] {
  const score = (item: FetchedCandidate): number => {
    const pixels = item.width * item.height;
    const resolutionScore = Math.min(pixels / (1280 * 720), 3);
    return resolutionScore * sourceWeight(item.candidate.sourceName);
  };
  return [...items].sort((a, b) => {
    const evidenceDiff = compareSceneEvidence(a, b); if (evidenceDiff !== 0) return evidenceDiff; // [2026-12-16] a photo showing the scene (direct/context) always precedes a plain portrait
    const validScore = (value: number | undefined): number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100 ? value : -1;
    const relevanceDiff = validScore(b.relevanceScore) - validScore(a.relevanceScore);
    if (relevanceDiff !== 0) return relevanceDiff;
    const qualityDiff = validScore(b.qualityScore) - validScore(a.qualityScore);
    if (qualityDiff !== 0) return qualityDiff;
    const publicationDiff = preferRecent ? sourcePublicationTime(b.candidate) - sourcePublicationTime(a.candidate) : 0;
    if (publicationDiff !== 0) return publicationDiff;
    const soloDiff = Number(b.soloSubject === true) - Number(a.soloSubject === true);
    if (soloDiff !== 0) return soloDiff;
    const pressDiff = pressRank(a.candidate) - pressRank(b.candidate);
    if (pressDiff !== 0) return pressDiff;
    return score(b) - score(a);
  });
}

/** Rank reviewed survivors first, then keep the best copy of each perceptual image. */
export function rankDistinctCandidates(items: FetchedCandidate[], preferRecent = true, requiredRoles: readonly EditorialImageRole[] = [], registry?: PhashRegistry): FetchedCandidate[] {
  const ranked = rankCleanCandidates(items.filter(item => !registry?.panels?.some(panel => sharesPanel(panel, item.panelPrint))), preferRecent);
  // Cover each missing direct role first; relevance/quality still choose among candidates for that role.
  const priority = requiredRoles.reduce<FetchedCandidate[]>((selected, role) => {
    if (!missingRequiredRoles(selected, [role]).length) return selected;
    const found = ranked.find(item => item.evidenceLevel === 'direct' && item.verifiedRoles?.includes(role));
    return found && !selected.includes(found) ? [...selected, found] : selected;
  }, []);
  const distinct = [...priority, ...ranked.filter(item => !priority.includes(item))].reduce<FetchedCandidate[]>((kept, item) =>
    kept.some(existing => hammingDistance(existing.dhash, item.dhash) <= PHASH_DUP_DISTANCE
      || (existing.panelPrint && sharesPanel(existing.panelPrint, item.panelPrint)))
      ? kept : [...kept, item], []);
  return diversifyFrames(distinct, registry, priority.length);
}

import { filterByCaptionEvidence, judgeCaptionRelevance } from './captionRelevanceGate.js';

export interface FunnelOptions {
  keepDownloadBackups?: boolean;
  tooSmall?: ReadonlySet<string>;
  loadPhoto?: typeof fetchAndValidateCandidate;
  signal?: AbortSignal;
  scenePhotos?: IssueCandidateImage[];
  inspectedSceneUrls?: Set<string>;
  /** 고른 글생성 엔진이 정한 비전 경로. 없으면 무료 캡션 게이트로 내려간다. */
  visionRoute?: IssueVisionRoute | null;
  visionBudget: VisionGateBudget;
  visionInspectionCeiling?: number;
  /** Post-wide list of photos already PLACED in earlier headings. The funnel only reads it (registerPlacedPhotos writes). */
  phashRegistry: PhashRegistry;
  /**
   * Photos this funnel already downloaded for the CURRENT heading (across its tier rounds). The funnel writes it, so
   * the same photo reposted by another source is not downloaded-and-judged twice. A fresh one is made per call when absent.
   */
  headingPhashRegistry?: PhashRegistry;
  /** Stop once this many clean images survive (default 6). */
  cleanTarget?: number;
  /** 관련성 판정 기준 (주체·소제목). 없으면 Vision 게이트가 전량 탈락시킨다. */
  subjectContext: VisionSubjectContext;
  /** 쿼리 플랜의 행사·팬덤 검색어, 프로그램명 — 캡션 게이트의 장면 근거 후보. */
  sceneTerms?: readonly string[];
  /** Shared download attempts for this heading, recorded before I/O even if a later vision call throws. */
  attemptedUrls?: Set<string>;
  creditedFallbackSink?: CreditedFallbackSink; // overlay-only photos are stored here under subjectContext.heading
}

export interface FunnelResult {
  weakSectionPhotos?: number;
  clean: FetchedCandidate[];
  fetched: number;
  duplicates: number;
  visionUsed: boolean;
  /** 워터마크·로고 픽셀 검사에 걸려 제외된 장수. */
  watermarkRejected: number;
  /** 이번 라운드에서 실제로 다운로드까지 시도한 URL — 다음 라운드에서 재시도 방지 */
  attemptedUrls: string[];
}

/**
 * Refine one heading's URL-filtered pool into ranked, verified-clean images.
 * Without a usable vision route, subject and section caption evidence remains
 * mandatory after resolution, dedupe and pixel checks (visionUsed=false).
 */
export async function refineHeadingCandidates(
  pool: IssueCandidateImage[],
  options: FunnelOptions,
): Promise<FunnelResult> {
  const cleanTarget = options.cleanTarget ?? 6;
  // 캡션 판정은 텍스트만 쓰므로 다운로드 전에 걸러 30장 다운로드 한도를 근거 있는 후보에 쓴다.
  const fetchPool = options.visionRoute
    ? pool
    : filterByCaptionEvidence(pool, options.subjectContext, options.sceneTerms);

  const validated: FetchedCandidate[] = [];
  const attemptedUrls: string[] = [];
  const seenInHeading = options.headingPhashRegistry ?? createPhashRegistry();
  // Do not mark a photo attempted when this phase cannot inspect it: a later repair
  // must still be able to discover that URL with its reserved inspection allowance.
  const remainingInspections = options.visionRoute
    ? Math.max(0, Math.floor(Math.min(options.visionBudget.maxImages, options.visionInspectionCeiling ?? Infinity) - options.visionBudget.inspected))
    : Infinity;
  const maxValidated = Math.min(Math.max(cleanTarget * 4, 12), remainingInspections);
  const legacyOrder = prioritizeEpisodePhotos(orderCandidatesForFetch(fetchPool),
    options.subjectContext?.originalTopic || '', options.subjectContext?.mainSubject || '');
  const ordered = options.visionRoute
    ? reserveArticleBodyCandidates(options.inspectedSceneUrls
        ? orderSectionPhotos(legacyOrder, options.subjectContext.sceneNeed || options.subjectContext.heading, options.inspectedSceneUrls, options.subjectContext.headingBody, options.subjectContext.originalTopic, photo => tellsThisEvent(photo, options.subjectContext))
        : orderResearchScenes(legacyOrder, options.subjectContext.sceneNeed || ''), Math.min(maxValidated, VISION_BATCH_SIZE))
    : legacyOrder;
  let fetched = 0;
  let duplicates = 0;
  let watermarkRejected = 0;

  const unique = new Set<string>();
  const queue = ordered.filter(c => {
    if (unique.has(c.url) || options.attemptedUrls?.has(c.url)) return false;
    unique.add(c.url);
    return true;
  }).slice(0, MAX_FETCHES_PER_HEADING);
  await orderedWindow(queue, 4, () => maxValidated - validated.length, async candidate => {
    attemptedUrls.push(candidate.url);
    options.attemptedUrls?.add(candidate.url);
    fetched++;
    return (options.loadPhoto ?? fetchAndValidateCandidate)(candidate);
  }, async item => {
    if (!item) return;
    if (options.phashRegistry.panels?.some(panel => sharesPanel(panel, item.panelPrint))
      || isPerceptualDuplicate(options.phashRegistry, item.dhash) || isPerceptualDuplicate(seenInHeading, item.dhash)) {
      duplicates++;
      console.log(`${LOG} ♻️ 지각 중복 제외: ${item.candidate.url.slice(0, 70)}`);
      return;
    }
    // Pixel suspicion alone can mistake official artwork/text for an external watermark.
    // With a vision route, let the actual image judgment decide; free mode retains the hard gate.
    // Broadcast scenes carry subtitles and the broadcaster logo by nature; that is what the owner asked for.
    const mark = isBroadcastSceneCandidate(item.candidate) ? { suspected: false, region: null, score: 0 } : await detectWatermark(item.buffer);
    if (mark.suspected && !options.visionRoute) {
      watermarkRejected++;
      console.log(
        `${LOG} 🚫 워터마크/로고 의심 제외 (${mark.region}, 점수 ${mark.score}): ${item.candidate.url.slice(0, 70)}`,
      );
      return;
    }
    // A suspected copy must not suppress a clean original before vision rejects its watermark.
    // Post-wide registration still happens only after the caller actually places a photo.
    if (!mark.suspected) seenInHeading.hashes.push(item.dhash);
    validated.push(item);
  }, options.signal);

  console.log(
    `${LOG} 다운로드 ${fetched} → 해상도/디코딩/워터마크 통과 ${validated.length} (지각중복 ${duplicates}, 워터마크 의심 ${watermarkRejected})`,
  );

  if (options.signal?.aborted) {
    return { clean: [], fetched, duplicates, visionUsed: false, watermarkRejected, attemptedUrls };
  }
  let weakSectionPhotos = 0;
  let clean: FetchedCandidate[];
  let visionUsed = false;
  if (options.visionRoute) {
    visionUsed = true;
    const saveOverlay = overlayOnlyCollector(options.creditedFallbackSink, options.subjectContext.heading);
    const saveNear = overlayOnlyCollector(options.creditedFallbackSink, options.subjectContext.heading, true);
    const judged = await runVisionGate(
      validated,
      options.visionRoute,
      options.visionBudget,
      options.subjectContext,
      cleanTarget,
      options.visionInspectionCeiling,
      saveOverlay && (item => {
        (belowSectionMinimum(options.subjectContext, item) ? saveNear : saveOverlay)?.(item);
      }),
      options.inspectedSceneUrls,
      options.signal,
      saveNear,
    );
    clean = judged.filter(item => !belowSectionMinimum(options.subjectContext, item));
    judged.filter(item => !clean.includes(item)).forEach(item => saveNear?.(item));
    weakSectionPhotos = judged.length - clean.length;
  } else {
    /*
     * [2026-09-12 사장님 지적] "굳이 API 로 비용 들여가면서 할 필요 없이 성능을 끌어낼 수
     * 있잖아. 사이트가 아니라 일렉트론 앱인데."
     *
     * 맞다. 검색 소스는 이미지마다 캡션을 준다(네이버 이미지 API 의 title 은 원문 캡션에
     * 가깝다). 사람도 사진을 보기 전에 캡션을 읽는다. 주제어가 캡션에 실제로 나오는지는
     * 모델 없이 판정할 수 있고, 그게 관련성의 대부분이다.
     *
     * 2026-08-17 정책의 취지는 지킨다 — **근거 없이 배치하지 않는다.** 다만 근거를
     * "Vision 판정" 하나로만 보던 것을 "캡션 증거" 까지 넓힌다. 캡션이 없거나 주제어가
     * 안 나오면 예전처럼 빈 슬롯이다.
     *
     * 워터마크·구도는 여전히 텍스트로 못 본다. 그건 Vision 을 켜야 걸러진다.
     */
    const passed = validated.filter((item) => {
      const verdict = judgeCaptionRelevance(
        {
          caption: item.candidate.caption,
          pageUrl: item.candidate.pageUrl,
          url: item.candidate.url,
        },
        {
          subject: options.subjectContext?.mainSubject,
          heading: options.subjectContext?.heading,
          mainKeyword: options.subjectContext?.mainSubject,
          headingBody: options.subjectContext?.headingBody,
          programName: options.subjectContext?.programName,
          sceneTerms: options.sceneTerms,
        },
      );
      return verdict.relevant;
    });
    clean = passed;
    console.warn(
      `${LOG} Gemini 키 없음 — 캡션 근거로만 판정: ${validated.length}장 중 ${passed.length}장 통과`
      + ' (워터마크·로고는 픽셀 검사로 걸렀고, 옅은 워터마크와 구도는 못 본다)',
    );
  }

  const keep = cleanTarget + (options.keepDownloadBackups && options.visionRoute ? 3 : 0);
  return { weakSectionPhotos, clean: rankDistinctCandidates(clean, prefersRecentSources(options.subjectContext.headingBody), options.subjectContext.requiredRoles, options.phashRegistry).slice(0, keep), fetched, duplicates, visionUsed, watermarkRejected, attemptedUrls };
}

/** The tier steps whose adapter the scope allows (all steps when there is no allow-list). */
export function scopeSteps<T extends { adapter: { name: string } }>(steps: readonly T[], scope?: IssueHarnessScope): T[] {
  const allowed = scope?.allowedSources;
  return allowed ? steps.filter((step) => allowed.includes(step.adapter.name)) : [...steps];
}

export function passesScope(candidate: IssueCandidateImage, scope?: IssueHarnessScope): boolean {
  return !scope?.candidateFilter || scope.candidateFilter(candidate);
}
