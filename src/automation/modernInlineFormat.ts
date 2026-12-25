/**
 * [2026-11-29] Inline formatting for the modern article format (articleBodyStyle.ts).
 *
 * Replaces the pastel whole-sentence highlight with ONE coloured bold phrase, bolds the primary keyword,
 * and colours the closing reader question. Styling only — the visible text never changes, because the
 * editor commit boundary compares the pasted plain text with the source.
 * Pure: richTextPaste passes its own sentence splitter, scorer and escaper in (no runtime import back).
 */

export interface EmphasisSplit {
  readonly before: string;
  readonly phrase: string;
  readonly after: string;
}

export interface ModernParagraphTools {
  formatPlain(text: string): string;
  splitSentences(text: string): string[];
  score(text: string): number;
  escape(text: string): string;
  /** The line of a spoken block that may carry the coloured phrase; -1 when only pieces of sentences are left. */
  spokenLine(lines: readonly string[]): number;
}

export interface ModernParagraphFormat {
  readonly accentColor: string;
  readonly keyword: string;
  readonly keywordBoldLimit: number;
}

export type ModernParagraphMode = 'plain' | 'emphasis' | 'closing';

export interface ModernParagraphResult {
  readonly html: string;
  readonly emphasized: boolean;
  readonly keywordBolds: number;
}

