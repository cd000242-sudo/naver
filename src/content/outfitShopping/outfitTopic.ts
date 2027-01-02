/**
 * Whether the reader of this post asks "where is that from, what does it cost" (2027-01-02, owner: "a fashion post must not only describe
 * the clothes, it has to find out where they are sold and for how much").
 */
import { kindsSaid } from './outfitWords.js';

const LOOK = /패션|착장|코디|공항\s?룩|출국\s?룩|입국\s?룩|출근\s?룩|하객\s?룩|데일리\s?룩|데이트\s?룩|사복|스타일링|룩북|옷차림|드레스\s?코드|(?:입은|신은|멘|든|쓴|착용한?)\s?(?:옷|가방|신발|모자|재킷|자켓|코트|패딩|원피스|드레스)/u;
const BUYING = /추천|코디|브랜드|가격|얼마|어디|제품|정보|유행|트렌드|스타일|매치|고르는|신상|비교|사이즈/u;
/** Runway business, fairs and company news are about firms, not about a look to buy. */
const TRADE = /패션\s?(?:위크|업계|산업|기업|그룹|플랫폼|시장|학과|디자이너)|매출|주가|실적|입점/u;
/** Telling people where to buy what someone wore to a funeral or a trial would be tasteless. */
const GRAVE = /논란|의혹|사망|추모|장례|빈소|발인|재판|구속|탄핵|참사|사고/u;
const BEAUTY = /화장|메이크업|립스틱|립밤|틴트|쿠션|파운데이션|섀도|피부|스킨케어|크림|세럼|선크림|향수|염색|펌|헤어|네일|탈모|샴푸/u;

export interface OutfitTopicInput {
  readonly mode?: string;
  readonly keyword?: string;
  readonly title?: string;
  readonly category?: string;
}

/** Shopping posts have their own product page, business posts their own shop; both are left alone. */
const MODES: ReadonlySet<string> = new Set(['homefeed', 'seo', 'mate']);

export function isOutfitPost({ mode, keyword, title, category }: OutfitTopicInput): boolean {
  if (!MODES.has(String(mode || ''))) return false;
  const topic = [keyword, title].map((text) => String(text || '').trim()).filter(Boolean).join(' ');
  if (!topic || TRADE.test(topic) || GRAVE.test(topic)) return false;
  if (LOOK.test(topic)) return true;
  const clothes = kindsSaid(topic).size > 0;
  const fashion = /패션/u.test(String(category || ''));
  return clothes ? fashion || BUYING.test(topic) : fashion && !BEAUTY.test(topic);
}
