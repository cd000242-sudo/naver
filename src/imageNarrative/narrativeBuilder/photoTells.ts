/**
 * Lines of a photo post that read as a machine's, found by code (2026-12-30).
 *
 * A model does not see its own habits, so the draft is read once more here: a caption of the picture the reader is looking at, stock
 * atmosphere words, a taste or a smell nobody wrote down, a sales phrase in a shop's post. A word the person used in the notes is theirs
 * and never counts. Only the lines found here may be rewritten (photoMend.ts).
 */
export interface PhotoLine { readonly key: string; readonly text: string }
export interface PhotoTell {
  readonly key: string;
  readonly why: string;
  /** The answer may be longer than the line it replaces, because something has to be added. */
  readonly grow?: boolean;
}
/** A flyer or notice with the words printed on it. */
export interface PrintedPhoto { readonly key: string; readonly printed: string }

interface Rule { readonly pattern: RegExp; readonly why: string; readonly only?: 'business' | 'personal' }

const PICTURE_TALK = /사진\s*속|사진(?:을|에|에는|에서|에서는|으로)\s*(?:보면|보시면|보이|봐도|봐서는|담[기겨긴]|찍힌)|(?:모습|장면|풍경)(?:이에요|예요|입니다|이네요|이죠|이었(?:어요|습니다))|(?:모습|장면|풍경)(?:이|을|도)\s*(?:담겨|담긴|담았|보여요|보입니다|보이네요)|눈에\s*들어[오왔]|펼쳐[져진]/u;
/** A label under a work photo: "작업을 마친 욕실 바닥이에요". */
const LABEL = /^(?:[^\n.]{0,12}\s)?(?:손대기|작업|시공|철거)\s*(?:전|중|후|(?:을|를)\s*(?:마친|끝낸|하기\s*전))[^\n.]{0,16}(?:이에요|예요|입니다|이죠)|(?:끝난|마친|마무리한)\s*(?:뒤|후)의\s*(?:상태|모습)/u;
const GUIDE_TALK = /(?:볼|확인하실|확인할|만나볼|즐길)\s*수\s*있(?:어요|습니다|네요)/u;
const STOCK = /고스란히|자아내|자아낸|어우러[진져지]|선사[하해한]|만끽|물씬|정취|운치|한\s*폭의\s*그림|힐링|소확행|소중한\s*(?:추억|시간|순간)|특별한\s*(?:하루|순간|시간|추억)|(?:눈길|시선)을\s*(?:사로잡|끄|끌)|발걸음을\s*(?:옮|멈)|다양한|알아보겠|소개해\s*드리|시간\s*가는\s*줄|완벽한\s*(?:하루|조화|마무리)|매력적|여유(?:를\s*즐|로움)|감성\s*(?:가득|넘치)|추억으로\s*남|였답니다|하는\s*것이었어요|(?:짚어|살펴|알아|정리해)\s*볼게요|알려\s*드릴게요/u;
const SENSES = /향긋|(?:고소한|구수한|은은한)\s*(?:냄새|향)|냄새가|향이\s|바람이\s*(?:불|살랑|시원|솔솔)|(?:파도|새|물|빗)\s*소리|입안(?:에|\s*가득|에서)|살살\s*녹|육즙|식감|쫄깃|달콤|짭조름|짭짤|담백|얼큰|뜨끈|온기가/u;
const SALES = /최선을\s*다하|꼼꼼[하히한]|정성(?:껏|을\s*다|스럽)|믿고\s*맡|만족도|만족하실|완벽[하히]|새롭게\s*(?:탄생|태어)|탈바꿈|고급스러|최고의|최상의|프리미엄|노하우|고객님의|환골탈태/u;
/** A shop reading out its own flyer as if it were somebody else's. */
const READS_OUT = /적혀\s*있|(?:안내|표시|기재)(?:돼|되어|하고)\s*있|(?:가격표|전단|안내문)(?:에는|에\s|를\s*보|을\s*보)/u;
const HOLLOW = /(?:달라질|다를)\s*수\s*있|살펴볼\s*수\s*있|(?:확인|상담|문의)(?:해\s*보|하)(?:는|시는)\s*(?:것이|게|쪽이|편이)\s*(?:좋|나)|(?:않는|두는|하는|보는)\s*편이\s*(?:좋|나)|수월(?:해|합|하)|도움이\s*(?:돼|되|될)/u;
/** A leaflet in the middle of the story: true of every house, so it is about nobody's. */
const LECTURE = /(?:하는|보는|있는)\s*방법(?:이|도)\s*있|확인할\s*(?:항목|부분|점)|함께\s*(?:확인|살펴)/u;
/** The request's own words in the article: "재료에 나온 범위에서 말씀드릴 수 있어요" (measured 2026-12-30). */
const META = /재료(?:에|에는|에서)\s*(?:나온|나와|적힌|적혀)|글쓴이가\s*적|(?:제공|입력)(?:된|해\s*주신)\s*(?:정보|자료|재료|내용)|\[(?:사실|업체 정보|글자|마무리)[^\]]*\]|찾아본\s*답/u;
/** The one sentence the medical law asks for says "다를 수 있어" itself. */
const LAW_LINE = /의료광고법/u;
const ADVICE_END = /(?:추천(?:해요|드려요|합니다|드립니다|드리고)|방문해\s*보(?:세요|시)|가\s*보(?:세요|시길)|들러\s*보(?:세요|시)|느껴\s*보(?:세요|시))/u;
const ACTING = /^(?:와|우와|헐|대박)(?=[\s,.!~])|멈칫|눈을\s*의심|감탄(?:이|사가)?\s*절로|절로\s*감탄/u;

