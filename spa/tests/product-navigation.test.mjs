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

test('제품 목록과 LEWORD 상세에서 비로그인 방문자는 두 버튼 모두 실제 공개 키워드로 이동한다', () => {
    const staticPages = JSON.parse(readFileSync(new URL('../scripts/prerender-content.json', import.meta.url), 'utf8'));
    for (const [page, slug] of [['ProductsPage', 'products'], ['LewordDetailPage', 'leword-detail']]) {
        const html = render(page, '/' + slug);
        assert.equal(links(html).filter(url => url === '/briefing').length, 2);
        assert.ok(links(staticPages[slug]).includes('/briefing'));
        for (const content of [html, staticPages[slug]]) {
            assert.doesNotMatch(content, /상위 5건|실검 틈새 3건|로그인만 하면 바로/);
            assert.match(content, /이용권/);
        }
    }
    assert.ok(links(staticPages['leword-detail']).includes('/pricing?product=leword'));
});

test('무료 목록에서 안내하는 LEWORD 요금은 단품을 짚고 기본 기간과 빈 장바구니를 유지한다', () => {
    const html = render('BriefingPage', '/briefing');
    const product = '/pricing?product=leword';
    assert.ok(links(html).includes(product));
    assert.ok(links(html).includes('/leword'));
    const pre = readFileSync(new URL('../scripts/generate-static-route-pages.mjs', import.meta.url), 'utf8');
    assert.doesNotMatch(pre, /매일 검토해 올린 무료 선정/);
    assert.ok(pre.includes('href="/pricing?product=leword"'));
    const store = render('PricingPage', product);
    assert.ok(store.includes('aria-label="LEWORD 1년"'));
    assert.ok(!store.includes('class="st-cart"'));
});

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
