// src/renderer/modules/issueCollectPlacement.ts
// What the issue collector does with a slot that already holds a picture, and how the run is summed up.
// [v2.11.421] Owner 2026-12-02 "왜 하나도 배치가 안 됐지": four slots had clean photos, each already held a picture,
//   and the run ended with "0개 배치".
// [v2.11.422] Owner 2026-12-02 "기존 이미지가 있는 상태에서 수집하거나 생성하면 기존 이미지를 바꾼다는 개념으로":
//   a slot for which photos were found takes them whatever it held (no guessing where the old picture came from —
//   pictures made with "프롬프트대로 이미지 생성하기" carry no engine name). A slot with no clean photo keeps what it has.
// Inline bundle = single scope → every top-level runtime identifier is prefixed issueCollect*.
import type { EditorialEvidenceLevel, EditorialImageRole } from '../../crawler/issueHarness/types.js';

export type IssueCollectSlotAction = 'place' | 'replace';

/** 'replace' when the slot already holds any picture, else 'place'. */
export function issueCollectSlotAction(existing: readonly unknown[] | undefined | null): IssueCollectSlotAction {
  return existing && existing.length > 0 ? 'replace' : 'place';
}

export function issueCollectReplacedLine(heading: string): string {
  return `🔁 "${heading}" 기존 이미지를 찾은 사진으로 바꿨습니다`;
}

export interface IssueCollectCounts {
  /** Slots that were empty and now hold photos. */
  readonly placed: number;
  /** Slots whose pictures were replaced by the photos found. */
  readonly replaced: number;
  /** Slots for which no clean photo was found (whatever they held stays). */
  readonly empty: number;
  readonly savedToDisk: number;
}

/** One closing line that never reads as a bare "0": it says what happened to every slot. */
export function issueCollectSummaryLine(counts: IssueCollectCounts): string {
  const parts = [
    `${counts.placed + counts.replaced}칸 배치`,
    counts.replaced > 0 ? `그중 ${counts.replaced}칸은 기존 이미지를 바꿈` : '',
    counts.empty > 0 ? `맞는 사진을 못 찾은 칸 ${counts.empty}(그대로 둠)` : '',
    `${counts.savedToDisk}장 저장`,
  ].filter(Boolean);
  return `✅ 이슈 끝판왕 수집 완료: ${parts.join(' · ')}`;
}

interface IssueCollectSavedPhoto {
  url: string; filePath: string; previewDataUrl?: string; sourceUrl?: string; caption?: string;
  /** [2026-12-16] Screen-only line of a captured broadcast scene (caption + clip + "2분 13초"); the published caption is `caption`. */
  sourceDetail?: string;
  verifiedRoles?: EditorialImageRole[]; evidenceLevel?: EditorialEvidenceLevel;
}

const issueCollectVerifiedRoleNames: readonly string[] = ['portrait', 'group', 'primary-material', 'daily-life', 'recording', 'performance'];
export function issueCollectVerifiedMetadata(candidate: any): Pick<IssueCollectSavedPhoto, 'verifiedRoles' | 'evidenceLevel'> {
  const roles = candidate?.verifiedRoles;
  const evidence = candidate?.evidenceLevel;
  return {
    ...(Array.isArray(roles) && roles.every(role => issueCollectVerifiedRoleNames.includes(role)) ? { verifiedRoles: [...new Set(roles)] as EditorialImageRole[] } : {}),
    ...(['direct', 'context', 'portrait'].includes(evidence) ? { evidenceLevel: evidence as EditorialEvidenceLevel } : {}),
  };
}

/** Requirements describe the need, never the evidence. Recheck only the photos actually retained. */
export function issueCollectMissingRequired(coverage: any, getImages: (heading: string) => readonly any[]): number {
  if (!Array.isArray(coverage?.requirements)) return Array.isArray(coverage?.missing) ? coverage.missing.length : 0;
  return coverage.requirements.filter((requirement: any) => {
    if (!Array.isArray(requirement?.roles) || !requirement.roles.length) return true;
    const actual = getImages(String(requirement.heading || '')).filter(image => typeof image?.filePath === 'string' && image.filePath.trim());
    const verified = actual.filter(image => image.evidenceLevel === 'direct').flatMap(image => issueCollectVerifiedMetadata(image).verifiedRoles || []);
    return requirement.roles.some((role: unknown) => !verified.includes(role as EditorialImageRole));
  }).length;
}

type IssueCollectSource = { sourceUrl?: string; caption?: string; detail?: string };

