// Every board's first page comes with one answer (2026-12-25), so the next tab draws without waiting for the server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { VIEW, feedReply, member, raw, withFeed } from './helpers/feed-fixtures.mjs';

const page = (...posts) => ({ pinned: [], posts, total: posts.length, totalPages: 1 });
const at = (board) => ({ board, sort: 'latest', page: 1 });
const pages = { notice: page(raw('nt_9', 'notice')), news: page(raw('n1', 'news')), qna: page(raw('q1', 'qna'), raw('q2', 'qna')), greeting: page() };

test('one answer of a member keeps every board it carried: the next tab has its rows before any call', async () => {
    await withFeed({ 'community-feed': feedReply({ boardPages: pages }) }, async ({ browser, feed }) => {
        await feed.loadCommunityFeed(VIEW);
        assert.equal(browser.calls.length, 1);
        assert.equal(browser.calls[0].withBoards, true, 'the first read asks for all of them');
        assert.deepEqual(feed.peekCommunityFeed(at('qna')).bundle.posts.map((post) => post.id), ['q1', 'q2']);
        assert.equal(feed.peekCommunityFeed(at('notice')).bundle.posts[0].notice, true);
        assert.deepEqual(feed.peekCommunityFeed(at('greeting')).bundle.posts, [], 'an empty board is known to be empty');
        assert.equal(feed.peekCommunityFeed(at('free')), null, 'a board that did not come is not made up');
        assert.equal(feed.peekCommunityFeed(at('qna')).bundle.counts.free, 1, 'the side counts come along');
        assert.deepEqual(feed.peekCommunityFeed(at('qna')).bundle.weekly.map((post) => post.id), ['w1'], 'so do the settings and the weekly top');
        assert.equal(feed.findKnownPost('q2').title, '제목 q2', 'a post of another board is known to the detail page');
    });
});

test('the other boards are asked for once in a while, not with every tab', async () => {
    await withFeed({ 'community-feed': (body) => feedReply({ board: body.board, ...(body.withBoards ? { boardPages: pages } : {}) }) }, async ({ browser, feed, session }) => {
        await feed.loadCommunityFeed(VIEW);
        await feed.loadCommunityFeed(at('qna'));
        await feed.loadCommunityFeed({ ...at('qna'), page: 2 });
        assert.deepEqual(browser.calls.map((call) => call.withBoards === true), [true, false, false]);
        session.clearCommunitySession();
        session.saveCommunitySession(session.toCommunitySession(member()));
        await feed.loadCommunityFeed(at('qna'));
        assert.equal(browser.calls.at(-1).withBoards, true, 'a logout emptied the lists, so they are asked for again');
    });
});

test('an older server sends no boardPages: the list works as before and nothing is saved for the other boards', async () => {
    await withFeed({ 'community-feed': feedReply() }, async ({ browser, feed }) => {
        const result = await feed.loadCommunityFeed(VIEW);
        assert.equal(result.ok, true);
        assert.equal(feed.peekCommunityFeed(at('qna')), null);
        assert.equal(browser.calls.length, 1);
    });
});

test('an answer that arrives after a logout is not saved for anybody', async () => {
    await withFeed({}, async ({ feed, session, listStore }) => {
        let release;
        globalThis.fetch = () => new Promise((resolve) => { release = () => resolve({ text: async () => JSON.stringify(feedReply({ boardPages: pages })) }); });
        const pending = feed.loadCommunityFeed(VIEW);
        session.clearCommunitySession();
        release();
        await pending;
        assert.deepEqual(listStore.keys(), []);
    });
});

test('a visitor: the other open board is read from the edge copy behind the first list, and only once', async () => {
    await withFeed({ 'community-feed': (body) => feedReply({ profile: null, board: body.board, posts: [raw(`x_${body.board}`, body.board)] }) }, async ({ browser, feed }) => {
        await feed.loadCommunityFeed(at('notice'));
        assert.equal(browser.calls[0].withBoards, undefined, 'a visitor does not ask for boards that need a login');
        assert.equal(await feed.warmOtherBoards(at('notice')), true);
        assert.deepEqual(browser.calls.map((call) => call.board), ['notice', 'news']);
        assert.match(browser.urls[1], /edge/, 'never Apps Script');
        assert.equal('communityToken' in browser.calls[1], false);
        assert.deepEqual(feed.peekCommunityFeed(at('news')).bundle.posts.map((post) => post.id), ['x_news']);
        assert.equal(await feed.warmOtherBoards(at('news')), false, 'not again a moment later');
        assert.equal(browser.calls.length, 2);
    }, null);
});

test('a member never sees the lists saved for a visitor', async () => {
    await withFeed({ 'community-feed': feedReply({ profile: null }) }, async ({ feed, session }) => {
        await feed.loadCommunityFeed(VIEW);
        assert.notEqual(feed.peekCommunityFeed(VIEW), null);
        session.saveCommunitySession(session.toCommunitySession(member()));
        assert.equal(feed.peekCommunityFeed(VIEW), null);
    }, null);
});
