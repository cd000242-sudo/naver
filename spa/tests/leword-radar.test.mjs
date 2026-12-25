// 외부유입 레이더 — 내 글이 답이 되는 질문을, 지금 많이 읽히는 순서로.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createLoader, fakeBrowser, restoreBrowser } from './helpers/load-ts.mjs';

const pure = createLoader();
const { fitOf, mergePlaces, placeProof, placesFromKin, placesFromSweep, sortPlaces } = pure('../../src/lib/radarPlaces.ts');
const { leadForms } = pure('../../src/lib/titleWords.ts');
const { isAddress, postKey } = pure('../../src/lib/radarRun.ts');
const NOW = Date.parse('2026-12-25T09:00:00+09:00');
const ask = (id, title, extra = {}) => ({ title, link: `https://kin.naver.com/qna/detail.naver?docId=${id}`, views: 1000, answers: 0, askedAt: '2026.12.24', ...extra });

test('주제를 묻는 글만 남기고, 첫 낱말만 같으면 가까운 질문이다', () => {
    assert.equal(fitOf('제주도 겨울 여행', '제주 겨울 여행 옷차림 어떻게 하나요'), 'full');
    assert.equal(fitOf('엔진오일 교체주기', '엔진오일 새는 것 같아요'), 'full');
    assert.equal(fitOf('제주도 겨울 여행 코스', '제주 렌터카 질문'), 'near');
    assert.equal(fitOf('제주도 겨울 여행', '겨울 부츠 추천'), null);
    assert.deepEqual(placesFromKin([ask(1, '김치찌개 끓이는 법')], '엔진오일 교체주기', NOW), []);
});

test('카페 글은 제목이 정말 묻고 있을 때만 싣고, 블로그와 웹 글은 싣지 않는다', () => {
    const item = (source, title) => ({ source, title, link: `https://x.kr/${title.length}`, excerpt: '', cafeName: '자동차 카페' });
    const found = placesFromSweep([
        item('cafearticle', '엔진오일 교체주기 얼마나 되나요?'), item('cafearticle', '엔진오일 교체주기 총정리'), item('blog', '엔진오일 교체주기 어떻게 되나요'),
    ], ['엔진오일 교체주기']);
    assert.deepEqual(found.map((place) => place.title), ['엔진오일 교체주기 얼마나 되나요?']);
    assert.match(placeProof(found[0]), /몇 명이 읽었는지는 그 안에서만/);
});

test('딱 맞는 질문이 먼저, 그 안에서는 하루에 많이 읽히고 답이 적은 순서', () => {
    const places = placesFromKin([
        ask(1, '엔진오일 교체주기 궁금합니다', { views: 200, answers: 0 }), ask(2, '엔진오일 교체주기 몇 km인가요', { views: 900, answers: 0 }),
        ask(3, '엔진오일 교체주기 알려 주세요', { views: 900, answers: 30 }),
    ], '엔진오일 교체주기', NOW);
    assert.deepEqual(sortPlaces(places, '').map((place) => place.id), ['kin:2', 'kin:3', 'kin:1']);
    assert.equal(placeProof(places[1]), '12월 24일에 올라와 900번 읽혔습니다. 아직 답변이 없습니다.');
});

test('두 말로 찾은 같은 질문은 하나로 합치고 AI 의견을 잃지 않는다', () => {
    const [near] = placesFromKin([ask(1, '제주 렌터카 질문')], '제주도 겨울 여행 코스', NOW);
    const [full] = placesFromKin([ask(1, '제주 렌터카 질문')], '제주 렌터카', NOW);
    const [one, ...rest] = mergePlaces([{ ...near, ai: { action: 'NOW', score: 9, why: '지금' } }], [full]);
    assert.equal(rest.length, 0);
    assert.equal(one.fit, 'full');
    assert.equal(one.ai.why, '지금');
});

