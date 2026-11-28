// [2026-11-29] "떡상 영상 보드": every item says whether it is a re-edit of someone else's video (`kind`: 'rework'), news
// (`kind`: 'news') or neither (''), and whether it comes from the original-channel table (`original`). Those two are pushed to
// the back of the board, never dropped. Pure functions + buildRisingBoard only — no network.
// Loaded by youtube-rising-channels.test.mjs (-> genres -> more -> floor -> youtube-rising.test.mjs, the file the deploy runs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HEAD_ITEMS, boardItems, buildRisingBoard } from '../lib/youtube-rising-core.mjs';
import { BOARD_MAX_ITEMS, GENRE_CAP, GENRE_FLOOR } from '../lib/youtube-rising-genres.mjs';
import { reworkKind } from '../lib/youtube-rising-rework.mjs';
import './youtube-rising-rework-more.test.mjs';

const NOW = Date.parse('2026-11-29T09:00:00Z');
const TEN_HOURS_AGO = new Date(NOW - 10 * 3_600_000).toISOString();
const kindOf = (title, extra = {}) => reworkKind({ title, categoryId: '24', channel: '채널', ...extra });

test('reworkKind: titles that re-tell, sum up, collect or review someone else\'s video are "rework"', () => {
  const rework = [
    '[몰아보기] 대통령 경호원 출신 요양보호사한테 갑질한 실장의 최후', '1화부터 마지막화까지 몰아보기', '드라마 몰아 보기 1~16화', '시즌1 전편 정주행',
    '영화 결말포함 | 지옥에서 온 판사', '영화 결말 포함 총정리', '≪쑤어사이드클럽≫ 완벽 해설 [영화 결말포함]',
    '존 윅 (2014) 리뷰 | 줄거리와 숨은 의미', '어린이 TV쇼의 숨겨진 진실 스토리 요약 및 해석', '영화리뷰 결말', 'Movie REVIEW 2026', 'Season 1 recap',
    '탁재훈 웃다가 눈물 나게 만든 예능 모음', '레전드 명장면 모음집 #shorts', '유머 쇼츠모음3', '웃긴 장면 모음ㅋㅋ',
    '《34분 순삭》 중국집 알바 출신 레전드 조폭', '1시간 순삭 초능력 액션 시즌 1', '2시간 순삭', '떡밥 총정리', '엔비디아 급등 왜? 9분 정리', '이슈 정리 | 오늘의 상황',
    '짜깁기 영상', '짜집기 편집', '한방에 몰아보기 아마존 1위 드라마',
  ];
  for (const title of rework) assert.equal(kindOf(title), 'rework', title);
});

test('reworkKind: an original (web drama, web entertainment, sketch, episode number) is never "rework"', () => {
  const original = [
    '[웹드라마] 첫사랑이 돌아왔다 | EP.1', '1화', '12화 하이라이트 | 박정연의 도움을 받아', 'EP.1 | 편의점 알바생의 하루', '[짠한형 EP.172] 완강 후 바로 찾아온 일타강사',
    '탁재훈 형사 콩트', '직장인 콩트 - 회식 편', '형사 탁재훈의 수사일지 [웹예능]', '[웹예능] 신입사원 1일 체험', '개그콘서트 풀버전', '[다시보기] 사극 시트콤 오포졸 16화 풀영상',
    '정리정돈 꿀팁 5가지', '옷장 정리정돈 꿀팁 2편', '영화 프리뷰 공개', '배우 인터뷰 풀영상', '자모음 쉽게 배우기', '엔딩 크레딧 이후 쿠키 영상', '', '   ',
  ];
  for (const title of original) assert.equal(kindOf(title), '', title);
  assert.equal(reworkKind({}), '');
  assert.equal(reworkKind(null), '');
  assert.equal(reworkKind({ title: 7 }), '');
});

