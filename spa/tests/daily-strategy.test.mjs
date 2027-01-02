import test from 'node:test';
import assert from 'node:assert/strict';
import { strategyLanes, sanitizeEvidence, strategyWindow, fitActions, cleanStrategyUrl, dayKey, receipt } from '../src/lib/dailyStrategy.mjs';
import { calendar } from '../scripts/strategy-calendar.mjs';
const now=Date.parse('2027-01-02T14:00:00Z'), hour=3600000, day=24*hour;
const iso=ms=>new Date(now+ms).toISOString();
const base={category:'자동차',keyword:'전기차 충전비',measuredAt:iso(-hour),searchVolume:3000,documentCount:530,
  week:2,blogCount:5,seatAt:now-hour,bid:1700,trend:{recentChangePct:50,asOf:'2026-12-27'}};
const raw={pool:[base],gaps:[],watch:[],calendar:[],tomorrow:[],affiliate:[]};
const lanes=(data={},opts={})=>strategyLanes({...raw,...data},{now,seed:'a',...opts});
test('golden ranking protects actual headroom and time, includes multiple paths without claiming conversion',()=>{
 const pool=[{...base,keyword:'문서과다',documentCount:9000000},{...base,keyword:'역전',searchVolume:99,documentCount:1},
 {...base,keyword:'관심 하락',trend:{...base.trend,recentChangePct:-70}},{...base,keyword:'기간경과',measuredAt:iso(-day*9)},
 {...base,keyword:'조용한 글감',week:0},base,{...base,keyword:'전기차충전비'}];
 const {live,money}=lanes({pool});
 assert.deepEqual(live.map(x=>x.keyword),[base.keyword]);
 assert.equal(money[0].keyword,base.keyword);
 assert.ok(!money.some(x=>x.keyword==='문서과다'||x.keyword==='역전'));
 assert.equal(lanes({pool:[]}).live.length,0);
 assert.equal(lanes({pool:[{...base,bid:0,keyword:'하얀 고양이'}]}).money.length,0);
 assert.equal(lanes({pool:[{...base,seatAt:now-49*hour}]}).live.length,0);
 assert.equal(lanes({pool:[{...base,blogCount:undefined}]}).live.length,1);
 assert.equal(lanes({pool:[{...base,measuredAt:iso(hour)}]}).live.length,0);
});
test('tomorrow rolls over exactly at Korean midnight, date-only never has an invented clock',()=>{
 assert.equal(dayKey(now),'2027-01-02');
 const tomorrow=[{...base,target:'2027-01-03'},{...base,keyword:'지남',target:'2027-01-02'}];
 assert.equal(lanes({tomorrow}).next.length,1);
 assert.equal(lanes({tomorrow},{now:now+hour}).next.length,0);
 for(const [h,out] of [[1,6],[6,6],[7,12],[19,24],[25,null],[0,null]])assert.equal(strategyWindow(now+hour*h,now),out);
 const event={kind:'schedule',title:'배우 신예인 첫 방송',startsAt:iso(4*hour),id:'a',watch:[{url:'https://example.com/go',name:'신예인',signal:'첫 방송',quote:'신예인 첫 방송',suggestions:['신예인 방송시간']}]};
 const cal=calendar({cards:[event,{...event,id:'b',dateOnly:true},{...event,id:'c',title:'무관',watch:[]},null],generatedAt:iso(-hour)},now);
 assert.equal(cal.length,1);assert.equal(cal[0].starts,now+4*hour);
 assert.equal(lanes({calendar:cal}).next[0].keyword,'신예인');
 assert.equal(lanes({calendar:cal},{now:now+hour*4}).next.length,0);
 assert.equal(calendar({cards:[event],generatedAt:iso(-day*3)},now).length,0);
 assert.deepEqual(calendar(null,now),[]);
});
test('expert source freshness and exact-title repair work without account leakage',()=>{
 const watch=[{...base,overlap:2,signalAt:now-hour,sources:[{title:'a',url:'https://abc.kr/1',publishedAt:iso(-hour)},{title:'b',url:'https://d.kr/2',publishedAt:iso(-day)}]}];
 assert.equal(lanes({watch}).watch.length,1);
 assert.equal(lanes({watch},{now:now+day*7}).watch.length,0);
 const posts=[{title:'전기차 충전비 상세 비교',url:'https://blog.naver.com/abcd/123'}];
 const mine=lanes({}, {posts});assert.equal(mine.personal.length,0);
 assert.equal(mine.repair[0].matchedTitle,posts[0].title);
 const tracked=[{keyword:base.keyword,rank:13,available:true,updated:now-hour}];
 assert.match(fitActions(tracked,now)[0].action,/13위/);
 assert.match(fitActions([{...tracked[0],available:false}],now)[0].action,/다시/);
 assert.match(fitActions([{...tracked[0],rank:null}],now)[0].action,/밖/);
 assert.match(fitActions([{...tracked[0],rank:3,previousRank:9}],now)[0].action,/3위/);
 assert.equal(lanes({},{posts:[{title:'자동차 비교'}]}).personal.length,1);
 assert.equal(lanes({},{tracked}).repair.length,1);
});
test('avoid stale facts, unsafe links and distinguish missing results from zero',()=>{
 const stale=sanitizeEvidence({...base,at:now-25*hour,titles:['예전'],seatAt:now-50*hour,trend:{asOf:'2026-12-01',recentChangePct:60}},now);
 assert.equal(stale.titles,undefined);assert.equal(stale.week,undefined);assert.equal(stale.trend,undefined);
 for (const raw of ['javascript:alert(1)','https://x:y@abc.com/','https://localhost/x','https://example.com/?token=secret',null])assert.equal(cleanStrategyUrl(raw),null);
 assert.ok(cleanStrategyUrl('https://blog.naver.com/demo/123'));
 assert.equal(receipt({clicks:0,orders:0,revenue:0}).rate,null);
 assert.equal(receipt({clicks:100,orders:5,revenue:12500}).rate,5);
 assert.equal(receipt({clicks:100,orders:5,revenue:12500}).perClick,125);
 for(const clicks of [-1,1.5,NaN,null,'',1e15])assert.equal(receipt({clicks,orders:0,revenue:0}),null);
});
test('distribute only inside the same evidence band and give each blog a stable mix',()=>{
 const pool=Array.from({length:25},(_,i)=>({...base,keyword:'전기차 요금 비교 '+i}));
 const picks=seed=>lanes({pool},{seed}).live.map(x=>x.keyword);
 assert.deepEqual(picks('z'),picks('z'));
 assert.notDeepEqual(picks('a'),picks('b'));
 assert.equal(lanes({pool},{query:'요금비교24'}).live.length,1);
 assert.equal(lanes({pool},{category:'게임'}).live.length,0);
 assert.equal(lanes({pool},{category:'자동차'}).live.length,25);
});
