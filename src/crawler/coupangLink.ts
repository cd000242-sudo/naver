/**
 * [2026-12-29 live] Coupang closes its product page to the app's browser (200, then "Access Denied" after a few
 * seconds) while the owner's own Chrome shows it. The app knocked eight times, came back with the typed name only
 * and wrote an article about nothing. So a Coupang link is never opened: the product name the owner typed is the
 * subject, and what others wrote and said about that very product is the material. No name or no material: stop
 * and say what to do. Price, discount, stars and review counts are never guessed.
 * A Toss share link goes the same way: Toss closed its product data to programs, so the app does not read it either.
 */
import type { ContentSource } from '../contentGenerator.js';
import { buildProductIdentity, isSameProduct, type ProductIdentity } from './textResearch/productIdentity.js';
import { coupangPageMaterial, type CoupangPage } from './coupangPage.js';
import { PRODUCT_SECTION_TITLE } from './textResearch/productResearch.js';

const COUPANG_HOST_RE = /(?:^|\.)(?:coupang\.com|coupa\.ng)$/i;
/** Only the share link: toss.im also carries articles, which are read like any other page. */
const TOSS_SHARE_RE = /^\/_m\/[\w-]+\/?$/;
/** "140매", "8개", "1.5L": the listing name is typed with commas, so its size and count arrive as keywords of their own. */
const AMOUNT_RE = /^\d+(?:\.\d+)?\s?(?:ml|l|g|kg|mg|cm|mm|m|w|인치|개|개입|매|장|롤|팩|봉|박스|세트|입|종|p|ea)$/i;
/** The owner's own memo of this length is material by itself. A draft needs more: queues put the keyword or the link there. */
const OWN_MEMO_CHARS = 40;
const OWN_DRAFT_CHARS = 200;
const NAME_MAX_CHARS = 200;

export type NameLedShop = '쿠팡' | '토스';
const copyTheName = (shop: NameLedShop): string => `${shop} 화면의 상품 이름을 그대로 복사해 「키워드 입력」 칸에 넣고 다시 눌러 주세요. 링크는 그대로 두시면 됩니다.`;
const OR_YOUR_OWN_WORDS = '써 본 상품이면 「직접 사용한 내용」에 두세 문장 적어 주셔도 됩니다.';

export const nameNeededMessage = (shop: NameLedShop): string =>
  `${shop} 상품 페이지는 앱에서 열리지 않아 상품 이름을 알 수 없습니다. ${copyTheName(shop)}`;
export const COUPANG_NAME_NEEDED_MESSAGE = nameNeededMessage('쿠팡');

export const coupangNameTooShortMessage = (typed: string, shop: NameLedShop = '쿠팡'): string =>
  `「${typed}」만으로는 어느 상품인지 정할 수 없어 글을 만들지 않았습니다. ${copyTheName(shop)} ${OR_YOUR_OWN_WORDS}`;

export const imagesRefusedMessage = (shop: NameLedShop): string =>
  `${shop} 상품 사진은 앱이 가져올 수 없습니다. 상품 페이지를 앱에 보여 주지 않기 때문입니다. `
  + '이미지 관리의 「AI 자동 수집」을 쓰거나 상품 사진을 직접 넣어 주세요.';
export const COUPANG_IMAGES_REFUSED_MESSAGE = imagesRefusedMessage('쿠팡');

export function coupangNothingFoundMessage(name: string, canSearch: boolean, shop: NameLedShop = '쿠팡'): string {
  const reason = canSearch
    ? '같은 제품을 다룬 글과 영상을 찾지 못해'
    : '네이버 검색 키가 없어 같은 제품을 다룬 글을 찾지 못해';
  const next = canSearch
    ? `${shop} 화면의 상품 이름과 같은지 보고 다시 눌러 주세요.`
    : '환경 설정에 네이버 검색 키를 넣고 다시 눌러 주세요.';
  return `「${name}」 ${reason} 글을 만들지 않았습니다. ${next} ${OR_YOUR_OWN_WORDS}`;
}

