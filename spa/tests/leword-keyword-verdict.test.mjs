// 키워드 분석 — "이 말로 써도 되나"를 잰 값으로만 한 줄로 답한다. 못 잰 것은 판정하지 않는다.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createLoader, fakeBrowser, restoreBrowser } from './helpers/load-ts.mjs';

const load = createLoader();
const { betterWord, openSeats, rankNextWords, standingOf, verdictReason } = load('../../src/lib/keywordVerdict.ts');
const { pickTodayWords, recentWords, rememberWord, riseOf } = load('../../src/lib/analyzeStart.ts');
const page = (hits, word = '제주도 겨울') => Array.from({ length: 10 }, (_, i) => (i < hits ? `${word} 여행 ${i}` : `한라산 눈꽃 ${i}`));

test('찾는 사람이 쌓인 글보다 많고 첫 화면에 틈이 있을 때만 써 볼 만하다', () => {
    const word = { keyword: '제주도 겨울', volume: 3000, docs: 1000 };
    assert.equal(standingOf({ ...word, titles: page(3) }), 'open');
    assert.equal(standingOf({ ...word, titles: page(9) }), 'narrow', '첫 화면이 꽉 찼으면 비율이 좋아도 좁다');
    assert.equal(standingOf({ ...word, docs: 10000, titles: page(3) }), 'narrow');
    assert.equal(standingOf({ ...word, docs: 10000, titles: page(9) }), 'hard');
    assert.equal(standingOf({ ...word, docs: 1000000 }), 'hard');
    assert.equal(standingOf({ ...word, volume: 10 }), 'quiet');
});

test('못 잰 값은 나쁜 값으로 적지 않는다', () => {
    assert.equal(standingOf({ keyword: '가', volume: null, docs: 10 }), 'unknown');
    assert.equal(standingOf({ keyword: '가', volume: 500, docs: null }), 'unknown');
    assert.equal(standingOf({ keyword: '가', volume: 500, docs: undefined }), 'unknown');
    assert.equal(verdictReason({ keyword: '가', volume: null, docs: null }), '');
});

test('이유 문장은 잰 숫자만 말하고 순위를 약속하지 않는다', () => {
    const text = verdictReason({ keyword: '제주도 겨울', volume: 3000, docs: 1000, titles: page(7) });
    assert.equal(text, '한 달에 3,000번 찾는데 쌓인 글은 1,000개뿐입니다. 첫 화면 글 10개 가운데 3개는 제목에 이 말이 없습니다.');
    assert.doesNotMatch(text, /상위|보장|1위/);
    assert.deepEqual(openSeats(page(8), '제주도 겨울').filter(Boolean).length, 2);
    assert.deepEqual(openSeats(undefined, '제주도 겨울'), []);
});

test('쓸 만한 말부터 세우고, 못 잰 말은 꽉 찬 말보다 앞에 둔다', () => {
    const rows = rankNextWords([
        { keyword: '꽉 찬 말', searchVolume: 9000, tier: 1, docs: 900000 },
        { keyword: '안 잰 말', searchVolume: 50, tier: 1 },
        { keyword: '옆 주제', searchVolume: 5000, tier: 4, docs: 100 },
        { keyword: '같은 주제', searchVolume: 200, tier: 1, docs: 100 },
    ]);
    assert.deepEqual(rows.map((row) => row.keyword), ['같은 주제', '옆 주제', '안 잰 말', '꽉 찬 말']);
});

test('대신 권하는 말은 같은 주제에서 찾는 사람이 있는 것만, 이미 좋은 말이면 권하지 않는다', () => {
    const rows = rankNextWords([
        { keyword: '새 가지', searchVolume: 9000, tier: 4, docs: 10 },
        { keyword: '옮겨 간 말', searchVolume: 9000, tier: 1, drifted: true, docs: 10 },
        { keyword: '너무 작은 말', searchVolume: 40, tier: 1, docs: 10 },
        { keyword: '권할 말', searchVolume: 300, tier: 2, docs: 100 },
    ]);
    assert.equal(betterWord('hard', rows)?.keyword, '권할 말');
    assert.equal(betterWord('open', rows), null);
    assert.equal(betterWord('hard', rows.filter((row) => row.keyword !== '권할 말')), null);
});

test('시작 화면의 말은 2주 전보다 실제로 더 찾는 것 · 분야마다 하나 · 낡은 자료는 안 쓴다', () => {
    const now = Date.parse('2026-12-25T00:00:00Z');
    const up = [1, 1, 1, 1, 1, 1, 1, 2, 2, 3, 3, 3, 0.2];
    const row = (keyword, topic, more = {}) => ({ keyword, topic, searchVolume: 5000, documentCount: 100, daily: { points: up }, ...more });
    assert.equal(riseOf(up), 3, '아직 안 끝난 마지막 날은 세지 않는다');
    assert.equal(riseOf([1, 2, 3]), null);
    const data = { builtAt: '2026-12-24T23:00:00Z', rows: [
        row('돌싱앤모솔2', '방송'), row('같은 분야', '방송'), row('무료티비 링크', '영화'), row('글이 더 많은 말', '음악', { documentCount: 9000 }),
        row('검색 적은 말', '게임', { searchVolume: 100 }), row('추이 없는 말', '여행', { daily: null }), row('룰라비패딩', '육아'),
    ] };
    assert.deepEqual(pickTodayWords(data, now).map((word) => word.keyword), ['돌싱앤모솔2', '룰라비패딩']);
    assert.deepEqual(pickTodayWords(data, now + 72 * 3600e3), []);
    assert.deepEqual(pickTodayWords(null, now), []);
});

test('전에 잰 말은 최근 여섯 개만, 겹치지 않게 기억한다', (t) => {
    const browser = fakeBrowser();
    t.after(restoreBrowser);
    ['가', '나', '다', '라', '마', '바', '사', '다'].forEach(rememberWord);
    assert.deepEqual(recentWords(), ['다', '사', '바', '마', '라', '나']);
    browser.store.set('leaderspro.leword.analyzeRecent.v1', '{깨진');
    assert.deepEqual(recentWords(), []);
});
