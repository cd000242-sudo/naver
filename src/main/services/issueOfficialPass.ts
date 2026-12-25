// src/main/services/issueOfficialPass.ts
// First step for a post about a service, a product, a scheme or a place: open its public pages, take the parts that
// explain each heading, and place them. Photo search then runs only for the headings that are still empty.

import { classifyOfficialDomain } from '../../crawler/docCapture/officialSourceFinder.js';
import { fetchAndValidateCandidate, type FetchedCandidate } from '../../crawler/issueHarness/candidateFetcher.js';
import { addOverlayOnly } from '../../crawler/issueHarness/creditedFallback.js';
import { isEntitySubject } from '../../crawler/issueHarness/entitySubject.js';
import { registerPlacedPhotos, type PhashRegistry } from '../../crawler/issueHarness/funnel.js';
import { publicPageUrl } from '../../crawler/issueHarness/officialPages.js';
import { isCoverSlot } from '../../crawler/issueHarness/sectionPhotoQuality.js';
import type { IssueCandidateImage, IssueCollectPayload, IssueHarnessOptions, IssueHarnessResult, IssueQueryPlan } from '../../crawler/issueHarness/types.js';
import type { CaptureTarget } from '../../crawler/pageCapture/capturePages.js';
import type { ClipSection } from '../../crawler/pageCapture/clipPlan.js';
import type { CaptureMatches, CaptureShot } from '../../crawler/pageCapture/matchCaptures.js';
import { fetchNaverSearch } from '../../crawler/shared/naverApiCredentials.js';
import { untilAborted } from './issueHeadlines.js';

const MAX_TARGETS = 6;
/** Where unused screens wait for the last resort: they belong to no heading. */
const SPARE_SCREENS = '공식 화면';

export interface OfficialPassDeps {
  search(query: string): Promise<string[]>;
  capture(targets: readonly CaptureTarget[], sections: readonly ClipSection[], options: { signal?: AbortSignal; log?: (message: string) => void }): Promise<IssueCandidateImage[]>;
  load(candidate: IssueCandidateImage): Promise<FetchedCandidate | null>;
  match(subject: string, shots: readonly CaptureShot[], sections: readonly ClipSection[], route: IssueHarnessOptions['visionRoute']): Promise<CaptureMatches>;
}

export const defaultOfficialPassDeps: OfficialPassDeps = {
  async search(query) {
    const data = await fetchNaverSearch<{ items?: Array<{ link?: string }> }>('webkr', { query, display: 15 });
    return (data?.items ?? []).flatMap(item => item.link ? [item.link] : []);
  },
  async capture(targets, sections, options) {
    return (await import('../../crawler/pageCapture/capturePages.js')).capturePages(targets, sections, options);
  },
  load: candidate => fetchAndValidateCandidate(candidate),
  async match(subject, shots, sections, route) {
    return (await import('../../crawler/pageCapture/matchCaptures.js')).matchCaptures(subject, shots, sections, route);
  },
};

/** Domains many unrelated owners share: there only the whole host name says whose page it is. */
const SHARED_DOMAIN_RE = /^(?:naver\.com|tistory\.com|google\.com|daum\.net|kakao\.com|youtube\.com|wordpress\.com|blogspot\.com|notion\.site|github\.io|medium\.com|cafe24\.com|wixsite\.com|imweb\.me|(?:seoul|busan|daegu|incheon|gwangju|daejeon|ulsan|gyeonggi|gangwon|chungbuk|chungnam|jeonbuk|jeonnam|gyeongbuk|gyeongnam|jeju)\.kr)$/;

/** "support.claude.com" and "claude.com" are the same owner; "or.kr"-type endings keep one more label. */
function ownerDomain(url: string): string {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    const labels = host.split('.');
    const domain = labels.slice(/^(?:co|or|go|ac|re|ne|pe)$/.test(labels[labels.length - 2] ?? '') ? -3 : -2).join('.');
    return SHARED_DOMAIN_RE.test(domain) ? host : domain;
  } catch {
    return '';
  }
}