const MODERN_QUOTED_PHRASE_RE = /“[^“”\n]{2,30}”|"[^"\n]{2,30}"|‘[^‘’\n]{2,30}’/;
const MODERN_TOPIC_WORD_RE = /[은는이가]$/;
const MODERN_CLAUSE_END_RE = /(?:고|며|면서|서|는데|지만|[,，])$/;
const MODERN_TRAILING_PARTICLE_RE = /(?:에서|으로|을|를|은|는|이|가|도|에|로|와|과|의|만)$/;
const MODERN_TRAILING_PUNCT_RE = /[,.!?…，。！？'"”’)\]]+$/;
const MODERN_MAX_PHRASE_CHARS = 26;
const MODERN_MIN_PHRASE_CHARS = 4;
const MODERN_KEYWORD_BOLD_OPEN = '<strong style="font-weight:700;color:inherit">';
const MODERN_DEFAULT_ACCENT = '#9c5270';

interface ModernWordSpan {
  readonly text: string;
  readonly start: number;
  readonly end: number;
}

export function modernAccentStyle(accentColor: string): string {
  const color = /^#[0-9a-f]{3,8}$/i.test(accentColor) ? accentColor : MODERN_DEFAULT_ACCENT;
  return `color:${color};font-weight:700;background-color:#ffffff;text-decoration:none;font-style:normal`;
}

function modernWordSpans(sentence: string): ModernWordSpan[] {
  return Array.from(sentence.matchAll(/\S+/g)).map((m) => ({
    text: m[0],
    start: m.index ?? 0,
    end: (m.index ?? 0) + m[0].length,
  }));
}

/** First word after a leading topic/subject word ("전문가는 …"), else the first word. */
function modernPhraseStartIndex(words: readonly ModernWordSpan[], predicateIndex: number): number {
  const limit = Math.min(3, predicateIndex - 1);
  for (let i = 0; i < limit; i += 1) {
    if (words[i].text.length >= 2 && MODERN_TOPIC_WORD_RE.test(words[i].text)) return i + 1;
  }
  return 0;
}

/** Leftmost start that fits the length cap, preferring a clause boundary. */
function modernFitStartIndex(sentence: string, words: readonly ModernWordSpan[], start: number, last: number): number {
  const fits = (s: number) => words[last].end - words[s].start <= MODERN_MAX_PHRASE_CHARS;
  if (fits(start)) return start;
  for (let s = start + 1; s <= last; s += 1) {
    if (fits(s) && MODERN_CLAUSE_END_RE.test(words[s - 1].text)) return s;
  }
  for (let s = start + 1; s <= last; s += 1) {
    if (fits(s)) return s;
  }
  return last;
}

function modernTrimPhraseEnd(sentence: string, startPos: number, endPos: number): number {
  const raw = sentence.slice(startPos, endPos);
  const withoutPunct = raw.replace(MODERN_TRAILING_PUNCT_RE, '');
  const lastWord = withoutPunct.split(/\s+/).pop() || '';
  const particle = lastWord.match(MODERN_TRAILING_PARTICLE_RE)?.[0] ?? '';
  // "시작했다는" is an adnominal verb, not noun + particle — keep it whole.
  const cut = particle && lastWord.length >= 3 && !/다는$/.test(lastWord) ? particle.length : 0;
  return startPos + withoutPunct.length - cut;
}

/** Picks the phrase to colour: a quoted remark, else the object phrase between topic and predicate. */
export function pickEmphasisPhrase(sentence: string): EmphasisSplit | null {
  if (!sentence || !sentence.trim()) return null;
  const quoted = MODERN_QUOTED_PHRASE_RE.exec(sentence);
  if (quoted) {
    const start = quoted.index;
    const end = start + quoted[0].length;
    return { before: sentence.slice(0, start), phrase: quoted[0], after: sentence.slice(end) };
  }
  const words = modernWordSpans(sentence);
  if (words.length < 3) return null;
  const predicateIndex = words.length - 1;
  const last = predicateIndex - 1;
  const start = modernFitStartIndex(sentence, words, modernPhraseStartIndex(words, predicateIndex), last);
  const startPos = words[start].start;
  const endPos = modernTrimPhraseEnd(sentence, startPos, words[last].end);
  const phrase = sentence.slice(startPos, endPos);
  if (phrase.trim().length < MODERN_MIN_PHRASE_CHARS) return null;
  return { before: sentence.slice(0, startPos), phrase, after: sentence.slice(endPos) };
}

const MODERN_SPOKEN_LINE_CHARS = 34;
const MODERN_SPOKEN_TAIL_RE = /\s*(?:[ㅎㅋㅠㅜ]+)?[.!…~]*$/u;

/** A line of a spoken article is a phrase already: its quoted remark, else the whole line without the laughter behind it. */
export function pickSpokenPhrase(line: string): EmphasisSplit | null {
  if (MODERN_QUOTED_PHRASE_RE.test(line) || line.trim().length > MODERN_SPOKEN_LINE_CHARS) return pickEmphasisPhrase(line);
  const phrase = line.replace(MODERN_SPOKEN_TAIL_RE, '');
  return phrase.trim().length < MODERN_MIN_PHRASE_CHARS ? null : { before: '', phrase, after: line.slice(phrase.length) };
}

function modernEscapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function modernCountOccurrences(text: string, needle: string): number {
  return needle ? text.split(needle).length - 1 : 0;
}

/**
 * Bolds the keyword in text outside tags. A keyword already inside <strong> counts toward the limit,
 * so an already bold keyword is never bolded again on top.
 */
export function applyKeywordBold(html: string, keyword: string, limit: number): { html: string; count: number } {
  if (!keyword || limit <= 0) return { html, count: 0 };
  const needle = modernEscapeHtmlText(keyword);
  const parts = html.split(/(<[^>]+>)/g);
  let depth = 0;
  let already = 0;
  for (const part of parts) {
    if (/^<strong\b/i.test(part)) depth += 1;
    else if (/^<\/strong>/i.test(part)) depth = Math.max(0, depth - 1);
    else if (depth > 0 && !part.startsWith('<')) already += modernCountOccurrences(part, needle);
  }
  if (already >= limit) return { html, count: already };
  let remaining = limit - already;
  depth = 0;
  const pattern = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
  const out = parts.map((part) => {
    if (/^<strong\b/i.test(part)) depth += 1;
    else if (/^<\/strong>/i.test(part)) depth = Math.max(0, depth - 1);
    if (part.startsWith('<') || depth > 0 || remaining <= 0) return part;
    return part.replace(pattern, (match) => {
      if (remaining <= 0) return match;
      remaining -= 1;
      return `${MODERN_KEYWORD_BOLD_OPEN}${match}</strong>`;
    });
  });
  return { html: out.join(''), count: limit - remaining };
}

export function splitTrailingQuestions(
  sentences: readonly string[],
  max = 2,
): { lead: string[]; questions: string[] } {
  const questions: string[] = [];
  let index = sentences.length - 1;
  while (index >= 0 && questions.length < max && /[?？]['"”’)]*$/.test(sentences[index].trim())) {
    questions.unshift(sentences[index]);
    index -= 1;
  }
  return { lead: sentences.slice(0, index + 1), questions };
}

function modernAccentSpan(accentColor: string, escapedText: string): string {
  return `<span style="${modernAccentStyle(accentColor)}">${escapedText}</span>`;
}

function modernRenderPlain(text: string, format: ModernParagraphFormat, tools: ModernParagraphTools): ModernParagraphResult {
  const bolded = applyKeywordBold(tools.formatPlain(text), format.keyword, format.keywordBoldLimit);
  return { html: bolded.html, emphasized: false, keywordBolds: bolded.count };
}

function modernBestSentenceIndex(sentences: readonly string[], tools: ModernParagraphTools): number {
  return sentences.reduce((best, sentence, index) => (
    tools.score(sentence) > tools.score(sentences[best]) ? index : best
  ), 0);
}

export function renderModernParagraph(
  text: string,
  mode: ModernParagraphMode,
  format: ModernParagraphFormat,
  tools: ModernParagraphTools,
): ModernParagraphResult {
  // Step chains keep their <br> breaks and inline markdown keeps its bold — both stay plain.
  const byLine = text.includes('\n') && !/→|➡|⇒|->|=>/.test(text); // spoken lines: each line is one sentence
  if (mode === 'plain' || (text.includes('\n') && !byLine) || /\*\*|`/.test(text)) return modernRenderPlain(text, format, tools);
  const joiner = byLine ? '<br>' : ' ';
  const sentences = byLine ? text.split('\n') : tools.splitSentences(text);
  if (sentences.length === 0) return modernRenderPlain(text, format, tools);

  if (mode === 'closing') {
    const { lead, questions } = splitTrailingQuestions(sentences);
    if (questions.length === 0) return modernRenderPlain(text, format, tools);
    const leadHtml = lead.length > 0 ? `${lead.map((s) => tools.formatPlain(s)).join(joiner)}${joiner}` : '';
    return { html: `${leadHtml}${modernAccentSpan(format.accentColor, tools.escape(questions.join(' ')))}`, emphasized: false, keywordBolds: 0 };
  }

  const best = byLine ? tools.spokenLine(sentences) : modernBestSentenceIndex(sentences, tools);
  const split = best < 0 ? null : byLine ? pickSpokenPhrase(sentences[best]) : pickEmphasisPhrase(sentences[best]);
  if (!split) return modernRenderPlain(text, format, tools);
  const emphasized = [
    split.before ? tools.formatPlain(split.before) : '',
    modernAccentSpan(format.accentColor, tools.escape(split.phrase)),
    split.after ? tools.formatPlain(split.after) : '',
  ].join('');
  const html = sentences.map((s, i) => (i === best ? emphasized : tools.formatPlain(s))).join(joiner);
  return { html, emphasized: true, keywordBolds: 0 };
}
