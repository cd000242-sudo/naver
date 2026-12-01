// Turns one 7-day measurement (result.json groups.recent) into the "추천 서식" values the app can type, and keeps the
// previous value unless the leader really changed (owner decision 2026-12-02: "7일 묶음에서 1위가 바뀔 때만 반영").
// Pure: no I/O. Only three switches are decided here; body font size and colour are the owner's own choices and stay
// in the app (src/automation/recommendedFormatProfile.ts).

export const SUBHEADINGS = Object.freeze(['quotation-line', 'quotation-default', 'styled-text']);
export const EMPHASES = Object.freeze(['none', 'bold', 'highlight']);
/** A challenger must lead the value in use by this many percentage points; a near tie changes nothing. */
export const SWITCH_MARGIN = 3;
/** Fewer measured posts than this: the run decides nothing (the fetch was cut short or the pool was thin). */
export const MIN_POSTS = 150;

const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
const round1 = (value) => Math.round(value * 10) / 10;

/** Shares (percent of posts) the decision reads, with the names the app uses. */
export function readEvidence(group) {
  const method = group?.headingMethod || {};
  const shape = group?.headingQuoteShape || {};
  const emphasis = group?.emphasis || {};
  let bold = 0; let highlight = 0;
  for (const [key, entry] of Object.entries(emphasis)) {
    if (key === 'none') continue;
    if (key.includes('highlight')) highlight += num(entry?.pct); else bold += num(entry?.pct);
  }
  return {
    posts: num(group?.n),
    headingMethod: { quote: num(method.quote?.pct), styled: num(method.styled?.pct) },
    quoteShape: { line: num(shape.quotation_line?.pct), default: num(shape.default?.pct) },
    emphasis: { none: num(emphasis.none?.pct), bold: round1(bold), highlight: round1(highlight) },
    dividerPostPct: num(group?.extras?.dividerPostPct),
  };
}

/** The leader of `shares`, unless `current` is one of the options and the leader is not ahead of it by the margin. */
export function pickWithMargin(shares, current, margin = SWITCH_MARGIN) {
  const entries = Object.entries(shares);
  const [leader, leaderShare] = entries.reduce((best, entry) => (entry[1] > best[1] ? entry : best), entries[0]);
  if (current === undefined || !(current in shares) || leader === current) return leader;
  return leaderShare - shares[current] >= margin ? leader : current;
}

function decideSubheading(evidence, current) {
  const currentMethod = current === 'styled-text' ? 'styled' : current ? 'quote' : undefined;
  const method = pickWithMargin(evidence.headingMethod, currentMethod);
  if (method === 'styled') return 'styled-text';
  const currentShape = current === 'quotation-line' ? 'line' : current === 'quotation-default' ? 'default' : undefined;
  return pickWithMargin(evidence.quoteShape, currentShape) === 'line' ? 'quotation-line' : 'quotation-default';
}

function decideDivider(evidence, current) {
  if (current === true) return evidence.dividerPostPct > 50 - SWITCH_MARGIN;
  if (current === false) return evidence.dividerPostPct >= 50 + SWITCH_MARGIN;
  return evidence.dividerPostPct >= 50;
}

/**
 * @param group result.json groups.recent (the 7-day window)
 * @param previous the profile published last time ({subheading, emphasis, divider}) or null on the first run
 * @returns {{ decided: boolean, reason?: string, profile: object|null, changed: string[], evidence: object }}
 */
export function decideFormatProfile(group, previous) {
  const evidence = readEvidence(group);
  const kept = previous && SUBHEADINGS.includes(previous.subheading) && EMPHASES.includes(previous.emphasis) && typeof previous.divider === 'boolean'
    ? { subheading: previous.subheading, emphasis: previous.emphasis, divider: previous.divider } : null;
  if (evidence.posts < MIN_POSTS) return { decided: false, reason: 'sample-too-small', profile: kept, changed: [], evidence };
  const profile = {
    subheading: decideSubheading(evidence, kept?.subheading),
    emphasis: pickWithMargin(evidence.emphasis, kept?.emphasis),
    divider: decideDivider(evidence, kept?.divider),
  };
  const changed = kept ? Object.keys(profile).filter((key) => profile[key] !== kept[key]) : [];
  return { decided: true, profile, changed, evidence };
}
