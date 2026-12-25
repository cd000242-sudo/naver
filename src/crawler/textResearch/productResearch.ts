// For a shopping link: what blog reviews and videos say about the same product, appended
// after the store's own information. It never becomes a buyer review and never blocks writing.
import type { SourceDocument } from '../../content/sourceDocument.js';
import { consumeInOrder, readConcurrency } from './orderedPrefetch.js';
import { buildProductIdentity, isSameProduct, type ProductIdentity } from './productIdentity.js';

export const PRODUCT_SECTION_TITLE = '=== 같은 제품을 다룬 글·영상에서 확인한 내용 ===';
const TOTAL_MS = 20_000;
const MAX_CHARS = 8000;
const PER_ARTICLE_CHARS = 2000;
const PER_VIDEO_CHARS = 2000;
const ARTICLE_TIMEOUT_MS = 9000;

export interface ProductResearchDeps {
  readonly searchBlogs: (query: string) => Promise<ReadonlyArray<{ title: string; link: string }>>;
  readonly fetchArticle: (url: string) => Promise<{ title?: string; content?: string }>;
  readonly collectTranscripts: (query: string, deadlineAt: number) => Promise<SourceDocument[]>;
}

interface Piece { readonly title: string; readonly body: string }

async function readReviews(identity: ProductIdentity, deps: ProductResearchDeps, deadlineAt: number, out: Piece[]): Promise<void> {
  const rounds = await Promise.allSettled(identity.queries.map((query) => deps.searchBlogs(query)));
  const found = rounds.flatMap((round) => (round.status === 'fulfilled' ? [...round.value] : []));
  const links = found.filter((item, i) => found.findIndex((other) => other.link === item.link) === i);
  await consumeInOrder(links.slice(0, 14), {
    concurrency: readConcurrency(),
    lookahead: 6,
    isFull: () => out.length >= 4,
    canStart: () => deadlineAt - Date.now() > 2000,
    load: (link) => Promise.race([
      deps.fetchArticle(link.link),
      new Promise<{ title?: string; content?: string }>((resolve) =>
        setTimeout(() => resolve({}), Math.min(ARTICLE_TIMEOUT_MS, Math.max(0, deadlineAt - Date.now()))).unref?.()),
    ]),
    consume: (link, article) => {
      const content = String(article.content || '').trim();
      const title = article.title || link.title;
      if (content.length >= 300 && isSameProduct(title, content, identity)) {
        out.push({ title, body: content.slice(0, PER_ARTICLE_CHARS) });
      }
    },
  });
}

async function readVideos(identity: ProductIdentity, deps: ProductResearchDeps, deadlineAt: number, out: Piece[]): Promise<void> {
  for (const document of await deps.collectTranscripts(identity.queries[0], deadlineAt)) {
    // The first line of the body is the transcription notice and has to stay.
    if (isSameProduct(document.title, document.body, identity)) {
      out.push({ title: document.title, body: document.body.slice(0, PER_VIDEO_CHARS) });
    }
  }
}

function render(pieces: readonly Piece[]): string {
  const kept: string[] = [];
  let used = PRODUCT_SECTION_TITLE.length;
  for (const piece of pieces) {
    const block = `[자료 ${kept.length + 1} — ${piece.title.replace(/[[\]]/g, ' ').trim()}]\n${piece.body}`;
    if (used + block.length + 2 > MAX_CHARS) continue;
    kept.push(block);
    used += block.length + 2;
  }
  if (kept.length === 0) return '';
  return `${PRODUCT_SECTION_TITLE}\n※ 다른 사람의 글·영상이다. 구매자 리뷰나 작성자 본인 경험으로 옮기지 마라. 색·사이즈·가격·숫자는 위 상품 정보와 같을 때만 쓴다. 같은 브랜드의 다른 제품 이야기는 쓰지 않는다.\n\n${kept.join('\n\n')}`;
}

/** The section to append to the product text, or '' when nothing about this exact product was found. */
export async function collectProductResearch(productName: string, deps: ProductResearchDeps, keyword = ''): Promise<string> {
  const identity = buildProductIdentity(productName, keyword);
  if (!identity) return '';
  const deadlineAt = Date.now() + TOTAL_MS;
  const reviews: Piece[] = [];
  const videos: Piece[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.allSettled([
        readReviews(identity, deps, deadlineAt, reviews),
        readVideos(identity, deps, deadlineAt, videos),
      ]),
      new Promise<void>((resolve) => { timer = setTimeout(resolve, TOTAL_MS); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
  // Videos first so the longer blog texts cannot push them out of the budget.
  return render([...videos, ...reviews]);
}
