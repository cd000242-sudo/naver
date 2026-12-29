/**
 * [2026-12-29 owner] 「제휴랑 네이버 추천 황금키워드도 추가해서 볼 수 있게」: the two keyword drawers of the first screen.
 *
 * Both come from files LEWORD publishes for its own boards: the recommended words (today-picks), what the first page of
 * each search showed (seat-now), and the commission searches (affiliate-now, affiliate-golden-keywords, the Coupang
 * board). Only what was measured is said. Pure module: no network, no screen.
 */
const SITE = 'https://leaderspro.kr/data/';
export const LEWORD_SHELF_URLS = {
  picks: `${SITE}today-picks.json`, seats: `${SITE}seat-now.json`,
  affiliateNow: `${SITE}affiliate-now.json`, affiliateGolden: `${SITE}affiliate-golden-keywords.json`, coupang: `${SITE}coupang-affiliate-board.json`,
} as const;

export interface LewordShelfItem {
  readonly keyword: string;
  readonly volume: number;
  readonly docs: number;
  /** 0 = a small blog got onto the first page, 1 = posts of this week are on it, 2 = the rest. */
  readonly rank: 0 | 1 | 2;
  /** The measured sentence. '' = the first page was not opened. */
  readonly proof: string;
  /** Goods only. The listing that stood on the first page, or a Coupang product. */
  readonly product?: { readonly name: string; readonly price: number; readonly reviews: number; readonly image: string; readonly shop: '' | 'coupang' };
}
export interface LewordShelfGroup { readonly name: string; readonly items: readonly LewordShelfItem[] }
export interface LewordShelf { readonly builtAt: string; readonly groups: readonly LewordShelfGroup[] }

const HOUR = 3_600_000;
/** Older than this, a first page may have changed: what was seen there is not said any more (same rule as the site). */
const SEAT_TRUST_MS = 48 * HOUR;
const GROUP_MAX = 40;
const KEYWORD_MAX = 80;
const COUPANG_GROUP = '쿠팡 인기 상품';

type Bag = Record<string, unknown>;
const bag = (value: unknown): Bag => (value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Bag : {});
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const count = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0);
/** Outside text that ends up in an input box: one line, no control characters, never an address. */
function words(value: unknown, max = KEYWORD_MAX): string {
  const text = typeof value === 'string' ? value.replace(/\s+/gu, ' ').trim() : '';
  return !text || text.length > max || /[\x00-\x1f\x7f]/u.test(text) || /https?:\/\//iu.test(text) ? '' : text;
}
const when = (value: unknown): string => (typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : '');
const number = (value: number): string => value.toLocaleString('ko-KR');
const key = (keyword: string): string => keyword.replace(/\s+/gu, '').toLowerCase();

function image(value: unknown): string {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' && /(?:^|\.)(?:pstatic\.net|coupangcdn\.com)$/iu.test(url.hostname) ? url.href : '';
  } catch { return ''; }
}

const withinDays = (age: number): string => (age < 1 ? '쓴 그날' : age < 2 ? '쓴 지 하루 만에' : `쓴 지 ${Math.floor(age)}일 안에`);
const ago = (age: number): string => (age < 1 ? '오늘' : age < 2 ? '어제' : age < 7 ? `${Math.floor(age)}일 전` : age < 30 ? `${Math.floor(age / 7)}주 전` : age < 365 ? `${Math.floor(age / 30)}개월 전` : `${Math.floor(age / 365)}년 전`);
function smallProof(value: unknown): string {
  const small = bag(value);
  if (typeof small.age !== 'number' || typeof small.visitors !== 'number') return '';
  return `하루 ${number(Math.max(1, small.visitors))}명 오는 블로그가 글을 ${withinDays(small.age)} 첫 화면에 올렸습니다.`;
}

type Seat = Pick<LewordShelfItem, 'rank' | 'proof'> | 'leave-out';
/** 'leave-out' = a post written now does not get in: this week's posts are missing there, or the page shows no blog post. */
function readSeat(value: unknown, now: number): Seat {
  const seat = bag(value);
  const age = now - Date.parse(when(seat.at));
  if (!(age > -HOUR && age < SEAT_TRUST_MS)) return { rank: 2, proof: '' };
  if (seat.seat === 'shut' || (seat.seat === 'quiet' && typeof seat.newest !== 'number')) return 'leave-out';
  const small = smallProof(seat.small);
  if (small) return { rank: 0, proof: small };
  if (seat.seat === 'open' || seat.seat === 'narrow') return { rank: 1, proof: `이번 주에 쓴 블로그 글 ${count(seat.week)}개가 첫 화면에 있습니다.` };
  return seat.seat === 'quiet' ? { rank: 2, proof: `첫 화면에서 가장 새 글이 ${ago(seat.newest as number)} 글입니다.` } : { rank: 2, proof: '' };
}

