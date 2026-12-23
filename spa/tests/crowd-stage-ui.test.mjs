// The first screen of the home page, rendered from the real component, and the rule that keeps automatic ads off it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createLoader, fakeBrowser, restoreBrowser } from './helpers/load-ts.mjs';

const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

function stage(rows) {
    fakeBrowser();
    window.location = { search: '' };
    try {
        const Stage = createLoader()('../../src/components/home/CrowdStage.tsx').default;
        return renderToStaticMarkup(createElement(Stage, { rows, measured: '2026. 12. 22.', listHref: '/briefing' }));
    } finally { restoreBrowser(); }
}

test('home stage: the headline is there before any figure arrives, and no figure is made up', () => {
    const html = stage([]);
    assert.match(text(html), /사람은 몰리는데 글이 모자란 자리/);
    assert.equal((html.match(/<h1/g) || []).length, 1);
    assert.ok(!/명꼴|검토본|카드로 보내기/.test(html));
});

test('home stage: the paper prints the measured figures, their date and what one person stands for', () => {
    const seen = text(stage([{ keyword: '<b>황인수</b> 제압', searchVolume: 20810, documentCount: 132, opportunity: 156.5 }]));
    assert.match(seen, /한 달 검색 20,810번/);
    assert.match(seen, /블로그 글 132개/);
    assert.match(seen, /156 명꼴/);
    assert.match(seen, /한 사람 = 검색 한 번/);
    assert.match(seen, /2026\. 12\. 22\. 검토본/);
    assert.match(seen, /&lt;b&gt;황인수/, 'server words are drawn as words');
    assert.ok(!/다음 글감/.test(seen), 'one keyword has no next');
});

test('automatic ads: never on the home page, still on the pages that carried them', () => {
    const page = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const start = page.indexOf("window.addEventListener('load', function () {");
    const rules = [...page.slice(start, page.indexOf('var loadAds', start)).matchAll(/if \((\/.+?\/)\.test\(window\.location\.pathname\)\) return;/g)].map((m) => new RegExp(m[1].slice(1, -1)));
    const blocked = (path) => rules.some((rule) => rule.test(path));
    for (const path of ['/', '/index.html', '/pricing', '/leword']) assert.equal(blocked(path), true, path);
    for (const path of ['/briefing', '/community', '/keyword/abc', '/reviews']) assert.equal(blocked(path), false, path);
});
