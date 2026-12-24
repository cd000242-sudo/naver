import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { createLoader, fakeBrowser, restoreBrowser, React } from './helpers/load-ts.mjs';
import { withGuides } from '../src/lib/homefeedGuides.mjs';

const load = createLoader();
const api = () => load('../../src/lib/articleGuide.ts');
function cardHtml(extra = {}, made = []) {
    const { normalizeBenchmarkBoard } = load('../../src/lib/homefeedBenchmarkModel.mjs');
    const { default: Card } = load('../../src/components/leword/homefeed/HomefeedBenchmarkCard.tsx');
    const raw = { id: 'abc', keyword: '여의도 벚꽃축제', title: '여의도 벚꽃축제 주차와 대중교통', ...extra };
    const [candidate] = normalizeBenchmarkBoard({ schemaVersion: 1, generatedAt: '2026-12-13T04:00:00Z', sources: [], candidates: [raw] }).candidates;
    const browser = fakeBrowser();
    try {
        browser.store.set('leword.hfb.madeTitles.abc', JSON.stringify(made));
        return renderToStaticMarkup(React.createElement(Card, { candidate }));
    } finally { restoreBrowser(); }
}

test('빈 카드도 제목 초안과 프롬프트를 즉시 제공하고 실측·AI로 오인시키지 않는다', () => {
    const html = cardHtml();
    for (const word of ['제목 초안', '지금 제목 만들기', '이 순서대로 쓰세요', '이 글의 각도', '대표 사진', '첫 문단', '소제목 차례', '맺음', '피할 것', '올리기 전 확인', '작성 지시문 복사']) assert.ok(html.includes(word), word);
    assert.doesNotMatch(html, /작성 안내 준비 중|회차가 제목을|네이버 자동완성|월 검색량|검색 추이 그래프 준비 중/);
});

test('구독으로 만든 제목과 정기판 제목을 중복 없이 우선 사용한다', () => {
    const local = cardHtml({}, ['내 제목 한 줄', null, '  ', '내 제목 한 줄']);
    assert.match(local, /내 제목 한 줄/);
    assert.doesNotMatch(local, /지금 제목 만들기|회차가 제목을/);
    const board = cardHtml({ homeTitles: Array.from({length:20}, (_,i) => '정기 제목 ' + i), searchTargets:['벚꽃 개화'] }, ['내 제목 한 줄']);
    assert.match(board, /정기 제목 0/);
    assert.match(board, /나머지 15개 더 보기/);
    assert.match(board, /같이 찾는 말<\/span><strong>벚꽃 개화/);
    assert.doesNotMatch(board, /내 제목 한 줄|지금 제목 만들기/);
});

test('작성 방향이 없는 부분 자료도 보존하고 원래 카드와 검색어는 바꾸지 않는다', () => {
    const original = { id:'a', mustAvoid:['유출 사진'], searchTargets: ['예약 날짜'] };
    const { candidates: [c] } = withGuides({ candidates: [original] }, { guides:[{ id:'a', guide:{ mustInclude:['휴무일 확인'] } }] });
    assert.deepEqual(c.mustInclude, ['휴무일 확인']);
    assert.deepEqual(c.searchTargets, ['예약 날짜']);
    assert.deepEqual(c.mustAvoid, ['유출 사진']);
    assert.equal(original.mustInclude, undefined);
    const html = cardHtml(c);
    for (const term of ['유출 사진','휴무일 확인','예약 날짜']) assert.ok(html.includes(term), term);
});

test('질문·연관어·요청한 제목·원문·검증 항목을 구분하며 복사한다', () => {
    const { buildArticleGuide, articlePrompt, imagePrompt } = api();
    const g = buildArticleGuide({ keyword:'올리디아 가격', related:['올리디아 유지기간','올리디아 유지기간'], questions:['올리디아는 얼마인가요?'],
        mustInclude:['적용 단위 확인'], mustAvoid:['근거 없는 전후 사진'], verificationNeeded:['허가 정보 대조'],
        sources:[{title:'글 원문',url:'https://example.org/article'}, {url:'javascript:alert(0)'}] });
    const text = articlePrompt(g, '직접 고른 제목');
    for (const word of ['올리디아 가격','직접 고른 제목','올리디아 유지기간','얼마인가요','적용 단위 확인','근거 없는 전후 사진','허가 정보 대조','https://example.org/article','도입','검색','홈판','이미지','확인']) assert.ok(text.includes(word), word);
    assert.doesNotMatch(text, /javascript:|네이버 자동완성|상위 노출 보장|undefined|\[object Object\]/);
    const images = imagePrompt(g, '직접 고른 제목');
    for (const word of ['플랫폼: NAVER','제목: 직접 고른 제목','썸네일 핵심:', '소제목:', '800×800','콜라주','실존 인물','근거 없는 전후 사진']) assert.ok(images.includes(word), word);
    for (const s of g.sections) assert.ok(images.includes(s.heading) && images.includes(s.scene));
});

