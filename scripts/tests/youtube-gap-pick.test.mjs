import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chooseGapRows, choosePicks, chunksOf, leadsOf, leadsOfTitle, liftSupply, publishDecision, readersPerPost, suggestionsFor, usableVideos, WORTH_COUNTING } from '../lib/youtube-gap-pick.mjs';
import { openMeasureCache } from '../lib/measure-cache.mjs';

const NOW = Date.parse('2026-12-24T12:00:00Z');
const daysAgo = (days) => new Date(NOW - days * 86_400_000).toISOString();
const row = (keyword, over = {}) => ({ keyword, expansions: [], searchVolume: 5000, documentCount: 900, weekPosts: 3, ratio: 5, topics: [],
  video: { videoId: keyword, title: `${keyword} 이야기`, channel: '어느 채널', categoryId: '24', publishedAt: daysAgo(1) }, ...over });

test('찾는 사람은 많고 이번 주 새 글이 적은 말이 앞에 온다', () => {
  const picks = choosePicks([row('허경환 결혼', { weekPosts: 40 }), row('탁재훈 저택', { weekPosts: 2 }), row('신의 구슬 촬영지', { searchVolume: 90_000, weekPosts: 5 })], { now: NOW });
  assert.deepEqual(picks.map((pick) => pick.keyword), ['신의 구슬 촬영지', '탁재훈 저택']); // 40 posts this week: 29 readers a post
  assert.equal(readersPerPost({ searchVolume: 3000, weekPosts: 7 }), 100);
});

test('이미 이번 주 글이 꽉 찼거나, 새 글 수를 못 잰 말은 싣지 않는다', () => {
  assert.deepEqual(choosePicks([row('영화', { searchVolume: 2_000_000, weekPosts: 500 }), row('못 잰 말', { weekPosts: null })], { now: NOW }), []);
});

test('새 글이 100개를 넘어도 찾는 사람이 훨씬 많으면 싣는다', () => {
  const picks = choosePicks([row('곽진언', { searchVolume: 113_100, weekPosts: 105 }), row('짜파게티', { searchVolume: 26_830, weekPosts: 480 })], { now: NOW });
  assert.deepEqual(picks.map((pick) => [pick.keyword, pick.readers]), [['곽진언', 251]]);
  assert.equal(WORTH_COUNTING, 12_858);
});

test('한 영상과 한 소재가 목록을 채우지 못한다', () => {
  const show = ['굿파트너2 촬영지', '굿파트너2 등장인물', '굿파트너2 원작'].map((word, index) => row(word, { video: { ...row(word).video, videoId: `v${index}` } }));
  assert.equal(choosePicks(show, { now: NOW }).length, 2);
});

test('처음 실린 때를 이어받아 오늘 새로 나온 것을 가릴 수 있다', () => {
  const [old, fresh] = choosePicks([row('탁재훈 저택'), row('허경환 결혼')], { now: NOW, previous: [{ keyword: '탁재훈저택', since: '2026-12-22T00:00:00.000Z' }] });
  assert.equal(old.since, '2026-12-22T00:00:00.000Z');
  assert.equal(fresh.since, new Date(NOW).toISOString());
});

test('글 수를 못 잰 회차는 멀쩡한 목록을 덮지 않는다', () => {
  assert.equal(publishDecision({ picks: [], previousPicks: 20, asked: 11, answered: 0 }).publish, false);
  assert.equal(publishDecision({ picks: [row('a')], previousPicks: 20, asked: 40, answered: 5 }).publish, false);
  assert.equal(publishDecision({ picks: [row('a')], previousPicks: 0, asked: 40, answered: 5 }).publish, true);
  assert.equal(publishDecision({ picks: Array(12).fill(row('a')), previousPicks: 20, asked: 0, answered: 0 }).publish, true);
});

test('앱이 읽는 예전 목록은 검색량이 전체 글 수보다 많은 말만 담는다', () => {
  const rows = [row('넓은 자리', { ratio: 9 }), row('좁은 자리', { ratio: 0.4 }), row('글이 많은 말', { ratio: 3, documentCount: 80_000 })];
  assert.deepEqual(chooseGapRows(rows, { maxDocs: 5000, minRatio: 1, perVideo: 3, limit: 10 }).map((item) => item.keyword), ['넓은 자리']);
});

test('한국어 제목의 최근 영상만, 한 시간에 많이 보는 순으로 고른다', () => {
  const video = (videoId, title, viewCount, days) => ({ videoId, title, viewCount, publishedAt: daysAgo(days) });
  const picked = usableVideos([video('a', 'Funny cat', 9e9, 1), video('b', '지난달 영상', 9e9, 30), video('c', '천천히 뜨는 영상', 1000, 5), video('d', '지금 뜨는 영상', 90_000, 1), video('d', '지금 뜨는 영상', 90_000, 1), video('e', '이웃집 사연 #사연드라마', 9e9, 1)], NOW, 10);
  assert.deepEqual(picked.map((item) => item.videoId), ['d', 'c']);
});

test('제목 덩어리에서 실제 검색어만 잇는다', () => {
  assert.deepEqual(chunksOf('[굿파트너2 11화 예고] 김석훈 | SBS').slice(0, 2), ['굿파트너2 11화 예고', '김석훈']);
  assert.deepEqual(leadsOf('진짜 겨울 나기'), ['진짜 겨울', '진짜 겨울 나기']);
  assert.deepEqual(suggestionsFor('도파', ['도파민 뜻', '도파 가격']), ['도파 가격']);
});

test('괄호 속 작품 이름은 쪼개지 않는다', () => {
  const leads = leadsOfTitle('[놀면 뭐하니?] 거미가 부르는 ＜인디안 인형처럼＞ 하하X허경환');
  assert.ok(leads.includes('인디안 인형처럼'));
  assert.ok(!leads.includes('인디안')); // "인디안" 을 물으면 옷 상표 "인디안 패딩" 이 온다(2026-12-25)
  assert.ok(leads.includes('거미가') && leads.includes('놀면'));
});

test('짧은 말의 글 수는 그 말이 든 긴 말의 글 수보다 적을 수 없다', () => {
  const lifted = liftSupply([
    { keyword: '혼마니', documentCount: 6, weekPosts: 0 },
    { keyword: '혼마니 아리가또네', documentCount: 459, weekPosts: 17 },
    { keyword: '혼마니또 뜻', documentCount: 900, weekPosts: 50 },
  ]);
  assert.deepEqual(lifted.map((item) => [item.documentCount, item.weekPosts]), [[459, 17], [459, 17], [900, 50]]);
  const crowded = liftSupply([{ keyword: '리센느', documentCount: 10, weekPosts: 3 }, { keyword: '리센느 원이', documentCount: 9000, weekPosts: null }]);
  assert.equal(crowded[0].weekPosts, null);
});

test('기억: 오래된 값은 다시 재고, 깨진 파일은 빈 기억으로 시작한다', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'measure-')), 'c.json');
  const first = openMeasureCache(file);
  first.set('supply:허경환결혼', { total: 10, week: 2 }, NOW);
  first.set('supply:옛말', { total: 1, week: 0 }, NOW - 5 * 86_400_000);
  assert.equal(first.save(NOW), 1);
  const next = openMeasureCache(file);
  assert.deepEqual(next.get('supply:허경환결혼', 3_600_000, NOW + 1000), { total: 10, week: 2 });
  assert.equal(next.get('supply:허경환결혼', 3_600_000, NOW + 7_200_000), undefined);
  writeFileSync(file, '{broken');
  assert.equal(openMeasureCache(file).size(), 0);
});
