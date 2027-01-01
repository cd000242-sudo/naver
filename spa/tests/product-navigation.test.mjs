import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server.js';
import { React, createLoader } from './helpers/load-ts.mjs';

const load = createLoader({ ...React, useLayoutEffect: React.useEffect });
const { singleProducts, TERMS } = load('../../src/lib/productCatalog.ts');
const render = (page, location) => renderToStaticMarkup(React.createElement(
    StaticRouter, { location }, React.createElement(load(`../../src/pages/${page}.tsx`).default),
));
const links = (html) => [...html.matchAll(/href="(.*?)"/g)].map(([, url]) => url.replaceAll('&amp;', '&'));
const detailPages = { naver: 'DetailPage', orbit: 'OrbitPage', leword: 'LewordDetailPage' };

for (const product of singleProducts()) {
    const { id, detail, prices } = product;
    test(`${id} 상세에서 판매 중인 기간만 해당 단품 계좌이체로 연결한다`, () => {
        const hrefs = links(render(detailPages[id], detail));
        const bank = hrefs.filter(url => url.startsWith('/bank-order'));
        assert.deepEqual(bank, TERMS.filter(term => prices[term.id] > 0)
            .map(term => `/bank-order?items=${id}&term=${term.id}`));
    });

    test(`${id} 월 요금 버튼은 상점의 해당 단품 1개월로, 설치 버튼은 해당 앱으로 연결한다`, () => {
        const hrefs = links(render(detailPages[id], detail));
        const monthly = `/pricing?product=${id}&term=monthly`;
        assert.equal(hrefs.filter(url => url === monthly).length, 2);
        assert.ok(hrefs.includes(`/pricing?product=${id}`));
        assert.ok(hrefs.includes(`/download?product=${id}`));
        const store = render('PricingPage', monthly);
        assert.ok(store.includes('aria-pressed="true">1개월'));
        assert.ok(store.includes(`aria-label="${product.name} 1개월"`));
        assert.ok(!store.includes('class="st-cart"'), '상품을 자동으로 담지 않는다');
    });
}

test('제품 목록의 단품 링크와 무료 체험은 제품을 유지하고 올인원 전용 계좌이체로 보내지 않는다', () => {
    const hrefs = links(render('ProductsPage', '/products'));
    assert.ok(!hrefs.includes('/bank-order'));
    for (const { id, trial } of singleProducts()) {
        assert.ok(hrefs.includes(`/pricing?product=${id}`));
        if (trial) assert.ok(hrefs.includes(`/download?product=${id}`));
    }
});

test('일반 방문, 알 수 없는 제품, 판매하지 않는 기간은 기존 1년 기본값을 유지한다', () => {
    for (const params of ['', '?product=unknown&term=monthly', '?product=leword&term=lifetime', '?term=monthly']) {
        const html = render('PricingPage', '/pricing' + params);
        assert.ok(html.includes('aria-pressed="true">1년'), params);
        assert.ok(!html.includes('class="st-cart"'));
    }
});

test('다운로드 제품 선택은 구매 여부를 단정하거나 비밀번호를 자동으로 알리지 않는다', () => {
    const source = readFileSync(new URL('../src/pages/DownloadPage.tsx', import.meta.url), 'utf8');
    assert.ok(source.includes('useSearchParams()'));
    assert.ok(!source.includes('구매하신 제품'));
    assert.ok(!source.includes('{DOWNLOAD_PASSWORD}'));
});