function issueCollectEligibleReserve(candidate: any, source: IssueCollectSource, requireScore: boolean): boolean {
  const score = candidate.relevanceScore;
  if (score === undefined ? requireScore : !(Number.isFinite(score) && score >= 70 && score <= 100)) return false;
  if (!candidate.creditedFallback) return true;
  return typeof source.caption === 'string' && !!source.caption.trim()
    && typeof source.sourceUrl === 'string' && /^https?:\/\//i.test(source.sourceUrl);
}

/** Download first; a failed remote URL must never replace a usable image in the manager. */
export async function issueCollectSaveSlotImages(options: {
  selectedUrls: readonly string[]; candidates: readonly any[];
  download: (url: string) => Promise<any>; sources?: Record<string, IssueCollectSource>;
  requireScoredFallback?: boolean; isFallbackUsed?: (url: string) => boolean;
  blockedFallbackUrls?: readonly string[]; reserveCap: number;
}): Promise<{ images: IssueCollectSavedPhoto[]; savedToDisk: number; failedDownloads: number; replacements: number; missing: number }> {
  const selected = [...new Set(options.selectedUrls.filter(url => typeof url === 'string' && url.trim()))];
  const candidates = options.candidates.filter(candidate => typeof candidate?.url === 'string' && candidate.url.trim());
  const sourceFor = (url: string, candidate: any): IssueCollectSource =>
    ({ ...issueCollectCandidateSource(candidate), ...options.sources?.[url] });
  const saved = new Map<string, IssueCollectSavedPhoto | null>();
  let failedDownloads = 0;
  const save = async (url: string): Promise<IssueCollectSavedPhoto | null> => {
    if (saved.has(url)) return saved.get(url)!;
    let photo: IssueCollectSavedPhoto | null = null;
    try {
      const result = await options.download(url);
      if (result?.success && typeof result.filePath === 'string' && result.filePath.trim()) {
        const candidate = candidates.find(item => item.url === url);
        const source = sourceFor(url, candidate);
        photo = { url, filePath: result.filePath.trim(),
          ...(typeof result.previewDataUrl === 'string' ? { previewDataUrl: result.previewDataUrl } : {}),
          ...(typeof source.sourceUrl === 'string' ? { sourceUrl: source.sourceUrl } : {}),
          ...(typeof source.caption === 'string' ? { caption: source.caption } : {}),
          ...(typeof source.detail === 'string' && source.detail.trim() ? { sourceDetail: source.detail.trim() } : {}),
          ...issueCollectVerifiedMetadata(candidate) };
      }
    } catch { /* Report the failed save below; never promote an unusable URL. */ }
    if (!photo) failedDownloads++;
    saved.set(url, photo);
    return photo;
  };
  for (const url of selected) await save(url);
  const blocked = new Set([...selected, ...(options.blockedFallbackUrls || [])]);
  // Use the same first verdict per URL for eligibility and saved metadata. A duplicate
  // or another slot's photo must not consume a retry or a place in the reserve library.
  const alternatives = candidates.filter(candidate => {
    const url = candidate.url;
    if (blocked.has(url) || options.isFallbackUsed?.(url)) return false;
    blocked.add(url);
    return issueCollectEligibleReserve(candidate, sourceFor(url, candidate), options.requireScoredFallback === true);
  }).slice(0, options.reserveCap).map(candidate => candidate.url);
  const images: IssueCollectSavedPhoto[] = []; let replacements = 0;
  for (const url of selected) {
    let photo = saved.get(url) || null;
    while (!photo && alternatives.length > 0) {
      const next = alternatives.shift()!;
      if (options.isFallbackUsed?.(next)) continue;
      const replacement = await save(next);
      if (options.isFallbackUsed?.(next)) continue;
      photo = replacement;
      if (photo) replacements++;
    }
    if (photo) images.push(photo);
  }
  // Keep the existing replacement library, but do not automatically place extra reserve photos.
  for (const url of alternatives) if (!options.isFallbackUsed?.(url)) await save(url);
  return { images, savedToDisk: [...saved.values()].filter(Boolean).length, failedDownloads, replacements, missing: selected.length - images.length };
}

function issueCollectCandidateSource(candidate: any): { sourceUrl?: string; caption?: string } {
  const credit = typeof candidate?.credit === 'string' ? candidate.credit : undefined;
  try {
    const page = new URL(candidate?.pageUrl);
    if (!/^https?:$/.test(page.protocol)) return credit ? { caption: credit } : {};
    return { sourceUrl: page.href, caption: credit || `출처: ${page.hostname.replace(/^www\./, '')}` };
  } catch { return credit ? { caption: credit } : {}; }
}
