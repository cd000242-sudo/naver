/**
 * The list a reader saves: each piece, what it costs and where (2027-01-02). Put at the very end of the post by code, so that no price in it was
 * ever retyped by a model. Homefeed posts carry no tables (owner, 2026-12-09), they get plain lines without blank lines between them
 * (owner, 2026-12-17); searched-for posts get a table.
 */
import { calledName, won } from './outfitBlock.js';
import { kindOf, kindsIn, saysPrice } from './outfitWords.js';
import type { Offer, OutfitFinds, OutfitPiece } from './outfitTypes.js';

interface Article {
  readonly introduction?: string;
  readonly conclusion?: string;
  readonly headings?: ReadonlyArray<{ readonly title?: string; readonly content?: string }>;
  readonly bodyPlain?: string;
}
/** `turn`: the first thing to know about every piece goes in before the second about any. */
interface Row { readonly what: string; readonly name: string; readonly price: string; readonly place: string; readonly turn: number }

const LIST_HEAD = '값과 파는 곳 (';
const MAX_ROWS = 8;
const NAME_CHARS = 32;
/** A little longer when that reaches the word for what it is. */
const NAME_CHARS_TO_KIND = 42;
/** Model numbers say nothing to a reader: "SGM346 1WQ8 F0002". */
const CODE = /^(?=[A-Z0-9_-]*\d)[A-Z0-9_-]{4,}$/u;
/** In brackets stands the maker ("[보브]") or what the shop shouts ("[현대백화점]", "(후기보장)"). */
const SHOUT = /공식|본사|정품|무료|당일|세일|할인|특가|후기|백화점|캐시|쿠폰|%|신상|국내|해외|증정|사은품|출고|배송|스테디|베스트|인기|단독|한정|^[A-Z0-9 _-]*\d[A-Z0-9 _-]*$/u;
const WHO = /남성|여성|남자|여자/gu;
const SEX = /^(?:여성용?|남성용?|여자|남자)\s+/u;

/** The maker and what it is ("찰스앤키스 에드나 스웨이드 토트백"), without tags, codes, words said twice and the shop's talk after it. */
export function shortOffer(name: string): string {
  const spoken = name.replace(/\[([^\]]*)\]/gu, (_, inside: string) => (SHOUT.test(inside) ? ' ' : ` ${inside.replace(WHO, ' ')} `)).replace(/\([^)]*\)?/gu, ' ').replace(/[|·_,/]/gu, ' ');
  const words = spoken.split(/\s+/u).filter((word) => /[가-힣A-Za-z0-9]/u.test(word) && !CODE.test(word));
  const once = words.filter((word, at) => words.indexOf(word) === at);
  const kind = once.findIndex((word, at) => at > 0 && kindsIn(word).size > 0 && kindsIn(once[at + 1] ?? '').size === 0);
  const named = once.slice(0, kind + 1).join(' ');
  // "남자코트 롱코트" names nothing yet: then more of the listing is shown.
  const telling = once.slice(0, kind + 1).some((word) => kindsIn(word).size === 0);
  if (telling && named.length <= NAME_CHARS_TO_KIND) return named;
  const cut = once.findIndex((_, at) => once.slice(0, at + 1).join(' ').length > NAME_CHARS);
  return (cut > 0 ? once.slice(0, cut) : once).join(' ').slice(0, NAME_CHARS) || name.slice(0, NAME_CHARS);
}

const place = (offer: Offer): string => `${offer.place.replace(/\s*가격 비교$/u, '') || '네이버 쇼핑'}${offer.oversea ? ' (해외 구매)' : ''}`;
const offered = (what: string, offer: Offer, turn: number, name = shortOffer(offer.name)): Row => ({ what, name, price: won(offer), place: place(offer), turn });

/** What the article spoke of comes first: a list of other things would look like somebody else's. */
const named = (offers: readonly Offer[], body: string): readonly Offer[] => [...offers].sort((a, b) => Number(saysPrice(body, b.price)) - Number(saysPrice(body, a.price)));