/** The plan's pages, then search results that sit on the same owner's domain or on a public body's domain. */
export async function officialTargets(plan: IssueQueryPlan, search: OfficialPassDeps['search']): Promise<CaptureTarget[]> {
  const named = plan.officialPages ?? [];
  const owners = new Set(named.map(ownerDomain).filter(Boolean));
  const results = await Promise.all((plan.officialQueries ?? []).map(query => search(query).catch(() => [] as string[])));
  const found = results.flat().map(publicPageUrl).filter((url): url is string => Boolean(url))
    .filter(url => owners.has(ownerDomain(url)) || classifyOfficialDomain(url) !== null);
  return [...new Set([...named, ...found])].slice(0, MAX_TARGETS).map(url => ({ url }));
}

export function clipSections(payload: IssueCollectPayload, plan: IssueQueryPlan): ClipSection[] {
  return payload.headings.filter(heading => !isCoverSlot(heading.title)).map(heading => ({
    heading: heading.title, body: heading.body, need: plan.querySets.find(set => set.heading.trim() === heading.title.trim())?.sceneNeed,
  }));
}

export function emptyStats(plan: IssueQueryPlan): IssueHarnessResult['stats'] {
  return { totalCandidates: 0, afterFilter: 0, perSource: {}, aiPlanUsed: plan.aiGenerated, visionInspected: 0, cleanTotal: 0 };
}

/** Undefined when the post is about a person, no public page is known, or no screen fits (photo search then does it all). */
export async function collectOfficialScreens(payload: IssueCollectPayload, plan: IssueQueryPlan, options: IssueHarnessOptions,
  registry: PhashRegistry, deps: OfficialPassDeps = defaultOfficialPassDeps): Promise<IssueHarnessResult | undefined> {
  if (!isEntitySubject(plan.subjectType) || options.signal?.aborted) return undefined;
  const sections = clipSections(payload, plan);
  try {
    const targets = await officialTargets(plan, deps.search);
    if (!targets.length || !sections.length) return undefined;
    options.log?.(`🏛️ 공식 페이지 ${targets.length}곳을 열어 필요한 부분을 캡처합니다`);
    const captured = await deps.capture(targets, sections, { signal: options.signal, log: options.log });
    const unique = captured.filter((item, i) => captured.findIndex(other => other.url === item.url) === i);
    const loaded = (await Promise.all(unique.map(deps.load))).filter((item): item is FetchedCandidate => item !== null);
    if (!loaded.length || options.signal?.aborted) return undefined;
    // The picture check cannot be interrupted, so a cancel stops waiting for it.
    const judged = await untilAborted(deps.match(plan.mainSubject, loaded, sections, options.visionRoute), options.signal, undefined);
    if (!judged || options.signal?.aborted) return undefined;
    const { placed: matches, spare } = judged;
    for (const shot of spare) {
      const item = loaded.find(photo => photo.candidate.url === shot.candidate.url);
      if (item && options.creditedFallbackSink) addOverlayOnly(options.creditedFallbackSink, SPARE_SCREENS, { ...item, evidenceLevel: 'context', relevanceScore: 50, qualityScore: 60 }, true);
    }
    if (!matches.length) return undefined;
    const placed = matches.flatMap(match => {
      const item = loaded.find(photo => photo.candidate.url === match.shot.candidate.url);
      return item ? [{ heading: match.heading, item, candidate: { ...item.candidate, relevanceScore: match.fit, evidenceLevel: 'direct' as const } }] : [];
    });
    registerPlacedPhotos(registry, placed.map(entry => entry.item));
    for (const entry of placed) options.onPhotosPlaced?.(entry.heading, [{ ...entry.item, candidate: entry.candidate }]);
    options.log?.(`🏛️ 공식 화면으로 ${placed.length}칸을 채웠습니다`);
    return {
      images: Object.fromEntries(placed.map(entry => [entry.heading, [entry.candidate.url]])),
      candidates: Object.fromEntries(placed.map(entry => [entry.heading, [entry.candidate]])),
      stats: { ...emptyStats(plan), totalCandidates: loaded.length, afterFilter: loaded.length, perSource: { 'page-capture': placed.length }, visionInspected: options.visionRoute ? loaded.length : 0, cleanTotal: placed.length },
    };
  } catch (error) {
    // The photo search still runs; an unusable engine is reported there with its own notice.
    console.warn('[IssueOfficialPass] 공식 화면 단계를 건너뜁니다:', error instanceof Error ? error.message : String(error));
    return undefined;
  }
}
