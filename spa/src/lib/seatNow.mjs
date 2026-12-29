/**
 * "Can a post written today get in?" for the golden, recommended and AI-briefing boards. Two files measured by leword-app
 * (scripts/seat-now): seat-now.json holds what the first page of each search showed, cited-now.json the day of each post
 * the AI briefing quotes. The screen only words what was measured; nothing here promises a rank.
 */
import { spokenAge, withinDays } from './spokenAge.mjs';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Older than this, a first page may have changed: the seat is not shown at all. */
const TRUSTED = 48 * HOUR;
const RANK = { open: 0, narrow: 1, quiet: 2, shut: 3 };
const ENOUGH_FOR_DEFAULT = 5;

export function parseSeats(data, now) {
  if (data?.schemaVersion !== 1 || !data.seats || typeof data.seats !== 'object') return new Map();
  return new Map(Object.entries(data.seats).filter(([, seat]) => {
    const old = now - Date.parse(seat?.at ?? '');
    return seat?.seat in RANK && old > -HOUR && old < TRUSTED;
  }));
}

const count = (value) => value.toLocaleString('ko-KR');

export const SEAT_LABEL = { open: '새 글 자리 있음', narrow: '자리 좁음', quiet: '이번 주 쓴 사람 없음', shut: '새 글 못 올라감' };

/** One sentence of fact under the label. */
export function seatProof(seat) {
  if (seat.small) return `하루 ${count(Math.max(1, seat.small.visitors))}명 오는 블로그가 글을 ${withinDays(seat.small.age)} 첫 화면에 올렸습니다.`;
  if (seat.seat === 'open' || seat.seat === 'narrow') return `이번 주에 쓴 블로그 글 ${seat.week}개가 첫 화면에 있습니다.`;
  if (seat.seat === 'shut') return `이번 주에 쓴 글을 ${seat.wrote}개 찾았지만 첫 화면에는 없습니다.`;
  return seat.newest === null ? '첫 화면에 블로그 글이 없습니다.' : `첫 화면에서 가장 새 블로그 글은 ${spokenAge(seat.newest)} 글입니다.`;
}

const dayText = (at) => new Date(at).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric' });
/** Two dates, because the two things were measured on different days. */
export const seatDates = (seat, volumeAt) => [`첫 화면 ${dayText(seat.at)} 확인`, Number.isFinite(Date.parse(volumeAt ?? '')) && `검색량 ${dayText(volumeAt)} 기준`].filter(Boolean).join(' · ');

/** Smaller comes first: proof by a small blog, then a page with posts of this week, then a page nobody wrote for. Not measured sits before shut. */
export function seatRank(seat) {
  if (!seat) return 6;
  if (seat.seat === 'quiet') return seat.newest !== null && seat.newest <= 30 ? 4 : 5;
  return seat.seat === 'shut' ? 7 : RANK[seat.seat] + (seat.small ? 0 : 2);
}

/** For a table that has an order of its own: proven seats rise, a shut page sinks, everything between stays where it was. */
export function bySeat(rows, seats, keywordOf = (row) => row.keyword) {
  const group = (row) => {
    const rank = seatRank(seats?.get(keywordOf(row)));
    return rank < 4 ? rank >> 1 : rank === 7 ? 3 : 2;
  };
  return rows.map((row, index) => [group(row), index, row]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, , row]) => row);
}

/** now: posts of this week are on the page. quiet: nobody wrote this week, and the page does show blog posts. */
export function inSeatView(seat, view) {
  if (view === 'now') return seat?.seat === 'open' || seat?.seat === 'narrow';
  if (view === 'quiet') return seat?.seat === 'quiet' && seat.newest !== null;
  return true;
}

export function countSeats(rows, seats) {
  const of = (view) => rows.filter((row) => inSeatView(seats?.get(row.keyword), view)).length;
  return { now: of('now'), quiet: of('quiet'), all: rows.length };
}

/** What the reader picked; before that, the proven list when it is long enough to be a list. */
export const resolveSeatView = (picked, counts) => picked ?? (counts.now >= ENOUGH_FOR_DEFAULT ? 'now' : 'all');

export function parseCited(data) {
  if (data?.schemaVersion !== 1 || !data.posts || typeof data.posts !== 'object') return new Map();
  return new Map(Object.entries(data.posts));
}

/** The same week as on the other boards. */
const FRESH_DAYS = 7;
/** The quoted posts of one search: how old the newest is, and whether a small blog is among them. null = none of them is known. */
export function citedFacts(sources, posts, now) {
  const known = sources.map(({ url }) => posts.get(String(url).match(/blog\.naver\.com\/[A-Za-z0-9_-]+\/(\d+)/)?.[1])).filter(Boolean);
  if (!known.length) return null;
  const today = Date.parse(new Date(now + 9 * HOUR).toISOString().slice(0, 10));
  const ages = known.filter(({ day }) => day).map(({ day }) => Math.max(0, Math.round((today - Date.parse(day)) / DAY)));
  const newest = ages.length ? Math.min(...ages) : null;
  return { newest, fresh: newest !== null && newest <= FRESH_DAYS, small: known.some(({ small }) => small === true) };
}

export const citedLine = (facts) => [
  facts?.fresh && (facts.newest < 2 ? `${spokenAge(facts.newest)} 쓴 글이 인용됨` : `${spokenAge(facts.newest)}에 쓴 글이 인용됨`),
  facts?.small && '하루 300명 이하 블로그도 인용됨',
].filter(Boolean).join(' · ');

const files = new Map();
/** One request a visit for each file. A failure may be tried again. */
function loadOnce(url) {
  if (!files.has(url)) {
    files.set(url, fetch(url, { cache: 'no-cache' }).then((response) => (response.ok ? response.json() : null)).catch(() => null)
      .then((data) => { if (!data) files.delete(url); return data; }));
  }
  return files.get(url);
}
export const loadSeats = async (now = Date.now()) => parseSeats(await loadOnce('/data/seat-now.json'), now);
export const loadCited = async () => parseCited(await loadOnce('/data/cited-now.json'));
