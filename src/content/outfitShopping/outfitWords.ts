/**
 * What kind of thing a product name speaks of (2027-01-02). "리나일론 블루종 재킷" and "리나일론 점퍼" are one kind on a shop's shelf,
 * a coat and a pair of boots never are.
 */
const KINDS: ReadonlyArray<readonly string[]> = [
  ['재킷', '자켓', '쟈켓', '점퍼', '블루종', '봄버', '블레이저', '무스탕', '바람막이', '아노락'],
  ['코트', '트렌치', '오버코트'],
  ['패딩', '푸퍼', '다운재킷', '다운자켓'],
  ['셔츠', '블라우스', '남방'],
  ['티셔츠', '탱크톱', '탱크탑', '슬리브리스', '나시', '톱', '탑', '크롭티', '반팔티', '긴팔티'],
  ['니트', '스웨터', '가디건', '카디건', '베스트', '조끼'],
  ['후드', '후디', '후드티', '맨투맨', '스웨트셔츠', '집업'],
  ['원피스', '드레스'],
  ['스커트', '치마'],
  ['팬츠', '바지', '슬랙스', '트라우저', '쇼츠', '반바지', '레깅스', '청바지', '데님', '조거'],
  ['수트', '슈트', '정장', '셋업'],
  ['부츠', '워커'],
  ['스니커즈', '운동화', '스니커'],
  ['구두', '로퍼', '펌프스', '힐', '플랫슈즈', '샌들', '메리제인', '뮬', '슬리퍼', '더비'],
  ['가방', '백', '토트백', '숄더백', '크로스백', '백팩', '클러치', '호보백', '버킷백', '에코백'],
  ['모자', '볼캡', '캡', '비니', '버킷햇', '바라클라바', '베레모'],
  ['머플러', '목도리', '스카프', '숄'],
  ['선글라스', '안경'],
  ['목걸이', '귀걸이', '반지', '팔찌', '시계', '이어링', '네크리스'],
  ['벨트'], ['장갑'], ['양말', '스타킹', '타이즈'],
];
const COLOURS = ['블랙', '화이트', '아이보리', '크림', '베이지', '브라운', '카멜', '그레이', '회색', '차콜', '네이비', '블루', '카키', '그린', '레드', '버건디', '핑크', '옐로', '퍼플', '실버', '골드', '검정', '검은색', '흰색', '갈색', '남색'];
const PLAIN = /^(?:여성|남성|여자|남자|여성용|남성용|남녀공용|공용|여름|겨울|봄|가을|울|면|코튼|가죽|레더|캐시미어|롱|숏|미니|맥시|미디|하프|크롭|와이드|오버핏|슬림|루즈핏|로고|디테일|기본|베이직|제품|신상|정품|컬러)$/u;

const wordsOf = (text: string): string[] => String(text || '').replace(/[^가-힣A-Za-z0-9\s]/gu, ' ').split(/\s+/u).filter(Boolean);
const kindOfWord = (word: string): number => {
  const fits = KINDS.map((names, index) => ({ index, size: Math.max(0, ...names.filter((name) => word === name || (name.length > 1 && word.endsWith(name))).map((name) => name.length)) }));
  const best = fits.reduce((a, b) => (b.size > a.size ? b : a));
  return best.size > 0 ? best.index : -1;
};

/** Every kind the name speaks of: a listing may say "재킷 코트 아우터". */
export const kindsIn = (text: string): ReadonlySet<number> => new Set(wordsOf(text).map(kindOfWord).filter((kind) => kind >= 0));

/** The same in a sentence, where the name carries a particle: "코트를", "가방은", "백이고". Product names have none. */
const PARTICLE = /([가-힣]+?)(?:을|를|이|가|은|는|과|와|의|에|도|만|로|으로|까지|이나|에서|이고|이며|이다|입니다|이에요|예요|이었다|였다)(?=[^가-힣]|$)/gu;
export const kindsSaid = (text: string): ReadonlySet<number> => kindsIn(`${text} ${text.replace(PARTICLE, '$1')}`);

/** What the thing itself is: the last such word ("벨벳 카라 재킷" is a jacket). -1 when none is named. */
export const kindOf = (text: string): number => wordsOf(text).map(kindOfWord).filter((kind) => kind >= 0).pop() ?? -1;

export const colourIn = (text: string): string => COLOURS.find((colour) => text.includes(colour)) ?? '';

/** "1,659,790원" or "165만 원대" stands in the text, as this price and not as the end of a longer one. */
export const saysPrice = (text: string, price: number): boolean => new RegExp(`(?<![\\d,])(?:${price.toLocaleString('ko-KR')}|${price >= 10_000 ? `${Math.floor(price / 10_000)}만` : `${Math.floor(price / 1_000)}천`})`, 'u').test(text);

/** "598,000원", "59만8천 원", "455만 원": every sum in won the text tells. */
export const wonIn = (text: string): readonly number[] => [...text.matchAll(/(?:(\d[\d,]*)\s*만\s*)?(?:(\d)\s*천\s*)?(\d[\d,]*)?\s*원/gu)]
  .map(([, man, thousand, rest]) => [[man, 10_000], [thousand, 1_000], [rest, 1]].reduce((sum, [part, unit]) => sum + (Number(String(part ?? '').replace(/,/gu, '')) || 0) * Number(unit), 0))
  .filter((sum) => sum > 0);

export const squash = (text: string): string => String(text || '').toLowerCase().replace(/자켓|쟈켓/gu, '재킷').replace(/[^가-힣a-z0-9]/gu, '');

/**
 * Stuff, size, cut and height: a brand makes ten "미드 카프 가죽 부츠". Only a word outside this list is the product's own name ("알뤼지옹", "마론").
 */
const DESCRIBES = /^(?:카프|카프스킨|카프레더|송아지|소가죽|양가죽|램스킨|스웨이드|누벅|페이턴트|에나멜|나일론|벨벳|트위드|데님|새틴|실크|린넨|모헤어|알파카|퍼|시어링|플리스|기모|누빔|퀼팅|니트|자수|프린트|체크|스트라이프|라지|미디엄|스몰|엑스라지|미디움|빅|쁘띠|미드|앵클|롱부츠|첼시|니하이|하이|로우|청키|플랫폼|통굽|플랫|버클|지퍼|스트랩|체인|벨티드|로브|싱글|더블|브레스티드|브레스트|오버사이즈|오버|레귤러|라운드|브이넥|터틀넥|하이넥|카라|후드|집업|숄더|크로스|토트|탑핸들|버킷|호보|클래식|빈티지|에센셜|시그니처|트라이앵글|메탈|mid|calf|calfskin|leather|suede|nylon|wool|cashmere|velvet|large|medium|small|mini|belted|robe|long|short|high|low|ankle|logo|embroidered|classic|oversized?|single|double|breasted)$/iu;
export const properNames = (words: readonly string[]): string[] => words.filter((word) => !DESCRIBES.test(word));

/** The words that tell this product from others of its kind: "리나일론 블루종 재킷" → "리나일론". Numbers and codes count too. */
export function tellingWords(name: string, brands: readonly string[]): string[] {
  const makers = brands.map(squash).filter(Boolean);
  return [...new Set(wordsOf(name))].filter((word) => word.length >= 2 && kindOfWord(word) < 0 && !PLAIN.test(word) && !COLOURS.includes(word)
    && !makers.some((maker) => squash(word) === maker || maker.includes(squash(word))));
}
