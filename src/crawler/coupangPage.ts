/**
 * 「쿠팡 화면 가져오기」 (2026-12-30, approved by the owner). Coupang shows its product page to a person's own browser and not to programs, so the
 * app never opens it: the person does, copies the whole page, and the app reads what was copied. Only the product's own parts are kept. The
 * person's name in the header and other products on the page are left behind. So are the reviews: Coupang keeps that one part from being copied
 * (seen on the real page, 2026-12-30), and the app does not go round it.
 */
export interface CoupangPage {
  readonly id: string;
  readonly name: string;
  /** '' when the page shows several prices that cannot be told apart. */
  readonly price: string;
  readonly was: string;
  readonly reviewCount: string;
  readonly sold: string;
  readonly specs: readonly string[];
  readonly detail: readonly string[];
  readonly questions: ReadonlyArray<{ readonly question: string; readonly answer: string }>;
}

const PRICE = /^([\d,]+)원$/;
const MAX_DETAIL_CHARS = 3000;
const MAX_QUESTIONS = 8;
/** The header a person sees above every page, and the parts below the product. */
const OTHER_PRODUCTS = /^(?:다른 고객이 함께|함께 비교하면|추천이런건|이 상품과 관련된|비슷한 상품|최근 본 상품)/;
const NO_VALUE = /컨텐츠\s*참조|콘텐츠\s*참조|상세\s*(?:페이지|설명|정보)?\s*참조|해당\s*(?:사항\s*)?없음|정확한 정보제공이/;
const GREETING = /^(?:안녕하(?:세요|십니까)|감사합니다|고객님)[.!, ]*$/;
const PRIVATE = /01[016789][-\s.]?\d{3,4}[-\s.]?\d{4}|[\w.+-]+@[\w-]+\.\w+/;

const number = (text: string): number => Number(text.replace(/[^\d]/g, ''));
const indexAfter = (lines: readonly string[], from: number, test: RegExp): number => { const at = lines.slice(from).findIndex((line) => test.test(line)); return at < 0 ? -1 : from + at; };
const until = (lines: readonly string[], from: number, test: RegExp): readonly string[] => { const end = indexAfter(lines, from, test); return lines.slice(from, end < 0 ? lines.length : end); };

/** One price, or a price before and after a discount whose percentage fits. Anything else is left open. */
function readPrice(top: readonly string[]): { readonly price: string; readonly was: string } {
  const prices = [...new Set(top.flatMap((line) => PRICE.exec(line)?.[1] ?? []))].sort((a, b) => number(b) - number(a));
  if (prices.length === 1) return { price: `${prices[0]}원`, was: '' };
  const percents = top.flatMap((line) => /^(\d{1,2})%$/.exec(line)?.[1] ?? []).map(Number);
  const [was = '', price = ''] = prices;
  const fits = prices.length === 2 && percents.some((percent) => Math.abs((1 - number(price) / number(was)) * 100 - percent) <= 1);
  return fits ? { price: `${price}원`, was: `${was}원` } : { price: '', was: '' };
}

function readSpecs(lines: readonly string[], from: number, codeAt: number): string[] {
  const order = lines.slice(from, codeAt < 0 ? from : codeAt).filter((line) => /^[^:：]{1,20}[:：]\s*\S/.test(line) && line.length < 80 && !/원|배송|적립/.test(line));
  const table = indexAfter(lines, from, /^필수 표기 ?정보$/);
  const rows = table < 0 ? [] : until(lines, table + 1, /더보기$/).flatMap((line) => {
    const cells = line.split('\t').map((cell) => cell.trim());
    return cells.length < 2 ? [] : Array.from({ length: Math.floor(cells.length / 2) }, (_v, i) => [cells[i * 2]!, cells[i * 2 + 1]!] as const);
  }).filter(([key, value]) => key && value && !NO_VALUE.test(value)).map(([key, value]) => `${key.replace(/\s*\([^)]*\)/g, '')}: ${value}`);
  return [...new Set([...order, ...rows])].slice(0, 30);
}

/** What the seller wrote under the table, without the headings of the page. */
function readDetail(lines: readonly string[], from: number): string[] {
  const table = indexAfter(lines, from, /^필수 표기 ?정보$/);
  if (table < 0) return [];
  const more = indexAfter(lines, table, /더보기$/);
  const written = until(lines, more < 0 ? table + 1 : more + 1, new RegExp(`${OTHER_PRODUCTS.source}|^상품평|^상품문의|^배송정보`))
    .filter((line) => line.length >= 4 && !/더보기$|^특장점$|^상품상세$/.test(line) && !line.includes('\t'));
  let left = MAX_DETAIL_CHARS;
  return written.filter((line) => { left -= line.length; return left >= 0; });
}