/** Somebody's look: the thing itself as the article prices it, a seller who has it, and something like it. */
function wornRows(piece: OutfitPiece, body: string): readonly Row[] {
  const name = calledName(piece);
  const told: readonly Row[] = piece.brand && (piece.price || (piece.name && piece.same.length === 0)) ? [{ what: piece.part, name, price: piece.place || !piece.price ? piece.price : `${piece.price} (기사 기준)`, place: /^공식/u.test(piece.place) ? `${piece.brand} ${piece.place}` : piece.place, turn: 0 }] : [];
  const [same] = piece.same;
  const [alike] = named(piece.alike, body);
  const sold = same && !(told.length > 0 && same.place === piece.place) ? [offered(piece.part, same, told.length > 0 && piece.place ? 2 : 0, name)] : [];
  // A price without a seller answers only half of the question, so a shop that has it replaces that line.
  return [...(sold.length > 0 && !piece.place ? [] : told), ...sold, ...(alike ? [offered(`비슷한 ${piece.part}`, alike, told.length + sold.length > 0 ? 1 : 0)] : [])];
}

/** Clothes in general: every choice of the thing searched for, one of what goes with it. */
function kindRows(piece: OutfitPiece, asked: ReadonlySet<number>, body: string): readonly Row[] {
  const what = piece.like.replace(SEX, '') || piece.part;
  const subject = asked.has(kindOf(piece.like)) || asked.size === 0;
  const spoken = named(piece.alike, body);
  const chosen = subject ? piece.alike : spoken.slice(0, Math.max(1, spoken.filter((offer) => saysPrice(body, offer.price)).length));
  return [...chosen].sort((a, b) => a.price - b.price).map((offer) => offered(what, offer, subject || offer === spoken[0] ? 0 : 1));
}

function listRows(finds: OutfitFinds, keyword: string, body: string): readonly Row[] {
  const asked = kindsIn(keyword);
  const rows = finds.pieces.flatMap((piece) => (finds.look ? wornRows(piece, body) : kindRows(piece, asked, body)));
  const kept = new Set([...rows].sort((a, b) => a.turn - b.turn).slice(0, MAX_ROWS));
  return rows.filter((row) => kept.has(row));
}

const readDay = (finds: OutfitFinds): string => finds.readOn.replace(/^\d+년\s*/u, '');
const cell = (text: string): string => text.replace(/\|/gu, '/') || '-';

export function renderOutfitList(finds: OutfitFinds, table: boolean, keyword = '', body = ''): string {
  const rows = listRows(finds, keyword, body);
  if (rows.length === 0) return '';
  const head = `${finds.look ? '입은 옷과 비슷한 옷, ' : ''}${LIST_HEAD}${readDay(finds)} 기준)`;
  return table
    ? [head, '', '| 무엇 | 제품 | 값 | 파는 곳 |', '| --- | --- | --- | --- |', ...rows.map((row) => `| ${[row.what, row.name, row.price, row.place].map(cell).join(' | ')} |`)].join('\n')
    : [head, ...rows.map((row) => `${row.what} : ${[row.name, row.price, row.place].filter(Boolean).join(' · ')}`)].join('\n');
}

/** After the closing words, where the eye looks for it; a post without closing words gets it under its last part, in both copies of the body. */
export function settleOutfitList<T extends Article>(article: T, finds: OutfitFinds | null | undefined, mode: string, keyword = ''): T {
  const headings = article.headings ?? [];
  const text = [article.introduction, ...headings.map((heading) => heading.content), article.conclusion].filter(Boolean).join('\n');
  const list = finds && text && !text.includes(LIST_HEAD) ? renderOutfitList(finds, mode !== 'homefeed', keyword, text) : '';
  if (!list) return article;
  const closing = String(article.conclusion ?? '').trimEnd();
  if (closing) return { ...article, conclusion: `${closing}\n\n${list}` };
  const content = String(headings[headings.length - 1]?.content ?? '').trimEnd();
  const body = String(article.bodyPlain ?? '');
  const at = content ? body.lastIndexOf(content) : -1;
  return {
    ...article,
    headings: headings.map((heading, index) => (index === headings.length - 1 ? { ...heading, content: `${content}\n\n${list}` } : heading)),
    ...(at >= 0 ? { bodyPlain: `${body.slice(0, at + content.length)}\n\n${list}${body.slice(at + content.length)}` } : {}),
  };
}
