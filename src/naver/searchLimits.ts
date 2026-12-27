/**
 * What NAVER API HUB allows per search call from 2027-01-25 (notice of 2026-12-24, ncloud.com/support/notice/all/2366).
 *
 * At most 20 items, `start` up to 181, no newest-first order, and `total` stops at 200. Asking for more is answered with an error, so a
 * request written before the change would lose the collected material on that day without anyone touching the app. The developer-center
 * key is not part of the notice and keeps its own limits. Before the date nothing changes: newest-first is worth more than its stand-in.
 */
import type { NaverApiMode, NaverSearchParams, NaverSearchType } from './apiEndpoints.js';

export const HUB_LIMITS_FROM = Date.parse('2027-01-25T00:00:00+09:00');
export const HUB_MAX_DISPLAY = 20;
export const HUB_MAX_START = 181;
export const HUB_TOTAL_CAP = 200;
/** Local search keeps its own, smaller limits. */
const OWN_LIMITS: ReadonlySet<NaverSearchType> = new Set<NaverSearchType>(['local']);

export const hubLimitsApply = (mode: NaverApiMode | undefined, now: number): boolean => mode === 'hub' && now >= HUB_LIMITS_FROM;

const capped = (value: string | number | undefined, max: number): string | number | undefined => (Number(value) > max ? max : value);

/** The same request inside the limits of the key it goes out with. */
export function withinSearchLimits(type: NaverSearchType, params: NaverSearchParams, mode: NaverApiMode, now: number = Date.now()): NaverSearchParams {
  if (!hubLimitsApply(mode, now) || OWN_LIMITS.has(type)) return params;
  return {
    ...params,
    display: capped(params.display, HUB_MAX_DISPLAY),
    start: capped(params.start, HUB_MAX_START),
    sort: params.sort === 'date' ? 'sim' : params.sort,
  };
}

/** Blog items carry `postdate` (20261228), news items `pubDate` (RFC 822). 0 = no date on the item. */
function itemTime(item: unknown): number {
  const { postdate, pubDate } = (item ?? {}) as { postdate?: unknown; pubDate?: unknown };
  const day = /^(\d{4})(\d{2})(\d{2})$/.exec(String(postdate ?? ''));
  const time = Date.parse(day ? `${day[1]}-${day[2]}-${day[3]}T00:00:00+09:00` : String(pubDate ?? ''));
  return Number.isFinite(time) ? time : 0;
}

/** Newest first, for a caller that asked for that order and could not get it. Anything without dates stays as it came. */
export function newestFirst<T>(data: T, params: NaverSearchParams, mode: NaverApiMode | undefined, now: number = Date.now()): T {
  const items = (data as { items?: unknown } | null)?.items;
  if (params.sort !== 'date' || !hubLimitsApply(mode, now) || !Array.isArray(items) || !items.some((item) => itemTime(item) > 0)) return data;
  return { ...data, items: [...items].sort((a, b) => itemTime(b) - itemTime(a)) };
}

/** True when `total` only says "200 or more": it must not be read as a small number of competing posts. */
export const isTotalCapped = (total: unknown, mode: NaverApiMode | undefined, now: number = Date.now()): boolean =>
  hubLimitsApply(mode, now) && Number(total) >= HUB_TOTAL_CAP;
