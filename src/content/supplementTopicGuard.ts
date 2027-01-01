/**
 * Guards the thin-source supplement so it cannot replace the article's subject.
 *
 * [2026-08-27] A URL about 윤은혜's "민폐 하객" statement produced an article entirely about
 * 김수현's 넉오프. The log tells the whole story:
 *
 *   crawl 1,472 chars (윤은혜)
 *   [URL 심화보강] 원본 1472자 < 1500자 → 상위글 풀텍스트 수집
 *   query: `윤은혜, 때아닌 결혼식 '민폐 하객' 논란 해명 "정해진 드레스 코드 있어" | 스타뉴스`
 *   [URL 심화보강] ✅ 4건 / 10,330자 보강   →  rawText 11,831 chars
 *
 * Two faults compounded. The query was the entire headline — outlet suffix and quoted
 * phrase included — and Naver splits a long query into tokens, so generic words like
 * "논란 해명" pulled in unrelated posts. Then the result was concatenated with no check on
 * what it was about: 87% of the material was a different story, and the model followed the
 * majority.
 *
 * The supplement is background material. When it is off-topic it is worse than nothing —
 * a thin source is better than the wrong subject.
 */
import { toHashtagCandidate } from './hashtagCandidateFilter.js';
import { mentionsTopicWord } from './joinedKeyword.js';
import { extractKoreanFactTokens } from './koreanFactTokens.js';
import { isContentWord } from './searchQueryNarrowing.js';

/** Longer queries drift: Naver tokenizes them and matches on the generic words. */
const MAX_QUERY_WORDS = 4;

/** Below this the base is too thin to derive a topic from — do not judge. */
const MIN_BASE_CHARS = 200;

