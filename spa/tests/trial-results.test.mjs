import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { createLoader, React } from './helpers/load-ts.mjs';

const Results = createLoader()('../src/components/trial/TrialResults.tsx', import.meta.url).default;
const begins = Date.parse('2026-11-01T15:30:00Z'); // Nov 2, KST
const now = Date.parse('2026-11-05T09:00:00Z');
const url = 'https://blog.naver.com/mysite/223456789012';
const blog = {
    id: 'mysite', updated: now, postsAvailable: true, visitorsAvailable: true,
    posts: [
        { date: '2026-11-02', title: '시작일 경계', url: url + '1' },
        { date: '2026-11-03', title: '실제 공개 글', url },
        { date: '2026-11-04', title: '주소 검증 실패', url: 'https://blog.naver.com.evil.example/mysite/123' },
        { date: '2026-11-06', title: '미래 글', url: url + '2' },
    ],
    visitors: [{ date: '2026-11-04', count: 135 }, { date: '2026-11-03', count: 0 }, { date: '2026-11-05', count: 14 }],
};
const render = (override = {}, busy = false) => renderToStaticMarkup(React.createElement(Results, {
    trial: { begins, now, ends: begins + 30 * 86400000, blog, tracked: [], ...override },
    busy, onRemove() {},
})).replace(/ style="[^"]*"/g, '');

test('recent posts honor KST boundary and visitor counts keep partial days distinct', () => {
    const html = render();
    assert.match(html, /실제 공개 글/);
    assert.ok(html.includes('href="' + url + '"'));
    assert.doesNotMatch(html, /시작일 경계|미래 글|evil\.example/);
    assert.match(html, /확인 시점의 누적 방문자/);
    assert.match(html, /당일 누적 인원.*하루 최종 집계와 다를 수 있어요/);
    assert.match(html, /0명/);
    assert.match(html, /135명/);
    assert.match(html, /집계 중/);
    assert.doesNotMatch(html, /-121/);
});

test('shows actual movement, hides failed or unchecked measurements and keeps a remove control per keyword', () => {
    const rank = { updated: now, checked: 30, available: true };
    const html = render({ tracked: [
        { ...rank, keyword: '순위 상승', rank: 8, previousRank: 13, url },
        { ...rank, keyword: '순위 하락', rank: 15, previousRank: 11, url: 'https://blog.naver.com/another/1234' },
        { ...rank, keyword: '범위 밖', rank: null },
        { ...rank, keyword: '읽기 실패', rank: 2, available: false },
        { ...rank, keyword: '대기' },
    ] }, true);
    assert.match(html, /5계단 상승/);
    assert.match(html, /4계단 하락/);
    assert.match(html, /확인 범위 밖/);
    assert.match(html, /확인 실패/);
    assert.match(html, /측정 전/);
    assert.doesNotMatch(html, /2위|another/);
    assert.equal(html.match(/disabled=""/g)?.length, 5);
    assert.equal(html.match(/추적 해제"/g)?.length, 5);
    assert.match(html, /10위 이내[^<]*<\/[^>]+><[^>]+>1개/);
});

test('unavailable data does not appear as zero or reuse old counts', () => {
    const html = render({ blog: { ...blog, visitorsAvailable: false, postsAvailable: false } });
    assert.doesNotMatch(html, /실제 공개 글|0명|135명|0편/);
    assert.match(html, /방문자 수를 확인할 수 없/);
    assert.match(html, /공개 글을 확인할 수 없/);
    assert.doesNotMatch(render({ blog: null }), /0명|0편|0위/);
});
