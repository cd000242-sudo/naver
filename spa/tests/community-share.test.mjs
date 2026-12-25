// [2026-11-20] Owner: "내가 쓴 글 공유할 수 있도록 — 카톡이나 원하는 곳에". What is shared is the title, a short summary
// and the address. [2026-12-25] Posts of the open boards have their own public page, so no login note there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildShareText, isPublished, sharePost, shareSummaryLines } from '../src/lib/communityShare.mjs';

const run = (x) => ({ x });
const rich = (...blocks) => JSON.stringify({ v: 1, blocks });
const newsBody = rich(
    { t: 'p', c: [run('이번 주 소식을 정리했습니다.')] },
    { t: 'h', l: 2, c: [run('3줄 요약')] },
    { t: 'ol', items: [[run('첫째 '), run('줄입니다.')], [run('둘째 줄입니다.')], [run('셋째 줄입니다.')], [run('넷째 줄입니다.')]] },
    { t: 'hr' },
    { t: 'h', l: 2, c: [run('1. 본문')] },
    { t: 'p', c: [run('본문 문단입니다.')] },
);
const post = (extra = {}) => ({ id: 'p_0123456789abcdef', board: 'news', title: '블로그 소식 3가지', body: newsBody, format: 'rich', ...extra });

test('summary: the list under a "요약" heading, three lines at most, runs joined', () => {
    assert.deepEqual(shareSummaryLines(post()), ['첫째 줄입니다.', '둘째 줄입니다.', '셋째 줄입니다.']);
});

test('summary: without a "요약" list it is the opening words of the post, never the stored JSON', () => {
    const plainRich = rich({ t: 'p', c: [run('여는 문단입니다.')] }, { t: 'p', c: [run('다음 문단입니다.')] });
    assert.deepEqual(shareSummaryLines(post({ body: plainRich })), ['여는 문단입니다. 다음 문단입니다.']);
    assert.deepEqual(shareSummaryLines(post({ body: '옛 글의 본문\n둘째 줄', format: '' })), ['옛 글의 본문 둘째 줄']);
    const long = shareSummaryLines(post({ body: 'ㄱ'.repeat(400), format: '' }))[0];
    assert.ok(long.length <= 121 && long.endsWith('…'));
    assert.deepEqual(shareSummaryLines(post({ body: '', format: '' })), []);
});

test('summary: a "요약" heading followed by something other than a list falls back to the opening words', () => {
    const body = rich({ t: 'h', l: 2, c: [run('요약')] }, { t: 'p', c: [run('목록이 아닌 문단')] });
    assert.deepEqual(shareSummaryLines(post({ body })), ['요약 목록이 아닌 문단']);
});

test('share text: title, bulleted summary, then the public address of a published news post', () => {
    const shared = buildShareText(post(), 'https://leaderspro.kr', { published: true });
    assert.equal(shared.title, '블로그 소식 3가지');
    assert.equal(shared.url, 'https://leaderspro.kr/news/p_0123456789abcdef');
    assert.equal(shared.text, [
        '블로그 소식 3가지',
        '',
        '· 첫째 줄입니다.',
        '· 둘째 줄입니다.',
        '· 셋째 줄입니다.',
        '',
        '전체 글 보기: https://leaderspro.kr/news/p_0123456789abcdef',
    ].join('\n'));
});

test('share text: no summary leaves just the title and the address; a trailing slash on the origin is not doubled', () => {
    const shared = buildShareText(post({ body: '', format: '' }), 'https://leaderspro.kr/');
    assert.equal(shared.text, '블로그 소식 3가지\n\n전체 글 보기: https://leaderspro.kr/community?board=news&post=p_0123456789abcdef');
});

test('share text: a members-only board keeps its community address and says a login is needed, published or not', () => {
    const shared = buildShareText(post({ board: 'free', body: '', format: '' }), 'https://leaderspro.kr', { published: true });
    assert.equal(shared.text, '블로그 소식 3가지\n\n전체 글 보기(로그인 필요): https://leaderspro.kr/community?board=free&post=p_0123456789abcdef');
});

test('the public page is asked for before its address is shared; a missing page, no answer or a private post says no', async () => {
    const asked = [];
    const answer = (ok) => async (path, init) => { asked.push(`${init.method} ${path}`); return { ok }; };
    assert.equal(await isPublished(post(), answer(true)), true);
    assert.equal(await isPublished(post(), answer(false)), false);
    assert.equal(await isPublished(post(), async () => { throw new Error('offline'); }), false);
    assert.equal(await isPublished(post({ board: 'free' }), answer(true)), false);
    assert.equal(await isPublished(post({ isPrivate: true }), answer(true)), false);
    assert.deepEqual(asked, ['HEAD /news/p_0123456789abcdef', 'HEAD /news/p_0123456789abcdef']);
});

test('sharing: the device share sheet is used when there is one, and gets the whole text', async () => {
    const calls = [];
    const outcome = await sharePost({ title: '제목', text: '본문', url: 'u' }, { share: async (data) => { calls.push(data); }, copy: async () => { calls.push('copy'); } });
    assert.equal(outcome, 'shared');
    assert.deepEqual(calls, [{ title: '제목', text: '본문' }]);
});

