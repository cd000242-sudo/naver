// What tells one generation or tier of a product from the next: "아이폰 17", "3세대", "프로", "울트라".
// Sizes, counts and model years are not part of it.

const UNITS = 'ml|l|g|kg|mg|cm|mm|m|w|kw|v|hz|gb|tb|mah|inch|인치|개입|개월|개|매|장|팩|입|종|년형|년|일|달|주|번|위|시간|분|초|만|원|천|가지|명|회|차|살';
const UNIT_WORD_RE = new RegExp(`^(?:${UNITS})$`, 'i');
const NUMBER_RE = /(?<![A-Za-z0-9.+])(\d{1,4})(?![A-Za-z0-9%+]|\.\d)/g;
const UNIT_AFTER_RE = new RegExp(`^(?:${UNITS})`, 'i');
const YEAR_RE = /^(?:19|20)\d{2}$/;

/** "아이폰17" → "아이폰 17", "3rd" → "3세대". */
export function separateNumbers(text: string): string {
  return String(text || '')
    .replace(/\b(\d{1,2})(?:st|nd|rd|th)\b/gi, '$1세대')
    .replace(/([가-힣]{2,})(?=\d|[A-Za-z]+\d)/g, '$1 ');
}

/** The numbers of a text that can name a model or a generation. */
function numbersIn(text: string): string[] {
  const flat = separateNumbers(text);
  return [...flat.matchAll(NUMBER_RE)]
    .filter((m) => !YEAR_RE.test(m[1]) && !UNIT_AFTER_RE.test(flat.slice((m.index ?? 0) + m[1].length)))
    .map((m) => m[1]);
}

/** The numbers this product is told apart by, read from the listing name (a generation may sit in brackets). */
export function generationNumbers(name: string, cleaned: string): string[] {
  const words = separateNumbers(cleaned).split(' ');
  const bare = words.flatMap((word, i) => {
    const counted = UNIT_WORD_RE.test(words[i + 1] ?? '') || /^(?:spf|in|x)$/i.test(words[i + 1] ?? '') || /^(?:spf|in|x)$/i.test(words[i - 1] ?? '');
    return /^\d{1,4}$/.test(word) && !YEAR_RE.test(word) && !counted ? [word] : [];
  });
  const generations = [...separateNumbers(name).matchAll(/(\d{1,2})\s*세대/g)].map((m) => m[1]);
  return [...new Set([...bare, ...generations])];
}

const TIERS: ReadonlyArray<{ readonly ko: string; readonly en: string; readonly modelOnly?: boolean }> = [
  { ko: '울트라', en: 'ultra' }, { ko: '플러스', en: 'plus' }, { ko: '맥스', en: 'max' }, { ko: '미니', en: 'mini' },
  { ko: '프로', en: 'pro' }, { ko: '', en: 'se' }, { ko: '', en: 'fe' },
  // Also ordinary words ("에어 프라이어"), so they count only beside a model code or a number.
  { ko: '라이트', en: 'lite', modelOnly: true }, { ko: '에어', en: 'air', modelOnly: true },
];
const KO_TIERS = TIERS.map((t) => t.ko).filter(Boolean).join('|');

function hasTier(text: string, tier: { readonly ko: string; readonly en: string }): boolean {
  if (new RegExp(`(?<![a-z])${tier.en}(?![a-z])`, 'i').test(text)) return true;
  if (!tier.ko) return false;
  // A whole word, or glued to a number or to another tier ("17프로", "프로맥스"): never inside "씬라이트" or "에어팟".
  return new RegExp(`(?:(?<![가-힣])|(?<=${KO_TIERS}))${tier.ko}(?=$|[^가-힣]|(?:${KO_TIERS}|은|는|이|가|을|를|의|와|과|도)(?![가-힣]))`).test(text);
}

/** False when the title is about another generation or tier, or does not say which one. */
export function isSameGeneration(title: string, name: string, numbers: readonly string[], hasModel: boolean): boolean {
  const written = new Set(numbersIn(title));
  if (!numbers.every((n) => written.has(n))) return false;
  const specific = hasModel || numbers.length > 0;
  return TIERS.every((tier) => (tier.modelOnly && !specific) || hasTier(name, tier) === hasTier(title, tier));
}
