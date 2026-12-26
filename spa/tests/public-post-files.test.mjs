// The small files and the ready-drawn pages behind the reading screens (2026-12-26). Everything is an extra: a build
// without the drawing step or without the chunk list still writes working pages.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { listFile, nearRows, postData, writePostFiles, writeSmallPictures } from '../scripts/public-post-files.mjs';
import { pageAssets, withAssets, withListScreens } from '../scripts/community-page.mjs';
import { postPage } from '../scripts/public-post-html.mjs';

const post = (id, board, extra = {}) => ({ id, board, title: `제목 ${id} </script>`, body: '안녕하세요. 리더남입니다 😊 본문', nickname: '리더남', createdAt: '2026-12-25T03:00:00.000Z', updatedAt: '', imageIds: [], pictures: {}, mark: 'm', ...extra });
const PAGE = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('small pictures: two webp sizes of the first picture; one that cannot be read is only noted', async () => {
    const sharp = (await import('sharp')).default;
    const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'post-files-'));
    try {
        fs.mkdirSync(path.join(dist, 'post-img'));
        await sharp({ create: { width: 1280, height: 800, channels: 3, background: '#fc0' } }).jpeg().toFile(path.join(dist, 'post-img', 'p1-a.jpg'));
        const notes = [];
        const has = (id, src) => post(id, 'news', { imageIds: ['a'], pictures: { a: { src, width: 1280, height: 800 } } });
        const small = await writeSmallPictures(dist, [has('p1', '/post-img/p1-a.jpg'), has('p2', '/post-img/none.jpg'), post('p3', 'news')], notes);
        assert.deepEqual([...small], [['p1', { s: '/post-img/p1-a-s.webp', m: '/post-img/p1-a-m.webp', w: 1280, h: 800 }]]);
        const sizes = await Promise.all(['s', 'm'].map((name) => sharp(fs.readFileSync(path.join(dist, 'post-img', `p1-a-${name}.webp`))).metadata()));
        assert.deepEqual(sizes.map((one) => [one.format, one.width]), [['webp', 480], ['webp', 960]]);
        assert.equal(notes.length, 1);
        writePostFiles(dist, [has('p1', '/post-img/p1-a.jpg')], small);
        assert.equal(JSON.parse(fs.readFileSync(path.join(dist, 'data', 'posts', 'p1.json'), 'utf8')).body, post('p1', 'news').body);
        assert.equal(JSON.parse(fs.readFileSync(path.join(dist, 'data', 'board-list.json'), 'utf8')).posts[0].picture.w, 1280);
    } finally { fs.rmSync(dist, { recursive: true, force: true }); }
});

test('the list never carries a body; news has its summary without the greeting, a notice has none', () => {
    const [news, notice] = listFile([post('p1', 'news'), post('n1', 'notice')], new Map()).posts;
    assert.equal(news.excerpt, '본문');
    assert.equal('excerpt' in notice, false);
    for (const one of [news, notice]) assert.ok(!('body' in one) && !('mark' in one) && !('updatedAt' in one));
});

test('what to read next: the older posts of the same board, filled up from the newest', () => {
    const all = [post('n1', 'notice'), ...[1, 2, 3, 4, 5].map((n) => post(`p${n}`, 'news'))];
    const next = (id) => nearRows(all, all.find((one) => one.id === id), new Map()).map((one) => one.id);
    assert.deepEqual(next('p1'), ['p2', 'p3', 'p4']);
    assert.deepEqual(next('p4'), ['p5', 'p1', 'p2']);
    assert.deepEqual(next('n1'), []);
    assert.ok(!('mark' in postData(all[0])));
});

