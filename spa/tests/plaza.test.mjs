// The plaza on the product and review pages: real review words, real counts, nothing made up while data is missing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createLoader, fakeBrowser, restoreBrowser } from './helpers/load-ts.mjs';
import { PRODUCT_STEPS, reviewLines } from '../src/lib/plaza.mjs';

const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const review = (line, author = '홍길동') => ({ author, text: line });

function draw(path, props) {
    fakeBrowser();
    try {
        return renderToStaticMarkup(createElement(createLoader()(path).default, props, createElement('h1', null, '제목')));
    } finally { restoreBrowser(); }
}

test('review lines are quoted word for word, never cut, and carry no full name', () => {
    const line = '이게 진짜 자동화죠. GPT 붙잡고 씨름하던 시간 돌려받았습니다';
    assert.deepEqual(reviewLines([review(`${line}\n둘째 줄`)]), [{ author: '홍OO 님', text: line }]);
    assert.equal(reviewLines([review(line, 'abc@mail.com')])[0].author, '구매자');
    assert.deepEqual(reviewLines([review(`블로그 ${'글을 '.repeat(40)}`)]), [], 'a long line is skipped, not shortened');
});

test('review lines leave out thanks, free offers, earnings and people who have not used it yet', () => {
    const out = ['일단 감사하다는 말씀 먼저 드리고 싶네요.', '이 자동화 프로그램이 왜 무료인지 모르겠어요', '블로그 수익이 하루에 많이 늘었어요 정말로',
        '프로그램 아직 사용을 하지 못했습니다. 곧 할게요', '처음에 세팅하고 배우는데 시간이 살짝 걸렸지만'].map((line) => review(line));
    assert.deepEqual(reviewLines(out), []);
    assert.deepEqual(reviewLines([]), []);
    const same = review('꾸준한 글쓰기가 가능한것이 가장 좋은것 같아요');
    assert.equal(reviewLines([same, same]).length, 1);
});

test('review plaza: the printed count is the number of reviews on the page', () => {
    const reviews = [review('꾸준한 글쓰기가 가능한것이 가장 좋은것 같아요'), review('좋아요'), review('감사합니다')];
    const seen = text(draw('../../src/components/plaza/ReviewPlaza.tsx', { reviews }));
    assert.match(seen, /지금 3건/);
    assert.match(seen, /한 사람 = 후기 한 건/);
    assert.match(seen, /꾸준한 글쓰기가 가능한것이 가장 좋은것 같아요/);
    const none = draw('../../src/components/plaza/ReviewPlaza.tsx', { reviews: [] });
    assert.ok(!/<canvas|후기 \d+건|한 사람/.test(none), 'no crowd before the reviews arrive');
    assert.match(text(draw('../../src/components/plaza/ReviewPlaza.tsx', { reviews: [review('좋아요')] })), /후기 1 ?건/);
});

test('product plaza: the headline stands alone until a measured keyword is known', () => {
    const html = draw('../../src/components/plaza/ProductPlaza.tsx', {});
    assert.match(html, /<h1>제목<\/h1>/);
    assert.ok(!/<canvas|한 달 검색|한 사람/.test(html));
    assert.deepEqual(PRODUCT_STEPS.map((step) => step.label), ['찾기', '쓰기', '올리기']);
    assert.ok(!/방문|보장|몰려/.test(JSON.stringify(PRODUCT_STEPS)), 'no promise of visits');
});
