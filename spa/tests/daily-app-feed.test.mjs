/*
 * 앱 첫 화면 「오늘의 홈판」 글감(2026-12-28 사장님 "각도를 여러 개로 쪼개서 보여 주고, 바로 발행하기를 누르면
 * 키워드 · 지시문 · 카테고리가 알아서 들어가게"). 앱은 이 파일만 읽으므로, 빠지거나 섞이면 안 되는 것을 여기서 잠근다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLoader } from './helpers/load-ts.mjs';
import { writeAppFeed } from '../scripts/build-homefeed-app.mjs';

const load = createLoader();
const { buildAppFeed, APP_GROUPS, GUIDE_LIMIT } = load('../../src/lib/homeAppFeed.ts');
const { keywordFromPack } = load('../../src/lib/homeAppKeyword.ts');
const { namedTopic, BENCHMARK_TOPICS } = load('../../src/lib/homefeedTopic.mjs');

const NOW = Date.parse('2026-12-28T03:00:00Z'), HOUR = 3600_000;
const BLOG = 'https://blog.naver.com/someone/223', NEWS = 'https://news.example/1';
const angle = (kind, titles, more = {}) => ({ kind, why: `${kind} 이야기는 덜 나왔다`, search: '', keyword: '', photo: '청첩장을 든 두 사람', titles, facts: [{ text: '김광규가 새벽 4시에 문자를 보냈다', url: BLOG }, { text: '허경환은 내년 봄 결혼한다', url: NEWS }], ...more });
const packOf = (over = {}) => ({ topic: '방송', seen: '허경환이 예비신부를 공개했다', avoid: ['신혼집 위치를 캐는 글'], hooks: [{ word: '새벽 4시 문자', text: '문자가 왔다', url: BLOG }], angles: [angle('옆 사람', ['새벽 4시에 온 김광규 문자.. 허경환 결혼 소식'], { keyword: '허경환 결혼 김광규' })], ...over });
const card = (id, over = {}) => ({ id, keyword: '미우새 허경환', title: '남의 블로그 제목 허경환 결혼', category: '연예', status: 'review-now', recommended: true, priority: 90, publishedAt: new Date(NOW - 5 * HOUR).toISOString(), capturedAt: new Date(NOW - HOUR).toISOString(), why: ['6개 채널에서 확인됐습니다.'], sources: [{ id: 's', name: 'n', platform: 'naver-blog', url: `${BLOG}${id}`, title: '남의 블로그 제목 허경환 결혼', summary: '요약' }], ...over });
const feedOf = (cards, packs, now = NOW) => buildAppFeed({ schemaVersion: 1, status: 'fresh', generatedAt: new Date(NOW).toISOString(), sources: [], candidates: cards }, { packs }, now);
const row = (id, pack = packOf()) => ({ id, urls: [], pack, at: new Date(NOW).toISOString() });

test('각도마다 제목 · 찾을 말 · 지시문이 있고, 앱의 분야 이름이 정해져 있다', () => {
    const { stories: [story] } = feedOf([card('a')], [row('a')]);
    assert.equal(story.group, '연예·방송'); assert.equal(story.field, '방송'); assert.equal(story.angles[0].keyword, '허경환 결혼 김광규');
    const { guide } = story.angles[0];
    for (const head of ['[소재]', '[이 글의 각도]', '[찾아 둔 사실]', '[본문 차례]', '[넣지 않을 것]', '[사진]']) assert.ok(guide.includes(head), head);
    assert.match(guide, /- 허경환은 내년 봄 결혼한다\n아래는 블로그에서 본 말입니다\. 기사나 공식 자료와 어긋나면 뺍니다\.\n- 김광규가/);
    assert.ok(guide.length <= GUIDE_LIMIT);
});

test('남의 제목과 주소는 앱으로 나가지 않는다', () => {
    const out = JSON.stringify(feedOf([card('a')], [row('a')]));
    assert.doesNotMatch(out, /남의 블로그 제목|https?:|blog\.naver\.com|someone/);
});

test('각도가 없는 카드, 이틀 지난 글, 죽음과 범죄를 다룬 글은 뺀다', () => {
    const old = card('old', { publishedAt: new Date(NOW - 49 * HOUR).toISOString() }), grave = card('grave', { title: '허경환 지인 사망 비보', homeTitles: [] });
    const { stories } = feedOf([card('a'), card('none'), old, grave], [row('a'), row('old', packOf({ angles: [angle('돈과 값', ['다른 제목 허경환 하나'], { keyword: 'x y' })] })), row('grave', packOf({ seen: '허경환 지인이 숨졌다', angles: [angle('돈과 값', ['또 다른 제목 허경환'], { keyword: 'x y' })] }))]);
    assert.deepEqual(stories.map((story) => story.id), ['a']);
});

test('한 번에 발행되는 제목이라, 겪은 척하거나 한 사람의 눈대중 숫자에 기댄 제목은 싣지 않는다', () => {
    const facts = [{ text: '일요일 저녁 관객은 글쓴이까지 15명이 안 되는 듯했다', url: BLOG }, { text: '하루 33만 명대가 봤다', url: BLOG }, { text: '요금은 7,000원이다', url: NEWS }];
    const titlesOf = (titles) => feedOf([card('a')], [row('a', packOf({ angles: [angle('옆 사람', titles, { facts, keyword: '서천 극장' })] }))]).stories[0]?.angles[0].titles;
    assert.deepEqual([...titlesOf(['관객 15명도 안 됐다.. 서천 극장', '하루 33만 명이 본 영화, 서천에선 7,000원'])], ['하루 33만 명이 본 영화, 서천에선 7,000원']);
    assert.equal(titlesOf(['하루 33만 명이 본 어벤져스, 나는 한적한 서천 극장에서 봤다', '코스트코 키레토 레몬 빈속에 마셨더니']), undefined);
    // Someone else's words and a look at a photo are not a claim of one's own.
    for (const kept of ['“나는 결혼도 관심이 없고” 했던 가비가 샀다는 집', '혜리 갈색 가디건 사진 다시 보니', '이예담, 팀 끝나고 어디로 갔나 봤더니']) assert.deepEqual([...titlesOf([kept])], [kept]);
});

test('같은 제목이 두 번 나오지 않고, 많이 잡힌 새 글이 앞에 선다', () => {
    const other = (title) => packOf({ angles: [angle('돈과 값', [title], { keyword: '허경환 결혼' })] });
    const { stories } = feedOf([
        card('twin'), card('a', { publishedAt: new Date(NOW - 2 * HOUR).toISOString() }),
        card('late', { publishedAt: new Date(NOW - 30 * HOUR).toISOString() }), card('plain', { recommended: false }),
    ], [row('twin'), row('a'), row('late', other('허경환 결혼식 값은 얼마')), row('plain', other('허경환 신혼집 이야기'))]);
    assert.deepEqual(stories.map((story) => [story.id, story.tier]), [['a', 0], ['late', 1], ['plain', 2]]);
});

test('추천에 들지 못한 글은 칸이 비었을 때만 다섯 개까지 채운다', () => {
    const cards = Array.from({ length: 9 }, (_, i) => card(`p${i}`, { recommended: i < 2 }));
    const packs = cards.map((item, i) => row(item.id, packOf({ angles: [angle('돈과 값', [`허경환 이야기 ${i}번째`], { keyword: '허경환 결혼' })] })));
    assert.equal(feedOf(cards, packs).stories.length, 5);
});

test('왜 골랐는지는 잰 것만 짧게 적고, 점수나 확률은 없다', () => {
    const why = ['6개 채널에서 확인됐습니다.', '공개 반응이 이전 수집보다 늘었습니다.'];
    const feed = feedOf([card('a', { why })], [row('a')]);
    assert.deepEqual([...feed.stories[0].signs], ['6곳이 다룸', '반응이 늘고 있음']);
    assert.doesNotMatch(JSON.stringify(feed), /확률|점수|노출\s*(?:됩니다|보장)/);
});

test('찾을 말이 없던 예전 묶음은 우리 제목에서 이름을 꺼내 쓴다', () => {
    const pack = { seen: '박동원이 두산으로 옮겼다', hooks: [], avoid: [], at: '', angles: [angle('돈과 값', ['50억 박동원 보낸 LG가 받을 돈'], { facts: [{ text: '박동원의 계약은 50억이다', url: NEWS }] })] };
    assert.match(keywordFromPack(pack, pack.angles[0]), /박동원/);
});

test('묶음이 적은 분야 이름이 카드의 분야를 바로잡고, 모든 분야가 앱 첫 화면 칸에 들어간다', () => {
    assert.equal(namedTopic('스포츠', '사회'), '스포츠'); assert.equal(namedTopic('패션·미용', '뷰티'), '뷰티'); assert.equal(namedTopic('방송', '나는 솔로'), '나는 솔로');
    assert.equal(namedTopic('없는 분야', '연예'), '');
    const covered = APP_GROUPS.flatMap(([, topics]) => [...topics]);
    for (const topic of BENCHMARK_TOPICS) assert.ok(covered.includes(topic), topic);
    const { stories: [story] } = feedOf([card('a', { category: '사회' })], [row('a', packOf({ topic: '스포츠' }))]);
    assert.equal(story.group, '스포츠·게임'); assert.equal(story.field, '스포츠');
});

test('배포 때 도는 스크립트가 같은 규칙으로 파일을 쓴다', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'app-feed-')), board = join(dir, 'b.json'), packs = join(dir, 'p.json'), out = join(dir, 'data/homefeed-app.json');
    writeFileSync(board, JSON.stringify({ schemaVersion: 1, status: 'fresh', generatedAt: new Date(NOW).toISOString(), sources: [], candidates: [card('a')] }));
    writeFileSync(packs, JSON.stringify({ packs: [row('a')] }));
    await writeAppFeed({ board, packs, out, now: NOW });
    const saved = JSON.parse(readFileSync(out, 'utf8'));
    assert.equal(saved.schemaVersion, 1); assert.equal(saved.stories[0].id, 'a');
});
