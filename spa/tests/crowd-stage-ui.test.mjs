// The first screen of the home page, rendered from the real component.
import test from 'node:test';
import assert from 'node:assert/strict';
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