/** Blocks arrive labelled by collectTopArticleFullTexts ("[자료 N — title]"; older bundles "[상위글 N"). */
const BLOCK_MARKER = /(?=^\[(?:상위글|자료)\s*\d+)/m;
const BLOCK_LABEL = /^\[(?:상위글|자료)\s*\d+/;

/** A block must share at least this many proper nouns with the base to count as on-topic. */
const MIN_SHARED_TOKENS = 1;

/*
 * [2026-08-27] 보강은 원본의 몇 배까지만 쓴다.
 *
 * 황석정 실측: 원본 590자에 보강 6,544자가 붙어 원본이 8%가 됐다. 주제 필터를 통과한
 * 블로그 안에도 잡다한 게 섞여 있었고(수집 원본 6,722 / 24,045 / 93,872자), 재료의
 * 대부분이 블로그면 글의 주인이 바뀐다 — 2차전지 시황과 조선시대 품계가 본문에 실렸다.
 *
 * 보강 경고문은 처음부터 "원본이 주 근거, 보충은 배경/맥락용"이라 적고 있었다.
 * 코드가 그 말을 강제하지 않았을 뿐이다.
 */
const MAX_SUPPLEMENT_RATIO = 3;

/**
 * Search query for the supplement, derived from the headline.
 *
 * Drops what a search engine cannot use: the outlet suffix after a pipe, the quoted phrase
 * the headline is built around, and everything past the first few words.
 */
export function buildSupplementQuery(
  title: string | undefined,
  keywords: readonly string[] | undefined,
): string {
  try {
    let text = String(title || '').trim();
    // "제목 | 스타뉴스" 처럼 매체명이 꼬리로 붙는다. 검색어에 넣으면 그 매체 글만 걸린다.
    text = text.split('|')[0];
    // 기사 제목의 따옴표 인용은 발언 조각이라 검색어로는 잡음이다.
    text = text.replace(/["'“”‘’][^"'“”‘’]{0,60}["'“”‘’]/g, ' ');
    text = text.replace(/[,·…]+/g, ' ').replace(/\s+/g, ' ').trim();

    const words = text.split(' ').filter(Boolean).slice(0, MAX_QUERY_WORDS);
    if (words.length > 0) return words.join(' ');

    const fromKeywords = (Array.isArray(keywords) ? keywords : [])
      .map((k) => String(k || '').trim())
      .filter(Boolean)
      .slice(0, 3)
      .join(' ');
    return fromKeywords;
  } catch {
    return '';
  }
}

/**
 * True when the text belongs to the searched keyword's topic.
 *
 * [2026-08-27] `filterOnTopicSupplement` needs a base article to compare against, which
 * keyword mode does not have: several blogs arrive as equals, and if one of them is about
 * a car, the car goes in. 서인영's 46kg diet article carried a MINI Countryman spec sheet
 * (4445mm, 204마력, 4550만원) across two sections.
 *
 * Without a base, the keyword itself is the anchor. A document that shares not one proper
 * noun with the search terms is not material for that keyword.
 *
 * Fails open: when the keyword yields no usable token (digits only, one letter), nothing is
 * filtered. A guard that cannot see must not act.
 */
export function isOnTopicForKeyword(
  text: string | undefined,
  keyword: string | undefined,
): boolean {
  try {
    const body = String(text || '').trim();
    if (!body) return true;

    const tokens: string[] = [];
    for (const word of String(keyword || '').split(/[^가-힣A-Za-z0-9]+/)) {
      const token = toPromiseTokenFromKeyword(word);
      if (token) tokens.push(token);
    }
    if (tokens.length === 0) return true;

    /*
     * [2026-09-01] "하나라도 포함" 은 너무 느슨했다.
     *
     * 명절 냉장고 정리 글에 김치냉장고 제품 스펙(RK70F49M1ZG · 199만 원)이 통째로 실렸다.
     * 30개 블로그 중 1건만 걸러졌는데, 구매 글도 "냉장고" 를 포함하니 통과했기 때문이다.
     * 정리 · 냄새 제거와 제품 구매는 완전히 다른 의도인데 낱말 하나로 묶였다.
     *
     * 주제어가 여럿이면 그중 둘 이상이 있어야 같은 주제로 본다.
     * 주제어가 하나뿐인 짧은 키워드("냉장고")는 그 하나로 판정한다 — 안 그러면 아무것도 못 쓴다.
     */
    const matched = tokens.filter((token) => mentionsTopicWord(body, token)).length;
    return matched >= (tokens.length >= 2 ? 2 : 1);
  } catch {
    return true;
  }
}

/** Keyword word → the noun worth matching on, or null when it proves nothing. */
function toPromiseTokenFromKeyword(rawWord: string): string | null {
  const word = String(rawWord || '').trim();
  // 숫자가 섞인 말("46kg", "2026")은 아무 글에나 있어 주제의 근거가 못 된다.
  if (!/^[가-힣]{2,}$/.test(word)) return null;
  const core = toHashtagCandidate(word) || word;
  return core.length >= 2 ? core : null;
}

export interface SupplementFilterResult {
  /** Supplement text with off-topic blocks removed; empty when none survive. */
  readonly text: string;
  readonly kept: number;
  /** Blocks dropped for being about something else. */
  readonly dropped: number;
  /** Blocks dropped for exceeding the budget, after passing the topic check. */
  readonly overflowDropped: number;
}

export interface SupplementFilterOptions {
  /** Proper nouns a block must share with the base. Above 1 the guard fails closed: unjudgeable means nothing is added. */
  readonly minShared?: number;
  /** The subject of the base article; when given, a block has to mention it. */
  readonly anchor?: string;
  /** Character budget for the kept blocks; defaults to MAX_SUPPLEMENT_RATIO times the base. */
  readonly maxChars?: number;
}

/** The first headline word that is also a repeated proper noun of the article: its subject. */
export function pickAnchorToken(title: string | undefined, body: string | undefined): string | undefined {
  const topic = extractKoreanFactTokens(String(body || ''), 12);
  return String(title || '')
    .split(/[^가-힣A-Za-z0-9]+/u)
    .map((word) => topic.find((token) => word.startsWith(token)))
    .find(Boolean);
}

// Whole blocks only, in order, up to the budget. Lenient mode always keeps the first block.
function takeWithinBudget(blocks: readonly string[], budget: number, keepFirst: boolean): { within: string[]; overflowDropped: number } {
  const within: string[] = [];
  let used = 0;
  let overflowDropped = 0;
  for (const block of blocks) {
    if ((within.length > 0 || !keepFirst) && used + block.length > budget) {
      overflowDropped += 1;
      continue;
    }
    within.push(block);
    used += block.length + 2;
  }
  return { within, overflowDropped };
}

/** Labelled articles only: the bundle's own header lines are not material and are not judged. */
function splitBlocks(supplement: string): string[] {
  const blocks = supplement.split(BLOCK_MARKER).map((b) => b.trim()).filter(Boolean);
  const labelled = blocks.filter((b) => BLOCK_LABEL.test(b));
  return labelled.length > 0 ? labelled : blocks;
}

/**
 * Keeps only the supplement blocks that share proper nouns with the base article.
 *
 * Judged per block, because one off-topic result should not throw away three good ones.
 * By default, when the base is too short to yield proper nouns, nothing is dropped — a guard that
 * cannot see must not act. With minShared above 1 the opposite holds (see SupplementFilterOptions).
 */
export function filterOnTopicSupplement(
  baseBody: string | undefined,
  supplementText: string | undefined,
  options: SupplementFilterOptions = {},
): SupplementFilterResult {
  const none = { text: '', kept: 0, dropped: 0, overflowDropped: 0 };
  const strict = (options.minShared ?? MIN_SHARED_TOKENS) > 1;
  try {
    const base = String(baseBody || '').trim();
    const supplement = String(supplementText || '').trim();
    const unjudged = strict ? none : { text: supplement, kept: 1, dropped: 0, overflowDropped: 0 };
    if (!supplement) return none;
    if (!strict && base.length < MIN_BASE_CHARS) return unjudged;

    const topic = extractKoreanFactTokens(base, 12);
    const minShared = options.minShared ?? MIN_SHARED_TOKENS;
    if (topic.length === 0 || (strict && topic.length < minShared)) return unjudged;

    const blocks = splitBlocks(supplement);
    if (blocks.length === 0) return unjudged;
    const onTopic = blocks.filter((block) =>
      topic.filter((token) => block.includes(token)).length >= minShared
      && (!options.anchor || block.includes(options.anchor)));
    const dropped = blocks.length - onTopic.length;

    const budget = options.maxChars ?? base.length * MAX_SUPPLEMENT_RATIO;
    const { within, overflowDropped } = takeWithinBudget(onTopic, budget, options.maxChars === undefined);
    return { text: within.join('\n\n'), kept: within.length, dropped, overflowDropped };
  } catch {
    // 검사 실패로 보강을 잃지 않는다 — 원래 동작으로 돌아간다. (strict mode fails closed)
    return strict ? none : { text: String(supplementText || ''), kept: 1, dropped: 0, overflowDropped: 0 };
  }
}

/**
 * 주제 적합도를 통과/탈락이 아니라 정도로 잰다.
 *
 * [2026-09-02 실측] isOnTopicForKeyword 는 토큰 2개면 통과시킨다. 그 판정 자체는 옳다 —
 * 실외기 화재 기사도 실제로 아파트와 베란다를 말하므로 버릴 근거가 없다.
 * 문제는 통과한 자료가 **얼마나 실릴지**를 아무도 정하지 않는다는 것이었다.
 *
 *   "장마 아파트 베란다 창문" 으로 모은 자료의 절반이
 *   실외기 화재 통계와 지하주차장 침수 대피였다.
 *   창문 글인데 본문 절반이 창문이 아니다.
 *
 * 게이트를 조이면 자료가 마른다. 대신 **머리 명사**를 본다 —
 * 한국어 명사구의 머리는 마지막 실질 명사다("아파트 베란다 창문" 의 머리는 창문).
 * 머리를 말하는 자료가 그 글의 본류고, 나머지는 곁가지다.
 * 곁가지를 버리지 않고 몫만 제한하면 자료량은 지키면서 주제는 안 샌다.
 */
export interface TopicMatch {
  /** 주제어 중 본문에 나타난 비율. 0~1 */
  readonly score: number;
  /** 머리 명사가 본문에 있는가 */
  readonly hasHead: boolean;
}

/*
 * [2026-09-05] 문장형 키워드는 머리 명사 판정을 포기한다.
 *
 * "제목으로 사용" 흐름은 문장을 통째로 키워드로 쓴다("한 번 입은 옷, 옷장에 넣기는
 * 찝찝하고 빨기는 애매하다면 ??"). 이때 마지막 토큰은 "애매하다면" 같은 서술어라
 * 어떤 자료에도 없다 — 실측(09-05): 정답 자료(보관법)조차 hasHead=false 로 본류 0건,
 * 전 자료가 곁가지 몫(30%)으로 잘리고 낱말만 겹치는 자료가 그 자리를 채웠다.
 *
 * 키워드 낱말에 서술어 꼴이 섞여 있으면 명사구가 아니라 문장이다. 그때는 머리를
 * 고르지 않고 hasHead=true 로 두어 본류/곁가지를 score(주제어 절반 이상)로만 가른다
 * — 볼 수 없는 가드는 움직이지 않는다(위 filterOnTopicSupplement 와 같은 원칙).
 */
const PREDICATE_ENDING = /(하고|하며|해서|하면|다면|기는|기가|거나|지만|은데|는데|나요|까요|세요|어요|네요|더라도|합니다|입니다|할까|될까)$/;

/**
 * True when the keyword is a sentence, not a noun phrase — the "제목으로 사용" flow feeds
 * whole titles in as keywords. Exported for the heading keyword patch, which must not pick
 * a "core" token out of a sentence ("입은" 접두 실사고 2026-09-05).
 */
export function isSentenceKeyword(keyword: string): boolean {
  const words = String(keyword || '').split(/[^가-힣A-Za-z0-9]+/u).filter(Boolean);
  return words.some((word) => word.length >= 3 && PREDICATE_ENDING.test(word));
}

export function scoreTopicMatch(text: string | undefined, keyword: string | undefined): TopicMatch {
  const body = String(text || '');
  const tokens: string[] = [];
  for (const word of String(keyword || '').split(/[^가-힣A-Za-z0-9]+/u)) {
    const token = toPromiseTokenFromKeyword(word);
    if (token && isContentWord(token)) tokens.push(token);
  }
  if (!body.trim() || tokens.length === 0) {
    // 판정할 수 없으면 본류로 본다 — 볼 수 없는 가드는 움직이지 않는다.
    return { score: 1, hasHead: true };
  }

  const matched = tokens.filter((token) => mentionsTopicWord(body, token)).length;
  if (isSentenceKeyword(String(keyword || ''))) {
    return { score: matched / tokens.length, hasHead: true };
  }
  const head = tokens[tokens.length - 1];
  return { score: matched / tokens.length, hasHead: mentionsTopicWord(body, head) };
}

/** 이 글의 본류인가. 머리 명사를 말하고 주제어 절반 이상이 나와야 한다. */
export function isPrimaryTopicMaterial(match: TopicMatch): boolean {
  return match.hasHead && match.score >= 0.5;
}
