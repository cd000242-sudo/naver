import assert from 'node:assert/strict';
import test from 'node:test';
import { createLoader, fakeBrowser, restoreBrowser, React } from './helpers/load-ts.mjs';

// Exercise the tab's real form, asynchronous callbacks and props without a network or an AI subscription.
function analysisTab(results) {
    const slots = [];
    const effects = [];
    let cursor = 0;
    const load = createLoader({
        ...React,
        useCallback: fn => fn,
        useRef: current => slots[cursor++] ??= { current },
        useEffect(fn, deps) {
            const i = cursor++;
            const before = slots[i];
            if (!before || deps.some((value, j) => !Object.is(value, before.deps[j]))) {
                effects.push(() => {
                    before?.cleanup?.();
                    slots[i] = { deps, cleanup: fn() };
                });
            }
        },
        useState(initial) {
            const key = cursor++;
            if (!(key in slots)) slots[key] = initial;
            return [slots[key], next => { slots[key] = typeof next === 'function' ? next(slots[key]) : next; }];
        },
    });
    const api = load('../../src/lib/keywordApi.ts');
    api.fetchKeywordDocs = api.fetchKeywordFrontal = api.fetchKeywordExpansions = async () => ({ ok: false });
    api.analyzeKeyword = async keyword => ({
        ok: true, data: { keyword, measured: {}, sources: {}, related: [], ...results[keyword] },
    });
    const bridge = load('../../src/lib/bridge.ts');
    const AnalyzeTab = load('../../src/components/leword/AnalyzeTab.tsx').default;
    const ArticleGuide = load('../../src/components/leword/shared/ArticleGuide.tsx').default;
    const AnalyzeSearch = load('../../src/components/leword/analyze/AnalyzeSearch.tsx').default;
    const VerdictCard = load('../../src/components/leword/analyze/VerdictCard.tsx').default;
    const find = predicate => {
        const visit = element => {
            if (!React.isValidElement(element)) return;
            if (predicate(element)) return element;
            return React.Children.toArray(element.props.children).map(visit).find(Boolean);
        };
        cursor = 0;
        const node = visit(AnalyzeTab({ initialKeyword: '' }));
        effects.splice(0).forEach(effect => effect());
        return node;
    };
    const enter = keyword => find(e => e.type === AnalyzeSearch).props.onChange(keyword);
    return {
        enter, bridge, api,
        submit(keyword) {
            enter(keyword);
            find(e => e.type === AnalyzeSearch).props.onSubmit();
        },
        guide: () => find(e => e.type === ArticleGuide)?.props,
        makeTitles: () => find(e => e.type === VerdictCard).props.onIdeas(),
    };
}

test('분석 성공만으로 작성 안내를 제공하고 다른 주제와 이전 요청의 제목을 섞지 않는다', async t => {
    fakeBrowser();
    t.after(restoreBrowser);
    const first = '티빙 유출 조회';
    const second = '서울 벚꽃길';
    const tab = analysisTab({
        [first]: {
            related: ['티빙 유출 보상', '티빙유출보상', '택배 조회', '세탁기'].map(keyword => ({ keyword, searchVolume: 120 })),
            kinTop: [{ title: '티빙 유출은 어디서 확인하나요?', link: 'https://example.com' }],
        },
    });
    assert.equal(tab.guide(), undefined);
    tab.submit(first);
    await Promise.resolve();
    tab.enter(second);
    assert.equal(tab.guide()?.keyword, first);
    assert.deepEqual(tab.guide().related, ['티빙 유출 보상']);
    assert.deepEqual(tab.guide().questions, ['티빙 유출은 어디서 확인하나요?']);
    let finish;
    tab.bridge.bridgePostIdeas = () => new Promise(resolve => { finish = resolve; });
    tab.makeTitles();
    tab.submit(second);
    assert.equal(tab.guide(), undefined, '새 키워드 조회 중에는 이전 안내를 복사할 수 없다');
    await Promise.resolve();
    finish({ status: 'ok', ideas: [{ keyword: first, seo: '이전 검색용', home: '이전 홈판용' }] });
    await Promise.resolve();
    assert.equal(tab.guide().keyword, second);
    assert.deepEqual(tab.guide().related, []);
    assert.deepEqual(tab.guide().questions, []);
    assert.deepEqual(tab.guide().titles, []);
    tab.makeTitles();
    finish({ status: 'ok', ideas: [{ keyword: second, seo: '벚꽃길 검색용', home: '벚꽃길 홈판용' }] });
    await Promise.resolve();
    assert.deepEqual(tab.guide().titles, ['벚꽃길 검색용', '벚꽃길 홈판용']);
    tab.submit(first);
    await Promise.resolve();
    assert.deepEqual(tab.guide().titles, []);
});

test('보충 검색어는 같은 주제만 채택하고, 재조회·연결 실패 시 이전 자료를 제거한다', async t => {
    fakeBrowser();
    t.after(restoreBrowser);
    const tab = analysisTab({});
    let finish;
    tab.api.fetchKeywordExpansions = () => new Promise(resolve => { finish = resolve; });
    tab.submit('벚꽃');
    await Promise.resolve();
    assert.deepEqual(tab.guide().related, []);
    finish({ ok: true, data: { items: [
        { keyword: '벚꽃 개화 시기', searchVolume: 10, drifted: false },
        { keyword: '벚꽃 가사', searchVolume: 1000, drifted: true },
    ] } });
    await Promise.resolve();
    assert.deepEqual(tab.guide().related, ['벚꽃 개화 시기']);
    tab.submit('벚꽃');
    await Promise.resolve();
    assert.deepEqual(tab.guide().related, []);
    const pending = finish;
    tab.submit('벚꽃 주차');
    await Promise.resolve();
    assert.deepEqual(tab.guide().related, []);
    pending({ ok: true, data: { items: [{ keyword: '벚꽃 주차 금지', searchVolume: 1000 }] } });
    finish({ ok: false });
    tab.bridge.bridgePostIdeas = async () => ({ status: 'offline' });
    tab.makeTitles();
    await Promise.resolve();
    assert.deepEqual(tab.guide().related, []);
    assert.deepEqual(tab.guide().titles, []);
    assert.equal(tab.guide().keyword, '벚꽃 주차');
});
