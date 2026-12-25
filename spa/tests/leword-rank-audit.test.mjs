// 노출 추적 — 순위는 사람들이 실제로 찾는 말로만 재고, 못 잰 것을 "밖"이라고 적지 않는다.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createLoader, fakeBrowser, restoreBrowser } from './helpers/load-ts.mjs';

const pure = createLoader();
const { searchCandidates, searchedWords, titleTokens } = pure('../../src/lib/titleWords.ts');
const { markBefore, moveOf, withMark } = pure('../../src/lib/rankHistory.ts');
const { blogNotHeld, fixFirst, headline, kindOf, loadAudit, rowReason, savedBlogUrl } = pure('../../src/lib/rankAudit.ts');

const word = (rank, volume = 1200, text = '엔진오일 교체주기') => ({ word: text, volume, rank, live: false });
const row = (extra = {}) => ({ title: '엔진오일 교체주기 정리', link: 'https://blog.naver.com/a/1', status: 'done', words: [], titleRank: null, titleChecked: false, ...extra });

test('제목에서 조사 · 꾸밈말 · 날짜를 떼고 이웃한 낱말만 검색어 후보가 된다', () => {
    assert.deepEqual(titleTokens('겨울에 진짜 엔진오일을 25일 교체했다'), ['겨울', '엔진오일']);
    const found = searchCandidates('제주도 겨울 여행 코스');
    for (const expected of ['제주도 겨울', '제주도 여행', '제주도 겨울 여행', '여행 코스']) assert.ok(found.includes(expected), expected);
    assert.ok(!found.includes('제주도'), '짧은 낱말 하나는 너무 넓다');
});

test('조사처럼 끝나는 낱말(고양이 · 피부과 · 전문가)은 두 모양을 다 물어, 사람들이 찾는 쪽을 쓴다', () => {
    const found = searchCandidates('고양이 사료 고르는 피부과 전문가');
    assert.ok(found.includes('고양이 사료'));
    assert.ok(found.some((word) => word.includes('피부과')));
    assert.deepEqual(searchedWords('고양이 사료 추천', { 고양이사료: 22000, 고양사료: 10 })[0], { word: '고양이 사료', volume: 22000 });
    assert.deepEqual(searchedWords('엔진오일을 교체주기에', { 엔진오일교체주기: 12000 })[0].word, '엔진오일 교체주기');
});

test('찾는 사람이 거의 없는 말(월 20)은 순위를 재지 않는다', () => {
    const volumes = { 제주도겨울: 900, 겨울여행: 20, 제주도겨울여행: 18170 };
    assert.deepEqual(searchedWords('제주도 겨울 여행', volumes).map((item) => item.word), ['제주도 겨울 여행', '제주도 겨울']);
    assert.deepEqual(searchedWords('제주도 겨울 여행', {}), []);
});

test('같은 말, 다른 날에 잰 것하고만 견준다', () => {
    let history = withMark({}, 'L', { day: '2026-12-20', word: '가', rank: 14 });
    history = withMark(history, 'L', { day: '2026-12-25', word: '가', rank: 9 });
    history = withMark(history, 'L', { day: '2026-12-25', word: '가', rank: 8 });
    assert.equal(history.L.length, 2, '하루에 두 번 재면 나중 것만 남는다');
    const before = markBefore(history, 'L', '가', '2026-12-25');
    assert.equal(before.rank, 14);
    assert.deepEqual(moveOf(before, 8), { way: 'up', text: '지난번 14위에서 오름' });
    assert.equal(markBefore(history, 'L', '나', '2026-12-25'), null, '다른 말은 다른 경주다');
    assert.equal(moveOf(null, 8), null);
    assert.equal(moveOf({ day: '', word: '', rank: 5 }, null).way, 'gone');
});

