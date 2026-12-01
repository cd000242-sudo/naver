/**
 * Keeps grounded quotation marks in homefeed titles.
 *
 * Lecture rule (홈판 1탄, device ⑤ 인용): "당사자의 말을 따옴표 그대로 옮긴다." The title cleanup used to
 * strip every quote mark from titles and candidates, which deleted the device right after the model wrote it.
 * A quote now survives the cleanup only when the quoted words exist in the collected material — the same
 * "is it in the source" test the log-only audit (titleQuoteAudit) already uses. A quote that is not in the
 * material is still stripped, so the existing fabricated-quote protection is unchanged.
 *
 * Only the double-quote family counts as a quotation here (" “ ” 「 」 『 』). Single quotes stay banned in
 * titles (contentTitleValidators flags them) and are still removed by the cleanup.
 */
import { normalize as normalizeQuoteText, quoteIsInSource } from './titleQuoteAudit.js';

export interface TitleQuoteKeepOptions {
  /** Collected material the title was written from. Quotes found in it are kept. */
  readonly groundingText?: string;
}

/** A quoted span: straight/curly double quotes or corner brackets, 2~80 characters inside. */
const QUOTED_SPAN = /"([^"]{2,80})"|“([^“”]{2,80})”|「([^「」]{2,80})」|『([^『』]{2,80})』/gu;

/** Private-use markers: they cannot appear in a title and are not touched by the quote cleanup. */
const OPEN = '';
const CLOSE = '';
const MARKER = new RegExp(`${OPEN}(\\d+)${CLOSE}`, 'gu');

export interface ProtectedTitle {
  /** The title with every grounded quoted span replaced by a marker. */
  readonly text: string;
  /** Puts the original quoted spans back. */
  readonly restore: (value: string) => string;
  readonly kept: number;
}

/**
 * Homefeed only, and only when there is material to check against.
 * Other modes (SEO, shopping, business) keep the old behaviour: no options, quotes removed.
 */
export function resolveTitleQuoteKeep(mode: string | undefined, rawText: unknown): TitleQuoteKeepOptions | undefined {
  if (mode !== 'homefeed') return undefined;
  const groundingText = typeof rawText === 'string' ? rawText : '';
  return groundingText.trim() ? { groundingText } : undefined;
}

export function protectGroundedQuotes(title: string, groundingText: string): ProtectedTitle {
  const source = normalizeQuoteText(groundingText);
  const spans: string[] = [];
  const text = source
    ? title.replace(QUOTED_SPAN, (span, ...groups: Array<string | undefined>) => {
      const inner = groups.slice(0, 4).find((group) => typeof group === 'string') ?? '';
      if (!inner.trim() || !quoteIsInSource(inner, source)) return span;
      spans.push(span);
      return `${OPEN}${spans.length - 1}${CLOSE}`;
    })
    : title;
  return {
    // "배우 A: "말"" is the colon-plus-quote shape the cleanup removes; the quote stays, only the colon goes.
    text: spans.length > 0 ? text.replace(new RegExp(`\\s*[:：]\\s*(?=${OPEN})`, 'gu'), ' ') : text,
    kept: spans.length,
    restore: (value: string) => value.replace(MARKER, (_marker, index: string) => spans[Number(index)] ?? ''),
  };
}
