/**
 * What two posts of one blog have in common, judged by titles (2026-12-26, owner: "the reader must want to see the other posts too").
 *
 * Counting shared words was not enough. Replayed on three real blogs, a post about one player carried a card about another one
 * because both titles said "정작" or "아니었다", while the post about the same player stayed out. So a word counts by how rare it is
 * in this blog's own titles, and words that never name a subject (adverbs, verb endings, bare numbers) do not count at all.
 */

/** Longest ending (in characters) still treated as a particle, e.g. "아이폰" vs "아이폰을" or "배터리까지". */
const MAX_PARTICLE_SUFFIX = 2;
/** Below this the overlap is a word half the blog uses. */
export const RELATED_SCORE = 0.4;

/** Words a title is glued together with. None of them tells what a post is about. */
const GLUE = new Set(('정작 하필 결국 진짜 오히려 따로 이유 이번 지금 오늘 내일 어제 다음 시즌 처음 마지막 바로 이미 아직 벌써 다시 먼저 그날 하나 '
  + '숫자 사람 이것 저것 그것 여기 거기 어디 누구 무엇 언제 얼마 얼마나 때문 정도 하루 이틀 사흘 올해 내년 작년 지난해 최근 요즘 '
  + '알고 보니 한마디 비밀 속사정 사실 이야기 방법 정리 추천 후기 가격 비용 비교 차이 최고 최대 최소 실제 진실 '
  + '그런데 그래서 하지만 그리고 정말 많이 가장 제일 모두 전부 매일 매달 매년 확인 논란 공개 발표 소식 일정 근황 vs').split(' '));
/** Endings of verbs and sentence tails ("아니었다", "꺼낸다던", "불렀는데"). Kept short of real nouns: names rarely end this way. */
const VERB_TAIL = /(?:었|았|였|했|됐|겠|있|없|한|된|린|던|진)(?:다|던|는데|더니|지만|네|네요|나|나요|을까|는지)$|(?:습니다|는데|더니|라니|지만|면서|려고|네요|까요|어요|아요|이라|라서|다가|다던|다는)$/u;
const COUNTED = /^\d/u;
/** Short modifiers in front of a noun ("받는", "몰던", "아닌", "맞나"). Four syllables and up are left alone: they can be a name plus a particle. */
const MODIFIER = /^(?:[가-힣]{1,2}(?:는|던|닌)|(?:맞|했|되|됐|있|없|하|가|오|왔|갔|봤|샀|팔|쓰|주|받|살|남)나)$/u;
/** A word only the title uses can be anything ("공짜", "도장"); the keyword box and the hashtags name the subject. One such word is not enough. */
const TITLE_ONLY = 0.35;
const FEW = 3;

export function tokenizeForRelevance(text: unknown): string[] {
  const tokens = String(text || '').toLowerCase().match(/[가-힣a-z0-9]+/g) || [];
  return [...new Set(tokens.filter(token => token.length >= 2))];
}

/** Words of the keyword box or the hashtags: the person wrote them down as names, so "카리나" or "바나나" is never taken for a verb. */
function nounTokens(text: unknown): string[] {
  return tokenizeForRelevance(text).filter(token => !COUNTED.test(token) && !GLUE.has(token));
}

/** The words of a title that can name a subject. */
export function topicTokens(text: unknown): string[] {
  return tokenizeForRelevance(text).filter(token => !COUNTED.test(token) && !GLUE.has(token) && !VERB_TAIL.test(token) && !MODIFIER.test(token));
}

export function tokensMatch(a: string, b: string): boolean {
  if (a === b) return true;
  const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a];
  return shorter.length >= 2 && longer.startsWith(shorter) && longer.length - shorter.length <= MAX_PARTICLE_SUFFIX;
}

/** Full weight for a word only one other title has, near 0 for a word most of them have. */
export function topicWeights(title: unknown, nouns: readonly unknown[], titles: readonly (readonly string[])[]): ReadonlyMap<string, number> {
  const named = nounTokens(nouns.join(' '));
  const all = Math.log(titles.length + 1);
  // "김도영" and "김도영이" are one subject: the keyword form stands for both, or the same name would count twice.
  const fromTitle = topicTokens(title).filter(token => !named.some(noun => tokensMatch(noun, token)));
  const weigh = (query: string, base: number): readonly [string, number] => {
    const seen = titles.filter(tokens => tokens.some(token => tokensMatch(query, token))).length;
    if (seen === 0 || all === 0) return [query, 0];
    // In a young blog of five posts three about one thing are still that thing, not a common word.
    return [query, base * Math.max(seen <= FEW ? 0.5 : 0, Math.log((titles.length + 1) / seen) / all)];
  };
  return new Map([...named.map(query => weigh(query, 1)), ...fromTitle.map(query => weigh(query, named.length ? TITLE_ONLY : 1))]);
}

export function relevanceScore(weights: ReadonlyMap<string, number>, titleTokens: readonly string[]): number {
  return [...weights].reduce((sum, [query, weight]) => sum + (titleTokens.some(token => tokensMatch(query, token)) ? weight : 0), 0);
}

/**
 * A clean noun this post and at least one card share, for the line above the cards. Only words the keyword box or the hashtags
 * spell out are used: a word cut out of a title may still carry a particle ("노소영은") or be half a name.
 */
export function sharedTopicWord(nouns: readonly unknown[], cardTitles: readonly unknown[]): string {
  const titles = cardTitles.map(tokenizeForRelevance);
  const words = nouns.map(noun => String(noun || '').replace(/^#/, '').trim()).filter(word => /^[가-힣A-Za-z0-9]{2,12}$/u.test(word) && nounTokens(word).length === 1);
  const count = (word: string) => titles.filter(tokens => tokens.some(token => token.startsWith(word.toLowerCase()) && tokensMatch(token, word.toLowerCase()))).length;
  return words.reduce((best, word) => (count(word) > (best ? count(best) : 0) ? word : best), '');
}
