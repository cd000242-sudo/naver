import type { EditorialImageRole, IssueCandidateImage, IssueHarnessResult, IssueQueryPlan } from '../../crawler/issueHarness/types.js';

export interface RequiredCoverageGap { heading: string; roles: EditorialImageRole[] }
export interface IssueRequiredCoverage {
  /** Counts sections, not individual roles. Every required role must be verified for a section to count. */
  requiredCount: number;
  satisfiedCount: number;
  requirements: RequiredCoverageGap[];
  missing: RequiredCoverageGap[];
}

export function verifiedRequiredRoles(candidate: IssueCandidateImage): readonly EditorialImageRole[] {
  return candidate.evidenceLevel === 'direct' ? candidate.verifiedRoles || [] : [];
}

export function requiredCoverage(plan: IssueQueryPlan, result: IssueHarnessResult): IssueRequiredCoverage | undefined {
  const required = plan.querySets.filter(set => (set.requiredRoles?.length || 0) > 0);
  if (!required.length) return undefined;
  const missing = required.flatMap(set => {
    const placed = new Set(result.images[set.heading] || []);
    const roles = new Set((result.candidates[set.heading] || []).filter(candidate => placed.has(candidate.url)).flatMap(candidate => [...verifiedRequiredRoles(candidate)]));
    const absent = [...new Set(set.requiredRoles)].filter(role => !roles.has(role));
    return absent.length ? [{ heading: set.heading, roles: absent }] : [];
  });
  return { requiredCount: required.length, satisfiedCount: required.length - missing.length,
    requirements: required.map(set => ({ heading: set.heading, roles: [...new Set(set.requiredRoles)] })), missing };
}

export function coverageWarning(coverage?: IssueRequiredCoverage): string | undefined {
  return coverage?.missing.length ? `⚠️ 필수 자료 미확보 ${coverage.missing.length}칸 — ${coverage.missing.map(gap => gap.heading).join(', ')} (기존 사진 유지)` : undefined;
}

/** Replace a filled fallback only when new, actually placed evidence fills a missing role. */
export function mergeRequiredRepairs(first: IssueHarnessResult, second: IssueHarnessResult, merged: IssueHarnessResult, plan: IssueQueryPlan, gaps: readonly RequiredCoverageGap[]): IssueHarnessResult {
  const patches = gaps.filter(gap => (first.images[gap.heading]?.length || 0) > 0).map(gap => {
    const placed = new Set(second.images[gap.heading] || []);
    const otherPlaced = new Set(Object.entries(first.images).filter(([title]) => title !== gap.heading).flatMap(([, urls]) => urls));
    const newer = (second.candidates[gap.heading] || []).filter(candidate => placed.has(candidate.url) && !otherPlaced.has(candidate.url)
      && verifiedRequiredRoles(candidate).some(role => gap.roles.includes(role)));
    if (!newer.length) return null;
    const set = plan.querySets.find(item => item.heading === gap.heading);
    const oldCandidates = first.candidates[gap.heading] || [];
    const oldPlaced = first.images[gap.heading] || [];
    const existingDirect = oldCandidates.filter(candidate => oldPlaced.includes(candidate.url)
      && verifiedRequiredRoles(candidate).some(role => set?.requiredRoles?.includes(role)));
    // Two group photos must not displace an already verified letter when both roles are required.
    const needed = newer.reduce<IssueCandidateImage[]>((picked, candidate) => {
      const covered = new Set(picked.flatMap(item => [...verifiedRequiredRoles(item)]));
      return verifiedRequiredRoles(candidate).some(role => gap.roles.includes(role) && !covered.has(role)) ? [...picked, candidate] : picked;
    }, []);
    const target = Math.min(3, Math.max(set?.recommendedImages || 1, set?.requiredRoles?.length || 1));
    const images = [...new Set([...needed.map(candidate => candidate.url), ...existingDirect.map(candidate => candidate.url), ...oldPlaced])].slice(0, target);
    const candidates = [...newer, ...oldCandidates.filter(candidate => !newer.some(item => item.url === candidate.url))];
    return { heading: gap.heading, images, candidates };
  }).filter((patch): patch is NonNullable<typeof patch> => patch !== null);
  return { ...merged,
    images: { ...merged.images, ...Object.fromEntries(patches.map(patch => [patch.heading, patch.images])) },
    candidates: { ...merged.candidates, ...Object.fromEntries(patches.map(patch => [patch.heading, patch.candidates])) },
  };
}
