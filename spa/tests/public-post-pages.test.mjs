// [2026-12-25] Owner: posts must show up in search engines. Every post of the open boards gets its own real page.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { splitLinks } from '../src/lib/plainLinks.mjs';
import { embeddedPictures, publicPostPath, readEmbeddedPost } from '../src/lib/publicPosts.mjs';
import { bodyHtml, describe as summary, plainHtml, postPage, rssFeed, withLists, withSitemap } from '../scripts/public-post-html.mjs';
import { collectPosts, publicPost } from '../scripts/public-posts.mjs';
import { buildPublicPosts } from '../scripts/build-public-posts.mjs';
import { KEY, notify, ownUrls } from '../scripts/notify-search.mjs';

const rich = (...blocks) => JSON.stringify({ v: 1, blocks });
const NEWS = { id: 'p_1', board: 'news', title: 'AI 소식 <3가지>', format: 'rich', createdAt: '2026-12-25T03:00:00.000Z', updatedAt: '',
    body: rich({ t: 'p', c: [{ x: '안녕하세요. 리더남입니다 😊 첫 문장입니다.' }] }, { t: 'h', l: 2, c: [{ x: '3줄 요약' }] }, { t: 'ol', items: [[{ x: '하나' }], [{ x: '둘', b: 1 }]] },
        { t: 'img', id: 'pic1', alt: '화면 "사진"' }, { t: 'p', c: [{ x: '출처', href: 'https://example.com/a?b=1&c=2' }] }) };
const NOTICE = { id: 'nt_9', board: 'news', notice: true, title: '업데이트 안내', body: '바뀐 점입니다.\n\n■ 새 기능\n• 첫째\n• 둘째\n\n받는 곳: https://leaderspro.kr/download.', createdAt: '2026-12-24T03:00:00.000Z' };
const TEMPLATE = '<html><head><title>T</title><meta name="description" content="d" /><link rel="canonical" href="https://leaderspro.kr/" /><meta property="og:type" content="website" /><meta property="og:title" content="t" /><meta property="og:description" content="d" /><meta property="og:url" content="u" /><meta property="og:image" content="i" /><meta name="twitter:title" content="t" /><meta name="twitter:description" content="d" /><meta name="twitter:image" content="i" /></head><body><noscript><img src="x"/></noscript><noscript><h1>S</h1></noscript><div id="root"></div></body></html>';
const SITEMAP = '<?xml version="1.0"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n</urlset>\n';
const made = () => ({ ...publicPost(NEWS), pictures: { pic1: { src: '/post-img/p_1-pic1.jpg', width: 800, height: 450 } } });

test('addresses in a notice become links, the closing full stop stays text, and nothing is lost', () => {
    const parts = splitLinks(NOTICE.body);
    assert.deepEqual(parts.filter((part) => part.href).map((part) => part.x), ['https://leaderspro.kr/download']);
    assert.equal(parts.map((part) => part.x).join(''), NOTICE.body);
    assert.deepEqual(splitLinks('javascript:alert(1) http://a.kr'), [{ x: 'javascript:alert(1) http://a.kr' }]);
});

test('only a readable post of an open board has a public address', () => {
    assert.equal(publicPostPath(NEWS), '/news/p_1');
    for (const post of [null, { ...NEWS, board: 'free' }, { ...NEWS, isPrivate: true }, { ...NEWS, locked: true }, { ...NEWS, hidden: true }, { ...NEWS, id: '../x' }]) assert.equal(publicPostPath(post), '');
    assert.equal(publicPost({ ...NEWS, isPrivate: true }), null);
    assert.equal(publicPost({ ...NEWS, body: '{"broken' }), null);
    assert.equal(publicPost(NOTICE).board, 'notice');
    assert.equal(publicPost({ ...NEWS, email: 'x', mine: true }).email, undefined);
});

test('a plain notice is written as headings, lists and paragraphs; markup in it stays text', () => {
    assert.equal(plainHtml(NOTICE.body), '<p>바뀐 점입니다.</p><h2>새 기능</h2><ul><li>첫째</li><li>둘째</li></ul><p>받는 곳: <a href="https://leaderspro.kr/download">https://leaderspro.kr/download</a>.</p>');
    assert.equal(plainHtml('1. 하나\n2. 둘\n<script>'), '<ol><li>하나</li><li>둘</li></ol><p>&lt;script&gt;</p>');
});

