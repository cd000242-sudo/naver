import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {createLoader,React} from './helpers/load-ts.mjs';
const load=createLoader(),{DailyList}=load('../../src/components/leword/DailyTen.tsx');
const {selectTen}=load('../../src/lib/dailyTen.ts');
const now=Date.parse('2026-12-18T00:30:00+09:00');
const story={url:'https://blog.naver.com/sample/901',title:'티빙 요금제 가격'};
const row={...story,publishedAt:'2026-12-17T14:00:00Z',fromAt:'2026-12-17T14:20:00Z',toAt:'2026-12-17T15:10:00Z',metrics:{likes:{from:10,to:24}}};
function render(mode,data){
 const items=selectTen(data,null,now);
 return renderToStaticMarkup(React.createElement(DailyList,{mode,items,onAnalyze:()=>{}}));
}
test('both entry points show the same writing plan with a different lead and real dated evidence',()=>{
 const data={rows:[row],homefeedWeek:[{...story,day:'2026-12-17',rank:4}]};
 const search=render('search',data),feed=render('feed',data);
 assert.notEqual(search,feed);
 for(const html of [search,feed]){
   for(const s of ['왜 오늘','공감 10 → 24','홈판 상위 4위','검색 제목','홈판 제목','작성 지시문 복사','이미지','넣을 내용','뺄 내용',story.url,'검색어 분석','미측정'])assert.ok(html.includes(s),s);
   assert.doesNotMatch(html,/오늘 쓸 글 10개|작성 안내 준비 중/);
 }
});
test('feed shows the recommended headline in the list and detail with its own copy action',()=>{
 const data={rows:[row]},html=render('feed',data);
 const hook=selectTen(data,null,now)[0].plan.hook;
 assert.ok(hook && html.split(hook.title).length>=3);
 for(const value of [hook.reason,hook.stop,hook.payoff,'제목만 복사','홈판 제목으로 보기','첫 문단에서 줄 답'])assert.ok(html.includes(value),value);
});
test('do not label reaction-only posts as exposure and keep the source measurement separate',()=>{
 const html=render('search',{rows:[row],terms:[{asOf:row.toAt,keyword:'티빙 요금제',volume:3400,documents:null}]});
 assert.match(html,/3,400회/);
 assert.match(html,/홈판 노출 미확인/);
 assert.doesNotMatch(html,/홈판 상위 \d+위|문서 0개/);
});
