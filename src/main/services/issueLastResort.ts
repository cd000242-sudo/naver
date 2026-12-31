// src/main/services/issueLastResort.ts
// [2026-12-25 사장님 "사람이 두 번 손 안 가게 하는 게 핵심"] A heading is not left empty while something usable was seen.
// Order, best first: 1) the closest photo already judged for this heading, 2) a photo of the same subject judged for
// another heading. Every one keeps its source page, and the owner's log says which headings were filled this way.
// Nothing here asks a model again. [2026-12-28 owner "why did you capture the site itself?"] A heading nothing was seen
// for stays empty: there is no step that photographs a news page.

import { creditableEntry, type CreditedFallbackSink, type OverlayOnlyEntry } from '../../crawler/issueHarness/creditedFallback.js';
import { hammingDistance, sharesPanel, type PanelPrint } from '../../crawler/issueHarness/candidateFetcher.js';
import type { PhashRegistry } from '../../crawler/issueHarness/funnel.js';
import { isCoverSlot } from '../../crawler/issueHarness/sectionPhotoQuality.js';
import { requestedCohort } from '../../crawler/issueHarness/programCohort.js';
import type { IssueCandidateImage, IssueCollectPayload, IssueHarnessOptions, IssueHarnessResult, IssueQueryPlan } from '../../crawler/issueHarness/types.js';

const SAME_PHOTO_DISTANCE = 8;

const total = (entry: OverlayOnlyEntry): number => (entry.relevanceScore ?? 0) * 2 + (entry.qualityScore ?? 0) + (entry.evidenceLevel === 'portrait' ? 0 : 20);

interface Filling { readonly heading: string; readonly candidate: IssueCandidateImage; readonly dhash?: bigint; readonly panelPrint?: PanelPrint }

/** Steps 1 and 2. A photo (or a re-post of it) is used once; a private person's name never brings a stranger's photo. */
export function fillFromSeen(empty: readonly string[], sink: CreditedFallbackSink, usedUrls: ReadonlySet<string>, usedHashes: readonly bigint[], allowOtherHeadings: boolean,
  ownSubject: ReadonlySet<string> = new Set(), usedPanels: readonly PanelPrint[] = []): Filling[] {
  const pick = (heading: string, entries: readonly OverlayOnlyEntry[], done: readonly Filling[]): OverlayOnlyEntry | undefined => {
    const urls = new Set([...usedUrls, ...done.map(item => item.candidate.url)]);
    const hashes = [...usedHashes, ...done.flatMap(item => item.dhash === undefined ? [] : [item.dhash])];
    const panels = [...usedPanels, ...done.flatMap(item => item.panelPrint ? [item.panelPrint] : [])];
    return [...entries].sort((a, b) => total(b) - total(a)).find(entry => creditableEntry(entry) && !urls.has(entry.candidate.url) && !(entry.coverUnfit && isCoverSlot(heading))
      && !panels.some(panel => sharesPanel(panel, entry.panelPrint))
      && !(entry.dhash !== undefined && hashes.some(hash => hammingDistance(hash, entry.dhash as bigint) <= SAME_PHOTO_DISTANCE)));
  };
  const add = (done: Filling[], heading: string, entry: OverlayOnlyEntry | undefined): Filling[] => entry
    ? [...done, { heading, candidate: { ...entry.candidate, evidenceLevel: entry.evidenceLevel, relevanceScore: entry.relevanceScore, qualityScore: entry.qualityScore, creditedFallback: true }, dhash: entry.dhash, panelPrint: entry.panelPrint }] : done;
  const own = empty.reduce<Filling[]>((done, heading) => add(done, heading, pick(heading, sink.get(heading.trim()) ?? [], done)), []);
  if (!allowOtherHeadings) return own;
  // A heading about its own person or product neither borrows nor lends: the picture would show someone else.
  const shared = [...sink].flatMap(([heading, entries]) => ownSubject.has(heading) ? [] : entries);
  return empty.filter(heading => !ownSubject.has(heading.trim()) && !own.some(item => item.heading === heading))
    .reduce<Filling[]>((done, heading) => add(done, heading, pick(heading, shared, done)), own);
}

export function fillLastResort<T extends IssueHarnessResult>(payload: IssueCollectPayload, plan: IssueQueryPlan, value: T, sink: CreditedFallbackSink,
  registry: PhashRegistry, options: Pick<IssueHarnessOptions, 'signal' | 'log'>): T {
  const empty = payload.headings.map(heading => heading.title).filter(title => !value.images[title]?.length);
  if (!empty.length || options.signal?.aborted) return value;
  const used = new Set(Object.values(value.images).flat());
  const ownSubject = new Set(plan.querySets.filter(set => set.sectionSubject).map(set => set.heading.trim()));
  // A name alone may be a stranger's; for a season topic the check has already confirmed programme, season and name.
  const samePerson = plan.subjectType !== 'private' || Boolean(requestedCohort(payload.mainKeyword || payload.title));
  // Credited photos were placed without entering the registry.
  const placed = [...sink.values()].flat().filter(entry => used.has(entry.candidate.url));
  const filled = fillFromSeen(empty, sink, used, [...registry.hashes, ...placed.flatMap(entry => entry.dhash === undefined ? [] : [entry.dhash])], samePerson, ownSubject,
    [...(registry.panels ?? []), ...placed.flatMap(entry => entry.panelPrint ? [entry.panelPrint] : [])]);
  if (!filled.length) return value;
  options.log?.(`🧩 딱 맞는 사진이 없던 ${filled.length}칸은 가장 가까운 자료로 채웠습니다 — ${filled.map(item => item.heading).join(', ')}`);
  return {
    ...value,
    images: { ...value.images, ...Object.fromEntries(filled.map(item => [item.heading, [item.candidate.url]])) },
    candidates: { ...value.candidates, ...Object.fromEntries(filled.map(item => [item.heading, [item.candidate, ...(value.candidates[item.heading] ?? [])]])) },
    stats: { ...value.stats, creditedFallbacks: (value.stats.creditedFallbacks ?? 0) + filled.length },
  };
}