/** "회색 타일과 흰색 줄눈이 보여요": the customer is looking at it. */
const SEEN = /사진(?:에|에는|에서|에서는)\s[^.\n]{1,60}보(?:여요|입니다|이네요|이죠|여서|였어요|였습니다)|[가-힣](?:이|가|도)\s*(?:잘\s*)?보(?:여요|입니다|이네요|이죠|였어요|였습니다)/u;

const RULES: readonly Rule[] = [
  { pattern: META, why: '글을 부탁할 때 쓴 말이 글에 섞였다. 그 문장을 뺀다' },
  { pattern: PICTURE_TALK, why: '사진을 말로 다시 설명한다. 보이는 것 말고 그때 일이나 달라진 점을 바로 말한다' },
  { pattern: GUIDE_TALK, why: '안내문 말투다. 글쓴이가 본 것, 한 것으로 말한다', only: 'personal' },
  { pattern: STOCK, why: '어느 글에나 붙는 분위기 말이다. 빼고 사실로만 말한다' },
  { pattern: SENSES, why: '글쓴이가 적지 않은 맛 · 냄새 · 소리 · 촉감이다. 뺀다', only: 'personal' },
  { pattern: LABEL, why: '사진에 이름표를 붙인 문장이다. 그 사진에서 할 말로 바로 들어간다', only: 'business' },
  { pattern: SEEN, why: '손님도 보고 있는 것을 읽어 준다. 거기서 무엇이 문제였고 무엇을 했는지로 말한다', only: 'business' },
  { pattern: SALES, why: '홍보 문구다. 눈에 보이는 차이나 손님에게 달라지는 점으로 바꾼다', only: 'business' },
  { pattern: READS_OUT, why: '우리 전단인데 남의 것을 읽어 주듯 말한다. 값과 날짜를 바로 말한다', only: 'business' },
  { pattern: LECTURE, why: '이야기를 끊는 안내문이다. 방금 이 집에서 벌어진 일에 붙여 "~면 ~예요" 한 문장으로 말하거나, 그 문장을 뺀다', only: 'business' },
  { pattern: HOLLOW, why: '알맹이 없는 말이다. 적힌 사실로 바꾸고, 바꿀 것이 없으면 그 문장을 뺀다', only: 'business' },
];
/** A guess from looks is a guess, not a taste: "바삭해 보여요". */
const GUESS = /보이는데|보여요|보입니다|보이네요|같아요|같습니다|듯해|듯합/u;
const ACTING_KEPT = 1;

/** The person's own word: the matched text, or its first syllables, stand in the notes, on the sign or in the shop form. */
const isTheirs = (hit: string, facts: string): boolean => {
  const word = hit.replace(/\s+/gu, '');
  return facts.includes(word) || (word.length >= 3 && facts.includes(word.slice(0, 3)));
};

