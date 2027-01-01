// Every board's first page comes with one answer (2026-12-25), so the next tab draws without waiting for the server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { VIEW, feedReply, member, raw, withFeed } from './helpers/feed-fixtures.mjs';

const page = (...posts) => ({ pinned: [], posts, total: posts.length, totalPages: 1 });
const at = (board) => ({ board, sort: 'latest', page: 1 });
const pages = { notice: page(raw('nt_9', 'notice')), news: page(raw('n1', 'news')), qna: page(raw('q1', 'qna'), raw('q2', 'qna')), greeting: page() };

test('member snapshots cover the batch and Google separately, never another session, and expire', async () => {
    await withFeed({ 'community-feed': (body) => body.platform === 'google'
        ? feedReply({ board: 'promo', pinned: [], posts: [], total: 0 })
        : feedReply({ boardPages: pages }) }, async ({ feed, session, browser }) => {
        await feed.loadCommunityFeed(VIEW);
        assert.equal(feed.recentMemberPage(at('greeting')), true);
        assert.equal(feed.recentMemberPage({ ...at('qna'), page: 2 }), false);
        assert.equal(feed.recentMemberPage(at('greeting'), Date.now() + 61_000), false);
        await Promise.all([feed.prepareGooglePromo(), feed.prepareGooglePromo()]);
        await feed.prepareGooglePromo();
        assert.equal(browser.calls.length, 2);
        assert.equal(browser.calls[1].platform, 'google');
        assert.equal(feed.recentMemberPage({ ...at('promo'), platform: 'google' }), true);
        assert.equal(feed.recentMemberPage(at('promo')), false);
        session.saveCommunitySession(session.toCommunitySession(member('member1', 'rotated')));
        assert.equal(feed.recentMemberPage(at('greeting')), false);
    });
});

test('Google warmup never takes the all-board batch from a delayed first view', async () => {
    await withFeed({ 'community-feed': (body) => feedReply({ board: body.board }) }, async ({ browser, feed }) => {
        await Promise.all([feed.prepareGooglePromo(), feed.loadCommunityFeed(at('notice'))]);
        assert.deepEqual(browser.calls.map((call) => [call.board, Boolean(call.withBoards)]), [['promo', false], ['notice', true]]);
    });
});

test('a forced screen reload invalidates in-flight preloads even for other keys', async () => {
    await withFeed({ 'community-feed': (body) => feedReply(body.board === 'all' ? { boardPages: pages } : { board: body.board }) }, async ({ feed }) => {
        const before = feed.loadCommunityFeed(VIEW);
        const after = feed.loadCommunityFeed(at('notice'), undefined, true);
        assert.equal((await before).ok, false);
        assert.equal((await after).ok, true);
        assert.equal(feed.recentMemberPage(at('greeting')), false);
    });
});

test('visitors do not preload either members-only promo list', async () => {
    await withFeed({}, async ({ feed, browser }) => {
        await feed.prepareGooglePromo();
        assert.equal(browser.calls.length, 0);
    }, null);
});

test('rapid tab switches share a read and ask for all boards only once, but a reload reads again', async () => {
    await withFeed({ 'community-feed': (body) => feedReply({ board: body.board }) }, async ({ browser, feed }) => {
        await Promise.all([feed.loadCommunityFeed(VIEW), feed.loadCommunityFeed(at('qna')), feed.loadCommunityFeed(VIEW)]);
        assert.deepEqual(browser.calls.map((call) => [call.board, Boolean(call.withBoards)]), [['all', true], ['qna', false]]);
        await Promise.all([feed.loadCommunityFeed(VIEW), feed.loadCommunityFeed(VIEW, undefined, true)]);
        assert.equal(browser.calls.length, 4);
    });
});

test('a late reply from an earlier login cannot change the new profile or populate its lists', async () => {
    await withFeed({ 'community-feed': feedReply({ boardPages: pages }) }, async ({ feed, session }) => {
        const old = feed.loadCommunityFeed(VIEW);
        session.saveCommunitySession(session.toCommunitySession(member('other', 'other-token')));
        assert.equal((await old).ok, false);
        assert.equal(session.loadCommunitySession().userId, 'other');
        assert.equal(feed.peekCommunityFeed(at('qna')), null);
    });
});

test('a rejected menu request from a previous login cannot sign out the next reader', async () => {
    await withFeed({ 'community-feed': { ok: false, code: 'SESSION_INVALID' } }, async ({ feed, session }) => {
        const old = feed.loadCommunityFeed(at('news'));
        session.saveCommunitySession(session.toCommunitySession(member('other', 'other-token')));
        await old;
        assert.equal(session.loadCommunitySession()?.userId, 'other');
    });
});

test('the menu preload notifies a mounted tab and leaves a newer direct read alone', async () => {
    await withFeed({}, async ({ feed }) => {
        const replies = {};
        globalThis.fetch = (_, init) => new Promise((resolve) => {
            replies[JSON.parse(init.body).board] = (data) => resolve({ text: async () => JSON.stringify(feedReply(data)) });
        });
        const early = feed.loadCommunityFeed(at('news'));
        const seen = [];
        const stop = feed.onBoardPagesReady(() => seen.push(feed.peekCommunityFeed(at('qna')).bundle.posts[0].id));
        await new Promise((resolve) => setTimeout(resolve, 5));
        const active = feed.loadCommunityFeed(at('qna'));
        replies.qna({ board: 'qna', posts: [raw('latest', 'qna')] });
        await active;
        replies.news({ board: 'news', boardPages: pages });
        await early;
        stop();
        assert.deepEqual(seen, ['latest']);
        assert.equal(feed.peekCommunityFeed(at('greeting')).bundle.total, 0);
    });
});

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
