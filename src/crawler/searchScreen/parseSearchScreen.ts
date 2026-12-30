/**
 * Turns the blocks of a NAVER result page into what the writer has to know (2026-12-27).
 *
 * Nothing here depends on a class name: NAVER renames them every few months. An article is a link to a page that is not a home page, its
 * title is the first readable text of that link and its snippet the next longer one. Ads, shopping, clips and pictures are left out.
 */
import type { CitedLink, RawScreenBlock, ScreenPlace, ScreenPost, SearchScreen } from './screenTypes.js';

const MAX_POSTS = 16;
const MAX_RELATED = 12;
const MAX_BRIEFING_LINES = 24;
const TITLE_CHARS = { min: 8, max: 110 };
const SNIPPET_CHARS = 220;

const NEW_WINDOW = /\s*새\s*창\s*열림\s*/gu;
const SKIPPED_BLOCK = /^(?:네이버\s*가격비교|네이버플러스\s*스토어|네이버\s*클립|이미지|쇼핑|플레이스|지도)(?:\n|$)|관련\s*광고|^파워링크/u;
const RELATED_BLOCK = /^(?:관련\s*검색어|함께\s*많이\s*찾는|연관\s*검색어)/u;
const NOT_A_TITLE = /^(?:\d+\s*(?:분|시간|일|주|개월|년)\s*전|\d{4}\.\d{1,2}\.\d{1,2}\.?|\d{1,2}:\d{2}(?::\d{2})?|네이버뉴스|자세히\s*보기|Keep에.*|.*›.*)$/u;
const SKIPPED_HOST = /^(?:(?:www|m|keep|help|adcr|ader|media|clip|search|shopping|smartstore|brand|map|place)\.)?naver\.com$|(?:^|\.)coupang\.com$/iu;

/** Lines of the answer that name a source, count sources or belong to the box itself. */
const BRIEFING_CHROME = /^(?:AI\s*브리핑|네이버\s*(?:블로그|카페|뉴스|지식백과|지식iN|포스트)|YouTube|\+\d+|출처(?:\s*\d+건.*)?|펼쳐서\s*더보기|접기|더보기|답변\s*복사|좋아요|싫어요|AI\s*답변으로.*|\d+\s*(?:분|시간|일|주|개월|년)\s*전|\d{4}\.\d{1,2}\.\d{1,2}\.?)$/u;
const BRIEFING_END = /^출처\s*\d+건/u;

const clean = (text: string): string => text.replace(NEW_WINDOW, ' ').replace(/\s+/gu, ' ').trim();

function placeOf(url: URL): ScreenPlace {
  const host = url.hostname.toLowerCase();
  if (/(?:^|\.)(?:blog\.naver\.com|in\.naver\.com|tistory\.com|post\.naver\.com|brunch\.co\.kr)$/u.test(host)) return 'blog';
  if (/(?:^|\.)cafe\.(?:naver|daum)\.(?:com|net)$/u.test(host)) return 'cafe';
  if (/(?:^|\.)(?:youtube\.com|youtu\.be|tv\.naver\.com)$/u.test(host)) return 'video';
  return 'web';
}

/** "https://blog.naver.com/id" and "https://site.kr/" are somebody's front door, not something they wrote. */
function isArticle(url: URL, place: ScreenPlace): boolean {
  const parts = url.pathname.split('/').filter(Boolean);
  if (place === 'video') return url.searchParams.has('v') || /^\/(?:shorts|v)\//u.test(url.pathname);
  if (place === 'blog' || place === 'cafe') return parts.length >= 2 || url.searchParams.has('logNo');
  return parts.length >= 1;
}

function postsOf(block: RawScreenBlock): ScreenPost[] {
  const news = /^뉴스(?:\n|$)/u.test(block.text.trim());
  const byPage = new Map<string, { place: ScreenPlace; url: string; texts: string[] }>();
  for (const [href, raw] of block.links) {
    let url: URL;
    try { url = new URL(href); } catch { continue; }
    if (SKIPPED_HOST.test(url.hostname)) continue;
    const place = placeOf(url);
    const text = clean(raw);
    if (!isArticle(url, place) || !text || NOT_A_TITLE.test(text)) continue;
    const key = `${url.hostname}${url.pathname}${place === 'video' ? url.searchParams.get('v') ?? '' : ''}`;
    const known = byPage.get(key);
    byPage.set(key, { place: news ? 'news' : place, url: href, texts: [...(known?.texts ?? []), text] });
  }
  return [...byPage.values()].flatMap(({ place, url, texts }) => {
    const title = texts.find((text) => text.length >= TITLE_CHARS.min && text.length <= TITLE_CHARS.max);
    if (!title) return [];
    const snippet = texts.find((text) => text !== title && text.length > title.length && text.length >= 40) ?? '';
    return [{ place, url, title, snippet: snippet.slice(0, SNIPPET_CHARS) }];
  });
}