export function isCoupangLink(url: unknown): boolean {
  try {
    return COUPANG_HOST_RE.test(new URL(String(url || '').trim()).hostname);
  } catch {
    return false;
  }
}

/** The shop of a link whose page is never opened. '' = an ordinary link. */
export function nameLedShop(url: unknown): NameLedShop | '' {
  if (isCoupangLink(url)) return '쿠팡';
  try {
    const { hostname, pathname } = new URL(String(url || '').trim());
    return hostname.toLowerCase() === 'toss.im' && TOSS_SHARE_RE.test(pathname) ? '토스' : '';
  } catch {
    return '';
  }
}

export interface CoupangSplit {
  /** Coupang and Toss links: the typed product name leads. */
  readonly coupang: readonly string[];
  /** The other links, one per line, as the assembler reads them. */
  readonly others: string;
}

export function splitCoupangLinks(rssUrlInput: string): CoupangSplit {
  const links = rssUrlInput.split(/[\n\r,;]+/).map((link) => link.trim()).filter(Boolean);
  return {
    coupang: links.filter((link) => nameLedShop(link) !== ''),
    others: links.filter((link) => nameLedShop(link) === '').join('\n'),
  };
}

const squash = (value: unknown): string => String(value ?? '').replace(/\s+/g, ' ').trim();

