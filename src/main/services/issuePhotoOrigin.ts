// src/main/services/issuePhotoOrigin.ts
// [2026-12-31] 5 of 12 collected photos had an empty source line: Naver's image search gives the picture and its title but
// not the page. The page is found afterwards, for placed photos only: the news article with the same title, else the
// newspaper's Naver page, else the site that hosts the picture. A shared image server is never named as the source.

import { fetchNaverSearch } from '../../crawler/shared/naverApiCredentials.js';
import { fetchHead } from './collectPhotosSiteName.js';

export interface PhotoOrigin { readonly pageUrl: string; readonly name?: string }
export interface UnsourcedPhoto { readonly url: string; readonly title?: string }
export interface PhotoOriginDeps {
  searchNews(title: string): Promise<ReadonlyArray<{ title?: string; originallink?: string; link?: string }>>;
  readPage(url: string): Promise<string>;
}

const TITLE_QUERY_MAX = 60;
const SAME_TITLE_MIN = 12;
/** Shops keep their product pictures on their own image servers. */
const SHOPS: ReadonlyArray<readonly [RegExp, string, string]> = [
  [/^(?:shop[\w-]*phinf\.pstatic\.net|shop(?:\d+|ping)\.phinf\.naver\.net)$/, '네이버 쇼핑', 'https://shopping.naver.com/'],
  [/(?:^|\.)coupangcdn\.com$/, '쿠팡', 'https://www.coupang.com/'],
  [/(?:^|\.)ssgcdn\.com$/, 'SSG.COM', 'https://www.ssg.com/'],
  [/(?:^|\.)gmarket\.co\.kr$/, 'G마켓', 'https://www.gmarket.co.kr/'],
  [/(?:^|\.)011st\.com$/, '11번가', 'https://www.11st.co.kr/'],
];
/** Servers where pictures of many unrelated owners lie: the address says nothing about whose picture it is. */
const SHARED_HOST_RE = /(?:^|\.)(?:pstatic\.net|naver\.(?:net|com)|daum\.net|kakao\.com|tistory\.com|blogspot\.com|wordpress\.com|wp\.com|googleusercontent\.com|ggpht\.com|gstatic\.com|ytimg\.com|cloudfront\.net|amazonaws\.com|akamaized\.net|imgur\.com|pinimg\.com|twimg\.com|fbcdn\.net|cdninstagram\.com|postimg\.cc|ibb\.co|cafe24\.com|github\.io)$/;
const IMAGE_SERVER_LABEL_RE = /cdn|img|image|static|storage|cache|thumb|photo/;
const SECOND_LEVEL_RE = /^(?:co|or|go|ac|re|ne|pe|hs|ms|es|com|org|net)$/;

const defaultDeps: PhotoOriginDeps = {
  async searchNews(title) {
    const data = await fetchNaverSearch<{ items?: Array<{ title?: string; originallink?: string; link?: string }> }>('news', { query: title, display: 10, sort: 'sim' });
    return data?.items ?? [];
  },
  readPage: url => fetchHead(url),
};

const titleKey = (title: string | undefined): string => String(title || '').replace(/<[^>]+>|&[a-z#\d]+;/gi, '').replace(/[^가-힣a-z0-9]/gi, '').toLowerCase();

/** The same headline; one of the two may be cut short or carry the newspaper's name behind it. */
function sameTitle(a: string | undefined, b: string | undefined): boolean {
  const [short, long] = [titleKey(a), titleKey(b)].sort((x, y) => x.length - y.length);
  return short.length >= SAME_TITLE_MIN && long.startsWith(short);
}

function parse(url: string): URL | undefined {
  try { return new URL(url); } catch { return undefined; }
}

/** The site a picture lies on ("cdn.mhns.co.kr" → "mhns.co.kr"); undefined for a shared image server. */
export function hostingSite(url: string): string | undefined {
  const host = parse(url)?.hostname.toLowerCase() ?? '';
  if (!/^https?:/i.test(url) || !/[a-z]/.test(host) || SHARED_HOST_RE.test(host)) return undefined;
  const labels = host.split('.');
  const size = labels.length > 2 && labels[labels.length - 1].length === 2 && SECOND_LEVEL_RE.test(labels[labels.length - 2]) ? 3 : 2;
  const site = labels.slice(-size);
  return site.length === size && !IMAGE_SERVER_LABEL_RE.test(site[0]) ? site.join('.') : undefined;
}

async function newspaperPage(photo: URL, deps: PhotoOriginDeps): Promise<PhotoOrigin | undefined> {
  // Only a three-digit number is a newspaper with its own page on Naver (022 → 세계일보); four digits are search partners.
  const press = photo.pathname.match(/\/image\/(?:origin\/)?(\d{3})\//)?.[1];
  if (!press) return undefined;
  const pageUrl = `https://media.naver.com/press/${press}`;
  const name = (await deps.readPage(pageUrl)).match(/content=["']([^"']{2,30}?)\s*언론사홈["']/)?.[1];
  return name ? { pageUrl, name } : undefined;
}

/** Where a placed photo without a page address comes from. Never throws; undefined when nobody can be named honestly. */
export async function findPhotoOrigin(photo: UnsourcedPhoto, deps: PhotoOriginDeps = defaultDeps): Promise<PhotoOrigin | undefined> {
  const address = parse(photo.url);
  if (!address) return undefined;
  const host = address.hostname.toLowerCase();
  const shop = SHOPS.find(([pattern]) => pattern.test(host));
  if (shop) return { name: shop[1], pageUrl: shop[2] };
  if (/^imgnews\.(?:naver\.net|pstatic\.net)$/.test(host)) {
    try {
      const items = titleKey(photo.title).length >= SAME_TITLE_MIN ? await deps.searchNews(String(photo.title).slice(0, TITLE_QUERY_MAX)) : [];
      const article = items.find(item => sameTitle(item.title, photo.title));
      const pageUrl = [article?.originallink, article?.link].find(link => /^https?:\/\//i.test(link ?? ''));
      return pageUrl ? { pageUrl } : await newspaperPage(address, deps);
    } catch {
      return undefined;
    }
  }
  const site = hostingSite(photo.url);
  return site ? { name: site, pageUrl: `${address.protocol}//${site}/` } : undefined;
}
