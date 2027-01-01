/**
 * "오늘 쓸 말": the short list at the top of the recommended board. leword-app (scripts/today-best) measures and picks it twice a day;
 * the screen adds only what the first page of each search shows (seatNow) and words nothing that was not measured.
 */
import { seatRank } from './seatNow.mjs';

const HOUR = 3_600_000;
/** Two rounds a day. Older than this it is not "today" any more, and the page goes back to the full board. */
const TODAY = 36 * HOUR;
export const MONEY_TOPIC = '비즈니스·경제';
export const KIND_LABEL = { new: '새로 생긴 말', rising: '지금 오르는 말', season: '곧 오르는 말' };

const text = (value) => typeof value === 'string' && value.trim().length > 0;
const words = (list) => (Array.isArray(list) ? list.filter(text) : []);
const readRow = (row) => ({
  ...row, volume: Number.isFinite(row.volume) ? row.volume : null, docs: Number.isFinite(row.docs) ? row.docs : null,
  weeks: Array.isArray(row.weeks) ? row.weeks.filter(Number.isFinite) : [], also: words(row.also), day: Number.isFinite(row.day) ? row.day : 1,
});
const readRows = (rows) => (Array.isArray(rows) ? rows.filter((row) => text(row?.keyword) && text(row.want) && text(row.why) && row.kind in KIND_LABEL).map(readRow) : []);

export function parseBest(data, now) {
  const age = now - Date.parse(data?.builtAt ?? '');
  if (data?.schemaVersion !== 1 || !Array.isArray(data.topics) || !(age > -HOUR && age < TODAY)) return null;
  const topics = data.topics.filter((topic) => text(topic?.topic)).map(({ topic, rows, still }) => ({ topic, rows: readRows(rows), still: readRows(still) })).filter(({ rows }) => rows.length);
  return topics.length ? { builtAt: data.builtAt, topics } : null;
}

/** An open first page lifts a word a few places. It does not carry a small word over the one everybody looks for today. */
const LIFT = { smallBlog: 3, thisWeek: 2 };
const lift = (seat) => { const rank = seatRank(seat); return rank < 2 ? LIFT.smallBlog : rank < 4 ? LIFT.thisWeek : 0; };

/** One topic as the reader sees it now: a first page that new posts cannot enter is left out. */
export function bestTopic(board, topic, seats) {
  const found = board.topics.find((each) => each.topic === topic) ?? { topic: topic ?? '', rows: [], still: [] };
  const open = (rows) => rows.filter(({ keyword }) => seats?.get(keyword)?.seat !== 'shut')
    .map((row, index) => [index - lift(seats?.get(row.keyword)), index, row]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, , row]) => row);
  return { topic: found.topic, rows: open(found.rows), still: open(found.still) };
}

export const countBest = (board, topic) => board?.topics.find((each) => each.topic === topic)?.rows.length ?? 0;

/** Members look for benefits, taxes and savings first. */
export const moneyFirst = (topics) => [...topics].sort((a, b) => Number(b.topic === MONEY_TOPIC) - Number(a.topic === MONEY_TOPIC));

/** A size taken from the trend instead of the ad tool says "약", and only as precisely as it is. */
export function volumeText({ volume, about }) {
  if (volume === null) return '—';
  if (!about) return volume.toLocaleString('ko-KR');
  const step = 10 ** Math.max(1, Math.floor(Math.log10(Math.max(1, volume))) - 1);
  return `약 ${(Math.round(volume / step) * step).toLocaleString('ko-KR')}`;
}

let asked = null;
/** One request a visit. A failure may be tried again. */
export async function loadBest(now = Date.now()) {
  asked ??= fetch('/data/today-best.json', { cache: 'no-cache' }).then((response) => (response.ok ? response.json() : null)).catch(() => null)
    .then((data) => { if (!data) asked = null; return data; });
  return parseBest(await asked, now);
}
