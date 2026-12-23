// The number next to 커뮤니티 in the top menu (2026-12-23): new posts + new comments since this device last opened the
// community; NEW! for a device that never did. It replaced a count of unread notices that reading never lowered ("5").
import test from 'node:test';
import assert from 'node:assert/strict';
import { FAKE_EDGE_URL, createLoader, fakeBrowser, restoreBrowser } from './helpers/load-ts.mjs';
import {
    COPY_DELAY_MS, addOwnComment, communityNews, describeNews, followDeletions, pickActivity, pickSeen, visitNow,
} from '../src/lib/communityNews.mjs';

const NOW = Date.parse('2026-12-23T18:00:00+09:00');
const HOUR = 60 * 60 * 1000;
const iso = (offset) => new Date(NOW + offset).toISOString();
const answer = (counts, commentTotal, newest = iso(-HOUR)) => ({ ok: true, counts, commentTotal, pinned: [], posts: [{ id: 'p1', board: 'free', createdAt: newest }], weeklyTop: [] });
const activity = (counts, comments, latest = NOW - HOUR) => ({ counts, comments, latest });
const seen = (counts, comments, at = NOW - 2 * HOUR) => ({ counts, comments, at });

test('visited before: the posts and comments that came in since, together', () => {
    const news = communityNews(activity({ free: 12, qna: 5 }, 33), seen({ free: 10, qna: 5 }, 30), NOW);
    assert.deepEqual(news, { posts: 2, comments: 3, fresh: false });
    assert.equal(describeNews(news), '새 글 2개 · 새 댓글 3개');
    assert.equal(describeNews({ posts: 0, comments: 1 }), '새 댓글 1개');
    assert.deepEqual(communityNews(activity({ free: 10 }, 30), seen({ free: 10 }, 30), NOW), { posts: 0, comments: 0, fresh: false }, 'nothing new, nothing shown');
});

test('never visited: no number, only "new" for a post of the last three days', () => {
    assert.deepEqual(communityNews(activity({ free: 12 }, 33, NOW - 2 * 24 * HOUR), null, NOW), { posts: 0, comments: 0, fresh: true });
    assert.equal(communityNews(activity({ free: 12 }, 33, NOW - 4 * 24 * HOUR), null, NOW).fresh, false);
    assert.deepEqual(communityNews(null, null, NOW), { posts: 0, comments: 0, fresh: false }, 'no answer, no mark');
});

test('a deleted post never hides a new one on another board, and never shows a negative number', () => {
    assert.deepEqual(communityNews(activity({ free: 8, qna: 6 }, 28), seen({ free: 10, qna: 5 }, 30), NOW), { posts: 1, comments: 0, fresh: false });
    const lowered = followDeletions(seen({ free: 10, qna: 5 }, 30), activity({ free: 8, qna: 6 }, 28), NOW);
    assert.deepEqual([lowered.counts, lowered.comments], [{ free: 8, qna: 5 }, 28], 'the memory follows, so the next post counts');
    const fresh = seen({ free: 10 }, 30, NOW - COPY_DELAY_MS + 1000);
    assert.equal(followDeletions(fresh, activity({ free: 8 }, 28), NOW), fresh, 'right after a visit a smaller number is only the late copy');
});

test('an older server (no comment total) and a board the last visit did not know are not counted as news', () => {
    assert.deepEqual(communityNews(pickActivity(answer({ free: 3 }, undefined)), seen({ free: 1 }, null), NOW), { posts: 2, comments: 0, fresh: false });
    assert.equal(communityNews(activity({ free: 3 }, 40), seen({ free: 3 }, null), NOW).comments, 0, 'the total appears for the first time');
    assert.equal(communityNews(activity({ free: 3, news: 50 }, 1), seen({ free: 3 }, 1), NOW).posts, 0);
});

test('the newest post time comes from the server when it sends one: a visitor cannot see every board', () => {
    assert.equal(pickActivity({ ...answer({ free: 1 }, 0, iso(-5 * HOUR)), newestAt: iso(-HOUR) }).latest, NOW - HOUR);
    assert.equal(pickActivity(answer({ free: 1 }, 0, iso(-5 * HOUR))).latest, NOW - 5 * HOUR);
});