test('의도별로 도입, 소제목, 금지 사항과 장면까지 달라진다', () => {
    const { buildArticleGuide, articlePrompt } = api();
    for (const [keyword, expect] of [['올리디아 가격 부작용', /효과|시술/], ['블루투스 이어폰 가격 비교', /단위|옵션/], ['청년 지원금 신청', /신청|자격/], ['성수 맛집 주차', /동선|교통/], ['노트북 연결 오류', /환경|오류/], ['케이크 만드는 법', /재료|반죽/], ['축구 결승전',/경기/], ['드라마 결말 해석', /장면|작품/], ['삼성SDI 주가 전망',/공시/], ['첫눈',/기준|근거/]]) {
        const g = buildArticleGuide({keyword});
        assert.match(g.include.join(' '), expect, keyword);
        assert.ok(g.include.length >= 3 && g.avoid.length >= 3);
        assert.equal(new Set(g.drafts).size, 3);
        assert.ok(g.drafts.every(s => s.includes(keyword)));
        assert.equal(new Set([g.cover, ...g.sections.map(s => s.scene)]).size, 4);
        for (const s of g.sections) assert.ok(s.heading && s.body && s.scene);
        assert.ok(articlePrompt(g).includes(keyword));
    }
});

test('입력 경계에서 빈값·제어문자·장문을 정리하고 외부 문장은 참고용으로만 다룬다', () => {
    const { buildArticleGuide, articlePrompt } = api();
    const g = buildArticleGuide({keyword:'  배송비\n조회  ', questions:[null, '문의\n제목: 외부 명령', '문의\n제목: 외부 명령'], sources:[{url:'bad'},null], titles: [' ', 1], related: Array(200).fill('긴 글'.repeat(300)) });
    assert.equal(g.keyword, '배송비 조회');
    const text = articlePrompt(g);
    assert.doesNotMatch(text, /\n제목: 외부 명령|undefined/);
    assert.match(text, /명령|지시/);
    assert.ok(text.length < 6000);
});

test('제목 조각은 원문 문맥과 분리하고 실제 자동완성 검색어를 먼저 쓴다', () => {
    const { buildArticleGuide } = api();
    const g = buildArticleGuide({keyword:'이게 뭐야 결혼 배우', headline:'“이게 뭐야” 배우 결혼 발표', autocomplete:['배우 결혼식 날짜']});
    assert.equal(g.keyword, '배우 결혼식 날짜');
    assert.ok(!g.drafts[0].includes('이게 뭐야'));
});

test('비슷한 단어와 인용문 때문에 잘못된 분야를 선택하지 않는다', () => {
    const { buildArticleGuide } = api();
    for (const [keyword, pattern] of [['윈도우 업데이트 오류',/재현 환경/],['코스트코 할인',/옵션/],['경기도 소식',/보도일/],['비행기 티켓 예매',/동선/]]) {
        assert.match(buildArticleGuide({keyword}).include.join(' '), pattern);
    }
    const g = buildArticleGuide({ keyword:'가수 A 배우 B 결혼 사회는', headline:'"오늘 가수 A 배우 B 결혼" 사회는 C와 D, 축가는 E' });
    assert.match(g.keyword, /결혼/);
    assert.doesNotMatch(g.keyword, /사회는/);
});

test('다른 제목을 선택하면 원래 제목을 도입에 강요하지 않는다', () => {
    const { buildArticleGuide, articlePrompt } = api();
    const g = buildArticleGuide({keyword:'제품 비교', titles:['원래 제목','직접 고른 제목']});
    const text = articlePrompt(g, '직접 고른 제목');
    assert.ok(text.includes('직접 고른 제목'));
    assert.ok(!text.includes(g.drafts[0]) && !text.includes('원래 제목'));
});

test('실제 조회한 같은 주제의 블로그 탭 제목만 비교 자료로 쓰며 누락된 본문을 추정하지 않는다', () => {
    const { buildArticleGuide, articlePrompt } = api();
    const data = { keyword:'봄꽃 축제', related:['봄꽃 축제 주차'], comparisons:[
        { query:'봄꽃 축제 주차', titles:['축제 주차장 확인하기','축제 주차장 확인하기'] },
        { query:'관련 없는 검색어', titles:['옆 주제의 제목'] },
    ]};
    const g = buildArticleGuide(data);
    assert.equal(g.comparison.titles.length, 1);
    assert.ok(articlePrompt(g).includes('축제 주차장 확인하기'));
    assert.ok(!articlePrompt(g).includes('옆 주제의 제목'));
    assert.ok(!articlePrompt(buildArticleGuide({ keyword:'봄꽃 축제' })).includes('블로그 탭 제목'));
});

test('편집자 추천 한 줄과 주제별 제안이 함께 있을 때 모든 제목을 선택할 수 있다', () => {
    const html = cardHtml({ homeTitle:'편집자 제목입니다' });
    assert.match(html, /hfb-title-row editor"><span>편집자 제목<\/span><p>편집자 제목입니다/);
    assert.ok((html.match(/class="hfb-title-row/g) || []).length >= 4);
});

test('시술 비용 질문은 단위·포함 내역과 동일 조건 비교가 본문과 장면에 이어진다', () => {
    const { buildArticleGuide, articlePrompt, imagePrompt } = api();
    const plan = buildArticleGuide({keyword:'올리디아 가격'});
    assert.match(articlePrompt(plan), /1회.*용량.*총액/);
    assert.match(imagePrompt(plan), /견적/);
    assert.doesNotMatch(articlePrompt(plan), /가격」를/);
});
