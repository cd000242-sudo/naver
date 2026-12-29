import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openBlogWeek, readWeek } from '../lib/naver-blog-week.mjs';
import { openMeasureCache } from '../lib/measure-cache.mjs';
import { PAGES_A_ROUND, supplyAfterLimits } from '../lib/youtube-supply-after-limits.mjs';
import { choosePicks, chooseGapRows, liftSupply } from '../lib/youtube-gap-pick.mjs';

const NOW = Date.parse('2027-01-27T09:00:00+09:00');
const page = (ages) => `<div id="main_pack"><a>2027.01.20.</a><a>2027.01.27.</a>${ages.map((age) => `<span class="sub">${age} 전</span>`).join('')}</div>`;

test('fewer than 30 posts are counted; the dates of the filter are not posts', () => {
    assert.deepEqual(readWeek(page([])), { week: 0, about: false });
    assert.deepEqual(readWeek(page(['3분', '14시간', '6일'])), { week: 3, about: false });
    assert.equal(readWeek('<html>잠시 후 다시</html>'), null);
});

test('a full page tells the pace (real pages of 2026-12-29: 61, 146 and 343 posts were counted)', () => {
    const full = (oldest) => readWeek(page([...Array(29).fill('10분'), oldest]));
    assert.deepEqual(full('3일'), { week: 60, about: true });
    assert.deepEqual(full('1일'), { week: 140, about: true });
    assert.deepEqual(full('14시간'), { week: 350, about: true });
    assert.ok(full('40분').week > 5000);
});

test('one page is opened: this week, newest first', async () => {
    const asked = [];
    const got = await openBlogWeek('김선근 아나운서', { request: async (url) => { asked.push(decodeURIComponent(url)); return new Response(page(['2시간'])); } });
    assert.deepEqual(got, { week: 1, about: false });
    assert.match(asked[0], /tab\.blog\.all.*query=김선근 아나운서&nso=so:dd,p:1w$/);
    assert.equal(await openBlogWeek('막힘', { request: async () => new Response('', { status: 403 }) }), null);
});

test('a round opens a few pages, remembers them, and stops when refused', async () => {
    const cache = openMeasureCache(join(mkdtempSync(join(tmpdir(), 'week-')), 'c.json'));
    const counter = { count: async (word) => ({ 큰말: { docs: null }, 아는말: { docs: 900, at: '2026-12-24' } })[word] ?? null };
    let opened = 0;
    const open = async () => { opened += 1; return { week: 12, about: false }; };
    const many = ['큰말', '아는말', ...Array.from({ length: 50 }, (_, index) => `말${index}`)];
    process.env.LEWORD_SEARCH_LIMITS_FROM = '2026-01-01T00:00:00+09:00';
    try {
        const first = await supplyAfterLimits(many, { cache, counter, now: NOW, open, pause: 0 });
        assert.equal(opened, PAGES_A_ROUND);
        assert.deepEqual(first.found.get('큰말'), { total: null, week: 12, many: true });
        assert.deepEqual(first.found.get('아는말'), { total: 900, week: 12, at: '2026-12-24' });
        const second = await supplyAfterLimits(many, { cache, counter, now: NOW + 3_600_000, open, pause: 0 });
        assert.equal(second.found.size, 52);
        assert.equal(second.asked, 22, 'only the rest');
        const refused = await supplyAfterLimits(['새말1', '새말2', '새말3', '새말4', '새말5'], { cache, counter, now: NOW, open: async () => null, pause: 0 });
        assert.deepEqual([refused.asked, refused.found.size], [3, 0]);
    } finally { delete process.env.LEWORD_SEARCH_LIMITS_FROM; }
});

test('a word with "200 or more" posts is judged by this week, and never gets a ratio', () => {
    const video = (id) => ({ videoId: id, title: `${id} 이야기`, channel: '채널', categoryId: '24', publishedAt: new Date(NOW - 86_400_000).toISOString() });
    const row = (keyword, over) => ({ keyword, expansions: [], searchVolume: 9000, documentCount: null, weekPosts: 12, ratio: null, topics: [], video: video(keyword), ...over });
    const rows = [row('김선근'), row('붐비는말', { weekPosts: 900 })];
    assert.deepEqual(choosePicks(rows, { now: NOW }).map((pick) => pick.keyword), ['김선근']);
    assert.deepEqual(chooseGapRows(rows, { maxDocs: 5000, minRatio: 0, perVideo: 3, limit: 10 }), []);
    const lifted = liftSupply([row('혼마니', { documentCount: 6 }), row('혼마니 뜻'), row('다른 말', { documentCount: 40 })]);
    assert.deepEqual(lifted.map((item) => item.documentCount), [null, null, 40]);
});
