/**
 * How many blog posts there were for a word, counted while NAVER still said so. From 2027-01-25 it stops counting at 200, and this
 * public LEWORD file ({ words: { "공백없는말": [count, 20261224] } }) is the only place a bigger count can come from.
 * Read only from that day on, and only for a word that NAVER answered with "200 or more".
 */
const LEDGER_URL = 'https://raw.githubusercontent.com/cd000242-sudo/leword-app/main/data/doc-ledger.json';
/** Older counts are not used. Measured 2026-12-29: after nine weeks and more, fewer than 5% were off by half. */
const LEDGER_DAYS = 180;
const RETRY_AFTER_MS = 10 * 60_000;

type LedgerWords = Record<string, [count: number, day: number]>;
let ledger: { words: LedgerWords | null; askedAt: number } | null = null;

/** The same key as in LEWORD. */
const ledgerKey = (keyword: string): string => keyword.normalize('NFKC').replace(/["“”„‟«»＂\s]+/g, '').toLowerCase();

async function ledgerWords(now: number): Promise<LedgerWords> {
  if (ledger && (ledger.words || now - ledger.askedAt < RETRY_AFTER_MS)) return ledger.words ?? {};
  let words: LedgerWords | null = null;
  try {
    const response = await fetch(LEDGER_URL, { signal: AbortSignal.timeout(20_000) });
    const data = response.ok ? await response.json() as { schemaVersion?: number; words?: LedgerWords } : null;
    if (data?.schemaVersion === 1 && data.words && typeof data.words === 'object') words = data.words;
  } catch (error) {
    console.warn('[DocumentLedger] 글 수 장부를 읽지 못했습니다:', (error as Error).message);
  }
  ledger = { words, askedAt: now };
  return words ?? {};
}

/** The count made before NAVER stopped counting, or null when the word is not in the ledger or its count is too old. */
export async function pastDocumentCount(keyword: string, now: number = Date.now()): Promise<number | null> {
  const words = await ledgerWords(now);
  const key = ledgerKey(keyword);
  const [count, day] = Object.prototype.hasOwnProperty.call(words, key) ? words[key] : [NaN, NaN];
  const at = Date.parse(`${String(day).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3')}T00:00:00+09:00`);
  return Number.isFinite(count) && count > 0 && now - at <= LEDGER_DAYS * 86_400_000 ? count : null;
}

export function resetDocumentLedger(): void {
  ledger = null;
}
