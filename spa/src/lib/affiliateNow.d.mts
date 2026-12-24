export type NowSeat = { kind: 'blog' | 'cafe' | 'other'; age: number | null };
export type NowRow = {
  keyword: string; volume: number; docs: number; category: string; categoryName: string; season: string | null;
  seat: 'open' | 'narrow'; week: number; up: number | null; price: number;
  small: { age: number; visitors: number } | null;
  seats: NowSeat[];
  product: { name: string; price: number; reviews: number; image: string; url: string } | null;
};
export type AffiliateNowData = { builtAt: string; looked: { searches: number; counted: number; opened: number } | null; rows: NowRow[] };
export function spokenAge(age: number | null | undefined): string;
export function withinDays(age: number): string;
export function proofLine(row: NowRow): string;
export function reasonTags(row: NowRow): string[];
export function perSale(price: number): string;
export function priceText(price: number): string;
export function measuredLabel(builtAt: string, now: number): { text: string; old: boolean };
export function parseAffiliateNow(data: unknown): AffiliateNowData | null;
export function categoriesOf(rows: readonly NowRow[]): { name: string; count: number }[];
export function loadAffiliateNow(): Promise<AffiliateNowData | null>;