/** What two rounds of repair left in: gone, when the line says something without it. */
export function withoutLectures(text: string, facts: string): string {
  const own = facts.replace(/\s+/gu, '');
  const isLecture = (sentence: string): boolean => [LECTURE, HOLLOW].some((pattern) => { const hit = pattern.exec(sentence); return Boolean(hit) && !isTheirs(hit![0], own); }) && !LAW_LINE.test(sentence);
  const kept = text.split('\n').map((row) => row.split(/(?<=[.!?])\s+/u).filter((sentence) => !isLecture(sentence)).join(' ')).filter(Boolean);
  return kept.length > 0 ? kept.join('\n') : text;
}

/** Never the reader's business, whatever kind of post it is. */
export function withoutMeta(text: string): string {
  if (!META.test(text)) return text;
  const kept = text.split('\n').map((row) => row.split(/(?<=[.!?])\s+/u).filter((sentence) => !META.test(sentence)).join(' ')).filter(Boolean);
  return kept.length > 0 ? kept.join('\n') : text;
}

export function findPhotoTells(lines: readonly PhotoLine[], facts: string, business: boolean): PhotoTell[] {
  const own = facts.replace(/\s+/gu, '');
  const found = lines.flatMap(({ key, text }): PhotoTell[] => {
    const why = LAW_LINE.test(text) ? [] : RULES.flatMap(({ pattern, why: reason, only }) => {
      if (only && only !== (business ? 'business' : 'personal')) return [];
      const hit = pattern.exec(text);
      if (!hit || isTheirs(hit[0], own)) return [];
      return pattern === SENSES && GUESS.test(text) ? [] : [`${reason} ("${hit[0].trim()}")`];
    });
    if (key === 'end' && !business && ADVICE_END.test(text) && !ADVICE_END.test(facts)) why.push('권하는 말로 닫는다. 하던 이야기에서 그냥 끝낸다');
    return why.length > 0 ? [{ key, why: why.join('. ') }] : [];
  });
  const acting = lines.filter(({ text }) => text.split('\n').some((line) => ACTING.test(line.trim()))).slice(ACTING_KEPT)
    .filter(({ key }) => !found.some((tell) => tell.key === key)).map(({ key }) => ({ key, why: '놀란 척이 되풀이된다. 뺀다' }));
  return [...found, ...acting];
}

const OFFER = /할인|행사|이벤트|무료|증정|사은품|쿠폰|선착순|%|까지|\d\s*일\s*[~∼-]/u;
const digitsOf = (text: string): readonly string[] => text.match(/\d+/gu) ?? [];

/**
 * What the flyer offers and the article never says (measured 2026-12-30: a flyer with "1월 4일 ~ 1월 31일" and "10만 원 할인" became an
 * article about ordinary prices). A price list is not checked: nobody wants all of it repeated.
 */
export function findMissingOffers(photos: readonly PrintedPhoto[], article: string, today: string): PhotoTell[] {
  const said = article.replace(/\s+|,/gu, '');
  const has = (part: string): boolean => {
    const digits = digitsOf(part.replace(/,/gu, ''));
    const word = OFFER.exec(part)?.[0].replace(/\s+/gu, '') ?? '';
    return digits.length > 0 ? digits.every((n) => new RegExp(`(?<!\\d)${n}(?!\\d)`, 'u').test(said)) : said.includes(word);
  };
  return photos.flatMap(({ key, printed }) => {
    const missing = printed.split(/\s\/\s|\n/u).map((part) => part.trim()).filter((part) => OFFER.test(part) && !has(part));
    return missing.length > 0 ? [{ key, grow: true, why: `전단에 있는 것이 글에 빠졌다: ${missing.join(' · ')}. 이 사진 밑에서 우리 말로 알려 준다(오늘은 ${today}. 해가 적혀 있지 않으면 지금 하거나 곧 할 행사다)` }] : [];
  });
}

const PRICE = /(?:\d[\d,.]*\s*억\s*)?(?:\d[\d,.]*\s*만\s*)?(?:\d[\d,.]*\s*천?\s*)?원/gu;
const plain = (digits: string | undefined): number => Number(String(digits ?? '').replace(/[,.]+$|,/gu, '')) || 0;
/** "3만 5천 원", "35,000원" and "3.5만원" are one price. */
function wonOf(price: string): number {
  const [, eok, man, rest, thousand] = /^(?:(\d[\d,.]*)\s*억\s*)?(?:(\d[\d,.]*)\s*만\s*)?(?:(\d[\d,.]*)\s*(천)?\s*)?원$/u.exec(price.trim()) ?? [];
  return Math.round(plain(eok) * 100_000_000 + plain(man) * 10_000 + plain(rest) * (thousand ? 1_000 : 1));
}
/** Somebody official says it, by name: a subsidy, a fine, a public survey. */
const NAMED_SOURCE = /소비자원|정부|지자체|공단|공사(?:가|는|에서)|협회|기준으로|따르면|[가-힣]{2,}(?:부|청|시청|구청|군청)(?:가|는|이|은|에서|의)\s|지원금|과태료/u;

