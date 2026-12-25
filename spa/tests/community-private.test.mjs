// 비공개 글 (2026-12-25): the checkbox of the write form, the row and the page others get, and what is sent and saved.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { createLoader, fakeBrowser, restoreBrowser } from './helpers/load-ts.mjs';
import { VIEW, feedReply, raw, member, withFeed } from './helpers/feed-fixtures.mjs';

const require = createRequire(import.meta.url);
const COVER = { title: '비공개글입니다', excerpt: '', isPrivate: true, locked: true, views: 0, likes: 0, comments: 0 };

function render(file, props, exportName = 'default') {
    fakeBrowser();
    try {
        const Component = createLoader()(file)[exportName];
        const { MemoryRouter } = require('react-router-dom');
        return renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: ['/community'] }, createElement(Component, props)));
    } finally { restoreBrowser(); }
}
const model = createLoader()('../../src/lib/communityModel.mjs');
const { normalizePost } = createLoader()('../../src/lib/communityData.ts');
const { reportAction } = createLoader()('../../src/lib/communityReport.mjs');
const known = model.boardList({ boards: [{ id: 'free', writeRole: 'member', allowPrivate: true }, { id: 'qna', writeRole: 'member' }] });
const form = (props) => render('../../src/components/community/PostWriteForm.tsx', { boards: known, defaultBoard: 'free', profile: member(), onDone() {}, onCancel() {}, ...props });
const list = (...posts) => render('../../src/components/community/PostList.tsx', {
    title: '자유게시판', boardId: 'free', boards: known, pinned: [], posts: posts.map(normalizePost), total: posts.length, page: 1, totalPages: 1, sort: 'latest',
    onVisit() {}, onReport() {}, reportMode: (post) => reportAction(post, member()),
});

test('the checkbox is on the boards the SERVER names, never by the page alone (an older server would publish the post)', () => {
    assert.match(form({}), /type="checkbox" name="private"/);
    assert.match(form({}), /비공개로 올리기/);
    assert.doesNotMatch(form({ defaultBoard: 'qna' }), /name="private"/);
    assert.doesNotMatch(form({ boards: model.boardList(null) }), /name="private"/, 'settings not read yet, or an older server');
});

test('editing keeps the state of the post', () => {
    const editing = (isPrivate) => form({ editing: normalizePost(raw('p1', 'free', { mine: true, isPrivate, body: '글' })) });
    assert.match(editing(true), /name="private" checked=""/);
    assert.doesNotMatch(editing(false), /name="private" checked/);
});

test('others: the row says 비공개글입니다, is no link and has no report menu', () => {
    const html = list(raw('p1', 'free', COVER));
    assert.match(html, /비공개글입니다/);
    assert.doesNotMatch(html, /post=p1/);
    assert.doesNotMatch(html, /신고/);
    assert.equal(reportAction(normalizePost(raw('p1', 'free', COVER)), member()), 'hidden');
});

test('the writer and the operator: the real title with a 비공개 mark, and it opens', () => {
    const html = list(raw('p1', 'free', { title: '제 고민입니다', isPrivate: true, mine: true }));
    assert.match(html, /제 고민입니다/);
    assert.match(html, /cm-private-chip/);
    assert.match(html, /post=p1/);
    assert.doesNotMatch(list(raw('p2', 'free')), /cm-private-chip/);
});

test('a visitor who opens the address of a private post gets the cover, not an empty post', () => {
    const page = fs.readFileSync(new URL('../src/components/community/GuestPostDetail.tsx', import.meta.url), 'utf8');
    assert.match(page, /if \(post\.locked\) return <PrivateCard back=\{back\} \/>;/);
    assert.match(render('../../src/components/community/PrivatePost.tsx', { back: '/community?board=free' }, 'PrivateCard'), /비공개글입니다/);
});

