/**
 * Homefeed opening check — the lecture's "no news-lead opening" rule (홈판 1탄 84~86).
 *
 * "AI한테 맡기면 첫 문장이 꼭 '최근 무엇이 화제입니다' 하고 시작하잖아요. 저는 첫 세 문장 안에
 * 독자가 겪는 상황, 곧 나올 답, 그리고 계속 읽을 이유를 넣습니다."
 *
 * Four shapes are flagged, all by wording only (no model call, no length rule):
 *   1. news lead  — the first sentence is a "최근/요즘 ○○가 화제·논란" report, or a bare "○○가 화제입니다".
 *   2. announcement — "알아볼게요 / 알아보겠습니다 / 끝까지 보세요", or any sentence that closes with "… 볼게요 /
 *      … 보겠습니다" ("순서대로 적어 볼게요"), anywhere in the introduction. Measured 2026-12-01 on the first three
 *      sentences: 6 of 360 live homefeed posts, 11 of the app's 44 saved drafts.
 *   3. stock opening — the first sentence says where the reader met the post ("피드에서 ○○ 소식을 보면 … 헷갈리죠").
 *      Measured 2026-12-01: 12 of the app's own 44 saved homefeed drafts opened this way, against 1 of 360 live
 *      homefeed posts of the last 7 days. Live posts open with the event, a scene, a number or a quoted line.
 *   4. reader-state opening — the first sentence guesses how the reader feels ("…헷갈리기 쉽다", "…흐릿할 수 있다",
 *      "…갈피가 안 잡히죠"). Added 2026-12-09 with the owner's R16 prompt: a same-material comparison showed all three
 *      saved posts opening this way, while R16 opens on the title's scene, a number or a quoted line.
 * Pure function with no imports so validators on either side of a cycle can use it.
 */

const TIME_MARKER = /^(?:최근|요즘|요새|근래|최근\s*들어|며칠\s*전|얼마\s*전|지난\s*(?:주|달|며칠))/u;
const BUZZ_WORD = /(?:화제|논란|이슈|뜨거운\s*감자|떠들썩|구설|시끌|뜨겁|주목(?:을)?\s*받|관심(?:을)?\s*(?:모으|끌))/u;
const NEWS_VERB = /(?:소식이\s*(?:전해|알려)|전해졌|알려졌|보도됐|보도되었|공개됐|공개되었|밝혔)/u;
// "배우 한가인이 화제입니다" — the whole first sentence is the report, with no time marker.
const BARE_BUZZ_REPORT = /(?:화제|논란|이슈)(?:가|이|를|로)?\s*(?:입니다|이에요|예요|이다|였다|됐다|됐습니다|되고\s*있|를\s*모으|가\s*되고|로\s*떠올)/u;
const BARE_REPORT_MAX_CHARS = 60;

// "끝까지 읽으면 …" gives a reason to read on and is fine; only the imperative is a progress notice.
const ANNOUNCEMENT = /(?:알아\s*(?:보겠|볼게|볼까|보도록|봅시다)|살펴\s*(?:보겠|볼게|보도록|봅시다)|짚어\s*(?:보겠|볼게)|풀어\s*(?:보겠|볼게)|이야기해\s*(?:보겠|볼게)|끝까지\s*(?:보|읽)(?:세요|어\s*보세요|어\s*주세요|시길))/u;
// Any verb + 볼게요/보겠습니다 closing a sentence is the same notice. "가정해 보겠습니다" sets up a scene, so it stays.
const NOTICE_ENDING = /[가-힣]\s*(?:볼게요|보겠습니다|보려고\s*합니다|보려\s*합니다|보도록\s*하겠습니다)[.!…]*$/u;
const SCENE_SETUP = /가정해\s*보/u;
// The introduction is at most five sentences before it counts as too long; the notice is a defect in any of them.
const ANNOUNCEMENT_WINDOW = 5;

