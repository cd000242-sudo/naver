// src/content/homefeedTitleSwapGuard.ts
//
// [2026-12-08 owner report: "the homefeed titles are not clickable"] The post-generation title-review chain picks a
// "safe" title and, when it differs, the whole body is rewritten (+130 s). Four audited swaps replaced a strong title
// with a weaker one (e.g. "2년 만에 김도영 MVP 2회, …" -> "MVP보다 만족한 건 수비상…").
// This guard lets a swap through only when the replacement is better; otherwise the first title stays and no body is
// regenerated. Pure logic: it reuses the gate (issue count) and the hook-device count, nothing new is measured.
import { judgeTitleReplacement } from './homefeedTitleGate.js';
import { countHomefeedTitleHookSignals } from './homefeedTitleHookFloor.js';

export interface TitleSwapVerdict { readonly accept: boolean; readonly reason: string }
export type TitleSwapJudge = (original: string, replacement: string, body?: string) => TitleSwapVerdict;

const JOSA_TAIL = /[은는이가을를의도에과와]$/u;
const digitTokens = (t: string): string[] => (t.normalize('NFKC').match(/\d+(?:[.,]\d+)*/g) ?? []).map(n => n.replace(/,/g, ''));
const upperTerms = (t: string): string[] => t.match(/\b[A-Z][A-Za-z0-9]+\b/g) ?? [];

/**
 * Words that often open a title (time, connective, evaluation, demonstrative, generic label) but are never what the post
 * is about. Every body mentions them, so they must not count as the "subject" a replacement has to keep.
 * Only words that cannot be a person / product / place name belong here (checked against 2026 audited titles).
 */
const OPENING_WORDS: ReadonlySet<string> = new Set([
  '이번', '올해', '지금', '오늘', '내일', '어제', '최근', '요즘',
  '결국', '드디어', '마침내', '사실', '의외로', '어쨌든', '아직', '너무', '정말', '제발', '다소', '거의', '갑자기', '과연', '역시',
  '이런', '이럴', '이게', '그런', '같은', '여기', '다들',
  '단독', '속보', '논란', '충격', '화제', '공식', '신형',
]);

/** The first word when it is a Hangul name-like token (josa trimmed) that the body is really about (>= 2 mentions). */
function leadingSubject(title: string, body: string): string | undefined {
  const first = (title.trim().split(/\s+/)[0] ?? '').replace(/^[^가-힣]+|[^가-힣]+$/gu, '');
  if (!/^[가-힣]{2,5}$/u.test(first)) return undefined;
  const stem = first.length >= 3 && JOSA_TAIL.test(first) ? first.slice(0, -1) : first;
  if (OPENING_WORDS.has(stem)) return undefined;
  return body.split(stem).length - 1 >= 2 ? stem : undefined;
}

/** What the replacement threw away: every number and upper-case term of the original, and the body's main subject. */
function lostAnchors(original: string, replacement: string, body: string): string[] {
  const kept = new Set(digitTokens(replacement));
  const lowered = replacement.toLowerCase();
  const subject = leadingSubject(original, body);
  return [
    ...new Set(digitTokens(original)).values(),
    ...upperTerms(original),
    ...(subject ? [subject] : []),
  ].filter(token => (/^\d/.test(token) ? !kept.has(token) : !lowered.includes(token.toLowerCase())));
}

export function judgeHomefeedTitleSwap(original: string, replacement: string, body = ''): TitleSwapVerdict {
  const verdict = judgeTitleReplacement(original, replacement);
  const counts = `미달 ${verdict.beforeCount}건 → ${verdict.afterCount}건 · 장치 ${countHomefeedTitleHookSignals(original)}개 → ${countHomefeedTitleHookSignals(replacement)}개`;
  if (!verdict.accept) return { accept: false, reason: `${counts} — 원래 제목 유지` };
  const lost = lostAnchors(original, replacement, body);
  if (lost.length) return { accept: false, reason: `${counts}, 원래 제목의 ${lost.join(' · ')}을(를) 버림 — 원래 제목 유지` };
  return { accept: true, reason: counts };
}

/** Review result -> the same result, or the original title plus a `swapGuard` record when the swap is not better. */
export function guardTitleSwap<R extends { title: string }>(result: R, originalTitle: string,
  options: { body?: string; judge?: TitleSwapJudge; log?: (message: string) => void } = {}): R & { swapGuard?: { kept: true; proposedTitle: string; reason: string } } {
  const proposed = String(result.title || '').trim();
  if (!proposed || proposed === String(originalTitle || '').trim()) return result;
  const verdict = (options.judge ?? judgeHomefeedTitleSwap)(String(originalTitle).trim(), proposed, options.body);
  if (verdict.accept) return result;
  options.log?.(`ℹ️ 제목 검수가 고른 다른 제목으로 바꾸지 않고 처음 제목을 지켰습니다 — ${verdict.reason}`);
  return { ...result, title: originalTitle, swapGuard: { kept: true, proposedTitle: proposed, reason: verdict.reason } };
}