test('a page asks for its files at once, once each, and drops the home picture and the music addresses; ads are untouched', () => {
    const manifest = { 'a.tsx': { file: 'assets/a.js', css: ['assets/a.css'], imports: ['b', 'c'] }, b: { file: 'assets/b.js', css: ['assets/b.css'], imports: ['a.tsx'] }, c: { file: 'assets/c.js', imports: ['b'] } };
    const assets = pageAssets(manifest, 'a.tsx');
    assert.deepEqual(assets, { styles: ['assets/b.css', 'assets/a.css'], scripts: ['assets/a.js', 'assets/b.js', 'assets/c.js'] });
    assert.throws(() => pageAssets(manifest, 'none.tsx'));
    const html = withAssets(PAGE.replace('</head>', '<link rel="modulepreload" crossorigin href="/assets/b.js"></head>'), assets);
    for (const file of [...assets.styles, ...assets.scripts]) assert.equal(html.split(`"/${file}"`).length, 2, file);
    assert.doesNotMatch(html, /hero-beach|preconnect" href="https:\/\/(www\.youtube|s\.ytimg)/);
    assert.match(html, /pretendardvariable/);
    const ads = /<script>\s*window\.addEventListener\('load'[\s\S]*?<\/script>/;
    assert.equal(ads.exec(html)[0], ads.exec(PAGE)[0]);
});

const screens = { nav: '<header><button class="site-nav-login">로그인</button></header>', news: '<p>소식</p>', notice: '<p>공지</p>', post: '<p>글</p>' };
const list = listFile([post('p1', 'news')], new Map());

/** Runs the page's own choosing script against a tiny document. */
function choose(address, stored = {}, page = withListScreens(PAGE, list, screens)) {
    const url = new URL(address, 'https://leaderspro.kr');
    const login = { style: {} };
    const root = { innerHTML: 'links', querySelector: () => login };
    const links = [];
    const byId = { root, 'board-list': { textContent: /id="board-list">(.*?)<\/script>/s.exec(page)[1] } };
    for (const [name, body] of Object.entries(screens)) byId[`lp-snap-${name}`] = { innerHTML: body };
    const document = { getElementById: (id) => byId[id] ?? null, createElement: () => ({}), head: { appendChild: (one) => links.push(one) } };
    const code = [...page.matchAll(/<script>(\(function\(\)\{try[\s\S]*?)<\/script>/g)][0][1];
    vm.runInNewContext(code, { document, location: { pathname: url.pathname, search: url.search }, URLSearchParams, localStorage: { getItem: (key) => stored[key] ?? null } });
    return { html: root.innerHTML, login: login.style.visibility, links };
}

test('the drawn screen of the address is in place before the first paint', () => {
    for (const address of ['/community?board=news', '/news', '/news/', '/news.html']) assert.match(choose(address).html, /소식/, address);
    for (const address of ['/community?board=notice', '/notice', '/community.html?board=notice']) assert.match(choose(address).html, /공지/, address);
    for (const address of ['/community', '/community?board=free', '/community?board=news&write=1', '/community?board=__proto__']) assert.doesNotMatch(choose(address).html, /소식|공지|글<|links/, address);
    assert.equal(choose('/news').login, undefined);
    assert.equal(choose('/news', { 'leaderspro.community.session.v1': '{}' }).login, 'hidden');
});

test('a post address starts reading its file; only a published post, never an address made up by someone', () => {
    const found = choose('/community?board=news&post=p1');
    assert.match(found.html, /<p>글<\/p>/);
    assert.deepEqual(found.links.map((one) => one.href), ['/data/posts/p1.json']);
    for (const id of ['p9', '../../x', 'p1"', '%22%3E']) assert.deepEqual(choose(`/community?board=news&post=${id}`).links, [], id);
});

test('the list data cannot end its script early, the links for search engines stay, and no screens is fine too', () => {
    const page = withListScreens(PAGE.replace('<div id="root"></div>', '<div id="root"><main><div>글</div><a href="/news/p1">제목</a></main></div>'), list, screens);
    assert.equal(JSON.parse(/id="board-list">(.*?)<\/script>/s.exec(page)[1]).posts[0].title, '제목 p1 </script>');
    assert.match(page, /<a href="\/news\/p1">제목<\/a><\/main><\/div>\s*<script type="application\/json" id="board-list">/);
    const bare = withListScreens(PAGE, list, null);
    assert.match(bare, /id="board-list"/);
    assert.doesNotMatch(bare, /<template/);
    assert.throws(() => withListScreens('<html></html>', list, null));
});

test('a post page carries its drawn screen; without one it keeps the plain article', () => {
    const one = post('p1', 'news');
    const data = postData(one, []);
    const drawn = postPage(PAGE, one, [], { data, drawn: '<main><h1>그린 화면</h1></main>' });
    assert.match(drawn, /<div id="root"><main><h1>그린 화면<\/h1><\/main><\/div>/);
    assert.deepEqual(JSON.parse(/id="public-post">(.*?)<\/script>/s.exec(drawn)[1]), data);
    assert.match(postPage(PAGE, one, [], { data }), /<div id="root"><main[^>]*><article>/);
});