test('자리마다 부르는 이름과 이유', () => {
    assert.equal(kindOf(row({ words: [word(3)] })), 'top');
    assert.equal(kindOf(row({ words: [word(14)] })), 'near');
    assert.match(rowReason(row({ words: [word(14)] })), /4칸만 오르면/);
    assert.equal(kindOf(row({ words: [word(44)] })), 'far');
    assert.equal(kindOf(row({ words: [word(null)] })), 'out');
    assert.equal(kindOf(row({ titleRank: 2, titleChecked: true })), 'quiet');
    assert.equal(kindOf(row({ titleChecked: true, indexed: { indexed: false, siteIndexed: false } })), 'missing');
    assert.equal(kindOf(row({ status: 'error' })), 'error');
    assert.equal(kindOf(row({ words: [word(null, 9000, '큰 말'), word(7, 90, '작은 말')] })), 'top', '자리가 있는 말이 앞선다');
});

test('조금만 고치면 첫 화면인 글은 많이 찾는 말부터', () => {
    const rows = [row({ link: '1', words: [word(12, 100)] }), row({ link: '2', words: [word(20, 5000)] }), row({ link: '3', words: [word(2, 9000)] })];
    assert.deepEqual(fixFirst(rows).map((item) => item.link), ['2', '1']);
    assert.match(headline(rows), /글 3개 가운데 1개가 첫 화면/);
});

test('"네이버가 이 블로그를 모른다"는 말은 한 글도 자리가 없을 때만 한다', () => {
    const gone = row({ titleChecked: true, indexed: { indexed: false, siteIndexed: false } });
    assert.equal(blogNotHeld([gone, gone]), false, '두 편으로는 모른다');
    assert.equal(blogNotHeld([gone, gone, gone]), true);
    assert.equal(blogNotHeld([gone, gone, gone, row({ words: [word(8)] })]), false);
});

test('첫 두 낱말로 재던 옛 기록은 다시 보여 주지 않되 주소는 잊지 않는다', () => {
    const browser = fakeBrowser();
    try {
        browser.store.set('leaderspro.leword.blogAudit.v1', JSON.stringify({ url: 'https://blog.naver.com/a', rows: [{ title: '가' }] }));
        assert.equal(loadAudit(), null);
        assert.equal(savedBlogUrl(), 'https://blog.naver.com/a');
    } finally { restoreBrowser(); }
});

test('한 블로그를 끝까지 잰다: 찾는 말로 묻고, 열리지 않은 화면은 순위 밖이 아니라 못 잼이다', async () => {
    const posts = [
        { title: '엔진오일 교체주기 정리', link: 'https://blog.naver.com/a/1' },
        { title: '타이어 공기압 확인', link: 'https://blog.naver.com/a/2' },
        { title: '와이퍼 교체 순서', link: 'https://blog.naver.com/a/3' },
    ];
    const browser = fakeBrowser({
        'blog-audit-posts': { ok: true, platform: 'naver', blogId: 'a', posts },
        'keyword-volumes': { ok: true, volumes: { 엔진오일교체주기: 12000, 타이어공기압: 9000 } },
        'blog-audit-check': (body) => {
            if (body.title === '엔진오일 교체주기') return { ok: true, rank: 4, keyword: { query: body.title, rank: 4, sampled: 100 } };
            if (body.title === '타이어 공기압') return { ok: true, rank: null, keyword: { query: body.title, rank: null, sampled: 0 } };
            if (body.title.startsWith('와이퍼')) return { ok: true, rank: 1, keyword: { query: body.title, rank: 1, sampled: 100 } };
            return { ok: false, message: '막힘' };
        },
    });
    try {
        const run = createLoader()('../../src/lib/blogAuditRun.ts');
        await run.measureBlog('https://blog.naver.com/a');
        const { audit, phase } = run.auditView();
        assert.equal(phase, 'idle');
        assert.deepEqual(audit.rows.map(kindOf), ['top', 'error', 'quiet']);
        assert.equal(audit.rows[0].words[0].word, '엔진오일 교체주기');
        const history = JSON.parse(browser.store.get('leaderspro.leword.rankHistory.v1'));
        assert.deepEqual(Object.keys(history), ['https://blog.naver.com/a/1'], '못 잰 글은 기록을 남기지 않는다');
        run.forgetBlog();
        assert.equal(browser.store.has('leaderspro.leword.blogAudit.v1'), false);
    } finally { restoreBrowser(); }
});
