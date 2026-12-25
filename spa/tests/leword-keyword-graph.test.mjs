// 2026-12-15 사장님 "모든 키워드를 볼 수 있는 환경에는 그래프가 있어야 되는데 있는 게 있고 없는 게 있어 — 일관되게 그래프가 보이도록".
// 공용 부품 shared/KeywordGraph: 미리 잰 추이가 있으면 작은 선(누르면 큰 그래프), 없으면 같은 자리에 [그래프] 단추(누를 때만 조회).
import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { createLoader, fakeBrowser, restoreBrowser, React } from './helpers/load-ts.mjs';

const GRAPH = '../../src/components/leword/shared/KeywordGraph.tsx';
const DAILY = Array.from({ length: 30 }, (_, index) => 20 + index);
const WEEKLY = Array.from({ length: 26 }, (_, index) => 10 + (index % 7) * 5);

/** Mounts the component with a tiny state store so a test can click and read the next render. */
function mount(props, replies = {}) {
    const browser = fakeBrowser(replies);
    // keywordApi reads response.ok before the body; the shared fake only scripts the body.
    const scripted = globalThis.fetch;
    globalThis.fetch = async (...args) => ({ ok: true, ...(await scripted(...args)) });
    const states = [];
    let cursor = 0;
    const hooks = {
        ...React,
        useState: (initial) => {
            const index = cursor++;
            if (!(index in states)) states[index] = typeof initial === 'function' ? initial() : initial;
            return [states[index], (next) => { states[index] = typeof next === 'function' ? next(states[index]) : next; }];
        },
        useEffect: () => {},
    };
    const Graph = createLoader(hooks)(GRAPH).default;
    const tree = () => { cursor = 0; return Graph(props); };
    const find = (node, className) => {
        if (!node || typeof node !== 'object') return null;
        if (Array.isArray(node)) return node.map((child) => find(child, className)).find(Boolean) || null;
        if (node.props?.className === className) return node;
        return find(node.props?.children, className);
    };
    return {
        browser,
        html: () => { const node = tree(); cursor = 1; return renderToStaticMarkup(node); },
        click: async (className) => { await find(tree(), className).props.onClick(); await new Promise((resolve) => setTimeout(resolve, 0)); },
    };
}

test('미리 잰 추이가 있으면 작은 그래프가 바로 나오고, 누르면 조회 없이 큰 그래프 창이 열린다', async () => {
    try {
        const view = mount({ keyword: '주휴수당', series: DAILY });
        const html = view.html();
        assert.match(html, /<div class="lw-kwgraph"><button type="button" class="lw-spark-open" aria-label="주휴수당 수요 그래프 크게 보기">/);
        assert.match(html, /<polyline /);
        assert.match(html, /최근 30일/);
        assert.doesNotMatch(html, /lw-kwgraph-btn|lw-chart-modal/);
        await view.click('lw-spark-open');
        assert.match(view.html(), /class="lw-chart-modal"[^>]*aria-label="주휴수당 검색 수요 그래프"/);
        assert.equal(view.browser.calls.length, 0, '미리 잰 추이는 서버를 부르지 않는다');
    } finally { restoreBrowser(); }
});

test('주별 추이는 주 단위로 적는다', () => {
    try {
        const html = mount({ keyword: '김장', series: WEEKLY, unit: 'week' }).html();
        assert.match(html, /최근 26주/);
        assert.doesNotMatch(html, /최근 30일/);
    } finally { restoreBrowser(); }
});

test('미리 잰 추이가 없으면 같은 자리에 [그래프] 단추만 있고, 화면을 열 때는 조회하지 않는다', () => {
    try {
        for (const series of [undefined, null, [], [50]]) {
            const view = mount({ keyword: '주휴수당', series });
            const html = view.html();
            assert.match(html, /<button type="button" class="lw-kwgraph-btn" aria-label="주휴수당 검색 추이 그래프 보기">그래프<\/button>/);
            assert.doesNotMatch(html, /<svg|<polyline|준비 중/);
            assert.equal(view.browser.calls.length, 0);
        }
    } finally { restoreBrowser(); }
});

test('[그래프]를 누르면 그때 한 번 조회해 큰 그래프 창을 열고, 같은 키워드를 다시 눌러도 또 조회하지 않는다', async () => {
    try {
        const view = mount({ keyword: '주휴수당' }, { 'keyword-trend': { ok: true, keyword: '주휴수당', trend: { series: DAILY, dates: [] } } });
        await view.click('lw-kwgraph-btn');
        assert.deepEqual(view.browser.actions(), ['keyword-trend']);
        assert.equal(view.browser.calls[0].keyword, '주휴수당');
        const html = view.html();
        assert.match(html, /class="lw-chart-modal"/);
        assert.match(html, /최근 30일 상대 검색량/);
        await view.click('lw-kwgraph-btn');
        assert.equal(view.browser.calls.length, 1, '이 방문에서 이미 받은 추이는 다시 받지 않는다');
    } finally { restoreBrowser(); }
});

