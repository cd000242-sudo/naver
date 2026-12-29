import assert from 'node:assert/strict';
import test from 'node:test';
import { bySeat, citedFacts, citedLine, countSeats, inSeatView, parseCited, parseSeats, resolveSeatView, seatDates, seatProof, seatRank } from '../src/lib/seatNow.mjs';

const NOW = Date.parse('2026-12-24T03:00:00Z');
const at = (hoursAgo) => new Date(NOW - hoursAgo * 3_600_000).toISOString();
const seat = (name, more = {}) => ({ seat: name, week: 0, wrote: null, newest: 12, small: null, at: at(2), ...more });

test('a first page opened more than two days ago is not shown', () => {
  const seats = parseSeats({ schemaVersion: 1, seats: { a: seat('open', { week: 4 }), b: seat('open', { at: at(49) }), c: { seat: 'great', at: at(1) } } }, NOW);
  assert.deepEqual([...seats.keys()], ['a']);
  assert.equal(parseSeats(null, NOW).size, 0);
  assert.equal(parseSeats({ schemaVersion: 2, seats: {} }, NOW).size, 0);
});

test('every sentence states a measured fact', () => {
  assert.equal(seatProof(seat('open', { week: 5, small: { age: 4, visitors: 294 } })), '하루 294명 오는 블로그가 글을 쓴 지 4일 안에 첫 화면에 올렸습니다.');
  assert.equal(seatProof(seat('narrow', { week: 1 })), '이번 주에 쓴 블로그 글 1개가 첫 화면에 있습니다.');
  assert.equal(seatProof(seat('quiet', { newest: 28 })), '첫 화면에서 가장 새 블로그 글은 4주 전 글입니다.');
  assert.equal(seatProof(seat('quiet', { newest: null })), '첫 화면에 블로그 글이 없습니다.');
  assert.equal(seatProof(seat('shut', { wrote: 3 })), '이번 주에 쓴 글을 3개 찾았지만 첫 화면에는 없습니다.');
});

test('the first page and the search count carry their own dates', () => {
  assert.equal(seatDates(seat('open'), '2026-11-30T03:00:00Z'), '첫 화면 12월 24일 확인 · 검색량 11월 30일 기준');
  assert.equal(seatDates(seat('open'), undefined), '첫 화면 12월 24일 확인');
});

test('proof by a small blog leads every seat; not measured is not treated as shut', () => {
  const small = { age: 2, visitors: 40 };
  const best = [seat('open', { small }), seat('narrow', { small }), seat('open'), seat('narrow'), seat('quiet'), seat('quiet', { newest: 200 }), undefined, seat('shut')];
  assert.deepEqual(best.map(seatRank), [0, 1, 2, 3, 4, 5, 6, 7]);
});

test('a table keeps its own order inside a group: proven seats rise, a shut page sinks, the rest stay as they were', () => {
  const small = { age: 2, visitors: 40 };
  const seats = new Map(Object.entries({ shut: seat('shut'), quiet: seat('quiet'), narrow: seat('narrow'), open: seat('open'), tiny: seat('narrow', { small }) }));
  const rows = ['plain1', 'shut', 'narrow', 'quiet', 'open', 'plain2', 'tiny'].map((keyword) => ({ row: { keyword } }));
  const names = (list) => list.map(({ row }) => row.keyword);
  assert.deepEqual(names(bySeat(rows, seats, ({ row }) => row.keyword)), ['tiny', 'narrow', 'open', 'plain1', 'quiet', 'plain2', 'shut']);
  assert.equal(rows[0].row.keyword, 'plain1');
  assert.deepEqual(names(bySeat(rows, new Map(), ({ row }) => row.keyword)), names(rows));
});

test('the proven list opens first only when it is long enough, and the reader has the last word', () => {
  const seats = new Map(['a', 'b', 'c', 'd', 'e'].map((keyword) => [keyword, seat('narrow', { week: 1 })]));
  const rows = ['a', 'b', 'c', 'd', 'e', 'f'].map((keyword) => ({ keyword }));
  assert.deepEqual(countSeats(rows, seats), { now: 5, quiet: 0, all: 6 });
  assert.equal(resolveSeatView(null, countSeats(rows, seats)), 'now');
  assert.equal(resolveSeatView(null, countSeats(rows.slice(2), seats)), 'all');
  assert.equal(resolveSeatView('all', countSeats(rows, seats)), 'all');
  assert.deepEqual(countSeats(rows, undefined), { now: 0, quiet: 0, all: 6 });
});

test('a page without any blog post is not offered as an empty seat', () => {
  assert.equal(inSeatView(seat('quiet'), 'quiet'), true);
  assert.equal(inSeatView(seat('quiet', { newest: null }), 'quiet'), false);
});

test('quoted posts: the newest age in Korean days, and a small blog among them', () => {
  const posts = parseCited({ schemaVersion: 1, posts: { 11: { day: '2026-12-20', small: false }, 22: { day: '2026-11-01', small: true }, 33: { day: null, small: null } } });
  const link = (no) => ({ url: `https://blog.naver.com/some_id/${no}` });
  const facts = citedFacts([link(22), link(11), { url: 'https://cafe.naver.com/x/11' }], posts, NOW);
  assert.deepEqual(facts, { newest: 4, fresh: true, small: true });
  assert.equal(citedLine(facts), '4일 전에 쓴 글이 인용됨 · 하루 300명 이하 블로그도 인용됨');
  assert.equal(citedFacts([link(22)], posts, NOW).fresh, false);
  assert.equal(citedFacts([link(99)], posts, NOW), null);
  assert.equal(citedLine(null), '');
});