test('the secret board is left out, damaged answers and damaged memory are ignored', () => {
    assert.deepEqual(pickActivity(answer({ free: 3, secret: 9 }, 1)).counts, { free: 3 });
    for (const bad of [null, 'x', { ok: false, counts: { free: 1 } }, { ok: true }, { ok: true, counts: { free: 'many' } }]) assert.equal(pickActivity(bad), null);
    for (const bad of [null, [], { at: 'x' }, { at: 1, counts: {} }]) assert.equal(pickSeen(bad), null);
});

test('a visit remembers the larger number: the screen may be ahead of the shared copy', () => {
    const visit = visitNow([activity({ free: 10 }, 30), activity({ free: 11 }, 32)], null, NOW);
    assert.deepEqual(visit, { counts: { free: 11 }, comments: 32, at: NOW });
    assert.deepEqual(visitNow([activity({ free: 10 }, 30)], visit, NOW + 1000).counts, { free: 11 }, 'a moment later the late copy does not lower it');
    assert.deepEqual(visitNow([activity({ free: 10 }, 30)], visit, NOW + COPY_DELAY_MS + 1).counts, { free: 10 });
    assert.equal(addOwnComment(visit).comments, 33);
    assert.equal(addOwnComment(null), null);
});

/** The store with a scripted edge; `Date.now` is a clock the test moves. */
async function withStore(run) {
    let reply = answer({ free: 10 }, 30);
    const browser = fakeBrowser({ 'community-feed': () => reply });
    const realNow = Date.now;
    let clock = NOW;
    Date.now = () => clock;
    try {
        await run({ browser, open: () => createLoader()('../../src/lib/communityNewsStore.ts'), serve: (next) => { reply = next; }, pass: (ms) => { clock += ms; } });
    } finally {
        Date.now = realNow;
        restoreBrowser();
    }
}
const shown = (store) => { const { activity: now, seen: last } = store.getNewsSnapshot(); return communityNews(now, last, Date.now()); };

test('the whole story: NEW! → open the community → nothing → 2 posts and 1 comment later "3" → open → nothing', async () => {
    await withStore(async ({ browser, open, serve, pass }) => {
        const store = open();
        await store.loadCommunityNews();
        assert.equal(shown(store).fresh, true);
        assert.deepEqual(browser.urls.map((url) => url.startsWith(FAKE_EDGE_URL)), [true], 'the edge only, once');
        assert.ok(!JSON.stringify(browser.calls).includes('Token'), 'no login is sent');

        store.openCommunityVisit()();
        assert.deepEqual(shown(store), { posts: 0, comments: 0, fresh: false });

        pass(HOUR);
        serve(answer({ free: 12 }, 31));
        await store.loadCommunityNews();
        assert.deepEqual(shown(store), { posts: 2, comments: 1, fresh: false });

        const reopened = open(); // a reload of the page reads the same memory
        await reopened.loadCommunityNews();
        assert.deepEqual(shown(reopened), { posts: 2, comments: 1, fresh: false });
        assert.equal(browser.calls.length, 2, 'the reload reused the numbers of a moment ago');

        const leave = reopened.openCommunityVisit();
        assert.deepEqual(shown(reopened), { posts: 0, comments: 0, fresh: false });
        pass(HOUR);
        serve(answer({ free: 13 }, 31));
        await reopened.loadCommunityNews();
        assert.equal(shown(reopened).posts, 0, 'arriving while the community is open is seen');
        leave();
    });
});

test('what the community screen received counts as seen, and my own comment is not news', async () => {
    await withStore(async ({ open, serve, pass }) => {
        const store = open();
        await store.loadCommunityNews();
        const leave = store.openCommunityVisit();
        store.noteScreenAnswer(answer({ free: 11 }, 30)); // the member's own list is newer than the shared copy
        store.noteOwnComment();
        leave();
        pass(3 * 60 * 1000);
        serve(answer({ free: 11 }, 31));
        await store.loadCommunityNews();
        assert.deepEqual(shown(store), { posts: 0, comments: 0, fresh: false });
    });
});

test('a silent or refusing edge leaves the menu without a mark and asks nobody else', async () => {
    const browser = fakeBrowser({ 'community-feed': () => ({ ok: false, code: 'EDGE' }) });
    try {
        const store = createLoader()('../../src/lib/communityNewsStore.ts');
        await store.loadCommunityNews();
        assert.equal(store.getNewsSnapshot().activity, null);
        assert.equal(browser.calls.length, 1);
    } finally {
        restoreBrowser();
    }
});
