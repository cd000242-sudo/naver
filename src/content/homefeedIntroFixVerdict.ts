/**
 * Verdict for a rewritten homefeed introduction ("걸린 곳만 고쳐 쓰기", v2.11.414).
 *
 * The intro-only rewrite is one short model call. Its answer replaces the introduction only when all of these hold;
 * otherwise the draft's own introduction stays (an optional stage must never leave the article worse than it was):
 *   1. it is a different text,
 *   2. the deterministic intro check finds fewer defects than before,
 *   3. every number in it is already in the old introduction, the rest of the article or the collected material,
 *   4. every quoted line in it is already there too,
 *   5. it keeps the register of the old introduction (존댓말 stays 존댓말): the body was written in that register.
 * Pure: no I/O, no model call. The caller supplies the recheck result.
 */

export type IntroFixRejection = 'empty' | 'unchanged' | 'not-improved' | 'new-number' | 'new-quote' | 'register-changed';

export interface IntroFixInput {
  readonly before: string;
  readonly after: string;
  readonly issuesBefore: readonly string[];
  readonly issuesAfter: readonly string[];
  /** Title, body and collected material: where a number or a quote in the rewrite may come from. */
  readonly referenceText: string;
}

export interface IntroFixVerdict {
  readonly accepted: boolean;
  readonly rejection?: IntroFixRejection;
  /** The offending number or quote, when there is one. */
  readonly detail?: string;
}

const REJECTION_TEXT: Readonly<Record<IntroFixRejection, string>> = Object.freeze({
  empty: '고친 도입부가 비어 있음',
  unchanged: '고친 도입부가 원문과 같음',
  'not-improved': '지적이 줄지 않음',
  'new-number': '원문 · 자료에 없는 숫자',
  'new-quote': '원문 · 자료에 없는 인용',
  'register-changed': '말투가 원문과 달라짐',
});

const squeeze = (text: string): string => text.replace(/\s+/gu, '');
const plainDigits = (text: string): string => text.replace(/(\d),(?=\d)/gu, '$1');

function numbersOf(text: string): string[] {
  return plainDigits(text).match(/\d+(?:\.\d+)?/gu) ?? [];
}

function quotesOf(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(/["“”]([^"“”]{4,})["“”]/gu)) found.push(match[1].trim());
  return found;
}

type Register = 'polite' | 'plain' | 'unknown';
const POLITE_ENDING = /(?:요|니다|죠|니까)[\s.?!…"”')]*$/u;
const PLAIN_ENDING = /다[\s.?!…"”')]*$/u;

/** Majority register of the sentence endings; 'unknown' when neither side leads. */
function registerOf(text: string): Register {
  let polite = 0;
  let plain = 0;
  for (const sentence of text.split(/(?<=[.?!…])\s+/u)) {
    const trimmed = sentence.trim();
    if (!trimmed) continue;
    if (POLITE_ENDING.test(trimmed)) polite += 1;
    else if (PLAIN_ENDING.test(trimmed)) plain += 1;
  }
  if (polite === plain) return 'unknown';
  return polite > plain ? 'polite' : 'plain';
}

export function judgeIntroFix(input: IntroFixInput): IntroFixVerdict {
  const after = String(input.after || '').trim();
  const before = String(input.before || '').trim();
  if (!after) return { accepted: false, rejection: 'empty' };
  if (squeeze(after) === squeeze(before)) return { accepted: false, rejection: 'unchanged' };
  if (input.issuesAfter.length >= input.issuesBefore.length) return { accepted: false, rejection: 'not-improved' };

  const reference = `${before}\n${String(input.referenceText || '')}`;
  const knownNumbers = new Set(numbersOf(reference));
  const strangeNumber = numbersOf(after).find((number) => !knownNumbers.has(number));
  if (strangeNumber) return { accepted: false, rejection: 'new-number', detail: strangeNumber };

  const squeezedReference = squeeze(reference);
  const strangeQuote = quotesOf(after).find((quote) => !squeezedReference.includes(squeeze(quote)));
  if (strangeQuote) return { accepted: false, rejection: 'new-quote', detail: strangeQuote };

  const registerBefore = registerOf(before);
  const registerAfter = registerOf(after);
  if (registerBefore !== 'unknown' && registerAfter !== 'unknown' && registerBefore !== registerAfter) {
    return { accepted: false, rejection: 'register-changed' };
  }

  return { accepted: true };
}

export interface IntroFixLogContext {
  readonly issuesBefore: number;
  readonly issuesAfter: number;
  readonly elapsedMs: number;
}

/** One log line per rewrite, with the time it added: `[IntroFix] 도입부 고쳐 쓰기 적용 — 지적 2건 → 0건 · 38초`. */
export function describeIntroFix(verdict: IntroFixVerdict, context: IntroFixLogContext): string {
  const seconds = Math.max(0, Math.round(context.elapsedMs / 1000));
  if (verdict.accepted) {
    return `[IntroFix] 도입부 고쳐 쓰기 적용 — 지적 ${context.issuesBefore}건 → ${context.issuesAfter}건 · ${seconds}초`;
  }
  const why = verdict.rejection ? REJECTION_TEXT[verdict.rejection] : '판정 불가';
  const detail = verdict.detail ? `(${verdict.detail.slice(0, 40)})` : '';
  return `[IntroFix] 고친 도입부를 쓰지 않음(원문 유지) — ${why}${detail} · ${seconds}초`;
}

/** The line written before the call, so the log shows why the article takes longer. */
export function describeIntroFixStart(issues: readonly string[]): string {
  const labels = issues.map((issue) => issue.split(' — ')[0]).join(' / ');
  return `[IntroFix] 도입부만 고쳐 씁니다 — ${labels}`;
}