test('sharing: closing the share sheet is not an error and copies nothing', async () => {
    let copied = false;
    const abort = Object.assign(new Error('closed'), { name: 'AbortError' });
    const outcome = await sharePost({ title: 't', text: 'x', url: 'u' }, { share: async () => { throw abort; }, copy: async () => { copied = true; } });
    assert.equal(outcome, 'cancelled');
    assert.equal(copied, false);
});

test('sharing: no share sheet (or one that fails) copies the text instead', async () => {
    const copied = [];
    assert.equal(await sharePost({ title: 't', text: '복사할 글', url: 'u' }, { copy: async (text) => { copied.push(text); } }), 'copied');
    assert.equal(await sharePost({ title: 't', text: '둘째', url: 'u' }, { share: async () => { throw new Error('NotAllowed'); }, copy: async (text) => { copied.push(text); } }), 'copied');
    assert.deepEqual(copied, ['복사할 글', '둘째']);
});

test('sharing: nothing available, or a refused copy, reports failure', async () => {
    assert.equal(await sharePost({ title: 't', text: 'x', url: 'u' }, {}), 'failed');
    assert.equal(await sharePost({ title: 't', text: 'x', url: 'u' }, { copy: async () => { throw new Error('denied'); } }), 'failed');
});

// The button itself, drawn from the real post view: only on the reader's own post, and only when a handler is given.
const { createRequire } = await import('node:module');
const { renderToStaticMarkup } = await import('react-dom/server');
const { createElement } = await import('react');
const { createLoader, fakeBrowser, restoreBrowser } = await import('./helpers/load-ts.mjs');
const require = createRequire(import.meta.url);

function renderPostView(extraPost, extraProps = {}) {
    fakeBrowser();
    try {
        const loader = createLoader();
        const PostView = loader('../../src/components/community/PostView.tsx').default;
        const item = loader('../../src/lib/communityData.ts').normalizePost({
            id: 'p_0123456789abcdef', board: 'news', title: '제목', excerpt: '', nickname: '글쓴이', grade: { key: 'sprout', label: '새싹' },
            isOperator: false, createdAt: '2026-11-08T11:25:00+09:00', views: 1, likes: 0, comments: 0, pinned: false, status: '', mine: false, liked: false,
            body: '본문', ...extraPost,
        });
        const boards = loader('../../src/lib/communityModel.mjs').boardList(null);
        const { MemoryRouter } = require('react-router-dom');
        const props = { post: item, boards, onLike() {}, onReport() {}, onEdit() {}, onDelete() {}, onVisit() {}, now: Date.parse('2026-11-08T12:00:00+09:00'), ...extraProps };
        return renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: ['/community'] }, createElement(PostView, props)));
    } finally { restoreBrowser(); }
}
const buttons = (html) => [...html.matchAll(/<button\b[^>]*>(.*?)<\/button>/g)].map((match) => match[1].replace(/<[^>]+>/g, '').trim());

test('post view: [공유] sits with the actions of my own post', () => {
    const labels = buttons(renderPostView({ mine: true }, { onShare() {} }));
    assert.ok(labels.includes('공유'), labels.join(','));
    assert.ok(labels.includes('수정') && labels.includes('삭제'));
});

test('post view: no [공유] on someone else\'s post, or when no handler is given', () => {
    assert.ok(!buttons(renderPostView({ mine: false }, { onShare() {} })).includes('공유'));
    assert.ok(!buttons(renderPostView({ mine: true })).includes('공유'));
});

// 2026-11-25: "pressing [공유] does nothing". Two causes: the clipboard call can hang without ever answering,
// and the answer was written at the top of a long post while the button sits at its bottom.
test('sharing: a clipboard call that never answers falls back to the older copy after a short wait', async () => {
    const legacy = [];
    const outcome = await sharePost({ title: 't', text: '멈춘 복사', url: 'u' }, { copy: () => new Promise(() => {}), copyLegacy: (text) => { legacy.push(text); return true; }, timeoutMs: 30 });
    assert.equal(outcome, 'copied');
    assert.deepEqual(legacy, ['멈춘 복사']);
});

test('sharing: a refused clipboard call also tries the older copy; both failing reports failure', async () => {
    assert.equal(await sharePost({ title: 't', text: 'x', url: 'u' }, { copy: async () => { throw new Error('denied'); }, copyLegacy: () => true }), 'copied');
    assert.equal(await sharePost({ title: 't', text: 'x', url: 'u' }, { copy: () => new Promise(() => {}), copyLegacy: () => false, timeoutMs: 30 }), 'failed');
    assert.equal(await sharePost({ title: 't', text: 'x', url: 'u' }, { copy: () => new Promise(() => {}), timeoutMs: 30 }), 'failed');
    assert.equal(await sharePost({ title: 't', text: 'x', url: 'u' }, { copyLegacy: () => true }), 'copied');
});

test('post view: what [공유] did is written right under the buttons, after the body', () => {
    const html = renderPostView({ mine: true }, { onShare() {}, shareNote: '글 요약과 주소를 복사했어요.' });
    const note = html.indexOf('글 요약과 주소를 복사했어요.');
    assert.ok(note > html.indexOf('cm-post-actions'), 'the note comes after the action row');
    assert.match(html, /<p class="cm-share-note" role="status">글 요약과 주소를 복사했어요\.<\/p>/);
    assert.ok(!renderPostView({ mine: true }, { onShare() {} }).includes('cm-share-note'));
});
