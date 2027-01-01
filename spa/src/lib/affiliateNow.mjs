/**
 * "Write this today" commission searches. The file is measured every morning by leword-app (scripts/affiliate-now):
 * each search was opened on a phone page, and the posts on it carry their dates. The screen only words what was measured.
 */
import { affiliateCategory } from './affiliateGolden.mjs';
import { spokenAge, withinDays } from './spokenAge.mjs';

export { spokenAge, withinDays };

const HOUR = 3_600_000;
const won = (value) => `${Math.round(value).toLocaleString('ko-KR')}원`;

/** The one sentence that says why it is worth a post today. Measured facts only, no promise. */
export function proofLine(row) {
  if (row.small) return `하루 ${Math.max(1, row.small.visitors).toLocaleString('ko-KR')}명 오는 블로그가 글을 ${withinDays(row.small.age)} 첫 화면에 올렸습니다.`;
  if (row.seat === 'open') return `첫 화면 블로그 글 ${row.week}개가 이번 주에 쓴 글입니다.`;
  return `이번 주에 쓴 글이 첫 화면에 ${row.week}개 있습니다. 자리는 좁습니다.`;
}

/** Searched at least a fifth more than usual this week. */
export const isRising = (row) => Number.isFinite(row.up) && row.up >= 1.2;
export const isRisingGolden = (row) => isRising(row) && Number.isSafeInteger(row.volume) &&
  Number.isSafeInteger(row.docs) && row.volume > row.docs && row.docs > 0;

/** Keep the collector's purchase and seat ranking within each group. */
export function prioritizeAffiliateRows(rows) {
  return [...rows.filter(isRisingGolden), ...rows.filter(row => !isRisingGolden(row))];
}

export function ratioText({ volume, docs }) {
  const ratio = volume / docs;
  if (ratio > 1 && ratio < 1.005) return '1배 초과';
  if (ratio < 1 && ratio >= 0.995) return '1배 미만';
  if (ratio < 0.01) return '0.01배 미만';
  return ratio.toLocaleString('ko-KR', {maximumFractionDigits:2})+'배';
}

const risingText = (row) => `최근 7일 검색 지수 +${Math.round((row.up - 1) * 100)}%`;
/** The same sentence on a folded row, with the rise when there is one. */
export const rowLine = (row) => (isRising(row) ? `${risingText(row)} · ${proofLine(row)}` : proofLine(row));

/** Short tags under the sentence. Only what was measured is said. */
export function reasonTags(row) {
  return [
    isRising(row) && risingText(row),
    row.sold >= 100 && `첫 화면 상품 구매 합계 ${row.sold.toLocaleString('ko-KR')}건`,
    row.volume > row.docs && '월 검색량이 문서 수보다 많음',
    row.season && `${row.season} 철`,
  ].filter(Boolean);
}

/** Simple arithmetic, not a promise: 3% of the price, rounded down to ten won. */
export const perSale = (price) => won(Math.floor(price * 0.03 / 10) * 10);
export const priceText = won;

/** What Naver prints next to the product. A mall that hides its purchases gets no number, never a zero. */
export const boughtText = (product) => [
  product.sold > 0 && `구매 ${product.sold.toLocaleString('ko-KR')}건`,
  product.reviews > 0 && `후기 ${product.reviews.toLocaleString('ko-KR')}개`,
].filter(Boolean).map((text) => ` · ${text}`).join('');

/** When it was measured, said against the reader's clock. `old` = more than a day and a half: the page must be checked again. */
export function measuredLabel(builtAt, now) {
  const at = Date.parse(builtAt);
  if (!Number.isFinite(at)) return { text: '확인한 때를 알 수 없음', old: true };
  const day = (ms) => Math.floor((ms + 9 * HOUR) / (24 * HOUR));
  const days = day(now) - day(at);
  const clock = new Date(at).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: 'numeric', minute: '2-digit' });
  return { text: days <= 0 ? `오늘 ${clock}에 확인` : days === 1 ? `어제 ${clock}에 확인` : `${days}일 전에 확인`, old: now - at > 36 * HOUR };
}

/** Data -> rows for the screen. A broken file gives null, so the page says so instead of showing an empty list. */
export function parseAffiliateNow(data) {
  if (data?.schemaVersion !== 1 || !Array.isArray(data.rows)) return null;
  const rows = data.rows.filter((row) => row?.keyword && Number.isSafeInteger(row.volume) && row.volume > 0 &&
      Number.isSafeInteger(row.docs) && row.docs > 0 && Array.isArray(row.seats))
    .map((row) => ({ ...row, sold: Number(row.sold) || 0, categoryName: affiliateCategory({ shoppingCategory: row.category, name: `${row.keyword} ${row.product?.name ?? ''}` }) }));
  return rows.length ? { builtAt: String(data.builtAt ?? ''), looked: data.looked ?? null, rows } : null;
}

/** Categories with their counts, biggest first. */
export function categoriesOf(rows) {
  const counts = new Map();
  for (const { categoryName } of rows) counts.set(categoryName, (counts.get(categoryName) ?? 0) + 1);
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => Number(a.name === '기타') - Number(b.name === '기타') || b.count - a.count);
}

let pending = null;
/** Coalesce concurrent requests only. The next visit must revalidate the file. */
export function loadAffiliateNow() {
  pending ??= fetch('/data/affiliate-now.json', { cache: 'no-cache', signal: AbortSignal.timeout(15_000) })
    .then((response) => (response.ok ? response.json() : null))
    .then(parseAffiliateNow)
    .catch(() => null)
    .finally(() => { pending = null; });
  return pending;
}
