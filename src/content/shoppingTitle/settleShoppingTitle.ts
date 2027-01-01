/**
 * Last look at the title of a shopping post: are the words people type in it (2027-01-01)?
 *
 * The writer is told so and later passes may still reword the sentence, so the finished title is read once more. When the words are missing,
 * the engine is asked once for the same title with them in it. Another candidate is not taken instead: its
 * promise was not the one the article was written for (measured 2026-09-06). Any doubt keeps the title that is there.
 */
import { carriesWords, type TitleWords } from './shoppingTitleRules.js';
import { squash } from './searchedWords.js';

export const SHOPPING_TITLE_TIMEOUT_MS = 90_000;
const MIN_TITLE = 15;
const MAX_TITLE = 46;
const OPENING_CHARS = 500;
/** Nothing that claims a purchase, and no store tags. */
const NOT_SAID = /써\s?보니|써\s?봤|내돈내산|후기|리뷰|샀더니|사\s?봤|[[\]【】|]/u;

interface Article {
  readonly selectedTitle?: string;
  readonly introduction?: string;
  readonly headings?: ReadonlyArray<{ readonly title?: string; readonly content?: string }>;
  readonly conclusion?: string;
}

const textOf = (article: Article): string => [article.introduction, ...(article.headings ?? []).flatMap((heading) => [heading.title, heading.content]), article.conclusion].filter(Boolean).join('\n');

export function buildTitleMendPrompt(article: Article, found: TitleWords): string {
  return `쇼핑 글의 제목 하나를 고친다. 검색해서 들어오는 글인데 사람들이 치는 말이 제목에 없다.

지금 제목: ${article.selectedTitle}

사람들이 치는 말:
${found.words.map((word) => `- ${word}`).join('\n')}

글 첫머리:
${textOf(article).slice(0, OPENING_CHARS)}

소제목: ${(article.headings ?? []).map((heading) => heading.title).filter(Boolean).join(' / ')}

- 지금 제목이 꺼낸 장면과 궁금한 것은 그대로 두고, 물건을 부르는 이름만 위의 말 하나로 바꾼다. 그 말은 이어진 그대로 넣는다.
- 28~40자. 옆 사람에게 건네는 말로 자연스럽게 읽혀야 한다. 낱말만 앞에 붙이거나 늘어놓지 않는다.
- 글에 없는 사실과 숫자를 보태지 않는다. 샀다, 써 봤다, 후기라고 쓰지 않는다. 괄호와 따옴표는 쓰지 않는다.

고친 제목 한 줄만 낸다.`;
}

/** The engine's line, or '' when it says something the article does not or still leaves the words out. */
export function readMendedTitle(reply: string, article: Article, found: TitleWords): string {
  const line = String(reply ?? '').split('\n').map((one) => one.trim()).filter(Boolean)[0] ?? '';
  const title = line.replace(/^(?:고친\s*)?제목\s*[:：]\s*/u, '').replace(/^["'「“]+|["'」”]+$/gu, '').replace(/\*\*|`/gu, '').trim();
  if (title.length < MIN_TITLE || title.length > MAX_TITLE || NOT_SAID.test(title) || !carriesWords(title, found.words)) return '';
  const told = squash(`${article.selectedTitle} ${textOf(article)} ${found.words.join(' ')}`);
  return (title.match(/\d[\d,.]*/gu) ?? []).every((number) => told.includes(squash(number))) ? title : '';
}

export async function settleShoppingTitle<T extends Article>(article: T, options: {
  readonly found: TitleWords | null | undefined;
  /** The person fixed the title. */
  readonly locked: boolean;
  readonly resolveCall: () => Promise<((prompt: string, timeoutMs: number) => Promise<string>) | null>;
  readonly timeoutMs: number | null;
  readonly log?: (line: string) => void;
}): Promise<T> {
  const log = options.log ?? console.log;
  const { found } = options;
  const title = String(article.selectedTitle ?? '').trim();
  if (!found || found.words.length === 0 || options.locked || !title) return article;
  if (carriesWords(title, found.words)) {
    log(`[쇼핑 제목] 찾는 말이 들어 있습니다: ${title}`);
    return article;
  }
  try {
    const call = options.timeoutMs ? await options.resolveCall() : null;
    const mended = call ? readMendedTitle(await call(buildTitleMendPrompt(article, found), options.timeoutMs!), article, found) : '';
    log(mended ? `[쇼핑 제목] 찾는 말을 넣었습니다: "${title}" → "${mended}"` : `[쇼핑 제목] 그대로 둡니다: ${title}`);
    return mended ? { ...article, selectedTitle: mended } : article;
  } catch (error) {
    log(`[쇼핑 제목] 고치지 못해 그대로 둡니다: ${String((error as Error)?.message || error).split('\n')[0].slice(0, 100)}`);
    return article;
  }
}
