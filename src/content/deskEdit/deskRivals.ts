/**
 * The other product a shopping post is weighed against (2026-12-31).
 *
 * The desk took the 17,900-won night dress out of a finished comparison and put a 24,900-won pyjama in, one line at a time. The line
 * that introduced the new one was refused, the heading and the closing line were not, so the post weighed one thing under another
 * thing's heading. A comparison is written as one piece: the desk may mend it, not trade the product in it.
 */
import { NOT_A_MAKER } from '../../crawler/shelf/shelfPick.js';
import { SHELF_TITLE } from '../../crawler/shelf/shelfSection.js';

export interface DeskRival { readonly maker: string; readonly price: string }

const ROW = /^- (\S+)[^\n]*? \/ ([\d,]+)원(?:부터)? \/[^\n]*$/gmu;
const plain = (text: string): string => String(text || '').replace(/(\d),(?=\d{3})/g, '$1');

/** The products of the shelf section. The first word names one only when it stands nowhere else in the material ("오프아워", not "커플"). */
export function readRivals(material: string): DeskRival[] {
  const at = material.indexOf(SHELF_TITLE);
  if (at < 0) return [];
  const [shelf = ''] = material.slice(at + SHELF_TITLE.length).split(/\n===/u);
  const rows = [...shelf.matchAll(ROW)];
  const names = (word: string): boolean => word.length >= 2 && !NOT_A_MAKER.test(word) && material.split(word).length === 2;
  return rows.map((row) => ({ maker: names(String(row[1])) ? String(row[1]) : '', price: plain(String(row[2])) }));
}

const hasPrice = (text: string, { price }: DeskRival): boolean => new RegExp(`(?<!\\d)${price}\\s*원`, 'u').test(plain(text));
const isNamed = (text: string, rival: DeskRival): boolean => (rival.maker !== '' && text.includes(rival.maker)) || hasPrice(text, rival);

/** The change brings in another product although the post already weighs this one against something. */
export const swapsRival = (replace: string, article: string, rivals: readonly DeskRival[]): boolean => (
  rivals.some((rival) => isNamed(article, rival)) && rivals.some((rival) => isNamed(replace, rival) && !isNamed(article, rival)));

/** Why a change may not touch the comparison, or ''. `confirmed`: numbers other accepted changes of the same answer bring in. */
export function rivalProblem(replace: string, article: string, rivals: readonly DeskRival[], confirmed: ReadonlySet<string>): string {
  if (swapsRival(replace, article, rivals)) return '견주던 상품을 다른 것으로 바꿈';
  const bare = rivals.find((rival) => isNamed(replace, rival) && !isNamed(article, rival) && !hasPrice(replace, rival) && !confirmed.has(`${rival.price}원`));
  return bare ? `다른 상품 ${bare.maker}을 값 없이 부름` : '';
}
