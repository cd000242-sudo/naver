import test from 'node:test';
import assert from 'node:assert/strict';
import {createLoader} from './helpers/load-ts.mjs';
const {dailyPrompt}=createLoader()('../../src/lib/dailyPrompt.ts');
const plan=(title,keyword='')=>dailyPrompt({title,keyword,category:'기타',day:'2026-12-18',why:['공감 12 → 20'],sourceTitles:[title],urls:['https://blog.naver.com/news/123'],searchTerms:[keyword],needsCheck:false});
test('resolve ambiguous headlines before designing thumbnails or click advice',()=>{
 const p=plan('천룡인 아파트 뜻과 유래, 원피스 속 이야기가 현실로?','천룡인 아파트 뜻');
 assert.doesNotMatch(p.text,/코디|옷장|소매/);assert.match(p.hook.title,/천룡인/);
 assert.match(plan('원피스 코디 방법').seoTitle,/코디/);
 assert.doesNotMatch(plan('원피스 애니 123화 줄거리').seoTitle,/코디/);
});
test('avoid cross-topic matches and phrase fragments in the current feed',()=>{
 const pairs=[
   ['금값 1돈 내년 금시세 막차 기회',/금값|금시세/,/교통|이동비|막차/],
   ['자동차세 납부 12월 31일까지 연납한 차',/연납/,/개정안/],
   ['유튜브 자동 자막 끄기 아이폰 설정',/자막/,/구독료/],
   ['물 대신 사과를 넣는다고? 김강우 삼겹살 수육 삶는법 무수분 수육 레시피',/수육/,/넣는다고/],
   ['다시 만난 셋 천천히 강렬하게 파트2 선공개 7화',/천천히 강렬하게/,/다시 만난 셋/],
   ['알뜰폰 요금제 변경',/요금/,/거실|동시 재생/],
 ];
 for(const [raw,subject,bad] of pairs) {
   const p=plan(raw);assert.match(p.hook.title,subject);assert.doesNotMatch(p.text,bad);
 }
 for(const raw of ['차승원 함박웃음 사진','두부 함박스테이크 레시피','아이폰 국내 출시일','아이폰 17e 국내 출시'])assert.doesNotMatch(plan(raw).text,/소고기|고기 비율|해외 옵션|인도 일정/);
});
test('product and recipe text keeps the decision and subject in both title and first answer',()=>{
 const n=plan('저렴한 14인치 노트북 가격이 낮으면 성능도 별로일까?');
 assert.match(n.hook.title,/14인치 노트북/);assert.doesNotMatch(n.text,/가격이,/);assert.match(n.hook.payoff,/사양|메모리|저장/);
 const p=plan('편스토랑 차승원 국민함박 돼지고기 소고기 황금비율로 만드는 함박스테이크 레시피','편스토랑 차승원');
 assert.match(p.hook.title,/함박/);assert.match(p.hook.payoff,/고기/);assert.doesNotMatch(p.hook.title,/황금비율|보장/);
 const m=plan('미스터트롯4 참가자 첫방송부터 강력한 우승 후보?');
 assert.match(m.hook.title,/미스터트롯4/);assert.doesNotMatch(m.hook.title,/우승/);
});