test('reworkKind: news is the news category or a news / issue channel; an original channel item is never judged', () => {
  assert.equal(kindOf('오늘의 속보', { categoryId: '25' }), 'news');
  assert.equal(kindOf('영화 리뷰', { categoryId: '25' }), 'news', 'news wins over rework');
  for (const channel of ['KBS News', 'SBS 뉴스', '연합뉴스TV', '헉이슈', '이슈한입 뉴스', '레전드핫이슈']) assert.equal(kindOf('연예인 근황', { channel }), 'news', channel);
  assert.equal(kindOf('연예인 근황', { channel: 'KBS Entertain' }), '');
  assert.equal(kindOf('영화 결말포함 리뷰', { original: true }), '', 'a table channel is judged by nobody');
  assert.equal(kindOf('속보', { original: true, categoryId: '25' }), '');
});

const raw = (id, views, extra = {}) => ({ videoId: id, title: `제목 ${id}`, categoryId: '24', channel: '채널', viewCount: views, publishedAt: TEN_HOURS_AGO, genre: '', source: 'chart', ...extra });
const OPTIONS = { maxItems: BOARD_MAX_ITEMS, genreCap: GENRE_CAP, genreFloor: GENRE_FLOOR };
const pad = (prefix, n) => `${prefix}${String(n).padStart(10, '0')}`;

test('board items carry `kind` and `original`; an item that says nothing is "" and false (additions only, schemaVersion stays 1)', () => {
  const built = buildRisingBoard([
    raw('a0000000001', 900), raw('a0000000002', 800, { title: '영화 리뷰' }), raw('a0000000003', 700, { categoryId: '25' }),
    raw('a0000000004', 600, { title: '영화 리뷰', original: true, source: 'channel', genre: 'variety' }),
  ], null, NOW, OPTIONS);
  const byId = Object.fromEntries(boardItems(built).map((item) => [item.videoId, item]));
  assert.deepEqual(['a0000000001', 'a0000000002', 'a0000000003', 'a0000000004'].map((id) => [byId[id].kind, byId[id].original]),
    [['', false], ['rework', false], ['news', false], ['', true]]);
  assert.equal(built.schemaVersion, 1);
});

test('board order: speed order, but news and rework go to the back; nothing is dropped and the 200 / 1000 sizes stay', () => {
  const clean = Array.from({ length: 300 }, (_, n) => raw(pad('c', n), 1000 + n));
  const slowClean = Array.from({ length: 5 }, (_, n) => raw(pad('o', n), 10 + n, { original: true, source: 'channel', genre: 'variety' }));
  const fastRework = Array.from({ length: 40 }, (_, n) => raw(pad('r', n), 900_000 - n, { title: '결말포함 영화 리뷰' }));
  const fastNews = Array.from({ length: 10 }, (_, n) => raw(pad('n', n), 800_000 - n, { categoryId: '25' }));
  const built = buildRisingBoard([...fastRework, ...fastNews, ...clean, ...slowClean], null, NOW, OPTIONS);
  const all = boardItems(built);
  assert.equal(all.length, 355, 'nothing is dropped');
  assert.equal(built.items.length, HEAD_ITEMS);
  assert.ok(built.items.every((item) => item.kind === ''), 'the head (what the installed extension reads first) holds no rework and no news');
  const firstFlagged = all.findIndex((item) => item.kind !== '');
  assert.equal(firstFlagged, 305);
  assert.ok(all.slice(firstFlagged).every((item) => item.kind !== ''), 'after the first flagged item only flagged items follow');
  const speeds = (items) => items.map((item) => item.viewsPerHour);
  const cleanPart = all.slice(0, firstFlagged), flaggedPart = all.slice(firstFlagged);
  assert.deepEqual(speeds(cleanPart), [...speeds(cleanPart)].sort((a, b) => b - a), 'originals and genre items are in one speed order');
  assert.deepEqual(speeds(flaggedPart), [...speeds(flaggedPart)].sort((a, b) => b - a), 'the flagged ones keep their speed order too');
  assert.equal(all.filter((item) => item.original).length, 5, 'a slow original is kept');
});