function keywordParts(keywords: unknown): string[] {
  const parts = Array.isArray(keywords) ? keywords : String(keywords ?? '').split(/[,;\n]+/);
  return parts.map(squash).filter((part) => part && !/^https?:\/\//i.test(part));
}

export interface CoupangNameInput {
  readonly keywords?: unknown;
  readonly titles?: readonly unknown[];
  readonly personalExperience?: string;
  readonly shop?: NameLedShop;
}

const hasOwnMemo = (memo: unknown): boolean => squash(memo).length >= OWN_MEMO_CHARS;

/** What the owner typed, best first: the keyword box with the amounts behind the name, then the titles. */
function typedNames(input: CoupangNameInput): string[] {
  const [first = '', ...rest] = keywordParts(input.keywords);
  const amountEnd = rest.findIndex((part) => !AMOUNT_RE.test(part));
  const amounts = amountEnd < 0 ? rest : rest.slice(0, amountEnd);
  return [first ? [first, ...amounts].join(', ') : '', ...(input.titles ?? []).map(squash)]
    .filter((name) => name.length >= 2 && name.length <= NAME_MAX_CHARS && !/^https?:\/\//i.test(name));
}

/** The first typed name that tells this product from its neighbours. Throws with what to type when there is none. */
export function requireCoupangProductName(input: CoupangNameInput): string {
  const names = typedNames(input);
  // "탐사 샘물" cannot be looked up safely, but the owner who used it can still write about it.
  const name = names.find((typed) => buildProductIdentity(typed)) ?? (hasOwnMemo(input.personalExperience) ? names[0] : undefined);
  if (name) return name;
  const shop = input.shop ?? '쿠팡';
  throw new Error(names.length > 0 ? coupangNameTooShortMessage(names[0], shop) : nameNeededMessage(shop));
}

/** The piece is about this product: its title says so, or its title names the brand and one line spells the whole name. */
function isAboutProduct(title: string, body: string, identity: ProductIdentity): boolean {
  if (isSameProduct(title, '', identity)) return true;
  const holds = (text: string) => (word: string): boolean => text.toLowerCase().includes(word.toLowerCase());
  const naming = [...identity.models, ...identity.coreWords];
  if (!identity.brands.some(holds(title)) || !naming.some(holds(title))) return false;
  return body.split(/\n|(?<=[.!?])\s/).some((line) => identity.brands.some(holds(line)) && naming.every(holds(line)));
}

/**
 * A store page tells the writer what the product is; here the found texts have to. "이 브랜드 청소솔 7종" passes the
 * same-product check on its opening lines and describes seven others, so at least one text must be about this one.
 */
function hasTextAboutProduct(rawText: string, name: string): boolean {
  const identity = buildProductIdentity(name);
  const start = rawText.indexOf(PRODUCT_SECTION_TITLE);
  if (!identity || start < 0) return false;
  return rawText.slice(start).split(/^(?=\[자료 \d+ — )/m).slice(1).some((piece) => {
    const [head, ...body] = piece.split('\n');
    return isAboutProduct(head.replace(/^\[자료 \d+ — |\]$/g, ''), body.join('\n'), identity);
  });
}

export interface CoupangSourceDeps {
  /** Adds what others wrote and said about the very same product. */
  readonly research: (source: ContentSource, keyword: string) => Promise<ContentSource>;
  readonly comparison: (productName: string) => Promise<string>;
  readonly canSearch: boolean;
}

export interface CoupangSourceInput {
  readonly url: string;
  readonly name: string;
  /** The page the owner copied in their own browser, with the day it was copied. */
  readonly copied?: { readonly page: CoupangPage; readonly at: number } | null;
  readonly personalExperience?: string;
  readonly draftText?: string;
  readonly generator?: ContentSource['generator'];
  readonly articleType?: ContentSource['articleType'];
  readonly targetAge?: ContentSource['targetAge'];
}

const dayOf = (at: number): string => { const day = new Date(at); return `${day.getFullYear()}년 ${day.getMonth() + 1}월 ${day.getDate()}일`; };

export async function buildCoupangSource(
  input: CoupangSourceInput,
  deps: CoupangSourceDeps,
): Promise<{ source: ContentSource; warnings: string[] }> {
  const { name, copied } = input;
  const shop = nameLedShop(input.url) || '쿠팡';
  const written = squash(String(input.draftText ?? '').replace(/https?:\/\/\S+/g, ' '));
  const draft = written.length > OWN_DRAFT_CHARS ? `\n=== 작성자가 적어 둔 초안 ===\n${input.draftText}\n` : '';
  const base: ContentSource = {
    sourceType: 'custom_text',
    url: input.url,
    title: name,
    rawText: copied ? `${coupangPageMaterial(copied.page, dayOf(copied.at))}${draft}` : `
상품명: ${name}
판매처: ${shop}
※ 상품 페이지는 읽지 않았다. 가격, 할인율, 배송, 별점, 후기 수는 확인되지 않았으니 쓰지 않는다.
${draft}`,
    crawledTime: new Date().toISOString(),
    categoryHint: 'shopping_review',
    ...(copied?.page.price ? { productPrice: copied.page.price } : {}),
    metadata: { keywords: [name], productInfo: { name } },
    generator: input.generator ?? 'gemini',
    articleType: input.articleType || 'shopping_review',
    targetTraffic: 'viral',
    targetAge: input.targetAge ?? 'all',
    isReviewType: true,
    personalExperience: input.personalExperience,
    images: [],
    collectedImages: [],
  };
  const researched = await deps.research(base, name);
  const found = hasTextAboutProduct(String(researched.rawText || ''), name);
  const ownWords = Boolean(draft) || hasOwnMemo(input.personalExperience);
  if (!found && !ownWords && !copied) throw new Error(coupangNothingFoundMessage(name, deps.canSearch, shop));

  // Behind the product's own material: it only helps to compare. Texts about other products of the brand are left out.
  const market = await deps.comparison(name);
  const material = found ? researched : base;
  return {
    source: { ...material, rawText: `${material.rawText}${market}` },
    warnings: copied ? [`✅ ${shop} 링크: 가져온 상품 화면의 「${name}」 정보로 씁니다${found ? ' (같은 제품을 다룬 글도 함께 봅니다)' : ''}`] : [`✅ ${shop} 링크: 상품 페이지 대신 「${name}」을 다룬 글과 영상으로 자료를 모았습니다${found ? '' : '(찾은 글이 없어 직접 적은 내용으로 씁니다)'}. 가격과 별점은 넣지 않습니다.`],
  };
}
