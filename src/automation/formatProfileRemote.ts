/**
 * [v2.11.416] The "추천 서식" follows the daily home-feed measurement (owner 2026-12-01: "최근 기준이어야지, 네이버는
 * 매일 바뀐다"; 2026-12-02: change only when the 7-day leader changes — that rule lives in the measuring script,
 * scripts/homefeed-format/lib/decide.mjs).
 *
 * The published file is external input. Only the three switches the editor can already type are read from it
 * (subheading, emphasis, divider); body font size, body colour and every other value stay the app's own
 * (RECOMMENDED_FORMAT_PROFILE). A file that fails any check changes nothing. No I/O here: main fetches the file
 * (main/services/formatProfileSource.ts) and hands the parsed value to setRemoteFormatProfile.
 */
import {
  RECOMMENDED_FORMAT_PROFILE, type RecommendedEmphasis, type RecommendedFormatProfile, type RecommendedSubheading,
} from './recommendedFormatProfile.js';

/** Public file, no login. Rebuilt once a day by .github/workflows/homefeed-format.yml. */
export const HOMEFEED_FORMAT_URL = 'https://leaderspro.kr/data/homefeed-format.json';
const SUPPORTED_VERSION = 1;
/** The measuring script publishes nothing below this; a smaller number means a file not written by it. */
const MIN_POSTS = 150;
const MAX_POSTS = 5_000;
const SUBHEADINGS: readonly RecommendedSubheading[] = ['quotation-line', 'quotation-default', 'styled-text'];
const EMPHASES: readonly RecommendedEmphasis[] = ['none', 'bold', 'highlight'];
const SUBHEADING_LABEL: Readonly<Record<RecommendedSubheading, string>> = Object.freeze({
  'quotation-line': '인용구(세로줄)', 'quotation-default': '인용구(따옴표)', 'styled-text': '굵은 색 글씨',
});
const EMPHASIS_LABEL: Readonly<Record<RecommendedEmphasis, string>> = Object.freeze({ none: '없음', bold: '굵게', highlight: '형광펜' });

export interface RemoteFormatSwitches {
  readonly subheading: RecommendedSubheading;
  readonly emphasis: RecommendedEmphasis;
  readonly divider: boolean;
  /** KST date of the measurement (YYYY-MM-DD). */
  readonly measuredOn: string;
  /** Posts measured in the 7-day window. */
  readonly posts: number;
}

const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;

function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** Null unless every value is one the editor can type and the file looks like the measuring script's own output. */
export function parseRemoteFormatProfile(input: unknown): RemoteFormatSwitches | null {
  const top = record(input);
  const profile = record(top?.profile);
  const posts = record(top?.window)?.posts;
  if (!top || !profile || top.version !== SUPPORTED_VERSION || !isCalendarDate(top.measuredOn)) return null;
  if (typeof posts !== 'number' || !Number.isInteger(posts) || posts < MIN_POSTS || posts > MAX_POSTS) return null;
  const { subheading, emphasis, divider } = profile;
  if (!SUBHEADINGS.includes(subheading as RecommendedSubheading) || !EMPHASES.includes(emphasis as RecommendedEmphasis) || typeof divider !== 'boolean') return null;
  return Object.freeze({
    subheading: subheading as RecommendedSubheading, emphasis: emphasis as RecommendedEmphasis, divider,
    measuredOn: top.measuredOn, posts,
  });
}

/** The base profile with the three measured switches replaced. `null` returns the base itself. */
export function mergeFormatProfile(base: RecommendedFormatProfile, remote: RemoteFormatSwitches | null): RecommendedFormatProfile {
  if (!remote) return base;
  return Object.freeze({
    ...base,
    measuredOn: remote.measuredOn,
    sampleSize: Object.freeze({ last3Days: base.sampleSize.last3Days, last7Days: remote.posts }),
    subheading: remote.subheading, emphasis: remote.emphasis, divider: remote.divider,
  });
}

let remoteSwitches: RemoteFormatSwitches | null = null;
let mergedProfile: RecommendedFormatProfile = RECOMMENDED_FORMAT_PROFILE;

/** main calls this with a parsed file (or null to return to the built-in profile). */
export function setRemoteFormatProfile(value: RemoteFormatSwitches | null): void {
  remoteSwitches = value;
  mergedProfile = mergeFormatProfile(RECOMMENDED_FORMAT_PROFILE, value);
}

export function currentRemoteFormatProfile(): RemoteFormatSwitches | null {
  return remoteSwitches;
}

/** What a post is formatted with right now: the measured switches when a valid file was received, else the built-in profile. */
export function activeRecommendedFormatProfile(): RecommendedFormatProfile {
  return mergedProfile;
}

/** One log line when a measured profile is taken, saying what differs from the built-in values. */
export function describeRemoteFormatProfile(base: RecommendedFormatProfile, remote: RemoteFormatSwitches): string {
  const differences = [
    remote.subheading !== base.subheading ? `소제목 ${SUBHEADING_LABEL[remote.subheading]}` : '',
    remote.emphasis !== base.emphasis ? `강조 ${EMPHASIS_LABEL[remote.emphasis]}` : '',
    remote.divider !== base.divider ? `구분선 ${remote.divider ? '있음' : '없음'}` : '',
  ].filter(Boolean);
  return `[FormatProfile] 추천 서식 ${remote.measuredOn} 측정(${remote.posts}편) 적용 — ${differences.length ? differences.join(' · ') : '앱 기본값과 같음'}`;
}
