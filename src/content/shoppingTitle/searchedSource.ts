/** Asks the search box before a shopping post is written and keeps the answer on the source (2027-01-01). A failure never stops an article. */
import { findSearchedWords, type SearchedProduct, type Suggest } from './searchedWords.js';
import type { TitleWords } from './shoppingTitleRules.js';

interface ShoppingSource {
  readonly contentMode?: unknown;
  readonly title?: string;
  readonly rawText?: string;
  readonly productInfo?: { readonly name?: string } | null;
  readonly searchedWords?: TitleWords | null;
}
export interface SearchedDeps {
  readonly suggest: Suggest;
  /** Titles shown for a word right now. */
  readonly titles: (word: string) => Promise<readonly string[]>;
  readonly log?: (line: string) => void;
}

const LISTED = /^상품명:\s*(.+)$/mu;

const realDeps = async (): Promise<SearchedDeps> => {
  const [{ getNaverAutocomplete }, { fetchSerpTitles }] = await Promise.all([import('../../naverSearchApi.js'), import('../../analytics/serpProbe.js')]);
  return { suggest: getNaverAutocomplete, titles: (word) => fetchSerpTitles(word, 10) };
};

export async function searchedWordsFor(source: ShoppingSource, keyword: string, deps?: SearchedDeps): Promise<TitleWords | null> {
  if (source.contentMode !== 'affiliate' || process.env.BLN_SEARCHED_WORDS === '0') return null;
  if (source.searchedWords !== undefined) return source.searchedWords;
  const log = deps?.log ?? console.log;
  try {
    const { suggest, titles } = deps ?? await realDeps();
    const material = String(source.rawText ?? '');
    const product: SearchedProduct = { name: source.productInfo?.name || LISTED.exec(material)?.[1]?.trim() || source.title || '', keyword, material };
    const found = product.name ? await findSearchedWords(product, suggest) : null;
    if (!found) {
      log('[쇼핑 제목] 검색창에서 이 상품을 찾는 말을 확인하지 못했습니다. 종류 이름으로 씁니다.');
      return null;
    }
    log(`[쇼핑 제목] 사람들이 치는 말: ${found.words.join(' / ')}${found.unknownBrand ? ` · 아무도 안 치는 상표: ${found.unknownBrand}` : ''}`);
    return { ...found, titles: await titles(found.words[0]!).catch(() => []) };
  } catch (error) {
    log(`[쇼핑 제목] 건너뜁니다: ${String((error as Error)?.message || error).split('\n')[0].slice(0, 100)}`);
    return null;
  }
}
