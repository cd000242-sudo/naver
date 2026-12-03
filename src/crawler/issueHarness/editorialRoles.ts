import type { EditorialEvidenceLevel, EditorialImageRole } from './types.js';

const ROLES: readonly EditorialImageRole[] = ['portrait', 'group', 'primary-material', 'daily-life', 'recording', 'performance'];

/** Reject a malformed array as a whole; never turn unknown metadata into certified evidence. */
export function parseEditorialRoles(value: unknown): EditorialImageRole[] | undefined {
  if (!Array.isArray(value) || !value.every(role => typeof role === 'string' && ROLES.includes(role as EditorialImageRole))) return undefined;
  return [...new Set(value)] as EditorialImageRole[];
}

export function parseEditorialEvidence(value: unknown): EditorialEvidenceLevel | undefined {
  return value === 'direct' || value === 'context' || value === 'portrait' ? value : undefined;
}

/** A preferred mood/activity is not a hard requirement; only explicit material/group passages qualify. */
export function requiredEditorialRoles(value: unknown, body?: string): EditorialImageRole[] | undefined {
  return parseEditorialRoles(value)?.filter(role =>
    role === 'primary-material' ? /자필|편지|발표문|입장문|공지문|성명서|원문/u.test(body || '')
      : role === 'group' && /완전체|단체|멤버.{0,12}(함께|모인)|팀.{0,6}사진/u.test(body || ''));
}

export function missingRequiredRoles(
  items: readonly { verifiedRoles?: EditorialImageRole[]; evidenceLevel?: EditorialEvidenceLevel }[],
  required: readonly EditorialImageRole[] = [],
): EditorialImageRole[] {
  const verified = new Set(items.filter(item => item.evidenceLevel === 'direct').flatMap(item => item.verifiedRoles || []));
  return [...new Set(required)].filter(role => !verified.has(role));
}