test('a rich post keeps bold, links and pictures with their size; a missing picture leaves no broken image', () => {
    const html = bodyHtml(made());
    assert.match(html, /<li><strong>둘<\/strong><\/li>/);
    assert.match(html, /<img src="\/post-img\/p_1-pic1\.jpg" alt="화면 &quot;사진&quot;" width="800" height="450"/);
    assert.match(html, /<a href="https:\/\/example\.com\/a\?b=1&amp;c=2" rel="noopener nofollow">출처<\/a>/);
    assert.doesNotMatch(bodyHtml(publicPost(NEWS)), /<img/);
});

test('the page has its own title, description without the greeting, card picture, article data and the post for the app', () => {
    const html = postPage(TEMPLATE, made(), [publicPost(NOTICE)]);
    assert.match(html, /<title>AI 소식 &lt;3가지&gt; \| 리더스프로<\/title>/);
    assert.match(html, /<meta name="description" content="첫 문장입니다\./);
    assert.match(html, /<link rel="canonical" href="https:\/\/leaderspro\.kr\/news\/p_1"/);
    assert.match(html, /og:image" content="https:\/\/leaderspro\.kr\/post-img\/p_1-pic1\.jpg"/);
    assert.match(html, /<div id="root"><main[^>]*><article>.*<h1>AI 소식 &lt;3가지&gt;<\/h1>/);
    assert.equal(html.match(/<h1/g).length, 1);
    assert.match(html, /<noscript><img/);
    assert.match(html, /<a href="\/notice\/nt_9">업데이트 안내<\/a>/);
    const data = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/.exec(html)[1]);
    assert.equal(data['@graph'][0].datePublished, NEWS.createdAt);
    const doc = { getElementById: () => ({ textContent: /id="public-post">(.*?)<\/script>/.exec(html)[1] }) };
    assert.equal(readEmbeddedPost('p_1', doc).title, NEWS.title);
    assert.equal(readEmbeddedPost('p_2', doc), null);
    assert.deepEqual(embeddedPictures(readEmbeddedPost('p_1', doc)), { pic1: { src: '/post-img/p_1-pic1.jpg', width: 800, height: 450 } });
    assert.deepEqual(embeddedPictures({ pictures: { a: { src: 'https://evil.kr/a.jpg' } } }), {});
    assert.ok([...summary({ ...NEWS, format: '', body: '가'.repeat(400) })].length <= 150);
});

test('lists, sitemap and RSS name every post', () => {
    const posts = [made(), publicPost(NOTICE)];
    assert.match(withLists(TEMPLATE, posts, ['news', 'notice']), /최근 소식.*\/news\/p_1.*공지사항.*\/notice\/nt_9/s);
    const map = withSitemap(SITEMAP, posts);
    for (const loc of ['/news', '/notice', '/news/p_1', '/notice/nt_9']) assert.ok(map.includes(`<loc>https://leaderspro.kr${loc}</loc>`), loc);
    assert.match(map, /<lastmod>2026-12-25<\/lastmod>[\s\S]*<image:loc>https:\/\/leaderspro\.kr\/post-img\/p_1-pic1\.jpg/);
    assert.equal(withSitemap(SITEMAP, []), SITEMAP);
    assert.match(rssFeed(posts), /<link>https:\/\/leaderspro\.kr\/news\/p_1<\/link>[\s\S]*src="https:\/\/leaderspro\.kr\/post-img/);
});

const server = (down = {}) => async (payload) => {
    if (payload.action === 'community-feed') {
        if (down.board === payload.board) throw new Error('timeout');
        return { ok: true, totalPages: 1, pinned: [], posts: payload.board === 'news' ? [NEWS] : [NOTICE] };
    }
    if (down.post === payload.postId) throw new Error('timeout');
    return { ok: true, post: payload.postId === 'p_1' ? NEWS : NOTICE };
};

test('collecting: newest first; what cannot be read now keeps its published copy, what is gone disappears', async () => {
    assert.deepEqual((await collectPosts({ ask: server() })).posts.map((post) => post.id), ['p_1', 'nt_9']);
    const old = [{ ...publicPost(NEWS), title: '옛 사본' }, { ...publicPost(NEWS), id: 'p_gone' }];
    const byPost = await collectPosts({ ask: server({ post: 'p_1' }), previous: old });
    assert.deepEqual(byPost.posts.map((post) => post.title), ['옛 사본', '업데이트 안내']);
    const byBoard = await collectPosts({ ask: server({ board: 'news' }), previous: old });
    assert.deepEqual(byBoard.posts.map((post) => post.id).sort(), ['nt_9', 'p_1', 'p_gone']);
    assert.equal(byBoard.notes.length, 1);
});

test('building writes the pages and pictures, and announces only what changed', async () => {
    const sharp = (await import('sharp')).default;
    const jpeg = await sharp({ create: { width: 40, height: 20, channels: 3, background: '#fc0' } }).jpeg().toBuffer();
    const ask = server();
    let live = null;
    const json = (value) => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
    const fetchImpl = async (url, init) => {
        if (String(url).endsWith('/data/public-posts.json')) return live ? json(live) : new Response('', { status: 404 });
        if (String(url).includes('/post-img/')) return new Response(jpeg, { headers: { 'content-type': 'image/jpeg' } });
        if (init?.method === 'POST') return json(await ask(JSON.parse(init.body)));
        return json({ ok: true, mime: 'image/jpeg', data: jpeg.toString('base64') });
    };
    const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'public-posts-'));
    try {
        for (const route of ['community', 'news', 'notice']) { fs.mkdirSync(path.join(dist, route)); fs.writeFileSync(path.join(dist, route, 'index.html'), TEMPLATE); }
        fs.writeFileSync(path.join(dist, 'index.html'), TEMPLATE);
        fs.writeFileSync(path.join(dist, 'source.xml'), SITEMAP);
        const options = { dist, sitemapSource: path.join(dist, 'source.xml'), fetchImpl };
        const first = await buildPublicPosts(options);
        assert.deepEqual(first.urls, ['https://leaderspro.kr/news/p_1', 'https://leaderspro.kr/notice/nt_9', 'https://leaderspro.kr/news', 'https://leaderspro.kr/notice']);
        assert.match(fs.readFileSync(path.join(dist, 'news', 'p_1.html'), 'utf8'), /width="40" height="20"/);
        assert.ok(fs.existsSync(path.join(dist, 'post-img', 'p_1-pic1.jpg')) && fs.existsSync(path.join(dist, 'notice', 'nt_9.html')));
        live = JSON.parse(fs.readFileSync(path.join(dist, 'data', 'public-posts.json'), 'utf8'));
        assert.deepEqual((await buildPublicPosts(options)).urls, []);
        live.posts[0].mark = 'older';
        assert.deepEqual((await buildPublicPosts(options)).urls, ['https://leaderspro.kr/news/p_1', 'https://leaderspro.kr/news']);
    } finally { fs.rmSync(dist, { recursive: true, force: true }); }
});

test('search engines are told only about addresses of this site, and a refusal is not an error', async () => {
    assert.deepEqual(ownUrls(['https://leaderspro.kr/news/a', 'https://leaderspro.kr/news/a', 'https://other.kr/', 5]), ['https://leaderspro.kr/news/a']);
    const sent = [];
    const statuses = await notify(['https://leaderspro.kr/news/a'], { log() {}, fetchImpl: async (url, init) => { sent.push(JSON.parse(init.body)); if (url.includes('naver')) throw new Error('down'); return { status: 202 }; } });
    assert.deepEqual(statuses, [0, 202]);
    assert.equal(sent[0].host, 'leaderspro.kr');
    assert.deepEqual(await notify([], { log() {}, fetchImpl: () => { throw new Error('must not be called'); } }), []);
    assert.equal(fs.readFileSync(new URL(`../../payment-page/${KEY}.txt`, import.meta.url), 'utf8'), KEY);
});
