// A link the user gave is the article's source. This adds related news (and videos) behind it
// as background: never in front of it, and only material sharing its subject.
import { buildSupplementQuery, filterOnTopicSupplement, pickAnchorToken } from '../../content/supplementTopicGuard.js';
import type { SourceDocument } from '../../content/sourceDocument.js';
import { transcriptBlock, type MaterialBundle } from './transcriptMaterial.js';

// Room for about six whole articles: the subject check below, not the size, is what keeps other stories out.
const MIN_BUDGET_CHARS = 24_000;
const BUDGET_RATIO = 3;
const SEARCH_MS = 15_000;

const COMMERCE_RE = /coupa\.ng|coupang\.com|gmarket\.co\.kr|11st\.co\.kr|auction\.co\.kr|shopping\.naver\.com|smartstore\.naver\.com|brand\.naver\.com|brandconnect\.naver\.com|aliexpress\.com|amazon\.co|wemakeprice\.com|tmon\.co\.kr|naver\.me\//i;

/** Matched against the host name (subdomains included), so "classg.com" is not "ssg.com". */
const MALL_HOST_RE = /(?:^|\.)(?:oliveyoung\.co\.kr|musinsa\.com|ohou\.se|ssg\.com|lotteon\.com|kurly\.com|29cm\.co\.kr|interpark\.com|e-himart\.co\.kr|hmall\.com|gsshop\.com|cjonstyle\.com|shinsegaemall\.com|emart\.com|shopping\.toss\.im|shop\.toss\.im|toss\.shop|temu\.com|cafe24\.com)$/i;
/** The usual product address of a shop's own site (cafe24 and the like); only as the first part of the path. */
const PRODUCT_PATH_RE = /^\/(?:[\w-]+\/products\/|(?:product|products|goods)\/|shop\/[^/]*item|toss\/shop)/i;
const PRODUCT_QUERY_RE = /[?&](?:goodsNo|product_no)=/i;

export function isCommerceLink(url: string): boolean {
  if (COMMERCE_RE.test(url)) return true;
  try {
    const { hostname, pathname, search } = new URL(url);
    if (MALL_HOST_RE.test(hostname) || PRODUCT_QUERY_RE.test(search)) return true;
    if (/(?:^|\.)toss\.im$/i.test(hostname)) return /^\/shop(?:ping)?(?:\/|$)/i.test(pathname);
    return !/news/i.test(hostname) && PRODUCT_PATH_RE.test(pathname);
  } catch {
    return false;
  }
}

export interface LinkSupplementInput {
  readonly title: string;
  /** The crawled original, already at the front of the material. */
  readonly body: string;
  readonly urls: readonly string[];
  readonly keywords: readonly string[];
  readonly collectArticles: (
    query: string,
    options: { newsOnly: boolean; excludeUrls: readonly string[]; deadlineAt: number },
  ) => Promise<MaterialBundle>;
  readonly collectTranscripts: (query: string, deadlineAt: number) => Promise<SourceDocument[]>;
  readonly logger?: (message: string) => void;
}

export interface LinkSupplementResult {
  /** The section to append after the original, '' when nothing relevant was found. */
  readonly text: string;
  readonly count: number;
}

const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** Article blocks of the bundle, minus copies of the original itself. */
function articleBlocks(bundle: MaterialBundle, original: string): string[] {
  const flat = squash(original);
  const blocks = bundle.text.split(/^(?=\[자료 \d+)/m).filter((b) => /^\[자료 \d+/.test(b)).map((b) => b.trim());
  return blocks.filter((_, i) => {
    const sample = squash(bundle.documents[i]?.body || '').slice(40, 160);
    return sample.length < 60 || !flat.includes(sample);
  });
}

function renumber(blocks: readonly string[]): string {
  return blocks.map((block, i) => block.replace(/^\[자료 \d+/, `[자료 ${i + 1}`)).join('\n\n');
}

/** Drops other stories and fits both kinds into the budget; videos take half of it at most. */
function keepRelated(
  input: LinkSupplementInput,
  title: string,
  query: string,
  articles: MaterialBundle,
  videos: readonly SourceDocument[],
) {
  const base = `${title}\n${input.body}`;
  // The search words drop the quoted headline phrase, so their first noun is the subject.
  const guard = { minShared: 2, anchor: pickAnchorToken(query, base) };
  const budget = Math.max(input.body.length * BUDGET_RATIO, MIN_BUDGET_CHARS);
  const share = Math.floor(budget / 2 / Math.max(1, videos.length));
  const videoBlocks = videos.map((d, i) => transcriptBlock(d, i + 1).slice(0, share));
  const video = filterOnTopicSupplement(base, videoBlocks.join('\n\n'), { ...guard, maxChars: budget / 2 });
  const article = filterOnTopicSupplement(base, articleBlocks(articles, input.body).join('\n\n'), {
    ...guard,
    maxChars: budget - video.text.length,
  });
  return { article, video };
}

export async function supplementLinkSource(input: LinkSupplementInput): Promise<LinkSupplementResult> {
  const none = { text: '', count: 0 };
  const log = input.logger ?? console.log;
  // "[단독] 허경환 …": the newsroom's tag is not a search word (it cost every video of the first live check).
  const title = input.title.replace(/\s*[:|-]\s*네이버\s*(블로그|뉴스)\s*$/, '').replace(/\[[^\]]{1,12}\]/g, ' ').replace(/\s+/g, ' ').trim();
  const query = buildSupplementQuery(title, input.keywords);
  if (!query) return none;
  // A personal blog post gets news only: other blogs are how a different story slipped in.
  const newsOnly = input.urls.some((url) => /blog\.naver\.com|naver\.me\//i.test(url));
  const deadlineAt = Date.now() + SEARCH_MS;
  log(`[링크 보강] "${query}" 관련 ${newsOnly ? '뉴스' : '기사·유튜브'} 검색 (원본 ${input.body.length}자)`);

  const [articles, videos] = await Promise.all([
    input.collectArticles(query, { newsOnly, excludeUrls: input.urls, deadlineAt })
      .catch((): MaterialBundle => ({ text: '', count: 0, urls: [], documents: [] })),
    newsOnly ? Promise.resolve([] as SourceDocument[]) : input.collectTranscripts(query, deadlineAt).catch(() => []),
  ]);

  const { article, video } = keepRelated(input, title, query, articles, videos);

  const count = article.kept + video.kept;
  const dropped = article.dropped + video.dropped;
  if (dropped > 0) log(`[링크 보강] ⚠️ 원본과 다른 이야기 ${dropped}건 제외`);
  if (count === 0) {
    log('[링크 보강] 붙일 만한 관련 자료가 없어 원본만 씁니다.');
    return none;
  }
  const blocks = [article.text, video.text].filter(Boolean).join('\n\n').split(/\n\n(?=\[자료 \d+)/);
  const section = `--- 참고 자료 (관련 글 ${count}건) ---\n\n`
    + `※ 위의 원본이 주 근거다. 아래는 배경·맥락용이며 '[자료 N]' 번호표는 본문에 옮기지 마라.\n\n${renumber(blocks)}`;
  log(`[링크 보강] ✅ ${count}건 / ${section.length.toLocaleString()}자 덧붙임`);
  return { text: section, count };
}
