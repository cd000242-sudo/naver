// src/contentRequestedLength.ts
// The body length a user wrote in the request field ("1500~2000자 이상 적어주세요").
// The app's own contract is "length is a result, there is no character count to fill" (2026-08-26). A count the user
// typed is their instruction, so it replaces that sentence for this post only (owner, 2026-11-25). Prompt-only: a short
// result is still never regenerated or blocked.
// No imports: contentRequestSections and contentJsonPromptFormat both use this file.

type LengthSpaces = { readonly spaces?: 'excluded' };
export type RequestedBodyLength = LengthSpaces & (
  | { readonly kind: 'atLeast'; readonly min: number }
  | { readonly kind: 'atMost'; readonly max: number }
  | { readonly kind: 'range'; readonly min: number; readonly max: number }
  | { readonly kind: 'around'; readonly target: number; readonly min: number; readonly max: number }
);

/** Start of the app's homefeed editorial block appended to customPrompt (same text as DAILY_EDITORIAL_MARKER). */
const APP_EDITORIAL_MARKER = '[DAILY HOMEFEED EDITORIAL]';
/** Heading mergeCustomPrompt puts between the saved personal prompt and this post's request. */
const THIS_POST_MARKER = '[이번 글 요청사항]';
/** A post body is never this short or this long; smaller counts are titles, headings or paragraphs. */
const BODY_MIN = 500;
const BODY_MAX = 20000;
const NUMBER = '(\\d{1,3}(?:,\\d{3})+|\\d+(?:\\.\\d+)?)\\s*(천|만)?';
// "자" of a count, not the start of a word (2000자료, 3000자동 …). Particles and "이상/내외" may follow directly.
const UNIT = '\\s*(?:글자|자)(?![동료격리녀산본금신연유체주세막극랑기])';
const RANGE_OR_SINGLE = new RegExp(`${NUMBER}(?:\\s*(?:글자|자))?\\s*(?:[~\\-–—]|에서|부터)\\s*${NUMBER}${UNIT}|${NUMBER}${UNIT}`, 'g');
// [2026-11-27] "글자수 2500" · "본문 2000 이상": a bare count right after a length word. A unit of something else
// (장 · 개 · 편 · 줄 · 문단 · % · 년 · 월 · 일 · 원 · 회 · 화) means it is not a character count.
const BARE_AFTER_LENGTH_WORD = new RegExp(`(?:글자\\s*수|분량|본문)(?:은|는|을|를|이|가)?\\s*(?:약|대략)?\\s*${NUMBER}(?!\\s*(?:\\d|[.,]\\d|장|개|편|줄|문단|단락|%|퍼센트|년|월|일|원|회|화|번|배|가지|자|글자))`, 'g');
/** A count that directly follows one of these words ("제목은 30자", "문단마다 600자") is about that part, not the body. */
const OTHER_PART = /(제목|소제목|문단|단락|문장|한\s*줄|요약|도입부?|서론|결론|마무리|댓글|해시태그|메타|설명란|썸네일|캡션)(?:은|는|이|가|을|를|의|도|마다|당|별로?)?\s*(?:약|최대|최소|각각?)?\s*$/;
const AT_LEAST = /^\s*(?:이상|넘게|넘는|넘도록|초과)/;
const AT_MOST = /^\s*(?:이내|이하|미만|안으로|안쪽|내로|까지|(?:을|를)?\s*넘지)/;
/** "최소 2000자" · "적어도 1800자": the floor word comes before the number. */
const FLOOR_BEFORE = /(?:최소(?:한)?|적어도)\s*$/;
const CAP_BEFORE = /최대\s*$/;
const NO_SPACES = /공백\s*(?:제외|빼고|미포함|없이)/;

function toNumber(digits: string | undefined, unit: string | undefined): number {
  const value = Number(String(digits || '').replace(/,/g, ''));
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * (unit === '천' ? 1000 : unit === '만' ? 10000 : 1));
}

const inBodyRange = (value: number): boolean => value >= BODY_MIN && value <= BODY_MAX;

function single(value: number, before: string, after: string): RequestedBodyLength {
  if (AT_LEAST.test(after) || FLOOR_BEFORE.test(before)) return { kind: 'atLeast', min: value };
  if (AT_MOST.test(after) || CAP_BEFORE.test(before)) return { kind: 'atMost', max: value };
  return { kind: 'around', target: value, min: Math.round(value * 0.9), max: Math.round(value * 1.1) };
}

