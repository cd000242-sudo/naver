// 2026-12-15 사장님 "네이버 허브 api나 검색광고 api를 등록 안했다면 서비스 준비중이라고 뜨는 게 아니라 등록해야 나온다고 설명해주고
// 노션에 있는 등록법이랑 바로가기 버튼을 같이 보여줘" — 키워드 분석 탭이 needs-setup 을 받으면 키 등록 안내를 그린다.
import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { createLoader, fakeBrowser, restoreBrowser, React } from './helpers/load-ts.mjs';

const NOTE = '../../src/components/leword/shared/KeySetupNote.tsx';
const STORE_KEY = 'leaderspro.keyword.userKeys.v1';
const SEARCHAD = { searchAdLicense: 'L'.repeat(64), searchAdSecret: 'S'.repeat(44), searchAdCustomer: '1234567' };
const APIHUB = { apihubKeyId: 'ijh6o1abcd', apihubKey: 'K'.repeat(24) };
const OLD_OPENAPI = { openApiId: 'abcdEFGHijkl', openApiSecret: 'secret-value' };
const OLD_COPY = /준비 중|서비스 준비|자격증명/;

function renderNote(saved, props = {}) {
    const browser = fakeBrowser();
    if (saved) browser.store.set(STORE_KEY, JSON.stringify(saved));
    try {
        const load = createLoader();
        const Note = load(NOTE).default;
        const { KEY_GROUPS } = load('../../src/lib/userKeys.ts');
        const { LEWORD_GUIDE_URL } = load('../../src/lib/purchaseGuide.mjs');
        const issue = (id) => KEY_GROUPS.find((group) => group.id === id).issueUrl;
        return { html: renderToStaticMarkup(React.createElement(Note, props)), guide: LEWORD_GUIDE_URL, searchad: issue('searchad'), apihub: issue('apihub') };
    } finally {
        restoreBrowser();
    }
}

test('키가 없으면 등록해야 나온다는 안내와 노션 · 내 API 키 · 발급 링크 2개가 나온다', () => {
    const { html, guide, searchad, apihub } = renderNote(null);
    assert.match(html, /<strong>네이버 API 키를 등록해야 키워드 분석이 나옵니다<\/strong>/);
    assert.match(html, /검색량은 네이버 검색광고 API, 문서수는 네이버 API HUB 키로 잽니다\. 「내 API 키」에 넣으면 바로 조회됩니다\./);
    assert.match(html, /검색광고 키 없음 · API HUB 키 없음/);
    assert.ok(html.includes(`href="/leword?tab=keys">내 API 키로 가기</a>`), '내 API 키 링크');
    assert.ok(html.includes(`href="${guide}" target="_blank" rel="noreferrer">등록법 보기</a>`), '노션 등록법 링크(새 창)');
    assert.ok(html.includes(`href="${searchad}" target="_blank" rel="noreferrer">검색광고 키 발급</a>`), '검색광고 발급 링크(새 창)');
    assert.ok(html.includes(`href="${apihub}" target="_blank" rel="noreferrer">API HUB 키 발급</a>`), 'API HUB 발급 링크(새 창)');
    assert.match(guide, /^https:\/\/app\.notion\.com\//);
    assert.doesNotMatch(html, OLD_COPY);
});

test('빠진 키만 짚는다 — 한쪽만 넣었으면 다른 쪽만, 옛 오픈 API 키는 API HUB 키 자리를 채운다', () => {
    const onlyAd = renderNote(SEARCHAD).html;
    assert.match(onlyAd, /class="lw-keynote-miss">API HUB 키 없음</);
    assert.doesNotMatch(onlyAd, /검색광고 키 없음/);
    const onlyHub = renderNote(APIHUB).html;
    assert.match(onlyHub, /class="lw-keynote-miss">검색광고 키 없음</);
    assert.doesNotMatch(onlyHub, /API HUB 키 없음/);
    assert.match(renderNote(OLD_OPENAPI).html, /class="lw-keynote-miss">검색광고 키 없음</);
});

test('둘 다 들어 있는데 조회가 안 되면 값 확인만 안내하고 이유를 지어내지 않는다', () => {
    const { html } = renderNote({ ...SEARCHAD, ...APIHUB });
    assert.match(html, /<strong>네이버 API 키를 확인해 주세요<\/strong>/);
    assert.match(html, /키는 들어 있는데 조회가 안 됩니다\. 「내 API 키」에서 값이 맞는지 확인해 주세요\./);
    assert.doesNotMatch(html, /등록해야/);
    assert.doesNotMatch(html, /키 없음|lw-keynote-miss/);
    assert.ok(html.includes('href="/leword?tab=keys"'));
    assert.doesNotMatch(html, OLD_COPY);
});

test('그래프 안내는 API HUB 키만 말한다 — 검색광고 발급 링크는 없다', () => {
    const { html, guide, searchad, apihub } = renderNote(null, { purpose: 'graph' });
    assert.match(html, /<strong>네이버 API HUB 키를 등록해야 그래프가 나옵니다<\/strong>/);
    assert.match(html, /class="lw-keynote-miss">API HUB 키 없음</);
    assert.ok(html.includes(guide) && html.includes(apihub) && html.includes('href="/leword?tab=keys"'));
    assert.ok(!html.includes(searchad), '그래프 조회에는 검색광고 키가 필요 없다');
    assert.doesNotMatch(html, OLD_COPY);
});

// 키워드 분석 탭을 실제로 그린다 — 조회 실패 상태(needs-setup)를 넣고 화면 문구를 본다.
function renderAnalyze(error) {
    fakeBrowser();
    try {
        let stateIndex = 0;
        const ERROR_STATE = 7; // AnalyzeTab useState order: keyword, mode, copied, result, boardRows, affiliate, usage, error
        const hooks = {
            ...React,
            useState: (initial) => { const index = stateIndex++; return [index === ERROR_STATE ? error : typeof initial === 'function' ? initial() : initial, () => {}]; },
            useEffect: () => {},
            useCallback: (fn) => fn,
            useRef: (value) => ({ current: value }),
        };
        const Tab = createLoader(hooks)('../../src/components/leword/AnalyzeTab.tsx').default;
        return renderToStaticMarkup(React.createElement(Tab, { initialKeyword: '' }));
    } finally {
        restoreBrowser();
    }
}

test('키워드 분석 탭 — needs-setup 이면 키 등록 안내가 뜨고 "준비 중"은 나오지 않는다', () => {
    const html = renderAnalyze({ code: 'needs-setup', message: 'GAS 스크립트 속성에 API 자격증명이 설정되지 않았습니다.', missing: ['NAVER_SEARCHAD_ACCESS_LICENSE'] });
    assert.match(html, /네이버 API 키를 등록해야 키워드 분석이 나옵니다/);
    assert.match(html, /내 API 키로 가기/);
    assert.doesNotMatch(html, OLD_COPY);
    assert.doesNotMatch(html, /NAVER_SEARCHAD_ACCESS_LICENSE|필요한 설정/);
});

test('키워드 분석 탭 — 다른 실패는 종전 안내 그대로', () => {
    const html = renderAnalyze({ code: 'daily-limit', message: '' });
    assert.match(html, /오늘 전체 조회 한도에 도달했습니다/);
    assert.doesNotMatch(html, /네이버 API 키를 등록해야/);
    const source = fs.readFileSync(new URL('../src/components/leword/AnalyzeTab.tsx', import.meta.url), 'utf8');
    assert.match(source, /error\.code === 'needs-setup' \? <KeySetupNote purpose="analyze" \/>/);
});
