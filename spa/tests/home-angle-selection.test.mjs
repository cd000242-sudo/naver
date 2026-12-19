import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {createLoader,React} from './helpers/load-ts.mjs';
const load=createLoader();
const {selectTen}=load('../../src/lib/dailyTen.ts');
const {DailyList}=load('../../src/components/leword/DailyTen.tsx');
const {editorNotes}=load('../../src/lib/homeEditorNotes.ts');
const now=Date.parse('2026-12-19T07:20:00Z');
const rows=editorNotes.map((n,i)=>({url:n.url,title:n.original,fromAt:'2026-12-19T03:00:00Z',toAt:'2026-12-19T07:00:00Z',publishedAt:'2026-12-19T01:00:00Z',metrics:{likes:{from:0,to:i+2}}}));
const data={rows,homefeedWeek:[{url:'https://blog.naver.com/tech/123',title:'맥북 에어, 사양이 같아도 4만원 차이가 난 이유',day:'2026-12-14',rank:3}]};
test('분야별 추천은 전체 10개를 나중에 거르지 않고 원본 후보에서 다시 선정한다',()=>{
 for(const category of new Set(editorNotes.map(n=>n.category))){
  const items=selectTen(data,null,now,category);
  assert.ok(items.length,category);
  for(const s of items){
   assert.equal(s.category,category);assert.ok(s.angle?.ready,s.url);
   assert.equal(s.plan.hook.title,s.angle.title);
   assert.ok(s.plan.text.includes(s.angle.title)&&s.plan.text.includes(s.angle.payoff));
  }
 }
 assert.equal(selectTen({...data,rows:[]},null,now,'게임').length,0);
 assert.equal(selectTen(data,null,now,'게임')[0].angle.ready,true);
});
test('추천 분야 탭에서도 대표 제목과 독자 질문, 실제 홈판 비교가 같은 원문을 가리킨다',()=>{
 const items=selectTen(data,null,now,'IT');
 const html=renderToStaticMarkup(React.createElement(DailyList,{items,mode:'feed'}));
 for(const t of ['실제 홈판 제목과 비교','다른 각도','3위','첫 문단에서 줄 답','저장 용량','클릭','작성 지시문 복사'])assert.ok(html.includes(t),t);
 assert.doesNotMatch(html,/주택연금/);
});
