/**
 * Numbers in the desk's changes (2026-12-26). A number alone says little: "1억" → "3억" passed because the material had "3일"
 * somewhere. So a number is compared together with what it counts. Pure functions, no I/O.
 */
const plain = (text: string): string => String(text || '').replace(/(\d),(?=\d{3})/g, '$1').replace(/퍼센트|프로(?=[\s,.!?]|$)/g, '%');
const COUNTED = /(\d+(?:\.\d+)?)\s*(개월|시간|년|월|일|주|시|분|초|억|만|천|백|조|원|%|명|개|번|회|배|살|세|위|장|권|대|평|층|편|점|호|도|cm|mm|kg|ml|g|m|L)?/gi;
/** "5개월 만에", "3일 뒤": counted from two dates, so the words are not in the material. */
const SPAN_AFTER = /^\s*(?:만에|만의|전|뒤|후|동안|째|차이|간격|사이)/;

export interface CountedNumber { readonly value: string; readonly unit: string; readonly key: string; readonly span: boolean }

export const numbersOf = (text: string): string[] => plain(text).match(/\d+(?:\.\d+)?/g) ?? [];

export function countedNumbers(text: string): CountedNumber[] {
  const source = plain(text);
  return [...source.matchAll(COUNTED)].map((m) => {
    const unit = String(m[2] ?? '').toLowerCase();
    return { value: String(m[1]), unit, key: `${m[1]}${unit}`, span: SPAN_AFTER.test(source.slice((m.index ?? 0) + m[0].length)) };
  });
}

export const countedKeys = (text: string): Set<string> => new Set(countedNumbers(text).map(({ key }) => key));

const SCALE: Readonly<Record<string, number>> = { 천: 1_000, 만: 10_000, 억: 100_000_000 };
/** "23,900원" said as "2만 원대". */
const isRounded = ({ value, unit }: CountedNumber, known: ReadonlySet<string>): boolean => {
  const scale = SCALE[unit];
  return Boolean(scale) && [...known].some((key) => { const n = Number.parseFloat(key); return n >= scale && Math.floor(n / scale) === Number(value); });
};

/** "24,900원이니까 1,000원 더 내요": the gap between two prices of the same line is counted, not quoted. */
export function isPriceGap(value: string, text: string): boolean {
  const prices = countedNumbers(text).filter(({ unit }) => unit === '원').map((number) => Number(number.value)).filter((price) => price !== Number(value));
  return prices.some((one) => prices.some((other) => one - other === Number(value)));
}

/**
 * Why the numbers of a change cannot be used, or ''. `known`: article and material. `proven`: the change's own proof (already checked
 * against the material) and changes confirmed before. Replacing one number by another of the same kind needs the proven set.
 */
export function numberProblem(find: string, replace: string, known: ReadonlySet<string>, proven: ReadonlySet<string>): string {
  const before = countedNumbers(find);
  const after = countedNumbers(replace);
  const had = new Set(before.map(({ key }) => key));
  const has = new Set(after.map(({ key }) => key));
  const dropped = new Set(before.filter(({ key }) => !has.has(key)).map(({ unit }) => unit));
  for (const number of after) {
    if (had.has(number.key) || !number.unit) continue;
    if (proven.has(number.key) || (number.span && proven.size > 0) || isRounded(number, known) || (number.unit === '원' && isPriceGap(number.value, replace))) continue;
    if (!known.has(number.key)) return `자료에 없는 숫자 ${number.key}`;
    if (dropped.has(number.unit)) return `근거 없이 숫자를 바꿈 ${number.key}`;
  }
  return '';
}
