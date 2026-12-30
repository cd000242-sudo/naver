// 공지사항 / 최근 소식 as reading pages (2026-12-26): the published list is drawn at once, the server's answer is laid over it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { createLoader, fakeBrowser, restoreBrowser } from './helpers/load-ts.mjs';
import { dayLabel, describeNotice, groupByDay, isRecent, latestVersions, mergeRows, noticeKinds, plainExcerpt, readArchive } from '../src/lib/boardArchive.mjs';
import { plainBlocks } from '../src/lib/plainBlocks.mjs';

const require = createRequire(import.meta.url);
const NOW = Date.parse('2026-12-26T12:00:00+09:00');
const row = (id, createdAt, extra = {}) => ({ id, board: 'news', title: `제목 ${id}`, excerpt: `요약 ${id}`, nickname: '리더남', isOperator: true, createdAt, ...extra });
const hour = (n) => new Date(NOW - n * 3600000).toISOString();
const ids = (rows) => rows.map((one) => one.id);

test('the list file: damaged rows, other boards and foreign picture addresses are left out; newest first', () => {
    const picture = { s: '/post-img/a-s.webp', m: '/post-img/a-m.webp', w: 800, h: 500 };
    const found = readArchive({ posts: [row('old', hour(9)), null, 5, row('../x', hour(1)), row('f', hour(1), { board: 'free' }), row('bad', 'yesterday'), row('new', hour(1), { picture }), row('evil', hour(2), { picture: { ...picture, s: 'https://evil.kr/a.webp' } })] });
    assert.deepEqual(found.map((one) => one.raw.id), ['new', 'evil', 'old']);
    assert.deepEqual(found.map((one) => one.picture), [picture, null, null]);
    for (const value of [null, undefined, [], 'x', { posts: 'x' }]) assert.deepEqual(readArchive(value), []);
});

test('merging: the server wins, a removed post leaves, older published posts stay, nothing is doubled', () => {
    const known = [row('a', hour(1)), row('gone', hour(2)), row('b', hour(3)), row('c', hour(9))];
    const fresh = [row('n', hour(0)), row('a', hour(1), { title: '고친 제목' }), row('b', hour(3))];
    assert.deepEqual(ids(mergeRows({ fresh: null, known })), ['a', 'gone', 'b', 'c']);
    assert.deepEqual(ids(mergeRows({ fresh: [], known, totalPages: 1 })), ['a', 'gone', 'b', 'c'], 'an answer without rows does not empty the page');
    const merged = mergeRows({ fresh, known, totalPages: 2 });
    assert.deepEqual(ids(merged), ['n', 'a', 'b', 'c']);
    assert.equal(merged[1].title, '고친 제목');
    assert.deepEqual(ids(mergeRows({ fresh, known, totalPages: 1 })), ['n', 'a', 'b'], 'one page is the whole board');
    assert.deepEqual(ids(mergeRows({ fresh, known, firstPage: false, totalPages: 0 })), ['n', 'a', 'gone', 'b', 'c'], 'saved rows never take one away');
});

test('a notice is filed under the program named before the dash, with its version', () => {
    assert.deepEqual(describeNotice('Better Life Naver v2.11.449 — 두 문단'), { id: 'naver', label: 'Better Life Naver', version: '2.11.449', title: '두 문단' });
    assert.equal(describeNotice('맥 버전 업데이트 — Better Life Naver v2, Orbit v3').id, 'general');
    assert.equal(describeNotice('무료강의 5화 실습 자료 — 엑셀').id, 'lecture');
    const rows = ['Orbit v3.1 — 새것', 'Orbit v3.0 — 옛것', 'LEWORD — 버전 없음', '안내'].map((title) => ({ title }));
    assert.deepEqual(noticeKinds(rows).map((kind) => [kind.id, kind.count]), [['orbit', 2], ['leword', 1], ['general', 1]]);
    assert.deepEqual(latestVersions(rows).map((one) => [one.id, one.version]), [['orbit', '3.1']]);
});

test('dates follow Korea, last year shows its year, and one day stands under one date', () => {
    assert.equal(dayLabel('2026-12-25T15:30:00.000Z', NOW), '12월 26일');
    assert.equal(dayLabel('2025-12-25T03:00:00.000Z', NOW), '2025년 12월 25일');
    assert.equal(dayLabel('x', NOW), '');
    assert.ok(isRecent(hour(20), NOW) && !isRecent(hour(80), NOW));
    assert.deepEqual(groupByDay([row('a', hour(1)), row('b', hour(2)), row('c', hour(30))], NOW).map((group) => [group.day, group.weekday, group.rows.length]), [['12월 26일', '토요일', 2], ['12월 25일', '금요일', 1]]);
    assert.equal(plainExcerpt('안녕하세요. 리더남입니다 😊 본론'), '본론');
});