// Stock opening: a feed-path first word, or "saw the news" + a fixed empathy tail in one sentence.
const FEED_PATH_OPENING = /^(?:피드|홈\s*피드|홈판|타임라인|추천\s*글|메인)(?:에서|에|을|를)\s/u;
const SAW_THE_NEWS = /(?:소식|기사|뉴스|이야기|보도|장면|사진|영상|글)(?:을|를|과|와|도|까지)?\s*(?:같이|함께|연달아|나란히|한꺼번에)?\s*(?:보(?:면|고|다|니|는데|셨|았|았는데)|봤(?:는데|다면|을)|접하(?:고|면|셨)|듣(?:고|다))/u;
const EMPATHY_TAIL = /(?:헷갈|궁금|싶|고민|당황|의아|막막)[^.?!]{0,14}(?:죠|잖아요|거예요|수 있어요|수 있죠|겁니다|됩니다|실 거예요|셨다면)[.?!…]*$/u;

// Reader-state opening: a state word in the first sentence, and no quotation mark (a quoted "갈피를 잡을 수 없었다" is a
// person's own line, not a guess about the reader).
const READER_STATE_WORD = /(?:헷갈|흐릿|갈피|궁금하(?:셨|실|죠)|감이\s*안\s*(?:잡|와|오)|뭐가\s*뭔지)/u;
const QUOTE_MARK = /["“”'‘’「」『』]/u;

export const NEWS_LEAD_ISSUE =
  '도입부가 "최근 ○○가 화제입니다"류 뉴스 리드로 시작 — 제목의 장면·숫자·당사자 발언으로 연다';
export const ANNOUNCEMENT_ISSUE =
  '도입부에 "알아볼게요"류 진행 안내 예고 — 예고 대신 제목의 장면과, 숨긴 것 하나를 푸는 문장으로 연다';
export const READER_STATE_OPENING_ISSUE =
  '도입부 첫 문장이 "헷갈리기 쉽다·흐릿할 수 있다"처럼 독자의 상태를 말함 — 제목의 장면·숫자·당사자 발언으로 연다';
export const STOCK_OPENING_ISSUE =
  '도입부 첫 문장이 "피드에서 ○○ 소식을 보면 헷갈리죠"류 정해진 꼴 — 글을 만난 경로 대신 사건·장면·숫자·자료 속 말로 연다';

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?。？！])\s+|\n+/u)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0);
}

function isNewsLead(first: string): boolean {
  if (TIME_MARKER.test(first) && (BUZZ_WORD.test(first) || NEWS_VERB.test(first))) return true;
  return first.length <= BARE_REPORT_MAX_CHARS && BARE_BUZZ_REPORT.test(first);
}

function isProgressNotice(sentence: string): boolean {
  return ANNOUNCEMENT.test(sentence) || (NOTICE_ENDING.test(sentence) && !SCENE_SETUP.test(sentence));
}

function isReaderStateOpening(first: string): boolean {
  return READER_STATE_WORD.test(first) && !QUOTE_MARK.test(first);
}

function isStockOpening(first: string): boolean {
  return FEED_PATH_OPENING.test(first) || (SAW_THE_NEWS.test(first) && EMPATHY_TAIL.test(first));
}

/** Issues for the first three sentences of a homefeed introduction. Empty = nothing to fix. */
export function findIntroOpeningIssues(intro: string | undefined): string[] {
  const sentences = splitSentences(String(intro || ''));
  if (sentences.length === 0) return [];
  const issues: string[] = [];
  if (isNewsLead(sentences[0])) issues.push(NEWS_LEAD_ISSUE);
  if (isStockOpening(sentences[0])) issues.push(STOCK_OPENING_ISSUE);
  if (isReaderStateOpening(sentences[0]) && !issues.includes(STOCK_OPENING_ISSUE)) issues.push(READER_STATE_OPENING_ISSUE);
  if (sentences.slice(0, ANNOUNCEMENT_WINDOW).some(isProgressNotice)) {
    issues.push(ANNOUNCEMENT_ISSUE);
  }
  return issues;
}