function parseIn(text: string): RequestedBodyLength | null {
  for (const pattern of [RANGE_OR_SINGLE, BARE_AFTER_LENGTH_WORD]) {
    for (const match of text.matchAll(pattern)) {
      const at = match.index ?? 0;
      const before = text.slice(Math.max(0, at - 20), at);
      if (OTHER_PART.test(before)) continue;
      const after = text.slice(at + match[0].length, at + match[0].length + 10);
      const near = text.slice(Math.max(0, at - 12), at + match[0].length + 16);
      const spaces: LengthSpaces = NO_SPACES.test(near) ? { spaces: 'excluded' } : {};
      if (pattern === RANGE_OR_SINGLE && match[3] !== undefined) {
        const low = toNumber(match[1], match[2] ?? match[4]);
        const high = toNumber(match[3], match[4]);
        if (!inBodyRange(low) || !inBodyRange(high) || high < low) continue;
        if (AT_LEAST.test(after)) return { kind: 'atLeast', min: low, ...spaces };
        return { kind: 'range', min: low, max: high, ...spaces };
      }
      const value = pattern === RANGE_OR_SINGLE ? toNumber(match[5], match[6]) : toNumber(match[1], match[2]);
      if (!inBodyRange(value)) continue;
      return { ...single(value, before, after), ...spaces };
    }
  }
  return null;
}

/**
 * The body-length request in the user's own text; null when there is none.
 * A count in this post's request (after "[이번 글 요청사항]") wins over one in the saved personal prompt before it.
 */
export function parseRequestedBodyLength(prompt: string | undefined): RequestedBodyLength | null {
  const whole = String(prompt || '');
  const cut = whole.indexOf(APP_EDITORIAL_MARKER);
  const text = cut >= 0 ? whole.slice(0, cut) : whole;
  const thisPost = text.lastIndexOf(THIS_POST_MARKER);
  if (thisPost >= 0) {
    const fromRequest = parseIn(text.slice(thisPost + THIS_POST_MARKER.length));
    if (fromRequest) return fromRequest;
  }
  return parseIn(text);
}

const count = (value: number): string => value.toLocaleString('en-US');
const spacesLabel = (length: RequestedBodyLength): string => (length.spaces === 'excluded' ? '공백 제외' : '공백 포함');

export function describeRequestedLength(length: RequestedBodyLength): string {
  if (length.kind === 'atLeast') return `${count(length.min)}자 이상`;
  if (length.kind === 'atMost') return `${count(length.max)}자 이내`;
  if (length.kind === 'range') return `${count(length.min)}~${count(length.max)}자`;
  return `${count(length.target)}자 안팎(${count(length.min)}~${count(length.max)}자)`;
}

/** Item 1 of the final conditions when the user gave a count (replaces "length is a result"). */
export function buildRequestedLengthContract(length: RequestedBodyLength): string {
  return `
1. 사용자가 본문 분량을 직접 지정했다: ${describeRequestedLength(length)}. 이 요구는 앱의 기본 분량 안내 — seo R0-5("채워야 할 글자수는 없다"), 홈판 분량 안내("공백 제외 1,200~1,500자 안팎"), 쇼핑 글의 "자료가 적으면 짧게 끝낸다" — 보다 우선한다.
   본문(모든 소제목의 content 를 합친 글자 수, ${spacesLabel(length)})이 이 분량이 되도록 쓴다. 출력 전에 글자 수를 세어 확인한다.
   분량은 소제목마다 근거 · 조건 · 예시 · 주의할 점 · 다음 행동을 더 풀어서 채우고, 모자라면 소제목을 늘린다.
   같은 말을 바꿔 반복하거나 일반론을 붙여 늘리지 않는다. 자료에 없는 사실을 지어내 늘리지도 않는다.`;
}

/** One line for the reminder block at the very end of the prompt. */
export function buildRequestedLengthReminder(length: RequestedBodyLength): string {
  return `본문 분량: ${describeRequestedLength(length)} (${spacesLabel(length)}) — 사용자가 직접 지정한 분량이다. 모자라거나 넘치면 맞춘 뒤에 출력한다.`;
}

/** The reminder block with the requested length added as its last line; unchanged when there is no block or no count. */
export function appendRequestedLengthReminder(block: string, prompt: string | undefined): string {
  const length = block ? parseRequestedBodyLength(prompt) : null;
  return length ? [block, buildRequestedLengthReminder(length)].join('\n') : block;
}

/** The working length target (timeouts, output budget, warning line): raised to the requested minimum, never lowered. */
export function raiseMinCharsForRequest(minChars: number, prompt: string | undefined): number {
  const length = parseRequestedBodyLength(prompt);
  if (!length || length.kind === 'atMost') return minChars;
  return Math.max(minChars, length.min);
}
