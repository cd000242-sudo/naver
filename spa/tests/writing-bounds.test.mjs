/*
 * 복사한 작성 지시문의 울타리(2026-12-28 사장님 승인). 실제 글 다섯 편을 써 보니 제목과 구성은 지켰지만
 * 본문에 기사 링크가 남고, [확인할 것]에 "원문이 안 열려서" 같은 작업 이야기가 들어가고, 못 본 장면과 시각을 지어 썼다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLoader } from './helpers/load-ts.mjs';

const load = createLoader();
const { homeInstruction } = load('../../src/lib/homeWriting.ts');
const { searchInstruction } = load('../../src/lib/searchWriting.ts');

const home = { category: '스포츠', title: '50억 포수를 보낸 자리에 온 26세', written: true, headline: '보상선수 지명', url: 'https://blog.naver.com/a/1' };
const texts = {
    '홈판(제목 있음)': homeInstruction(home),
    '홈판(제목 없음)': homeInstruction({ ...home, title: '', written: false }),
    '검색': searchInstruction({ keyword: '문화누리카드 잔액', source: ['기사: 문화누리카드'] }),
    '질문': searchInstruction({ keyword: '잔액은 언제 사라지나요', asked: true, source: ['지식인 질문: 잔액'] }),
};

for (const [name, text] of Object.entries(texts)) {
    test(`${name}: 본문에 링크를 넣지 말라고 말한다`, () => {
        assert.match(text, /본문에는 인터넷 주소와 링크[^\n]*넣지 않습니다/);
        assert.match(text, /본문에 인터넷 주소나 링크가 남아 있는가/);
    });
    test(`${name}: [확인할 것]은 확인 못 한 사실만, 작업 이야기는 빼라고 말한다`, () => {
        const form = text.slice(text.indexOf('[내보낼 모양]'), text.indexOf('[내보내기 전에'));
        assert.match(form, /\[확인할 것\][^\n]*확인하지 못한 사실이 있을 때만/);
        assert.match(form, /검색이 안 됐다거나 원문을 열지 못했다는 작업 이야기는 적지 않습니다/);
        assert.match(form, /없으면 이 칸을 통째로 뺍니다/);
    });
    test(`${name}: 못 본 장면과 때를 지어 쓰지 말라고 말한다`, () => {
        assert.match(text, /직접 보지 못한 사진, 영상, 현장의 모습[^\n]*자료에 글로 적힌 것만/);
        assert.match(text, /'몇 시간 전'[^\n]*자료에 적힌 날짜와 시각으로만/);
        assert.match(text, /자료에 없는 장면이나 '몇 시간 전' 같은 때를 쓴 곳이 있는가/);
    });
}