/** Proven searches first, the file's own order inside each step, a word only once. */
function shelve(name: string, items: readonly LewordShelfItem[]): LewordShelfGroup {
  const seen = new Set<string>();
  const once = items.filter((item) => { const id = key(item.keyword); if (seen.has(id)) return false; seen.add(id); return true; });
  return { name, items: once.map((item, at) => ({ item, at })).sort((a, b) => a.item.rank - b.item.rank || a.at - b.at).slice(0, GROUP_MAX).map(({ item }) => item) };
}

/** 추천 황금키워드: more searches than posts, or a page where a small blog was seen. */
export function parseWordShelf(picks: unknown, seats: unknown, now: number): LewordShelf | null {
  const top = bag(picks);
  const measured = bag(seats).schemaVersion === 1 ? bag(bag(seats).seats) : {};
  const groups = list(top.topics).map(bag).flatMap((topic) => {
    const name = words(topic.topic, 40);
    const items = list(topic.rows).map(bag).flatMap((row): LewordShelfItem[] => {
      const keyword = words(row.keyword), volume = count(row.searchVolume), docs = count(row.documentCount);
      const seat = readSeat(Object.prototype.hasOwnProperty.call(measured, keyword) ? measured[keyword] : null, now);
      if (!keyword || volume === 0 || seat === 'leave-out' || (docs >= volume && seat.rank !== 0)) return [];
      return [{ keyword, volume, docs, ...seat }];
    });
    return name && items.length > 0 ? [shelve(name, items)] : [];
  });
  return groups.length > 0 && when(top.builtAt) ? { builtAt: when(top.builtAt), groups } : null;
}

/** Naver shopping's own numbers for its first level (same table as the site). */
const SHOPPING_CATEGORY: Record<string, string> = {
  50000000: '패션', 50000001: '패션', 50000002: '뷰티', 50000003: '가전디지털', 50000004: '가구/인테리어',
  50000005: '출산/육아', 50000006: '식품', 50000007: '스포츠/레저', 50000008: '생활용품',
};

/** 제휴 황금키워드: searches whose first page was opened today, then the category board, then what sells on Coupang. */
export function parseGoodsShelf(sources: { readonly now?: unknown; readonly golden?: unknown; readonly coupang?: unknown }): LewordShelf | null {
  const byGroup = new Map<string, LewordShelfItem[]>();
  const put = (name: string, item: LewordShelfItem): void => { byGroup.set(name, [...(byGroup.get(name) ?? []), item]); };
  const today = bag(sources.now), golden = bag(sources.golden), coupang = bag(sources.coupang);
  for (const row of today.schemaVersion === 1 ? list(today.rows).map(bag) : []) {
    const keyword = words(row.keyword), volume = count(row.volume), docs = count(row.docs), small = smallProof(row.small), product = bag(row.product);
    if (!keyword || volume === 0) continue;
    const name = words(product.name, 200);
    put(SHOPPING_CATEGORY[String(row.category)] ?? '기타', {
      keyword, volume, docs, rank: small ? 0 : 1, proof: small || `이번 주에 쓴 블로그 글 ${count(row.week)}개가 첫 화면에 있습니다.`,
      ...(name ? { product: { name, price: count(product.price), reviews: count(product.reviews), image: image(product.image), shop: '' as const } } : {}),
    });
  }
  for (const [name, value] of golden.schemaVersion === 1 ? Object.entries(bag(golden.categories)) : []) {
    for (const row of list(bag(value).keywords).map(bag)) {
      const keyword = words(row.keyword), volume = count(row.volume);
      if (words(name, 40) && keyword && volume > 0) put(words(name, 40), { keyword, volume, docs: count(row.docs), rank: 2, proof: '' });
    }
  }
  for (const row of list(coupang.products).map(bag)) {
    const keyword = words(row.keyword), name = words(row.name, 200);
    if (!keyword || !name) continue;
    put(COUPANG_GROUP, { keyword, volume: count(row.searchVolume), docs: count(row.documentCount), rank: 2, proof: '',
      product: { name, price: count(row.price), reviews: 0, image: image(row.image), shop: 'coupang' } });
  }
  const last = (name: string): number => (name === COUPANG_GROUP ? 2 : name === '기타' ? 1 : 0);
  const groups = [...byGroup].map(([name, items]) => shelve(name, items)).sort((a, b) => last(a.name) - last(b.name) || b.items.length - a.items.length);
  const builtAt = when(today.builtAt) || when(golden.builtAt) || when(coupang.collectedAt);
  return groups.length > 0 && builtAt ? { builtAt, groups } : null;
}