test('a private post has no share button; an open one of mine has', () => {
    const view = (extra) => render('../../src/components/community/PostView.tsx', {
        post: normalizePost(raw('p1', 'free', { mine: true, body: '글', ...extra })), boards: known, onLike() {}, onReport() {}, onEdit() {}, onDelete() {}, onVisit() {}, onShare() {},
    });
    assert.doesNotMatch(view({ isPrivate: true }), />공유</);
    assert.match(view({ isPrivate: true }), /cm-private-chip/);
    assert.match(view({}), />공유</);
});

test('what goes to the server: `private` only from a board that has the checkbox', async () => {
    await withFeed({ 'community-post-write': { ok: true }, 'community-post-update': { ok: true } }, async ({ browser, api }) => {
        await api.boardApi.writePost({ board: 'free', title: 't', body: 'b', isPrivate: true });
        await api.boardApi.writePost({ board: 'free', title: 't', body: 'b', isPrivate: false });
        await api.boardApi.writePost({ board: 'qna', title: 't', body: 'b' });
        await api.boardApi.updatePost('p1', { title: 't', body: 'b', promo: false, isPrivate: false });
        assert.deepEqual(browser.calls.map((call) => call.private), [true, false, undefined, false]);
        assert.equal('private' in browser.calls[2], false);
    });
});

test('the row that is still being sent already wears the mark', () => {
    const { newOutboxEntry } = createLoader()('../../src/lib/communityPostOutbox.ts');
    const author = { nickname: '이웃', avatarKey: '', grade: null, isOperator: false };
    assert.equal(newOutboxEntry({ board: 'free', title: 't', body: 'b', isPrivate: true }, author, 'r1').post.isPrivate, true);
    assert.equal(newOutboxEntry({ board: 'free', title: 't', body: 'b' }, author, 'r2').post.isPrivate, false);
});

test('the text of a private post is not kept in the browser, not even for the operator', async () => {
    await withFeed({ 'community-feed': feedReply({ posts: [raw('p1', 'free', { isPrivate: true, excerpt: '남에게 말 못 할 고민', body: '남에게 말 못 할 고민' })] }) }, async ({ feed, listStore }) => {
        const shown = await feed.loadCommunityFeed(VIEW);
        assert.equal(shown.bundle.posts[0].excerpt, '남에게 말 못 할 고민', 'the screen has it');
        assert.equal(listStore.entries().some(([, value]) => value.includes('고민')), false, 'the storage has not');
    });
});

test('pictures: a private one is asked for again with the login; an open one never sends it', async () => {
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60)]).toString('base64');
    await withFeed({}, async ({ load }) => {
        const sent = [];
        globalThis.fetch = async (url, init) => {
            const body = init?.body ? JSON.parse(init.body) : null;
            sent.push(body);
            const open = String(url).includes('postId=p_open');
            const answer = open || body?.communityToken ? { ok: true, mime: 'image/jpeg', data: jpeg } : { ok: false, code: 'NOT_FOUND' };
            return { ok: true, status: 200, text: async () => JSON.stringify(answer) };
        };
        const { fetchPostImage } = load('../../src/lib/communityPostImage.ts');
        assert.equal((await fetchPostImage('p_open', 'pic1')).ok, true);
        assert.deepEqual(sent, [null], 'one plain request, no login in it');
        assert.equal((await fetchPostImage('p_mine', 'pic1')).ok, true);
        assert.deepEqual([sent.length, sent[2].postId, sent[2].communityToken], [3, 'p_mine', 'ct_member_secret']);
    });
    await withFeed({}, async ({ load }) => {
        let calls = 0;
        globalThis.fetch = async () => { calls += 1; return { ok: true, status: 200, text: async () => '{"ok":false,"code":"NOT_FOUND"}' }; };
        assert.equal((await load('../../src/lib/communityPostImage.ts').fetchPostImage('p_mine', 'pic1')).ok, false);
        assert.equal(calls, 1, 'a visitor has no login to ask with');
    }, null);
});
