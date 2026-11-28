/**
 * "Is this a re-edit or news?" for one board item (2026-11-29). The owner wants originals (a broadcaster's or a producer's own
 * video, a web drama, a sketch) that can be re-cut into Shorts; a video that sums up, collects or reviews someone else's video,
 * and news, are not wanted. The board still lists them - at the back, with `kind` set - so nothing the extension showed
 * before disappears from the data.
 *
 * Only words of the title (and the video's category / channel name for news) are used: no guess about content.
 * Korean has no word spaces, so a word is matched inside a longer text ("영화리뷰"); the few compounds that would give a false
 * hit are cut with a look-behind ("프리뷰" is a preview, "자모음" is a letter lesson). Episode numbers ("EP.1", "1화"), "콩트",
 * "웹드라마" and "형사" are NOT rework words.
 */

/** YouTube category "뉴스·정치". */
const NEWS_CATEGORY = '25';
/** A channel whose name says news / issue is a news channel even when it filed its videos under another category. */
const NEWS_CHANNEL = /뉴스|news|이슈/i;

/** Words of a title that mark a video re-telling, summing up, collecting or reviewing someone else's video. */
const REWORK_WORDS = [
  '몰아\\s?보기', '결말\\s?포함', '줄거리', '요약', '(?<!프)리뷰', '해석', '해설', '정주행', '짜[깁집]기',
  '(?<!자)모음', '총\\s?정리', '(?:이슈|사건|스토리|내용|한눈에)\\s?정리', '\\d+\\s?분\\s?정리',
  '\\d+\\s?(?:시간|분)\\s?순삭', '한방에\\s?(?:몰아|보기|정주행|다\\s?보|끝)',
  '(?<![a-z])(?:review|recap|summary)(?![a-z])',
];
const REWORK_TITLE = new RegExp(REWORK_WORDS.join('|'), 'i');

/**
 * 'news' (news category, or a news / issue channel) | 'rework' (title says it re-tells or collects) | ''.
 * An item of the original-channel table (`original: true`) is trusted and never judged. News wins over rework.
 */
export function reworkKind(item) {
  if (!item || typeof item !== 'object' || item.original === true) return '';
  if (String(item.categoryId ?? '') === NEWS_CATEGORY || NEWS_CHANNEL.test(String(item.channel ?? ''))) return 'news';
  return REWORK_TITLE.test(typeof item.title === 'string' ? item.title : '') ? 'rework' : '';
}
