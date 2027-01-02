import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrialFeed } from '../scripts/build-trial-feed.mjs';
import { recommendForBlog } from '../src/lib/trialRecommendations.mjs';
import { evidenceFor, opportunityPool } from '../scripts/strategy-evidence.mjs';
const now = Date.parse('2027-01-02T09:00:00Z');
const at = new Date(now-3600000).toISOString();
const old = new Date(now-29*86400000).toISOString();
const keyword = '전기차 충전비';
const row = { keyword, topic:'자동차', searchVolume:2000,documentCount:160,measuredAt:at };
const slot = rank=>({rank,title:keyword+' 비교 '+rank,coverage:1});
const board = {rows:[{...row,serp:{slots:[3,1,2,4,6,5].map(slot)},money:{value:420},subKeywords:[{keyword:'전기차 급속 충전비'}]}]};
const details={entries:{[keyword]:{demandAt:at,demand:{recentChangePct:73,asOf:'2026-12-27'},guideAt:at,
    kinQuestions:[{title:'전기차 충전비는 어디서 보나요?',private:'NEVER'},{title:'https://example.com/?token=NEVER'}]}}};
const seats={seats:{[keyword]:{seat:'open',blogCount:8,week:2,at}}};
const data = { board,seats,details };
test('uses exact query independent clocks and only public details',()=>{
 const item=evidenceFor(data,now)({keyword:'전기차충전비'});
 assert.equal(item.bid,420);assert.equal(item.seatAt,Date.parse(at));
 assert.equal(item.week,2);assert.equal(item.blogCount,8);
 assert.deepEqual(item.questions,['전기차 충전비는 어디서 보나요?']);
 assert.deepEqual(item.related,['전기차 급속 충전비']);
 assert.equal(item.trend.recentChangePct,73);
 assert.equal(item.titles[0],keyword+' 비교 1');assert.equal(item.titles.length,6);
 assert.deepEqual(evidenceFor(data,now)({keyword:'전기차'}),{keyword:'전기차'});
 const feed=buildTrialFeed(data,now,()=>{});
 assert.equal(feed.golden[0].week,2);
 assert.doesNotMatch(JSON.stringify(feed),/NEVER/);
});
test('another refresh cannot launder old evidence, malformed scores or future dates',()=>{
 const stale=evidenceFor({...data,board:{rows:[{...board.rows[0],serp:{...board.rows[0].serp,measuredAt:old}}]}},now)({keyword});
 assert.equal(stale.titles,undefined);
 const future={...board.rows[0],serp:{...board.rows[0].serp,measuredAt:new Date(now+20).toISOString()}};
 assert.equal(evidenceFor({board:{rows:[future]}},now)({keyword}).titles,undefined);
 const legacy=evidenceFor({seats:{seats:{[keyword]:{week:2,at,seat:'open'}}}},now)({keyword});
 assert.equal(legacy.week,2);
 assert.equal(legacy.blogCount,undefined);
 assert.deepEqual(evidenceFor(data,now+31*86400000)({keyword}),{keyword});
 assert.deepEqual(evidenceFor(data,now-15*86400000)({keyword}),{keyword});
 const bad=evidenceFor({seats:{seats:{[keyword]:{...seats.seats[keyword],week:12}}},board:{rows:[{...row,money:{value:-10},serp:{slots:[1,1,2,3,4,5].map(slot)}}]}},now);
 assert.deepEqual(bad({keyword}),{keyword});
});
test('paid pool uses freshest source, never flips the ratio, avoids expired calendar words and rejects duplicates',()=>{
 const rows=[row,{...row,keyword:'전기차충전비',searchVolume:1200,measuredAt:new Date(now-1000).toISOString()},
  ...[{documentCount:2010},{documentCount:2000},{documentCount:0},{measuredAt:old},{stale:true},
    {documentCountMeasured:false},{searchVolumeLt10:true},{searchVolumeMeasuredAt:old}, {manyPosts:true},
    {revalidation:{status:'rejected'}},{keyword:'추석 고속도로 통행료'},{keyword:'2026년 5월 자동차'}]
  .map((x,i)=>({...row,keyword:'불가 '+i,...x}))];
 const result=opportunityPool({picks:{topics:[{topic:'자동차',rows}]},board:{rows:[null]}},now);
 assert.equal(result.length,1);assert.equal(result[0].searchVolume,1200);
 assert.equal(result[0].category,'자동차');
 assert.deepEqual(opportunityPool({},now),[]);
});
test('prefer proven blog visibility, while skipping tracked keywords and stale/failed rank evidence',()=>{
 const posts=[{title:'자동차 신차 소식'},{title:'제주 여행 코스'}];
 const car={...row,keyword:'전기차 충전비',category:'자동차'};
 const trip={...row,keyword:'제주도 호텔',category:'국내여행',searchVolume:2900};
 const win={keyword:'중고차 매매',available:true,rank:5,checked:20,updated:now-86400000};
 const run=(tracked)=>recommendForBlog({items:[trip,car],now,posts,tracked});
 assert.equal(run([])[0].keyword,trip.keyword);
 assert.equal(run([win])[0].keyword,car.keyword);
 assert.match(run([win])[0].reason,/5위/);
 for (const override of [{updated:0},{available:false},{rank:null},{rank:18},{updated:now+1}])assert.equal(run([{...win,...override}])[0].keyword,trip.keyword);
 assert.deepEqual(run([{...win,keyword:car.keyword}]).map(x=>x.keyword),[trip.keyword]);
});