test('주소는 여러 모양이어도 같은 글로 알아본다', () => {
    const same = ['https://blog.naver.com/Abc/2233', 'm.blog.naver.com/abc/2233?x=1', 'https://blog.naver.com/PostView.naver?blogId=abc&logNo=2233'];
    assert.deepEqual([...new Set(same.map(postKey))], ['abc/2233']);
    assert.equal(isAddress('blog.naver.com/abc/2233'), true);
    assert.equal(isAddress('제주도 겨울 여행'), false);
    assert.deepEqual(leadForms('2026 민생지원금 신청 방법'), ['민생지원금']);
});

const scripted = (extra = {}) => ({
    'keyword-volumes': { ok: true, volumes: { 민생지원금신청: 54000, 신청방법: 20 } },
    'kin-search': (body) => ({ ok: true, questions: [ask(body.recentOnly ? 1 : 2, `${body.query} 어떻게 하나요`)] }),
    'radar-search': { ok: true, items: [], providerStatus: {}, totalFound: 0, afterDedupe: 0 },
    ...extra,
});

test('주제를 넣으면 사람들이 찾는 말로 질문을 찾고, 제목의 주제어 하나도 고를 수 있다', async () => {
    const browser = fakeBrowser(scripted());
    try {
        const run = createLoader()('../../src/lib/radarRun.ts');
        await run.findPlaces('민생지원금 신청 방법 총정리 하는 순서');
        const { result, phase, error } = run.radarView();
        assert.equal(phase, 'idle');
        assert.equal(error, '');
        assert.deepEqual(result.words.map((item) => item.word), ['민생지원금 신청', '민생지원금']);
        assert.deepEqual(result.used, ['민생지원금 신청'], '넓은 주제어는 권하기만 하고, 누르기 전에는 찾지 않는다');
        assert.equal(result.words[1].volume, null, '못 잰 검색량은 모른다고 둔다');
        assert.equal(result.places.length, 2);
        assert.ok(browser.store.has('leaderspro.radar.last.v1'), '다음 날에도 남아 있다');
    } finally { restoreBrowser(); }
});

test('제목을 못 읽은 주소는 기억했다가, 말로 넣은 주제와 묶는다', async () => {
    fakeBrowser(scripted({ 'blog-audit-posts': { ok: true, platform: 'web', blogId: null, posts: [] } }));
    try {
        const run = createLoader()('../../src/lib/radarRun.ts');
        await run.findPlaces('https://my.site/post/9');
        assert.match(run.radarView().error, /주제를 말로 넣어/);
        await run.findPlaces('민생지원금 신청');
        assert.equal(run.radarView().result.topic.url, 'https://my.site/post/9');
    } finally { restoreBrowser(); }
});

test('네이버가 답하지 않으면 "질문이 없다"가 아니라 답이 없었다고 말한다', async () => {
    fakeBrowser(scripted({ 'kin-search': { ok: false }, 'radar-search': { ok: false } }));
    try {
        const run = createLoader()('../../src/lib/radarRun.ts');
        await run.findPlaces('민생지원금 신청');
        assert.match(run.radarView().error, /네이버가 답하지 않았습니다/);
    } finally { restoreBrowser(); }
});

test('지식인 답변은 열 번에 한 번만 링크를 넣고, 두 화면이 같은 장부를 쓴다', () => {
    const browser = fakeBrowser();
    try {
        const desk = createLoader()('../../src/lib/kinDesk.ts');
        assert.equal(desk.linkTurn(), true);
        desk.noteAnswer(true);
        assert.equal(desk.linkTurn(), false);
        for (let i = 0; i < 9; i += 1) desk.noteAnswer(false);
        assert.equal(desk.linkTurn(), true);
        const link = ask(7, '').link;
        desk.keepAnswer({ title: '가', link, views: 1, answers: 0, draft: '초안', copied: true });
        desk.keepAnswer({ title: '가', link: `${link}&x=1`, views: 1, answers: 0, draft: '고친 글' });
        assert.equal(desk.savedAnswer(link).draft, '고친 글');
        assert.equal(desk.savedAnswer(link).copied, true, '이미 붙인 답변이라는 표시는 고쳐도 남는다');
        assert.equal(JSON.parse(browser.store.get('leaderspro.leword.kinWorked.v1')).length, 1);
    } finally { restoreBrowser(); }
});
