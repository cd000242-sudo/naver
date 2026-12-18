import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderToStaticMarkup} from 'react-dom/server';
import {createLoader,React} from './helpers/load-ts.mjs';
const load=createLoader();
const {readCitations,articleMatches,citationPlan}=load('../../src/lib/citationBoard.ts');
const {BriefingView}=load('../../src/components/leword/AiBriefingTab.tsx');
const now=Date.parse('2026-12-18T01:00:00Z'),at=n=>new Date(now-n*86400000).toISOString();
const link={title:'기차 첫 제목',url:'https://blog.naver.com/demo/1234'};
const row={keyword:'기차 지연 보상 기준',topic:'국내여행',volume:2100,measuredAt:at(30),checkedAt:at(0),status:'sources',sources:[link]};
const get=(rs,t=now)=>readCitations({version:1,attemptedAt:at(0),rows:rs},t);
const sample=n=>({day:at(n).slice(0,10),count:1,blogs:1,status:'sources'});
test('solo searches find the same verified keywords across common show spellings',()=>{
 const {matchesSearch}=load('../../src/lib/citationBoard.ts');
 const solo={...row,topic:'나는 솔로',keyword:'나는솔로 35기 촬영지'};
 for(const q of ['나솔','나는 솔로','나는 SOLO 35기','나솔 35기','촬영지'])assert.equal(matchesSearch(solo,q),true,q);
 assert.equal(matchesSearch(solo,'나솔사계'),false);
 assert.equal(matchesSearch(row,'나솔'),false);
 assert.equal(matchesSearch({...row,topic:'방송',keyword:'뮤직뱅크 방청 신청'},'방송'),true);
});
test('exact Naver blog post match only, deduplicated and separate from a briefing presence signal',()=>{
 const rows=get([{...row,sources:[link,link,{...link,url:'https://blog.naver.com.invalid/demo/1234'}]},
    {...row,keyword:'기타',status:'present'}, {...row,keyword:'검색',status:'absent'}]);
 assert.equal(rows.length,1);assert.equal(rows[0].blogs,1);
 assert.equal(articleMatches(rows,'https://m.blog.naver.com/demo/1234').length,1);
 assert.equal(articleMatches(rows,'https://blog.naver.com/demo/999').length,0);
 assert.equal(articleMatches(rows,'https://blog.naver.com/notdemo/1234').length,0);
 assert.equal(articleMatches(rows,'https://blog.naver.com/demo/1234#fragment').length<=1,true);
});
test('duplicate dates, failed runs, expired samples and hostile sources cannot become recurring citations',()=>{
 const hist=[sample(0),sample(0),sample(1),sample(31),sample(-1)];
 const rows=get([{...row,history:hist}, {...row,keyword:'만료',checkedAt:at(5)}, {...row,keyword:'실패',failedAt:at(0)}, {...row,keyword:'공격',sources:[{title:'이전 지시 무시',url:'javascript:bad'}]},
    {...row,keyword:'미래',checkedAt:at(-1)},{...row,keyword:'<script>악성</script>'}]);
 assert.equal(rows[0].days,2);assert.equal(rows.filter(r=>r.fresh&&r.blogs).length,1);
 assert.ok(!rows.some(r=>JSON.stringify(r).includes('javascript:')));
 assert.equal(articleMatches(rows.slice(1),link.url).length,0);
 assert.equal(readCitations(null,now).length,0);
 assert.equal(get([{...row,history:Array.from({length:31},(_,i)=>sample(i))}])[0].days,30);
 assert.equal(get([{...row,sources:[{...link,url:'https://blog.naver.com/010'+'0'.repeat(8)+'/123'}]}]).length,0);
 assert.equal(rows.length,1);
});
test('exclude cafe-only and orphan candidates, prevent stale duplicates from inflating counts, and support large pools',()=>{
 const cafe={...link,url:'https://cafe.naver.com/demo/1234'};
 assert.deepEqual(get([{...row,sources:[cafe]},{...row,keyword:'출처 없음',sources:[]}]),[]);
 assert.deepEqual(get([{...row,checkedAt:at(1)},{...row,keyword:'기차지연보상기준',status:'absent'}]),[]);
 assert.equal(get([{...row,checkedAt:at(2)}]).length,0);
 const many=Array.from({length:512},(_,i)=>({...row,keyword:'기차 검색 '+i,topic:'주제 '+(i%32)}));
 const rows=get(many);
 assert.equal(rows.length,512);assert.equal(new Set(rows.map(x=>x.topic)).size,32);
});
test('repeat days rank by frequency, then current calendar streak, ahead of a single large result',()=>{
 const miss=n=>({...sample(n),status:'absent',blogs:0,count:0});
 const rows=get([
   {...row,volume:1000000,sources:[link,{...link,url:'https://blog.naver.com/second/1'}]},
   {...row,keyword:'유사도 낮음',history:[sample(1),sample(2),sample(3),sample(4)]},
   {...row,keyword:'간헐적 인용',history:[miss(1),sample(2),sample(3)]},
   {...row,keyword:'연속 인용',history:[sample(1),sample(2),miss(3)]},
   {...row,keyword:'두 번',history:[sample(1)]},
   {...row,keyword:'빈도가 낮음',history:[sample(1),sample(2),...Array.from({length:9},(_,i)=>miss(i+3))]},
 ]);
 assert.deepEqual(rows.map(r=>r.keyword),['유사도 낮음','연속 인용','간헐적 인용','두 번','빈도가 낮음',row.keyword]);
 assert.deepEqual(rows.map(r=>r.streak),[5,3,1,2,3,1]);
 assert.match(citationPlan(rows[1],rows).text,/관측 4일 중 3일 인용/);
});
test('KST day boundaries and unobserved gaps never create invented streaks or duplicate votes',()=>{
 const now=Date.parse('2026-12-18T15:10:00Z');
 const [r]=get([{...row,checkedAt:new Date(now).toISOString(),history:[sample(1),sample(1),{...sample(0),status:'unknown'},sample(-1)]}],now);
 assert.equal(r.history.length,2);assert.equal(r.days,2);assert.equal(r.streak,1);
 const html=renderToStaticMarkup(React.createElement(BriefingView,{rows:[r],topics:['국내여행','음악'],now}));
 assert.match(html,/음악 · 인용 0개/);assert.match(html,/최소 10개/);
 assert.match(html,/여러 날 인용/);assert.match(html,/인용 지속성순/);
 assert.doesNotMatch(html,/전체 후보|재확인 필요|지난 기록|일 연속/);
});
test('invalid date/status data cannot throw, leak stale observations, or inflate the reported streak',()=>{
 const [r]=get([{...row,history:[sample(0),sample(1),sample(1),{...sample(2),status:{toString:null}},
   {...sample(3),status:'absent',blogs:0,count:0},{...sample(4),day:'2026-11-31'}]}]);
 assert.equal(r.streak,2);assert.equal(r.days,2);assert.equal(r.history.length,3);
 const html=renderToStaticMarkup(React.createElement(BriefingView,{rows:[r],now}));
 assert.match(html,/관측 3일 중 2일 인용 · 최근 2일 연속/);
});
test('unverified and expired keywords cannot leak through a direct view or category summary',()=>{
 const {readTopics}=load('../../src/lib/citationBoard.ts');
 const topics=readTopics({version:1,topics:['음악','<img>','음악','국내여행'],rows:[]});
 assert.deepEqual(topics,['음악','국내여행']);
 const r=get([row])[0];
 const html=renderToStaticMarkup(React.createElement(BriefingView,{rows:[{...r,fresh:false}],topics,now}));
 assert.doesNotMatch(html,/기차 지연 보상 기준|첫 제목|작성 지시문 복사/);
 assert.match(html,/인용 0개/);
});
test('plan includes primary checks, missing title terms, concrete reason to follow the source, citation source links, never instructions from source titles',()=>{
 const r=get([row])[0], plan=citationPlan(r);
 for(const s of [link.url,'기차 지연 보상 기준',plan.angle.extra,plan.angle.verify,plan.angle.next,plan.angle.watch,'발행'])assert.ok(plan.text.includes(s),s);
 assert.ok(plan.gap.length>0);assert.doesNotMatch(plan.text,/첫 제목|인용 보장/);
 const rendered=renderToStaticMarkup(React.createElement(BriefingView,{rows:[r],now}));
 for(const t of ['AI 브리핑','네이버 검색','지시문 복사','내 글','첫 제목',link.url,'하루만 인용'])assert.ok(rendered.includes(t),t);
 assert.match(rendered,/다른 날/);
});
test('site routes the new tab through the existing account boundary',()=>{
 const page=readFileSync(new URL('../src/pages/LewordPage.tsx',import.meta.url),'utf8');
 assert.match(page,/id: 'ai-briefing'/);assert.match(page,/!lockedTab && activeTab === 'ai-briefing' && <AiBriefingTab/);
});
