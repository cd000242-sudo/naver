/**
 * [Phase 3-16/v2.10.162] contentGenerator god file decomposition — StructuredContent transforms.
 *
 * 본문/제목/소제목 일괄 변환 — 이모지 제거, 줄바꿈 정규화, 문단 자동 분리, 소제목 marker fix.
 * 모두 pure (StructuredContent in-place 수정 또는 변환 반환).
 */

import type { StructuredContent } from './contentGenerator';
import { removeEmojis, removeInternalStructureMarkersFromText } from './contentTextHelpers';
import { balanceMobileLineBreaks } from './content/mobileLineBalance';
import { DEFAULT_MAX_SENTENCES_PER_PARAGRAPH, enforceSentenceParagraphs, paragraphGroupSizes } from './content/sentenceParagraphs';

export { removeInternalStructureMarkersFromText } from './contentTextHelpers';

export function removeInternalStructureMarkersFromContent(content: StructuredContent): StructuredContent {
  if (!content) return content;

  const clean = (value: unknown): string => removeInternalStructureMarkersFromText(String(value || ''));

  if ((content as any).title) (content as any).title = clean((content as any).title);
  if (content.selectedTitle) content.selectedTitle = clean(content.selectedTitle);
  if (content.bodyPlain) content.bodyPlain = clean(content.bodyPlain);
  if (content.bodyHtml) content.bodyHtml = clean(content.bodyHtml);
  if ((content as any).content) (content as any).content = clean((content as any).content);
  if ((content as any).introduction) (content as any).introduction = clean((content as any).introduction);
  if ((content as any).conclusion) (content as any).conclusion = clean((content as any).conclusion);

  if (Array.isArray(content.titleAlternatives)) {
    content.titleAlternatives = content.titleAlternatives.map((title) => clean(title)).filter(Boolean);
  }
  if (Array.isArray(content.titleCandidates)) {
    content.titleCandidates = content.titleCandidates.map((candidate: any) => ({
      ...candidate,
      ...(typeof candidate?.text === 'string' ? { text: clean(candidate.text) } : {}),
      ...(typeof candidate?.reasoning === 'string' ? { reasoning: clean(candidate.reasoning) } : {}),
    }));
  }
  if (Array.isArray(content.headings)) {
    content.headings = content.headings.map((heading: any) => ({
      ...heading,
      ...(typeof heading?.title === 'string' ? { title: clean(heading.title) } : {}),
      ...(typeof heading?.content === 'string' ? { content: clean(heading.content) } : {}),
      ...(typeof heading?.body === 'string' ? { body: clean(heading.body) } : {}),
      ...(typeof heading?.summary === 'string' ? { summary: clean(heading.summary) } : {}),
    }));
  }

  return content;
}

export function applyOrdinalHeadingMarkerFix(content: StructuredContent): void {
  const headings = Array.isArray(content?.headings) ? content.headings : [];
  if (headings.length === 0) return;

  const replace = (input: string): string => {
    const text = String(input || '');
    if (!text) return text;
    const re = /^\s*(?:(?:(?:제\s*)?\d+|(?:첫|두|세|네|다섯|여섯|일곱|여덟|아홉|열))\s*번째\s*)?소제목\s*[:：]\s*/gmi;
    let i = 0;
    return text.replace(re, () => {
      const title = String((headings[i] as any)?.title || '').trim();
      i += 1;
      // title이 비어있거나 ? 만 있는 경우 : 을 붙이지 않음
      if (!title || title === '?' || title === '？') return '';
      return `${title}: `;
    });
  };

  if (content.bodyPlain) content.bodyPlain = replace(content.bodyPlain);
  if (content.bodyHtml) content.bodyHtml = replace(content.bodyHtml);
}

