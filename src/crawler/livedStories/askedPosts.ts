/**
 * Questions people put on NAVER KiN about a trouble they are in the middle of (2026-12-30).
 *
 * The search API answers 0 for many words, needs a key and gives two lines of each question. The list page needs no key and the question
 * page carries the whole story: "bleach four days running, soaked tissue, a brush, vinegar - and it will not go". Seven pages a word,
 * two at a time: thirty-two at once were cut off by the server (measured 2026-12-30).
 */
export interface AskedPost { readonly title: string; readonly body: string; readonly url: string }
export type ReadPage = (url: string) => Promise<string>;

const LIST = 'https://kin.naver.com/search/list.naver?query=';
const PAGES = 7;
const AT_ONCE = 2;
/** A shorter one only asks ("which one is good?") and tells nothing. */
const MIN_CHARS = 60;
const MAX_CHARS = 1_200;
const TIMEOUT_MS = 8_000;
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept-Language': 'ko-KR,ko;q=0.9',
};

const readPage: ReadPage = async (url) => {
  const response = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
};
const flat = (text: string): string => text.replace(/[\u200b\u00a0]/gu, ' ').replace(/\s+/gu, ' ').trim();

export async function questionLinks(html: string): Promise<readonly string[]> {
  const { load } = await import('cheerio');
  const $ = load(html);
  const links = $('dl dt a[href*="/qna/detail"]').toArray().map((link) => new URL($(link).attr('href') ?? '', LIST));
  const byQuestion = new Map(links.filter(({ hostname }) => hostname === 'kin.naver.com').map((url) => [url.searchParams.get('docId') ?? url.href, url.href]));
  return [...byQuestion.values()].slice(0, PAGES);
}

export async function questionOf(html: string, url: string): Promise<AskedPost | null> {
  const { load } = await import('cheerio');
  const $ = load(html);
  const detail = $('.questionDetail').first();
  detail.find('script, style').remove();
  // Words of two lines must not grow together.
  detail.find('br, p, div, li').after(' ');
  const body = flat(detail.text()).slice(0, MAX_CHARS);
  return body.length < MIN_CHARS ? null : { title: flat($('title').text()).replace(/\s*:\s*지식iN.*$/u, ''), body, url };
}

/** [] when nothing can be read. Never throws. */
export async function readAskedPosts(word: string, read: ReadPage = readPage): Promise<readonly AskedPost[]> {
  const links = await read(`${LIST}${encodeURIComponent(word)}`).then(questionLinks).catch(() => [] as readonly string[]);
  const found: AskedPost[][] = [];
  for (let at = 0; at < links.length; at += AT_ONCE) {
    const pair = await Promise.all(links.slice(at, at + AT_ONCE).map((url) => read(url).then((html) => questionOf(html, url)).catch(() => null)));
    found.push(pair.filter((post): post is AskedPost => post !== null));
  }
  return found.flat();
}
