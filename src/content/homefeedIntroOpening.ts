/**
 * Homefeed opening check — the lecture's "no news-lead opening" rule (홈판 1탄 84~86).
 *
 * "AI한테 맡기면 첫 문장이 꼭 '최근 무엇이 화제입니다' 하고 시작하잖아요. 저는 첫 세 문장 안에
 * 독자가 겪는 상황, 곧 나올 답, 그리고 계속 읽을 이유를 넣습니다."
 *
 * Two shapes are flagged, both by wording only (no model call, no length rule):
 *   1. news lead  — the first sentence is a "최근/요즘 ○○가 화제·논란" report, or a bare "○○가 화제입니다".
 *   2. announcement — "알아볼게요 / 알아보겠습니다 / 끝까지 보세요" inside the first three sentences.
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
const ANNOUNCEMENT_WINDOW = 3;

export const NEWS_LEAD_ISSUE =
  '도입부가 "최근 ○○가 화제입니다"류 뉴스 리드로 시작 — 첫 세 문장은 독자가 겪는 상황, 곧 나올 답, 계속 읽을 이유로 연다';
export const ANNOUNCEMENT_ISSUE =
  '도입부에 "알아볼게요"류 진행 안내 예고 — 예고 대신 독자 상황과 곧 나올 답으로 연다';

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

/** Issues for the first three sentences of a homefeed introduction. Empty = nothing to fix. */
export function findIntroOpeningIssues(intro: string | undefined): string[] {
  const sentences = splitSentences(String(intro || ''));
  if (sentences.length === 0) return [];
  const issues: string[] = [];
  if (isNewsLead(sentences[0])) issues.push(NEWS_LEAD_ISSUE);
  if (sentences.slice(0, ANNOUNCEMENT_WINDOW).some((sentence) => ANNOUNCEMENT.test(sentence))) {
    issues.push(ANNOUNCEMENT_ISSUE);
  }
  return issues;
}