/** Questions a seller answered. Answers written by a machine and "we will ask the maker" say nothing one can rely on. */
function readQuestions(lines: readonly string[]): CoupangPage['questions'] {
  const stamp = /^\d{4}\/\d{2}\/\d{2}\s+\d{2}:\d{2}/;
  const blocks = lines.join('\n').split(/^질문$/m).slice(1).map((block) => block.split(/^(?:전체보기|배송정보)$/m)[0]!);
  const said = (part: string): string => { const own = part.split('\n'); const at = own.findIndex((line) => stamp.test(line)); return own.slice(at + 1).filter((line) => line && !GREETING.test(line)).join(' ').trim(); };
  return blocks.flatMap((block) => {
    const [asked = '', ...answers] = block.split(/^답변$/m);
    const answer = answers.filter((part) => !/by AI|AI 답변은/.test(part)).map(said).filter((text) => text.length >= 8 && !/확인 후에? 답변|답변에 시간이 소요/.test(text)).pop() ?? '';
    const question = said(asked);
    return question.length >= 4 && answer && !PRIVATE.test(question + answer) ? [{ question: question.slice(0, 200), answer: answer.slice(0, 300) }] : [];
  }).slice(0, MAX_QUESTIONS);
}

/** null = this is not a copy of a Coupang product page. */
export function parseCoupangPage(copied: string): CoupangPage | null {
  const lines = String(copied || '').replace(/\r\n?/g, '\n').split('\n').map((line) => line.replace(/[^\S\t]+/g, ' ').trim()).filter(Boolean);
  const cart = indexAfter(lines, 0, /^장바구니 담기$/);
  const code = indexAfter(lines, 0, /^쿠팡상품번호\s*[:：]\s*\d+/);
  if (cart < 0 && code < 0) return null;
  const buy = cart < 0 ? code : cart;
  const top = lines.slice(0, buy);
  const counted = top.findIndex((line) => /^[\d,]+ ?개 ?상품평/.test(line));
  const priced = top.findIndex((line) => PRICE.test(line));
  const titled = top.slice(0, Math.max(0, priced)).flatMap((line, i) => (line.length >= 8 && !/%|구매했어요|상품평|브랜드샵/.test(line) ? [i] : []));
  const at = counted > 0 ? counted - 1 : titled[titled.length - 1] ?? -1;
  const name = lines[at] ?? '';
  if (at < 0 || name.length < 4 || name.length > 200) return null;
  const about = lines.slice(at + 1, buy);
  const rest = lines.slice(buy);
  return {
    id: /\d+/.exec(lines[code] ?? '')?.[0] ?? '', name, ...readPrice(about),
    reviewCount: counted > 0 ? /^[\d,]+/.exec(lines[counted]!)![0] : '',
    sold: about.find((line) => /구매했어요$/.test(line)) ?? '',
    specs: readSpecs(rest, 0, code < 0 ? -1 : code - buy), detail: readDetail(rest, 0), questions: readQuestions(rest),
  };
}

/** The page as writing material. `on` is the day the page was copied: a price is only true on its day. */
export function coupangPageMaterial(page: CoupangPage, on: string): string {
  const part = (title: string, rows: readonly string[]): string => (rows.length > 0 ? `\n=== ${title} ===\n${rows.join('\n')}\n` : '');
  return `
상품명: ${page.name}
판매처: 쿠팡
${page.price ? `가격: ${page.price} (${on} 화면${page.was ? `, 할인 전 ${page.was}` : ''})` : '※ 화면에 값이 여럿이라 가격을 정하지 못했다. 가격과 할인율은 쓰지 않는다.'}
${page.reviewCount ? `상품평 수: ${page.reviewCount}개 (${on} 화면)\n` : ''}${page.sold ? `판매: ${page.sold} (${on} 화면)\n` : ''}※ 별점과 배송 날짜는 확인되지 않았으니 쓰지 않는다.
${part('제품 상세 정보', [...page.specs, ...page.detail])}${part('구매 전 문의와 판매처 답변', page.questions.map(({ question, answer }) => `- 물음: ${question}\n  답: ${answer}`))}`;
}

const KEEP_MS = 24 * 60 * 60 * 1000;
const MOST = 30;
let kept: ReadonlyArray<{ readonly link: string; readonly at: number; readonly page: CoupangPage }> = [];
const flat = (link: unknown): string => String(link ?? '').trim();

export function rememberCoupangPage(link: string, page: CoupangPage, now = Date.now()): void {
  kept = [{ link: flat(link), at: now, page }, ...kept.filter((item) => item.link !== flat(link))].slice(0, MOST);
}
export function findCoupangPage(link: unknown, now = Date.now()): { readonly at: number; readonly page: CoupangPage } | null {
  return kept.find((item) => item.link === flat(link) && now - item.at < KEEP_MS) ?? null;
}

/** The product number in the address, when the link carries one. A partner link does not. */
export const productIdOf = (link: string): string => /\/v[pm]\/products\/(\d+)/.exec(link)?.[1] ?? '';
