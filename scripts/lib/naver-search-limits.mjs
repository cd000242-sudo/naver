/**
 * NAVER's search API from 2027-01-25 16:00: at most 20 items a request, `sort=date` is gone, `total` stops at 200, and one
 * key answers 5,000 searches a day (https://www.ncloud.com/support/notice/all/2366). The rules start at midnight of that day.
 * Before the day nothing here changes anything. LEWORD_SEARCH_LIMITS_FROM moves the day, to rehearse or when NAVER postpones it.
 */
export const SEARCH_TOTAL_CAP = 200;
export const SEARCH_MAX_DISPLAY = 20;
const LIMITS_FROM = Date.parse('2027-01-25T00:00:00+09:00');

export function searchLimitsApply(now = Date.now()) {
    const moved = Date.parse(globalThis.process?.env?.LEWORD_SEARCH_LIMITS_FROM || ''); // The site reads this file in a browser too.
    return now >= (Number.isFinite(moved) ? moved : LIMITS_FROM);
}

/** 200 is then "200 or more", never a count. */
export const isTotalCapped = (total, now = Date.now()) => searchLimitsApply(now) && Number(total) >= SEARCH_TOTAL_CAP;

const dayOf = (now) => new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);

/**
 * One script's share of the 5,000 a day. The count is kept in the measure cache, which the rounds of a day hand on to each other.
 * take() answers false when the share is used up; before the day it always answers true and counts nothing.
 */
export function callShare(cache, name, most, now = Date.now()) {
    const key = `calls:${name}:${dayOf(now)}`;
    return {
        take() {
            if (!searchLimitsApply(now)) return true;
            const used = cache.get(key, 48 * 3_600_000, now) ?? 0;
            if (used >= most) return false;
            cache.set(key, used + 1, now);
            return true;
        },
    };
}
