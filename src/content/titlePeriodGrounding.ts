/**
 * Period numbers (N년 / N개월 / N주) in the title-rewrite prompt.
 *
 * The rewrite path told the model "never put number + period in a title". The lecture rule is different
 * (홈판 1탄: 확인된 공백 기간을 숫자로 — "8년 만에"; 확인 안 된 8년은 거짓말): a period number is a device
 * when the material says it, and a lie when it does not. So for homefeed the ban becomes
 * "only the periods written in the source material".
 * Other modes keep the blanket ban.
 */

/** The blanket ban line, exactly as the rewrite prompt carried it before. */
export const LEGACY_TITLE_PERIOD_RULE = '1. 제목에 숫자+기간 단위(N주/N개월/N년/한 달/반년) 절대 사용 금지\n';

/** The unit must be followed by a non-Hangul character or a period-style suffix ("3주차", "8년 만에", "5년간"). */
const UNIT_END = '(?:(?![가-힣])|(?=째|만|간|차|동안|전|후|뒤|이상|이내|넘|가까|여|쯤|정도|의|씩|마다|부터|까지|에|을|를|은|는|이|가|도))';
const PERIOD_TOKEN = new RegExp(
  `(?<!\\d)(\\d{1,2}\\s*년|\\d{1,3}\\s*개월|\\d{1,2}\\s*주일|\\d{1,2}\\s*주|\\d{1,3}\\s*달)${UNIT_END}`,
  'gu',
);
const MAX_TOKENS = 8;

/** Period expressions written in the material, in order of appearance, without duplicates. */
export function extractSourcePeriodTokens(text: unknown): string[] {
  const source = typeof text === 'string' ? text.normalize('NFKC') : '';
  if (!source) return [];
  const found: string[] = [];
  const add = (token: string): void => {
    const compact = token.replace(/\s+/g, '');
    if (compact && !found.includes(compact)) found.push(compact);
  };
  for (const match of source.matchAll(PERIOD_TOKEN)) add(match[1]);
  if (/한\s*달/u.test(source)) add('한달');
  if (/반\s*년/u.test(source)) add('반년');
  return found.slice(0, MAX_TOKENS);
}

/**
 * Rule line 1 of the forced title rules. Homefeed with period expressions in the material gets the
 * source-only version; everything else gets the legacy blanket ban.
 */
export function buildTitlePeriodRule(mode: string | undefined, sourceText: unknown): string {
  if (mode !== 'homefeed') return LEGACY_TITLE_PERIOD_RULE;
  const tokens = extractSourcePeriodTokens(sourceText);
  if (tokens.length === 0) return LEGACY_TITLE_PERIOD_RULE;
  const listed = tokens.map((token) => `"${token}"`).join(', ');
  return `1. 제목의 숫자+기간 단위(N주/N개월/N년/한 달/반년)는 자료 원문에 적힌 것만 쓸 수 있다. 이번 자료에 적힌 기간: ${listed}. `
    + '이 값을 바꾸거나 새로 만들어 쓰지 않는다. 원문에 없는 기간은 절대 사용 금지\n';
}
