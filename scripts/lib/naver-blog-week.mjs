/**
 * How many blog posts were written about a word this week, from 2027-01-25 on. The search API then no longer sorts by date and
 * stops counting at 200, so NAVER's own blog tab is opened once: this week only, newest first. Its first page holds 30 posts and says
 * how old each one is. Fewer than 30 is the exact number; a full page tells the pace ("30 posts in 9 hours").
 * Measured 2026-12-29 against the count the API still gave: scripts/tests/naver-blog-week.test.mjs keeps the examples.
 */
const PAGE = 30;
const WEEK_HOURS = 168;
const COMPUTER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
const HOURS = { 초: 0, 분: 1 / 60, 시간: 1, 일: 24 };

/** { week, about }: `about` when the page was full and the number is a pace. null = this is not a result page. */
export function readWeek(html) {
    const page = String(html ?? '');
    if (!page.includes('id="main_pack"')) return null;
    // Only ages count: the date filter of the page itself prints two calendar dates.
    const ages = [...page.matchAll(/>\s*(\d+)(초|분|시간|일) 전\s*</g)].map(([, count, unit]) => Number(count) * HOURS[unit]);
    if (ages.length < PAGE) return { week: ages.length, about: false };
    // "9시간 전" is anything from 9 to 10 hours: the middle is taken.
    const oldest = Math.max(...ages);
    const span = oldest + (oldest >= 24 ? 12 : oldest >= 1 ? 0.5 : 0);
    const pace = (ages.length * WEEK_HOURS) / Math.max(span, 0.25);
    const step = 10 ** Math.max(0, Math.floor(Math.log10(pace)) - 1);
    return { week: Math.max(PAGE, Math.round(pace / step) * step), about: true };
}

export async function openBlogWeek(keyword, { request = fetch } = {}) {
    const url = `https://search.naver.com/search.naver?ssc=tab.blog.all&sm=tab_jum&query=${encodeURIComponent(keyword)}&nso=${encodeURIComponent('so:dd,p:1w')}`;
    try {
        const response = await request(url, { headers: { 'User-Agent': COMPUTER, 'Accept-Language': 'ko-KR,ko;q=0.9' }, signal: AbortSignal.timeout(15_000) });
        return response.ok ? readWeek(await response.text()) : null;
    } catch {
        return null;
    }
}