// ✅ 생성된 콘텐츠에서 이모지 제거 (StructuredContent 전체)
export function removeEmojisFromContent(content: StructuredContent): StructuredContent {
  if (!content) return content;

  // 제목에서 이모지 제거
  if (content.selectedTitle) {
    content.selectedTitle = removeEmojis(content.selectedTitle);
  }

  // ✅ [2026-03-14] 본문에서 이모지 제거 (기존 누락 — 본문 이모지 잔존의 근본 원인)
  if (content.bodyPlain) {
    content.bodyPlain = removeEmojis(content.bodyPlain);
  }
  if (content.bodyHtml) {
    // HTML 본문에서도 이모지 제거 (태그 밖의 텍스트에서)
    content.bodyHtml = removeEmojis(content.bodyHtml);
  }
  if ((content as any).introduction) {
    (content as any).introduction = removeEmojis((content as any).introduction);
  }
  if ((content as any).conclusion) {
    (content as any).conclusion = removeEmojis((content as any).conclusion);
  }

  // 소제목에서 이모지 제거
  if (content.headings) {
    content.headings = content.headings.map(h => ({
      ...h,
      title: removeEmojis(h.title),
      content: h.content ? removeEmojis(h.content) : h.content
    }));
  }

  // 해시태그에서 이모지 제거
  if (content.hashtags) {
    content.hashtags = content.hashtags.map(tag => removeEmojis(tag));
  }

  console.log('[ContentGenerator] ✅ 이모지 자동 제거 완료 (본문 포함)');
  return content;
}

// ✅ [2026-03-14] 본문 연속 줄바꿈 정리 — 부자연스러운 이중/삼중 빈 줄 제거
function normalizeLineBreaks(text: string): string {
  if (!text) return text;
  // 1. 3개 이상 연속 줄바꿈 → 2개로 (문단 구분 유지)
  let result = text.replace(/\n{3,}/g, '\n\n');
  // 2. \r\n\r\n\r\n 패턴도 정리
  result = result.replace(/(\r?\n){3,}/g, '\n\n');
  // 3. 문단 시작/끝의 불필요한 공백 정리
  result = result.replace(/\n[ \t]+\n/g, '\n\n');
  // 4. 시작/끝 빈 줄 제거
  result = result.trim();
  return result;
}

export function normalizeContentLineBreaks(content: StructuredContent): StructuredContent {
  if (!content) return content;

  if (content.bodyPlain) {
    content.bodyPlain = normalizeLineBreaks(content.bodyPlain);
  }
  if (content.bodyHtml) {
    content.bodyHtml = normalizeLineBreaks(content.bodyHtml);
  }
  if ((content as any).introduction) {
    (content as any).introduction = normalizeLineBreaks((content as any).introduction);
  }
  if ((content as any).conclusion) {
    (content as any).conclusion = normalizeLineBreaks((content as any).conclusion);
  }
  if (content.headings) {
    content.headings = content.headings.map(h => ({
      ...h,
      content: h.content ? normalizeLineBreaks(h.content) : h.content
    }));
  }

  console.log('[ContentGenerator] ✅ 연속 줄바꿈 정리 완료');
  return content;
}

// ✅ [2026-03-16] AI가 \n\n 문단 구분을 빠뜨린 경우 자동 삽입
// [v2.10.390] 본질은 프롬프트 모바일 룰 — 본 함수는 AI 실수 시 안전망.
//   임계값 180→200 (AI가 잘 만든 단락 침범 최소화).
//   business/base.prompt + affiliate/chain/stage3_draft.prompt에 모바일 룰 추가됨.
// [v2.10.393] 한국어 종결어미 한정 split — v2.10.391 OFF 이유(영문 약어/소수점)를
//   정규식 한국어 limit로 해소. "Mr." "3.14" "A.I." 등 split 안 됨.

// [v2.10.393b] paragraph 안 매 문장 줄바꿈 (bullet/list 보존).
//   사용자 보고: paragraph 사이 \n\n뿐만 아니라 paragraph 안 문장도 \n 줄바꿈 필요.
//   bullet/numbered list (• ... / 1. ...)는 split 안 함 — "당시 대중 반응 요약" 같은
//   별개 섹션의 리스트 형식 보존.
function applyPerSentenceLineBreaks(paragraph: string): string {
  /*
   * [2026-09-02 사장님 참고글] 문단 안에서 문장은 이어진다 — 자연 줄바꿈. v2.10.393b 의 "문장마다 줄바꿈" 을
   * 되돌린다(참고글: 2~3문장이 한 덩어리로 흐르고 문단 사이만 빈 줄). 붙여넣기(richTextPaste 흐름 모드)도 같은 규칙.
   * 함수는 호출처를 지키려 남기고, 문단을 그대로 돌려준다.
   */
  return paragraph;
}

