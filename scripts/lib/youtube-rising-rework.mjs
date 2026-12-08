/**
 * "Is this a re-edit, news or gossip?" for one board item (2026-11-29, widened the same day). The owner wants originals (a
 * broadcaster's or a producer's own video, a web drama, a web entertainment show, a sketch) that can be re-cut into Shorts; a video
 * that sums up, collects, reviews or reacts to someone else's video, news and entertainment gossip are not wanted. The board still
 * lists them - at the back, with `kind` set - so nothing the extension showed before disappears from the data.
 *
 * Only the title, the channel name and the video's category are used: no guess about content. Every channel of the original-channel
 * table (youtube-rising-channels.mjs) is trusted and never judged, so these rules may be wide for everything else.
 * Korean has no word spaces, so a word is matched inside a longer text ("영화리뷰"); the few compounds that would give a false hit are
 * cut with a look-behind / look-ahead ("프리뷰", "자모음", "소개팅", "단독주택", "결말을 바꿨다"). Episode numbers ("EP.1", "1화"),
 * "콩트", "웹드라마", "웹예능", "형사" are NOT rework words.
 */
import { channelById } from './youtube-rising-channels.mjs';
import { HOUSE_GENRE_IDS } from './youtube-rising-genres.mjs';

/** YouTube category "뉴스·정치". */
const NEWS_CATEGORY = '25';
const re = (parts) => new RegExp(parts.join('|'), 'i');
/* Bracket pairs that wrap a tag of a title: [속보] 【충격】 (경악) <단독> 「논란」. */
const TAG = '[\\[【(<「『]\\s?[^\\]】)>」』]{0,14}';
const GOSSIP = '충격|경악|논란|근황|폭로|열애|결별|이혼|사망|별세|불륜|파혼|속보|단독|긴급';

/** Words of a title that mark a video re-telling, summing up, collecting, reviewing or reacting to someone else's video. */
const REWORK_TITLE = re([
  '몰아\\s?보기', '몰아(?:서\\s?)?(?:보|봄|봤)', '모아\\s?(?:보기|봤|보는)', '결말\\s?포함', '줄거리', '요약', '(?<!프)리뷰', '해석', '해설', '정주행', '짜[깁집]기', '(?<!자)모음', '후기', '분석',
  '결말(?!\\s?(?:을|이|은|도)?\\s?(?:바꿨|바꾸|바꿀|바뀐|바뀌))', '예측', '떡밥', '명장면', '명대사', '레전드\\s?(?:장면|모음|편집|영상)', '리액션', '반응', '순위', '랭킹',
  '(?:영화|드라마|애니|웹툰|신작|작품|시리즈)\\s?(?:소개|추천)', '(?<![a-z])(?:top|best)\\s?\\d+', '베스트\\s?\\d+', '총\\s?정리', '(?:이슈|사건|스토리|내용|한눈에)\\s?정리', '\\d+\\s?분\\s?정리',
  '\\d+\\s?(?:시간|분)\\s?순삭', '한방에\\s?(?:몰아|보기|정주행|다\\s?보|끝)', '\\d+\\s?화\\s?부터', '시즌\\s?\\d+\\s?(?:전편|전체)', '전편', '풀\\s?무비', 'full\\s?movie', '무료\\s?영화',
  '[\\[【]\\s?한국어\\s?[\\]】]', '사연', '(?<![가-힣])썰(?![가-힣])', '[가-힣]썰(?![가-힣])', '(?<![a-z])(?:review|recap|summary)(?![a-z])',
  // Movie / drama recap hooks: "떴다", "실화", "명작", "흥행", "최후", "…영화로 만드네", ≪ ≫ around a film, a sentence wrapped in two fire emoji.
  '(?:영화|드라마|작품|시즌).{0,16}평가', '평점', '별점', '감상평', '핵심\\s?정리', '정리(?=\\s*[\\])】]|\\s*$)', '떴다', '실화', '명작', '흥행', '최후', '(?:영화|드라마)로\\s?(?:만드|나왔|나온)', '≪[^≫]{1,40}≫', '🔥[^🔥]{2,60}🔥',
  // AI-generated dramas (not made by a broadcaster or a person on screen).
  '(?<![a-z])ai\\s?(?:bl|드라마|drama|웹|로판|사회|영화|무비|movie)', '(?<![a-z])bl\\s?(?:ai|drama|드라마)', '#ai(?:bl|drama|video)', '\\[\\s?ai\\s?[^\\]]*(?:드라마|drama)',
]);
/** A channel whose name says review / reaction / movie / theatre / story / tale is a re-edit channel (outside the table). */
const REWORK_CHANNEL = re(['리뷰', '리액션', '요약', '결말', '무비', 'movie', '극장', '시네', '씨네', 'cine', '필름', 'film', '이야기', '썰', '사연', '스토리', 'story', '영화', '명작', '드라마', '씬스틸', '(?<![a-z])ai(?![a-z])', '그래픽션', '히스토픽', '극작소', '픽잇',
  // Re-edit channels seen on the real boards whose names say nothing (movie recap hype, drama clips).
  '김시선', '드림텔러', 'dreamteller', '영반', '무추', '엔스\\s?ens', '고몽', '어바웃타임', 'about\\s?time', '엘플릭스', 'lplix', '드나드나', '드덕리', '다음\\s?장면']);