const ADVERT_HOST = /^(?:ader|adcr)\.naver\.com$/iu;
const SOURCE_KIND = /^(?:네이버\s*(?:블로그|카페|뉴스|지식백과|지식iN|포스트)|YouTube|[\d.,]+\s*[만천]?\s*인용)$/u;
const linkLines = (raw: string): string[] => raw.split('\n').map(clean).filter(Boolean);

/** Text of the adverts that stand inside the answer box. */
const advertLines = (block: RawScreenBlock): ReadonlySet<string> => new Set(block.links.flatMap(([href, raw]) => {
  try { return ADVERT_HOST.test(new URL(href).hostname) ? linkLines(raw) : []; } catch { return []; }
}));

/** The sources of the answer: name, kind of page and title stand on lines of their own inside one link. */
export function citedOf(block: RawScreenBlock): CitedLink[] {
  const byPage = new Map<string, CitedLink>();
  for (const [href, raw] of block.links) {
    let url: URL;
    try { url = new URL(href); } catch { continue; }
    if (!/^https?:$/u.test(url.protocol) || SKIPPED_HOST.test(url.hostname)) continue;
    const place = placeOf(url);
    const title = linkLines(raw).slice(1).filter((line) => !SOURCE_KIND.test(line)).pop();
    const key = `${url.hostname}${url.pathname}${url.searchParams.get('logNo') ?? ''}`;
    if (place !== 'video' && isArticle(url, place) && title && !byPage.has(key)) byPage.set(key, { title, url: href });
  }
  return [...byPage.values()];
}

/** The answer itself. The box repeats the names and titles of its sources above and below; those are cut. */
export function briefingLines(text: string, adverts: ReadonlySet<string> = new Set()): string[] {
  const lines = text.split('\n').map(clean).filter(Boolean);
  const end = lines.findIndex((line) => BRIEFING_END.test(line));
  const body = end > 0 ? lines.slice(0, end) : lines;
  // A name or a title that stands there twice is a source, not a sentence of the answer.
  const sourceNames = new Set(lines.filter((line, index) => lines.indexOf(line) !== index));
  return body
    .filter((line, index) => !BRIEFING_CHROME.test(line) && !sourceNames.has(line) && !/^\+\d+$/u.test(body[index + 1] ?? '')
      && !/^네이버\s*(?:블로그|카페|뉴스)$/u.test(body[index + 1] ?? ''))
    // An advert is led in by a question of its own ("… 찾고 계신가요?").
    .filter((line) => line.length >= 6 && !adverts.has(line) && !(adverts.size > 0 && /찾고\s*계신가요\?$/u.test(line)))
    .slice(0, MAX_BRIEFING_LINES);
}

function relatedOf(block: RawScreenBlock, keyword: string): string[] {
  const own = keyword.replace(/\s+/gu, '');
  const words = block.links.map(([, text]) => clean(text)).filter((text) => text.length >= 2 && text.length <= 30 && text.replace(/\s+/gu, '') !== own
    && !/자세히|도움말|더보기|신고|이전|다음/u.test(text));
  return [...new Set(words)].slice(0, MAX_RELATED);
}

export function parseSearchScreen(keyword: string, blocks: readonly RawScreenBlock[]): SearchScreen {
  let briefing: string[] = [];
  let cited: CitedLink[] = [];
  let related: string[] = [];
  const posts: ScreenPost[] = [];
  for (const block of blocks) {
    const text = block.text.replace(NEW_WINDOW, ' ').trim();
    if (/^AI\s*브리핑/u.test(text)) {
      if (briefing.length === 0) [briefing, cited] = [briefingLines(block.text, advertLines(block)), citedOf(block)];
      continue;
    }
    if (RELATED_BLOCK.test(text)) { related = related.length ? related : relatedOf(block, keyword); continue; }
    if (SKIPPED_BLOCK.test(text)) continue;
    posts.push(...postsOf(block));
  }
  const seen = new Set<string>();
  const unique = posts.filter((post) => {
    const key = post.title.replace(/[^가-힣A-Za-z0-9]/gu, '').slice(0, 30);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { keyword, briefing, ...(cited.length > 0 ? { cited } : {}), posts: unique.slice(0, MAX_POSTS), related };
}

export const isEmptyScreen = (screen: SearchScreen): boolean => screen.briefing.length === 0 && screen.posts.length === 0 && screen.related.length === 0;