/**
 * [2026-09-03 self-run 08:47] "- 채소와 제철 과일 …" list lines were sentence-split and re-joined with
 * spaces: "골라 보세요. - 채소와 … - 낮과 밤 …". A list line is a unit, not a sentence. Prose around a
 * list is split as before; the list block keeps one line per item. Same marker set as
 * sentenceParagraphs.KEEP_WHOLE so the two passes agree.
 */
const LIST_LINE_RE = /^\s*(?:[-*+•]\s|\d+[.)]\s)/u;

interface ProseOrListBlock {
  readonly list: boolean;
  readonly text: string;
}

function splitProseAndListBlocks(text: string): ProseOrListBlock[] {
  return text.split('\n').reduce<ProseOrListBlock[]>((blocks, rawLine) => {
    const line = rawLine.trim();
    if (!line) return blocks;
    const list = LIST_LINE_RE.test(line);
    const last = blocks[blocks.length - 1];
    if (last && last.list === list) {
      return [...blocks.slice(0, -1), { list, text: `${last.text}${list ? '\n' : ' '}${line}` }];
    }
    return [...blocks, { list, text: line }];
  }, []);
}

function ensureParagraphBreaks(text: string, maxSentences: number = DEFAULT_MAX_SENTENCES_PER_PARAGRAPH): string {
  if (!text || text.length < 200) return text;
  // [2026-09-03 자체 실행 비평] 표 행("| 출시연월 | … 표기됩니다. |")도 문장으로 잘려 "표기됩니다."+빈 줄+"|" 로 깨졌다.
  //   표가 든 덩어리는 문단 나누기를 건너뛴다 — 표는 빈 줄 두 개로 이미 제 자리에 있고, 행은 쪼개면 안 된다.
  if (!text.includes('\n\n') && /^\s*\|/m.test(text)) return text;
  // [2026-09-03] A chunk holding list lines: split prose as usual, keep the list block line-per-item.
  if (!text.includes('\n\n') && text.includes('\n') && text.split('\n').some((line) => LIST_LINE_RE.test(line))) {
    const blocks = splitProseAndListBlocks(text);
    if (blocks.length > 1 || blocks[0]?.list) {
      return blocks.map((block) => (block.list ? block.text : ensureParagraphBreaks(block.text, maxSentences))).join('\n\n');
    }
  }

  // 이미 \n\n이 있으면 각 문단만 개별 검사
  if (text.includes('\n\n')) {
    const paragraphs = text.split('\n\n');
    const fixed = paragraphs.map(p => {
      const recursed = ensureParagraphBreaks(p.trim(), maxSentences);
      // [v2.10.393b] 분할 후에도 한 뭉텅이로 남아있으면 매 문장 \n 적용
      return recursed.includes('\n') ? recursed : applyPerSentenceLineBreaks(recursed);
    });
    return fixed.join('\n\n');
  }

  // \n\n 없이 200자 이상 → 한국어 종결어미 기준으로 문단 분리
  // [v2.10.393] (?<=[가-힣][.!?]) — 한글 직후 마침표만 split.
  //   영문 약어(Mr./Dr.), 이니셜(A.I.), 소수점(3.14)은 한글 직전이 아니므로 split 안 됨.
  //   숫자목록(1. 2.)도 자동 보호 (숫자가 한글 아님).
  const sentences = text
    .split(/(?<=[가-힣][.!?。！？])\s+/)
    .map(s => s.trim())
    .filter(s => s.length > 0);

  // [2026-09-03 5차 실측] 따옴표 안의 "!" 에서 문장이 갈려 인용문이 두 문단에 걸쳤다 — 여는 따옴표가 닫히기 전에는 붙인다.
  const quoteBalanced = (value: string): boolean => ((value.match(/["“”]/g) || []).length % 2) === 0;
  for (let i = 1; i < sentences.length; i += 1) {
    if (!quoteBalanced(sentences[i - 1])) {
      sentences.splice(i - 1, 2, `${sentences[i - 1]} ${sentences[i]}`);
      i -= 1;
    }
  }
  if (sentences.length <= 2) {
    // 문장이 2개 이하면 그대로 반환 (분리할 필요 없음)
    return text;
  }

  // [v2.10.390] 1~3문장마다 \n\n 삽입 (사후 안전망 — AI 단락 침범 최소화)
  // [v2.10.393b] paragraph 안 문장도 \n 줄바꿈 (모바일 친화)
  const result: string[] = [];
  // [2026-09-02 사장님 결정] 랜덤 1~3 묶음은 마지막 문장을 혼자 남겼다(실측 7문장 → 2+2+2+1).
  //   후처리기(sentenceParagraphs)와 같은 규칙으로 2~3문장씩 고르게 나눈다 — 세 자리가 같은 값을 말해야 한다.
  const sizes = paragraphGroupSizes(sentences.length, maxSentences);
  let cursor = 0;
  for (const size of sizes) {
    result.push(sentences.slice(cursor, cursor + size).join(' ')); // [2026-09-02] 문단 안은 이어 쓴다 — 흐름
    cursor += size;
  }

  const fixed = result.join('\n\n');
  if (fixed !== text) {
    console.log(`[ensureParagraphBreaks] ✅ 문단 구분 자동 삽입: ${sentences.length}문장 → ${result.length}문단 (매 문장 \\n)`);
  }
  return fixed;
}

/**
 * [2026-09-03 사장님 결정] 홈판은 문단을 1~2문장으로 — 노출 글 40편 실측이 문단 평균 36자였고, 홈판 평가기도
 * "문단이 길어 모바일에서 한 판단씩 읽기 어려움" 을 짚었다. 검색 글은 2~3문장 그대로.
 */
export function homefeedParagraphSentences(contentMode: unknown): number {
  return String(contentMode || '') === 'homefeed' ? 2 : DEFAULT_MAX_SENTENCES_PER_PARAGRAPH;
}

/**
 * [2026-09-04] The quality gate used to score `bodyPlain` before paragraph grouping ran at finalize,
 * so "문단이 길어" fired on text the reader never sees (published paragraphs were 2~3 sentences).
 * Evaluate the body in the shape it will be published.
 */
export function paragraphizeForEvaluation(text: string, maxSentences: number = DEFAULT_MAX_SENTENCES_PER_PARAGRAPH): string {
  const max = Math.max(1, Math.floor(maxSentences));
  return enforceSentenceParagraphs(ensureParagraphBreaks(String(text || ''), max), max);
}

/**
 * [2026-09-06 R0] The gate evaluates what the reader reads, in reading order: introduction → body → conclusion.
 * `bodyPlain` holds only the heading sections, so introduction (added 2026-09-04) and conclusion had to be
 * joined here — without the conclusion the gate never saw it, and no directive could reach it.
 */
export function readerOrderTextForEvaluation(
  parts: { readonly introduction?: string; readonly bodyPlain?: string; readonly conclusion?: string },
  maxSentences: number = DEFAULT_MAX_SENTENCES_PER_PARAGRAPH,
): string {
  const joined = [parts.introduction, parts.bodyPlain, parts.conclusion]
    .map((p) => String(p || '').trim())
    .filter(Boolean)
    .join('\n\n');
  return paragraphizeForEvaluation(joined, maxSentences);
}

export function ensureContentParagraphBreaks(
  content: StructuredContent,
  options: { readonly maxSentences?: number } = {},
): StructuredContent {
  if (!content) return content;

  /*
   * [2026-09-01] 문장마다 빈 줄을 넣는다.
   *
   * 사장님 실측: 쇼핑커넥트 발행글에서 두세 문장이 한 덩어리로 붙어 모바일에서
   * 벽처럼 보였다. "마침표가 있다면 한 번 띄우는 규칙이 있어야 돼."
   *
   * 기존 규칙에는 하한이 둘 있다. ensureParagraphBreaks 는 200자 미만을,
   * applyPerSentenceLineBreaks 는 80자 미만을 건드리지 않는다. 사장님이 본 뭉텅이가
   * 그 사이 구간이었고, 나눌 때도 홑 개행이라 화면에서는 한 덩어리로 보인다
   * (붙여넣기 계층은 문단 경계를 빈 문단으로 표현한다).
   *
   * 기존 규칙을 먼저 돌린 뒤 마지막에 얹는다. 표 · 번호 목록 · 소수점 · 말줄임표 ·
   * 소제목 줄은 enforceSentenceParagraphs 가 건너뛴다.
   */
  const maxSentences = Math.max(1, Math.floor(options.maxSentences ?? DEFAULT_MAX_SENTENCES_PER_PARAGRAPH));
  const withBreaks = (text: string): string => enforceSentenceParagraphs(ensureParagraphBreaks(text, maxSentences), maxSentences);

  if (content.bodyPlain) {
    content.bodyPlain = withBreaks(content.bodyPlain);
  }
  if ((content as any).introduction) {
    (content as any).introduction = withBreaks((content as any).introduction);
  }
  if ((content as any).conclusion) {
    (content as any).conclusion = withBreaks((content as any).conclusion);
  }
  if (content.headings) {
    content.headings = content.headings.map(h => ({
      ...h,
      content: h.content ? withBreaks(h.content) : h.content
    }));
  }

  return content;
}

/**
 * [v2.11.204] 모바일 꼬리 줄바꿈 보정 — 한 줄이 모바일 폭을 한두 글자 넘겨
 * 마지막 글자만 아래로 떨어지는 것("...나오는 / 데,")을 어절 경계에서 다시 끊어 막는다.
 * 깨끗하게 감싸지는 줄은 그대로 둔다.
 */
export function balanceContentMobileLines(content: StructuredContent): StructuredContent {
  if (!content) return content;

  if (content.bodyPlain) {
    content.bodyPlain = balanceMobileLineBreaks(content.bodyPlain);
  }
  if ((content as any).introduction) {
    (content as any).introduction = balanceMobileLineBreaks((content as any).introduction);
  }
  if ((content as any).conclusion) {
    (content as any).conclusion = balanceMobileLineBreaks((content as any).conclusion);
  }
  if (content.headings) {
    content.headings = content.headings.map((h) => ({
      ...h,
      content: h.content ? balanceMobileLineBreaks(h.content) : h.content,
    }));
  }

  return content;
}

/**
 * [v2.10.165] 정규식 매칭 횟수 제한 — generic regex helper.
 *
 * 첫 N개 매치만 유지, 나머지는 빈 문자열로 치환.
 */
export function limitRegexOccurrences(text: string, regex: RegExp, maxCount: number): string {
  if (!text) return text;
  let count = 0;
  return text.replace(regex, (m) => {
    count += 1;
    return count <= maxCount ? m : '';
  });
}

/**
 * [v2.11.140] Sentence-style heading titles ("...보도됐습니다") slip past the prompt
 * and used to wipe the publish structure (renderer heading re-extraction rejects
 * sentences). Publish-side now survives via position-slicing; this detector keeps
 * the generation-side violation visible in logs so prompt drift gets caught early.
 *
 * [2026-09-03 self-run 07:55] The fixed suffix list (해요/합니다/...) missed "~갈려요",
 * "~아니에요", "~보세요" — three of four headings were sentences and the repair never ran.
 * A Korean sentence ending is a shape, not a word list: polite "-요" after an open-vowel
 * stem syllable, "-죠", "-니다", and "-다" after ㄴ/ㅆ/ㅄ finals. Nouns that end in 요
 * (필요, 중요, 수요, 가요) are excluded by the stem shape or by name.
 */
const HANGUL_BASE = 0xac00;
const HANGUL_LAST = 0xd7a3;
/** Open-vowel stems that take polite "-요": ㅏ ㅐ ㅓ ㅔ ㅕ ㅖ ㅘ ㅙ ㅚ ㅝ ㅞ. */
const POLITE_STEM_VOWELS = new Set([0, 1, 4, 5, 6, 7, 9, 10, 11, 14, 15]);
/** Final-consonant indexes that make "-다" a verb ending: ㄴ(한다·된다), ㅄ(없다), ㅆ(했다·있다). */
const VERB_FINALS_BEFORE_DA = new Set([4, 18, 20]);
const NOUNS_ENDING_IN_YO = ['가요', '수요', '필요', '중요', '주요'];
const SENTENCE_FINAL_DA_WORDS = ['같다', '좋다', '많다', '낫다', '맞다', '다르다', '싶다', '크다', '작다', '길다', '짧다', '어렵다', '쉽다', '아니다', '것이다', '때문이다', '답이다', '뿐이다', '편이다', '셈이다', '중이다'];

function syllableVowel(ch: string): number {
  const code = ch.charCodeAt(0);
  if (code < HANGUL_BASE || code > HANGUL_LAST) return -1;
  return Math.floor((code - HANGUL_BASE) / 28) % 21;
}

function syllableFinal(ch: string): number {
  const code = ch.charCodeAt(0);
  if (code < HANGUL_BASE || code > HANGUL_LAST) return -1;
  return (code - HANGUL_BASE) % 28;
}

export function isSentenceStyleHeadingTitle(title: string): boolean {
  const cleaned = String(title || '').trim().replace(/[.!?。？！]\s*$/u, '');
  if (cleaned.length < 2) return false;
  const last = cleaned.slice(-1);
  const prev = cleaned.slice(-2, -1);
  if (last === '요') {
    if (NOUNS_ENDING_IN_YO.some((noun) => cleaned.endsWith(noun))) return false;
    return syllableFinal(prev) === 0 && POLITE_STEM_VOWELS.has(syllableVowel(prev));
  }
  if (last === '죠') return syllableVowel(prev) >= 0;
  if (last === '다') {
    if (cleaned.endsWith('니다')) return true;
    if (VERB_FINALS_BEFORE_DA.has(syllableFinal(prev))) return true;
    return SENTENCE_FINAL_DA_WORDS.some((word) => cleaned.endsWith(word));
  }
  return false;
}

/**
 * [v2.10.165] 소제목 길이 제한 (30자 이내로 완화 — 제품명 포함 가능).
 *
 * 자연스러운 끊김 위치(공백/쉼표) 찾기 + 끝 부분 조사 정리 + fallback (5자 미만 시 원본 앞부분).
 */
export function truncateHeadingTitles(
  content: StructuredContent,
  maxLength: number = 30,
  options: { readonly allowSentenceStyle?: boolean } = {},
): StructuredContent {
  if (!content || !content.headings) return content;

  // [2026-12-09 R16] Homefeed headings are sentences on purpose, so they are not a contract violation there.
  const sentenceStyleTitles = options.allowSentenceStyle === true ? [] : content.headings
    .map((h) => String(h?.title || '').trim())
    .filter((t) => t.length > 0 && isSentenceStyleHeadingTitle(t));
  if (sentenceStyleTitles.length > 0) {
    console.warn(
      `[ContentGenerator] ⚠️ 문장형 소제목 ${sentenceStyleTitles.length}개 감지 (프롬프트 계약 위반): ` +
      sentenceStyleTitles.map((t) => `"${t.substring(0, 30)}"`).join(', '),
    );
  }

  const truncateTitle = (title: string): string => {
    const cleaned = String(title || '').trim();
    if (cleaned.length <= maxLength) return cleaned;

    // 30자 이내에서 자연스러운 끊김 찾기
    let truncated = cleaned.substring(0, maxLength);

    // 마지막 단어가 잘렸을 경우, 마지막 공백 또는 조사 위치에서 자르기
    const lastSpaceIdx = truncated.lastIndexOf(' ');
    const lastCommaIdx = truncated.lastIndexOf(',');

    // 공백이나 쉼표가 있으면 그 위치에서 자르기
    if (lastSpaceIdx > maxLength * 0.5) {
      truncated = truncated.substring(0, lastSpaceIdx);
    } else if (lastCommaIdx > maxLength * 0.5) {
      truncated = truncated.substring(0, lastCommaIdx);
    }

    // 끝 부분 정리 (조사, 마침표, 쉼표, 불필요한 어미 등 제거)
    truncated = truncated.replace(/[,\.!\?\s의가를에서으로와]*$/, '').trim();

    // 만약 너무 짧아지면 원본에서 그냥 앞에서부터 자르기
    if (truncated.length < 5) {
      truncated = cleaned.substring(0, maxLength).trim();
    }

    console.log(`[ContentGenerator] 소제목 최적화 절삭: "${cleaned.substring(0, 35)}..." → "${truncated}"`);
    return truncated;
  };

  content.headings = content.headings.map(h => ({
    ...h,
    title: truncateTitle(h.title)
  }));

  console.log('[ContentGenerator] ✅ 소제목 길이 제한 (30자 이내) 적용 완료');
  return content;
}
