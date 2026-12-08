// src/content/titleClicheMatch.ts
//
// [2026-12-08] Cliche ban lists (ctrCombat aiCliche, neoHookTitles NEO_CLICHE_BLACKLIST) matched with
// String.includes, so ordinary sentence parts were docked as "AI hooks": "…공개한 뒤", "필수적으로", "그래서 팬들이
// 놀랐다". Only the advertising form of those words is a cliche. Every other word keeps the plain substring match
// (충격 · 경악 · 소름 · 실화 · 대박 · 난리 ... are cliches wherever they appear).

/** "공개" is a cliche only as "전격 공개", "대공개", "공개!" or a report-voice closing "…공개" (not "비공개"). */
const PUBLIC_AD_FORM = /(?:전격\s*|단독\s*|최초\s*)공개|대공개|공개\s*[!！]|(?<![비미])공개\s*$/;

/** Hangul word boundary: "필수" alone is the exhortation, "필수적" / "필수품" are ordinary words. */
const WHOLE_TOKEN_WORDS: ReadonlySet<string> = new Set(['반드시', '필수']);

/** Plain connectives. Dropping them from the ban list leaves the real hooks ("이것만 알면" ...) untouched. */
const ORDINARY_WORDS: ReadonlySet<string> = new Set(['그래서', '이래서']);

export function titleHasClicheWord(title: string, word: string): boolean {
  if (ORDINARY_WORDS.has(word)) return false;
  if (word === '공개') return PUBLIC_AD_FORM.test(title);
  if (WHOLE_TOKEN_WORDS.has(word)) return new RegExp(`(?<![가-힣])${word}(?![가-힣])`).test(title);
  return title.includes(word);
}