test('a summary is whole sentences only, the same from the published file and from the server, which cuts anywhere', () => {
    const two = '연말에는 새 기능보다 "언제까지"가 더 중요합니다. 12월에 나온 공지에서 날짜가 정해진 것만 모아 가까운 순서로 정리했습니다.';
    assert.equal(plainExcerpt(`${two} 날짜는 모두 한국 시간 기준이며, 각 회사 공지에서 직접 확인했습니다. 3줄 요약 12월 31일까지는 Copi…`), two);
    assert.equal(plainExcerpt(`안녕하세요. 리더남입니다 😊 ${two} 날짜는 모두 한국 시간 기준이며, 각 회사 공지에서 직접`), two);
    assert.equal(plainExcerpt('이 비율이 2.2%로 내려갑니다. 3줄 요약 소득세가 3%에서'), '이 비율이 2.2%로 내려갑니다.');
    assert.equal(plainExcerpt('가'.repeat(120)), `${'가'.repeat(90)}…`);
    assert.equal(plainExcerpt(undefined), '');
});

test('a plain notice becomes headings, lists and paragraphs; a list that starts at 2 keeps its number', () => {
    assert.deepEqual(plainBlocks('첫 줄\n둘째 줄\n\n■ 제목\n• 가\n• 나\n2. 둘\n3. 셋'), [
        { t: 'p', lines: ['첫 줄', '둘째 줄'] }, { t: 'h', x: '제목' }, { t: 'ul', items: ['가', '나'] }, { t: 'ol', start: 2, items: ['둘', '셋'] }]);
    assert.deepEqual(plainBlocks(''), []);
});

const FEED = { status: 'loading', refreshing: true, stale: false, pinned: [], posts: [], total: 0, totalPages: 0, message: '', code: '', counts: {}, config: null, weekly: [] };
function draw(props, archive) {
    fakeBrowser();
    try {
        const load = createLoader();
        if (archive) load('../../src/lib/useBoardArchive.ts').seedArchive({ posts: archive });
        const List = load('../../src/components/community/reading/ReadingList.tsx').default;
        const { normalizePosts } = load('../../src/lib/communityData.ts');
        const { MemoryRouter } = require('react-router-dom');
        const feed = { ...FEED, ...props.feed, posts: normalizePosts(props.feed?.posts ?? []), pinned: normalizePosts(props.feed?.pinned ?? []) };
        return renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: ['/community'] },
            createElement(List, { page: 1, hrefOf: (post) => `/${post.board}/${post.id}`, now: NOW, ...props, feed })));
    } finally { restoreBrowser(); }
}
const count = (html, find) => (html.match(find) ?? []).length;

test('최근 소식 before any server answer: one big post, nine picture cards, then plain titles and what is left', () => {
    const picture = { s: '/post-img/a-s.webp', m: '/post-img/a-m.webp', w: 800, h: 500 };
    const html = draw({ board: 'news' }, Array.from({ length: 24 }, (_, n) => row(`p${n}`, hour(n), n ? {} : { picture })));
    assert.equal(count(html, /class="rd-lead"/g), 1);
    assert.equal(count(html, /class="rd-card"/g), 9);
    assert.equal(count(html, /class="rd-line"/g), 10);
    assert.match(html, /지난 소식 더 보기 <em>4개 남음/);
    assert.match(html, /<img src="\/post-img\/a-s\.webp" srcSet="\/post-img\/a-s\.webp 480w, \/post-img\/a-m\.webp 960w"[^>]*width="800" height="500" loading="eager"/);
    assert.match(html, /<b>새 글<\/b>/);
    assert.doesNotMatch(html, /불러오는 중/);
});