test('조회에 키가 필요한데 없으면 키 등록 안내가 뜬다 — "준비 중"이라고 하지 않는다', async () => {
    try {
        const view = mount({ keyword: '다른키워드' }, { 'keyword-trend': { ok: false, error: 'needs-setup', missing: ['NAVER_CLIENT_ID(구키) 또는 NAVER_APIHUB_KEY_ID(신키)'], message: 'GAS 스크립트 속성에 API 자격증명이 설정되지 않았습니다.' } });
        await view.click('lw-kwgraph-btn');
        const html = view.html();
        assert.match(html, /네이버 API HUB 키를 등록해야 그래프가 나옵니다/);
        assert.match(html, /href="\/leword\?tab=keys">내 API 키로 가기<\/a>/);
        assert.match(html, /등록법 보기<\/a>/);
        assert.match(html, /API HUB 키 발급<\/a>/);
        assert.doesNotMatch(html, /준비 중|서비스 준비|자격증명|NAVER_CLIENT_ID/);
    } finally { restoreBrowser(); }
});

test('추이 자료가 없는 검색어는 없다고 말하고 선을 그리지 않는다 · 한도 초과는 종전 안내', async () => {
    try {
        const empty = mount({ keyword: '없는말' }, { 'keyword-trend': { ok: true, keyword: '없는말', trend: { series: [], dates: [] } } });
        await empty.click('lw-kwgraph-btn');
        assert.match(empty.html(), /이 검색어는 최근 30일 검색 추이 자료가 없습니다\./);
        assert.doesNotMatch(empty.html(), /<polyline|<path /);
        const limited = mount({ keyword: '한도' }, { 'keyword-trend': { ok: false, error: 'visitor-limit', message: '' } });
        await limited.click('lw-kwgraph-btn');
        assert.match(limited.html(), /무료 조회를 모두 사용했습니다/);
    } finally { restoreBrowser(); }
});

// 키워드를 줄 · 카드로 보여 주는 화면은 전부 공용 부품을 쓴다 — 한 화면만 빠져도 "있는 게 있고 없는 게 있다"로 돌아간다.
const SCREENS = [
    'PreemptionCard.tsx', 'GoldenTrendCandidates.tsx', 'GoldenWritingRecommendations.tsx', 'ExternalTrafficBoard.tsx',
    'RealtimeStrip.tsx', 'LiveNichePanel.tsx', 'ShortentsRisingPanel.tsx', 'ShortentsUpcomingPanel.tsx',
    'TodayPicksBoard.tsx', 'TopicBriefsBoard.tsx', 'analyze/VerdictCard.tsx', 'analyze/WordTables.tsx', 'analyze/IdeasList.tsx', 'TrendCsvPanel.tsx', 'PostPlanTab.tsx',
    'KinGoldenTab.tsx', 'CoupangBoard.tsx', 'AffiliateGoldenParts.tsx', 'now/YoutubeNowCard.tsx', 'radar/RadarWords.tsx', 'rank/RankList.tsx', 'rank/PostRank.tsx',
    'adsense/AdsenseDemand.tsx', 'adsense/AdsenseWriteAids.tsx', 'homefeed/HomefeedBenchmarkCard.tsx',
    'shared/KeywordAids.tsx',
];
test('키워드가 보이는 화면은 모두 공용 그래프 부품을 쓰고, 그래프 자리에 "준비 중"이 없다', () => {
    for (const file of SCREENS) {
        const source = fs.readFileSync(new URL(`../src/components/leword/${file}`, import.meta.url), 'utf8');
        assert.match(source, /<KeywordGraph keyword=\{/, file);
        assert.doesNotMatch(source, /검색 추이 그래프 준비 중 — (?:하루|3시간)/, file);
    }
    // 작은 선을 그리는 부품은 공용 부품 하나뿐이다.
    const dir = new URL('../src/components/leword/', import.meta.url);
    const users = fs.readdirSync(dir, { recursive: true }).map(String).filter((name) => name.endsWith('.tsx'))
        .filter((name) => /<TrendSparkline\b/.test(fs.readFileSync(new URL(name.replace(/\\/g, '/'), dir), 'utf8')))
        .map((name) => name.replace(/\\/g, '/')).sort();
    assert.deepEqual(users, ['shared/KeywordGraph.tsx']);
});