/** A price nobody of the shop gave: looked-up posts are full of other firms' prices, and here they would read as an offer. */
export function findOutsidePrices(lines: readonly PhotoLine[], own: string): PhotoTell[] {
  // A price list may say "40" under "단위: 만 원", so a bare number counts as any of its readings.
  const ours = new Set([...(own.match(PRICE) ?? []).map(wonOf), ...(own.match(/\d[\d,.]*/gu) ?? []).flatMap((n) => [1, 1_000, 10_000].map((unit) => Math.round(plain(n) * unit)))]);
  return lines.flatMap(({ key, text }) => {
    const outside = text.split(/(?<=[.!?])\s+|\n/u).filter((sentence) => !NAMED_SOURCE.test(sentence))
      .flatMap((sentence) => sentence.match(PRICE) ?? []).filter((price) => { const won = wonOf(price); return won > 0 && !ours.has(won); });
    return outside.length > 0 ? [{ key, why: `우리가 적어 준 값이 아니다 ("${outside[0]?.trim()}"). 손님이 우리 값으로 읽는다. 값은 빼고 무엇에 따라 값이 달라지는지만 말한다` }] : [];
  });
}

const wordsOf = (text: string): readonly string[] => text.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/u).filter(Boolean);
const runsOf = (words: readonly string[], size: number): readonly string[] => words.slice(0, Math.max(0, words.length - size + 1)).map((_, k) => words.slice(k, k + size).join(' '));
/** The last two words of every sentence: "기억에 남아요" closing three photos is what gives a machine away. */
const closingsOf = (text: string): readonly string[] => text.split(/[.!?\n]+/u).map((sentence) => wordsOf(sentence).slice(-2)).filter((pair) => pair.length === 2 && pair.every((word) => word.length > 1)).map((pair) => pair.join(' '));

/**
 * "한결타일은 ~했어요" in the shop's own blog reads as somebody else's report. Asked to rewrite it, the engine kept the name in the opening
 * twice (2026-12-30), and nothing but the subject has to change, so code changes it.
 */
export function sayWe(text: string, name: string | undefined): string {
  const own = String(name ?? '').trim();
  if (own.length < 2) return text;
  const subject = new RegExp(`(?:저희\\s+)?${own.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}(은|는|이|가|에서는|에서)(?=\\s)`, 'gu');
  return text.replace(subject, (_match, particle: string) => (/[은는]$/u.test(particle) ? '저희는' : '저희가'));
}

/** "부산 욕실 방수공사, 바닥을 다 걷은 까닭 한결타일": a name hung on the end of a title that is whole without it. */
export function withoutTrailingName(title: string, name: string | undefined): string {
  const own = String(name ?? '').trim();
  const cut = own.length >= 2 && title.endsWith(own) ? title.slice(0, -own.length).replace(/[\s,|·:\-–—]+$/u, '') : title;
  return cut.length >= 15 ? cut : title;
}

/** Lines that say again what an earlier line said, or close the way an earlier one closed. */
export function findEchoes(lines: readonly PhotoLine[], facts: string): PhotoTell[] {
  const own = facts.replace(/\s+/gu, ' ');
  return lines.flatMap(({ key, text }, index) => {
    const before = lines.slice(0, index);
    const told = new Set(before.flatMap((line) => runsOf(wordsOf(line.text), 3)));
    const again = runsOf(wordsOf(text), 3).find((run) => told.has(run));
    if (again) return [{ key, why: `앞에서 한 말을 되풀이한다 ("${again}"). 이 사진에서 새로 할 말만 남긴다` }];
    const closed = new Set(before.flatMap((line) => closingsOf(line.text)));
    const closing = closingsOf(text).find((pair) => closed.has(pair) && !own.includes(pair));
    return closing ? [{ key, why: `앞 줄과 똑같이 끝난다 ("${closing}"). 다른 말로 끝낸다` }] : [];
  });
}