test('공지사항: newest versions, buttons with counts, rows under their dates, files named, server text stays text', () => {
    const notice = (id, n, title, extra) => row(id, hour(n), { board: 'notice', notice: true, title, ...extra });
    const file = { id: `nf_${'ab'.repeat(16)}`, name: '실습.pdf', size: 1000 };
    const html = draw({ board: 'notice' }, [notice('nt_1', 1, 'Orbit v3.1 — <img src=x onerror=alert(1)>'), notice('nt_2', 2, '무료강의 5화 자료', { attachments: [file] }), notice('nt_3', 40, 'Orbit v3.0 — 옛것', { badge: 'important' })]);
    assert.match(html, /Orbit 최신<\/small><span><b>v3\.1<\/b>/);
    assert.match(html, /aria-pressed="true">전체 <em>3<\/em>/);
    assert.equal(count(html, /class="rd-day"/g), 2);
    assert.match(html, /등록일<\/span><span>구분<\/span><span>버전<\/span><span>공지 제목/);
    assert.match(html, /class="rd-about" data-kind="orbit">Orbit<\/span><span class="rd-version">v3\.1/);
    assert.equal(count(html, /class="rd-version"/g), 3);
    assert.doesNotMatch(draw({ board: 'notice', feed: { status: 'ready' } }, []), /공지 제목/);
    assert.match(html, /자료 1개 받기/);
    assert.match(html, /<em class="rd-must">중요<\/em>/);
    assert.doesNotMatch(html, /<img src="?x/);
});

test('a slow or failing server: the published titles stay and say so; without them the reason and a skeleton appear', () => {
    const failed = { status: 'error', message: '연결이 늦어요', reload() {} };
    const kept = draw({ board: 'news', feed: failed }, [row('p1', hour(1))]);
    assert.match(kept, /저장된 목록이에요/);
    assert.match(kept, /제목 p1/);
    assert.match(draw({ board: 'news', feed: failed }), /연결이 늦어요/);
    assert.match(draw({ board: 'news' }), /불러오는 중이에요/);
    assert.match(draw({ board: 'news', feed: { status: 'ready' } }, []), /아직 올라온 글이 없어요/);
});

test('only an owner sees 숨김 and 신고 N, and a post that is being sent stays on top with its state', () => {
    const posts = [row('p1', hour(1), { hidden: true, openReports: 2 })];
    const feed = { status: 'ready', posts, totalPages: 1 };
    assert.doesNotMatch(draw({ board: 'news', feed }, []), /숨김|신고 2/);
    assert.match(draw({ board: 'news', feed, moderator: true }, []), /숨김.*신고 2/);
});

function article(raw, state) {
    fakeBrowser({ 'community-post': { ok: false, code: 'X', message: '' } });
    try {
        const load = createLoader();
        const { seedPublished } = load('../../src/lib/publishedPost.ts');
        if (state !== 'unknown') seedPublished(raw);
        const Detail = load('../../src/components/community/GuestPostDetail.tsx').default;
        const { StaticRouter } = require('react-router-dom/server');
        const { boardList } = load('../../src/lib/communityModel.mjs');
        return renderToStaticMarkup(createElement(StaticRouter, { location: '/news/p1' }, createElement(Detail, { id: raw.id, boards: boardList(null), boardId: raw.board, hrefOf: (post) => `/${post.board}/${post.id}`, onBlocked() {} })));
    } finally { restoreBrowser(); }
}

test('a published post is drawn whole before the server answers: picture with its size, summary box, what to read next', () => {
    const body = JSON.stringify({ v: 1, blocks: [{ t: 'h', l: 2, c: [{ x: '3줄 요약' }] }, { t: 'ol', items: [[{ x: '하나' }]] }, { t: 'img', id: 'pic1', alt: '화면' }, { t: 'p', c: [{ x: '끝' }] }] });
    const raw = { ...row('p1', hour(1)), format: 'rich', body, pictures: { pic1: { src: '/post-img/p1-pic1.jpg', width: 800, height: 450 } }, near: [row('p2', hour(5), { picture: { s: '/post-img/b-s.webp', m: '/post-img/b-m.webp', w: 8, h: 5 } })] };
    const html = article(raw);
    assert.match(html, /<section class="cm-sum"><h2>3줄 요약<\/h2><ol>/);
    assert.match(html, /<img src="\/post-img\/p1-pic1\.jpg" alt="화면" width="800" height="450"/);
    assert.match(html, /이어서 볼 소식.*href="\/news\/p2".*b-s\.webp/s);
    assert.match(article(raw, 'unknown'), /본문을 불러오는 중이에요/);
});

test('reading pages do not fetch the music player until the button is pressed; other pages are as before', () => {
    const fs = require('node:fs');
    const read = (name) => fs.readFileSync(new URL(`../src/components/${name}`, import.meta.url), 'utf8');
    const quiet = new RegExp(/const quietMusic = \/(.+)\/\.test/.exec(read('Layout.tsx'))[1]);
    for (const address of ['/community', '/community.html', '/news', '/news/p_1', '/notice/nt_1', '/tips']) assert.ok(quiet.test(address), address);
    for (const address of ['/', '/leword', '/pricing', '/communityx', '/newsroom']) assert.ok(!quiet.test(address), address);
    const player = read('MusicPlayer.tsx');
    assert.match(player, /if \(onDemand \|\| isOffThisSession\(\)\) return;/);
    assert.match(player, /preload=\{onDemand \? 'none' : undefined\}/);
});