/** Words of a title that mark news or gossip. */
const NEWS_TITLE = re([
  '뉴스', '브리핑', '속보', '단독(?!\\s?주택)', '기자(?!재)', '앵커', '생방송', '라이브\\s?방송', '[\\[(【]\\s?live\\s?[\\])】]',
  `^[^가-힣a-z0-9]*(?:${GOSSIP})`, `${TAG}(?:${GOSSIP})[^\\]】)>」』]{0,14}[\\]】)>」』]`,
  '열애설|결별설|이혼설|불륜설|사망\\s?소식', '세상을\\s?떠|타계', '사건', '미제', '살인', '실종', '범인', '범죄',
  // Legal / crime / politics talk, "이슈" talk (an "이슈 정리" is a re-edit and stays rework), a programme tag of a news show.
  '체포', '재판', '검찰', '구속', '기소', '판결', '징역', '경찰', '신고자', '피의자', '용의자', '총리', '국회', '여당', '야당', '민주당', '국민의힘', '탄핵', '이슈(?!\\s?정리)', '#모닝와이드', '#(?:연예계|연예|이슈|논란|근황|속보)',
]);
/** A channel whose name says news / issue / current affairs is a news channel even when it filed its videos under another category. */
const NEWS_CHANNEL = re(['크라임', 'crime', '범죄', 'sbs\\s?dali', '연예', '셀럽', '인간잔상', '포커스돌', '영원한\\s?별', '한사람을기억하다', '뼈속까지리마인', '뉴스', 'news', '이슈', '시사', '보도', '속보', 'ytn', 'mbn', '연합', 'tv\\s?조선', 'tv\\s?chosun']);

/**
 * YouTube categories that are not drama / entertainment / comedy / web content: cars 2, music 10, pets 15, sports 17, travel 19, games 20,
 * how-to & style 26, education 27, science & tech 28, nonprofit 29 (owner 2026-11-29). Kept: film & animation 1 (web dramas are filed there),
 * people & blogs 22, comedy 23, entertainment 24.
 */
const OTHER_CATEGORIES = new Set(['2', '10', '15', '17', '19', '20', '26', '27', '28', '29']);
/** Music acts, trailers, vlogs, food shows and ASMR are no drama / entertainment content even when filed under entertainment (24). */
const OTHER_TITLE = re(['k-?pop', 'mama', '커버\\s?댄스', 'dance\\s?cover', '예고편', '티저', 'trailer', 'teaser', '브이로그', '(?<![a-z])vlog', '먹방', 'mukbang', 'asmr']);
const OTHER_CHANNEL = re(['k-?pop', 'epik\\s?high', 'rescene', 'cortis', 'a2o\\s?lite', 'enhypen', 'my:rakl', 'bigbang', 'jaykeeout', 'artbeat']);

/**
 * 'news' (news category, a news / issue channel, news or gossip words) | 'rework' (title or channel name says it re-tells, collects,
 * reviews or reacts) | 'other' (a category above that is no drama / entertainment content) | ''. A video of a table channel
 * (`original: true`, or its channel number is in the table) is never judged, and neither are the house genres (another screen of the
 * app reads it). News wins over rework, rework over other.
 */
export function reworkKind(item) {
  if (!item || typeof item !== 'object' || item.original === true || channelById(item.channelId) || HOUSE_GENRE_IDS.includes(item.genre)) return '';
  const title = typeof item.title === 'string' ? item.title : '';
  const channel = String(item.channel ?? '');
  const category = String(item.categoryId ?? '');
  if (category === NEWS_CATEGORY || NEWS_CHANNEL.test(channel) || NEWS_TITLE.test(title)) return 'news';
  if (REWORK_TITLE.test(title) || REWORK_CHANNEL.test(channel)) return 'rework';
  return OTHER_CATEGORIES.has(category) || OTHER_TITLE.test(title) || OTHER_CHANNEL.test(channel) ? 'other' : '';
}
