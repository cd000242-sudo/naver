/*
 * Does a written title belong to this post? (2026-12-24)
 *
 * Titles and writing guides are attached to a benchmark card by card id or by source URL, and a card groups several posts.
 * Three cards on the 12/24 board carried another post's title ("모니모 영어퀴즈" had a "카뱅 이모지 퀴즈" title).
 * Rule: the title must share at least one distinctive word with the post's own headline. Words that any post can have
 * (정답 · 후기 · 신청 …) and bare dates do not count.
 */
const GENERIC = /^(?:정답|퀴즈|챌린지|오늘|공개|이유|정체|영상|사진|드라마|패션|가격|후기|추천|근황|방법|정리|총정리|비교|신청|기준|조건|최근|이번|결국|직접|모습|순간|한마디|반응|화제|의외|진짜|실제|처음|마지막|사람|가능|가입|내년|올해|겨울|다양|방송|출연|예능|영화|선수|경기|시즌|지원|지급|대상|맛집|금액)/;
const DATE_LIKE = /^\d+[가-힣]{0,2}$/;

function words(text) {
  const found = String(text ?? '').normalize('NFKC').toLowerCase().match(/[0-9a-z가-힣]{2,}/g) ?? [];
  return [...new Set(found.filter((word) => !DATE_LIKE.test(word) && !GENERIC.test(word)))];
}

/** Korean endings differ ("베누아를" / "베누아인"), so two words match when their first three letters do. */
const alike = (a, b) => a.startsWith(b.slice(0, 3)) || b.startsWith(a.slice(0, 3));

export function sharesSubject(headline, text) {
  const own = words(headline);
  // Nothing distinctive to compare with: do not throw a title away on no evidence.
  if (!own.length) return true;
  const other = words(text);
  return own.some((a) => other.some((b) => alike(a, b)));
}

/** Drops the titles and the writing guide of a card when they are about another post. Returns a new board. */
export function dropMisfits(board) {
  if (!board || !Array.isArray(board.candidates)) return board;
  const candidates = board.candidates.map((card) => {
    const headline = card.title || card.keyword;
    const titles = card.homeTitles ?? [];
    const guide = [card.writingDirection, ...(card.searchTargets ?? []), ...(card.mustInclude ?? [])].filter(Boolean).join(' ');
    const badTitles = titles.length > 0 && !sharesSubject(headline, titles.join(' '));
    // A guide paraphrases, so compare it with the summary too. A guide written together with wrong titles goes with them.
    const badGuide = guide.length > 0 && (badTitles || !sharesSubject(`${headline} ${card.summary ?? ''}`, guide));
    if (!badTitles && !badGuide) return card;
    return {
      ...card,
      ...(badTitles ? { homeTitles: [], homeTitle: '' } : {}),
      ...(badGuide ? { writingDirection: '', searchTargets: [], mustInclude: [], mustAvoid: [] } : {}),
    };
  });
  return { ...board, candidates };
}
