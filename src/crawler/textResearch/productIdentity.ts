// Decides whether a text is about the very same product. Material about a sibling model or
// another brand is a serious error, so everything here fails closed.
import { generationNumbers, isSameGeneration, separateNumbers } from './productGeneration.js';

export interface ProductIdentity {
  /** Search phrases, best first. */
  readonly queries: readonly string[];
  /** The brand as the listing writes it, and the seller name behind " : ". */
  readonly brands: readonly string[];
  /** Model codes such as "V15" or "RK70F49"; when present one of them must appear. */
  readonly models: readonly string[];
  readonly codes: readonly string[];
  readonly lines: readonly string[];
  readonly coreWords: readonly string[];
  /** Model and generation numbers ("아이폰 17", "3세대"): every one must be in a title. */
  readonly numbers: readonly string[];
  /** The cleaned listing name, for the tier words ("프로", "울트라"). */
  readonly name: string;
}

const PROMO_WORDS = new Set([
  '정품', '공식', '공식몰', '본사', '직영', '국내', '국산', '무료', '배송', '무료배송', '당일', '당일발송', '특가', '할인',
  '최저가', '세일', '증정', '사은품', '세트', '모음', '선택', '단품', '신상', '인기', '추천', '블랙', '화이트', '그레이',
  '베이지', '핑크', '블루', '네이비', '대용량', '가정용', '업소용', '남성', '여성', '남녀공용', '선물',
]);
/** Sizes and counts ("1000ml", "2024년", "3개입") are not model names. */
const UNIT_RE = /^\d+(\.\d+)?(ml|l|g|kg|mg|cm|mm|m|w|kw|v|hz|gb|tb|mah|inch|인치|개|개입|매|장|팩|입|종|년|년형|세대|p|ea)$/i;
const MODEL_RE = /^(?=.*\d)(?=.*[A-Za-z])[A-Za-z0-9-]{2,}$/;
/** "26FW", "25SS": a season, printed on every item of that year. */
const SEASON_RE = /^\d{2}(FW|SS|AW|FA|SP|SU|WT)$/i;
/** "SPJPG4TC24": a stock code. It proves the product, but reviews rarely print it. */
const STOCK_CODE_RE = /^(?=(?:.*\d){2})[A-Za-z0-9-]{8,}$/;
const PROMO_TAG_RE = /pick|특가|단독|공식|무료|할인|세일|증정|사은|이벤트|선물|출발|배송|쿠폰|한정|추천|신상|%/i;
const HEAD_CHARS = 600;

export function cleanProductName(name: string): string {
  return String(name || '')
    .replace(/\s:\s[^:]*$/, ' ')
    .replace(/\[[^\]]*\]|\([^)]*\)|【[^】]*】/g, ' ')
    .replace(/[^가-힣A-Za-z0-9.+-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** "[씬라이트] 스파오 후드 재킷": a one-word bracket that is not an offer is usually the product line. */
function lineNames(name: string): string[] {
  return [...String(name || '').matchAll(/[[【]([^\]】]+)[\]】]/g)]
    .map((m) => m[1].trim())
    .filter((tag) => /^[가-힣A-Za-z]{2,12}$/.test(tag) && !PROMO_TAG_RE.test(tag) && !PROMO_WORDS.has(tag));
}

/** Null when the name carries too little to tell this product from its neighbours. */
export function buildProductIdentity(name: string, keyword = ''): ProductIdentity | null {
  const cleaned = separateNumbers(cleanProductName(name));
  const words = cleaned.split(' ').filter((w) => w.length >= 2 && !PROMO_WORDS.has(w) && !SEASON_RE.test(w));
  const [brand, ...rest] = words;
  if (!brand) return null;
  const codes = rest.filter((w) => STOCK_CODE_RE.test(w));
  const models = rest.filter((w) => MODEL_RE.test(w) && !UNIT_RE.test(w) && !codes.includes(w));
  const coreWords = [...new Set(rest.filter((w) => !models.includes(w) && !codes.includes(w) && !UNIT_RE.test(w) && !/^[\d.+-]+$/.test(w)))].slice(0, 8);
  const lines = lineNames(name);
  if (models.length === 0 && lines.length === 0 && coreWords.length < 2) return null;
  const seller = /\s:\s([^:]+)$/.exec(String(name || ''))?.[1]?.trim() ?? '';
  const brands = [...new Set([brand, seller].filter((b) => b.length >= 2))];
  const numbers = generationNumbers(name, cleaned);
  const queries = buildQueries(brand, models, lines, coreWords, keyword).map((query) => withNumbers(query, numbers, cleaned));
  return { queries: [...new Set(queries)], brands, models, codes, lines, coreWords, numbers, name: cleaned };
}

/** The writer's own search words first: they are how people name this product. Then the listing's words. */
function buildQueries(brand: string, models: readonly string[], lines: readonly string[], core: readonly string[], keyword: string): string[] {
  const hint = String(keyword || '').replace(/\s+/g, ' ').trim();
  const known = [brand, ...models, ...lines, ...core];
  const usable = hint.length >= 4 && hint.length <= 30 && known.some((w) => hint.includes(w));
  const fromHint = usable ? (hint.includes(brand) ? hint : `${brand} ${hint}`) : '';
  const fromName = [brand, ...models.slice(0, 1), ...lines.slice(0, 1), ...core.slice(0, models.length + lines.length > 0 ? 2 : 3)].join(' ');
  return [...new Set([fromHint, fromName].filter(Boolean))];
}

/** Puts a missing number back behind the word it followed in the listing ("아이폰 프로" → "아이폰 17 프로"). */
function withNumbers(query: string, numbers: readonly string[], name: string): string {
  const listed = name.split(' ');
  return numbers.reduce((text, n) => {
    if (new RegExp(`(^|[^A-Za-z0-9])${n}($|[^A-Za-z0-9])`).test(text)) return text;
    const at = listed.findIndex((word) => word === n || word === `${n}세대`);
    const word = at >= 0 ? listed[at] : `${n}세대`;
    const words = text.split(' ');
    const after = at > 0 ? words.indexOf(listed[at - 1]) : -1;
    return (after >= 0 ? [...words.slice(0, after + 1), word, ...words.slice(after + 1)] : [...words, word]).join(' ');
  }, query);
}

function containsModel(text: string, model: string): boolean {
  const escaped = model.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // "V15" must not match "V150" or "AV15".
  return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`, 'i').test(text);
}

/** Brand plus what sets this product apart, in the title or the opening of the body. */
export function isSameProduct(title: string, body: string, identity: ProductIdentity): boolean {
  const head = `${title} ${String(body || '').slice(0, HEAD_CHARS)}`;
  const lower = head.toLowerCase();
  const has = (word: string): boolean => lower.includes(word.toLowerCase());
  if (identity.codes.some(has)) return true;
  if (!identity.brands.some(has)) return false;
  if (!isSameGeneration(title, identity.name, identity.numbers, identity.models.length > 0)) return false;
  if (identity.models.length > 0) return identity.models.some((model) => containsModel(head, model));
  const shared = identity.coreWords.filter(has).length;
  if (identity.lines.some(has)) return shared >= 1 || identity.coreWords.length === 0;
  // A long list of general words ("긴팔 카라 커플 겨울 잠옷") describes the brand's other items too: ask for more of them.
  return shared >= (identity.coreWords.length >= 5 ? 3 : 2);
}
