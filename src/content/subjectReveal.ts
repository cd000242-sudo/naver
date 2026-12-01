/**
 * Subject reveal check — a title that hides its subject behind a category must name it up front.
 *
 * Lecture 홈판 1탄 35·70~72: "제목에서 정체를 가렸으면 본문의 앞 8에서 20퍼센트, 도입 3줄에서 5줄 안에서
 * 밝힙니다 … 제목에서 가린 대상을, 본문 앞에서 한 문장으로 끊어 밝히는 거예요. 바로 누구입니다."
 * The prompt already says so; this is the after-the-fact check (warn-only, never blocks publishing).
 *
 * Vocabulary check only, no model call. The subject name is NEVER guessed: it is the main entity of the
 * primary keyword, and only when the source material mentions it at least twice. Any other situation —
 * no keyword, name already in the title, name not backed by the material — returns `checked: false`.
 */

export interface SubjectRevealHeading {
  readonly title?: string;
  readonly content?: string;
  readonly body?: string;
}

export interface SubjectRevealContext {
  readonly title?: string;
  readonly headings?: readonly SubjectRevealHeading[];
  readonly conclusion?: string;
  /** Keywords in priority order; only the first one decides the subject. */
  readonly names?: readonly string[];
  /** Collected source material the subject name has to be backed by. */
  readonly sourceText?: string;
}

export interface SubjectRevealInput extends SubjectRevealContext {
  readonly introduction?: string;
}

export interface SubjectRevealResult {
  readonly checked: boolean;
  /** Category word in the title that hides the subject ("여배우"). */
  readonly hiddenBy: string;
  /** Subject name backed by the material. */
  readonly subject: string;
  readonly revealed: boolean;
  /** Where the name first appears in reading order, 0~100. Null = nowhere in the text. */
  readonly firstAtPercent: number | null;
}

const UNCHECKED: SubjectRevealResult = { checked: false, hiddenBy: '', subject: '', revealed: true, firstAtPercent: null };

/** Person categories the lecture uses for the "결론 차단" device ("그 배우", "40대 배우", "한 선수"). */
const CATEGORY_IN_TITLE = /(?:[여남]?배우(?!는|고|며|면|기|다|자|려|러|지|니|네)|[여남]?가수|아이돌|연예인|개그맨|개그우먼|방송인|톱스타|선수(?!금|단|촌|권)|감독(?!관)|코치|아나운서|유튜버|인플루언서|\d+대\s*[가-힣]{1,4}(?:남자|여자))/u;

const GENERIC_TOKENS = new Set([
  '최근', '오늘', '어제', '올해', '내년', '작년', '근황', '논란', '화제', '이슈', '반응', '이유', '결과', '총정리',
  '후기', '방법', '추천', '정리', '소식', '발언', '사건', '공개', '발표', '출연', '이야기', '영상', '사진', '화보',
  '배우', '가수', '아이돌', '연예인', '선수', '감독', '코치', '아나운서', '유튜버', '방송인',
]);

/** Share of the reading text, or the first three paragraphs, whichever reaches further. */
const FRONT_SHARE = 0.2;
const FRONT_PARAGRAPHS = 3;
const MIN_SOURCE_MENTIONS = 2;
const MAX_NAME_CHARS = 6;

/** First token of the keyword that can be a name: not a number, not a generic word, 2~6 characters. */
function subjectTokenOf(keyword: string): string {
  for (const raw of String(keyword || '').split(/[\s,/·\-:|]+/u)) {
    const token = raw.replace(/[^가-힣A-Za-z0-9]/gu, '');
    if (token.length < 2 || token.length > MAX_NAME_CHARS) continue;
    if (/^\d/u.test(token) || GENERIC_TOKENS.has(token)) continue;
    return token;
  }
  return '';
}

function countOccurrences(text: string, token: string): number {
  return token ? text.split(token).length - 1 : 0;
}

interface Block {
  readonly text: string;
  readonly isHeadingTitle: boolean;
}

function toLines(text: string | undefined): string[] {
  return String(text || '').split(/\n+/u).map((line) => line.trim()).filter((line) => line.length > 0);
}

function buildBlocks(input: SubjectRevealInput): Block[] {
  const blocks: Block[] = toLines(input.introduction).map((text) => ({ text, isHeadingTitle: false }));
  for (const heading of input.headings || []) {
    if (heading?.title) blocks.push({ text: String(heading.title).trim(), isHeadingTitle: true });
    for (const text of toLines(heading?.content ?? heading?.body)) blocks.push({ text, isHeadingTitle: false });
  }
  for (const text of toLines(input.conclusion)) blocks.push({ text, isHeadingTitle: false });
  return blocks;
}

export function checkSubjectReveal(input: SubjectRevealInput): SubjectRevealResult {
  try {
    const title = String(input?.title || '').trim();
    const hiddenBy = CATEGORY_IN_TITLE.exec(title)?.[0];
    if (!hiddenBy) return UNCHECKED;

    const subject = subjectTokenOf(String(input?.names?.[0] || ''));
    if (!subject || title.includes(subject)) return UNCHECKED;
    if (countOccurrences(String(input?.sourceText || ''), subject) < MIN_SOURCE_MENTIONS) return UNCHECKED;

    const blocks = buildBlocks(input);
    if (blocks.length === 0) return UNCHECKED;
    const text = blocks.map((block) => block.text).join('\n');

    let offset = 0;
    let paragraphs = 0;
    let paragraphEnd = text.length;
    for (const block of blocks) {
      offset += block.text.length + 1;
      if (block.isHeadingTitle) continue;
      paragraphs += 1;
      if (paragraphs === FRONT_PARAGRAPHS) { paragraphEnd = offset; break; }
    }
    const frontEnd = Math.max(paragraphEnd, Math.ceil(text.length * FRONT_SHARE));

    const firstAt = text.indexOf(subject);
    return {
      checked: true,
      hiddenBy,
      subject,
      revealed: firstAt >= 0 && firstAt < frontEnd,
      firstAtPercent: firstAt < 0 ? null : Math.round((firstAt / text.length) * 100),
    };
  } catch {
    return UNCHECKED; // a failed check never blocks publishing
  }
}

/** Defect text for the intro check (feeds the existing intro patch), or null when nothing is wrong. */
export function buildSubjectRevealIssue(result: SubjectRevealResult): string | null {
  if (!result.checked || result.revealed) return null;
  return `제목이 "${result.hiddenBy}"로 가린 대상 "${result.subject}"이(가) 본문 앞부분(20% 또는 앞 3문단)에 밝혀지지 않음 — 도입 3~5줄 안에 "바로 ${result.subject}입니다"처럼 한 문장으로 밝힌다`;
}

/** One log line. Empty when nothing was judged. */
export function describeSubjectReveal(result: SubjectRevealResult): string {
  if (!result.checked) return '';
  const where = result.firstAtPercent === null ? '본문 어디에도 없다' : `처음 나오는 곳 ${result.firstAtPercent}%`;
  return result.revealed
    ? `[SubjectReveal] ✅ "${result.hiddenBy}"로 가린 "${result.subject}"을(를) 앞부분에서 밝혔다 (${where})`
    : `[SubjectReveal] ⚠️ "${result.hiddenBy}"로 가린 "${result.subject}"을(를) 앞부분에서 밝히지 않았다 (${where})`;
}
