import test from 'node:test';
import assert from 'node:assert/strict';
import { reserveBoard, selectBoard } from '../scripts/strategy-reserve.mjs';
import { strategyLanes } from '../src/lib/dailyStrategy.mjs';
import { readFileSync } from 'node:fs';
const now=Date.parse('2027-01-02T07:00:00.000Z'),at=new Date(now-3600000).toISOString();
const record={keyword:'마을 체험',category:'여행',recommended:true,capturedAt:at,private:'SECRET',metrics:{query:'마을 체험',private:'SECRET'},
 sources:[{name:'글',title:'마을 체험',url:'https://one.example.com/2',publishedAt:at,body:'SECRET'}]};
const valid={generatedAt:at,candidates:[record,{...record,recommended:false}]};
test('only explicitly approved and public fields survive a partial refresh',()=>{
 const copy=reserveBoard(valid,now);
 assert.ok(!JSON.stringify(copy).includes('SECRET'));
 assert.equal(copy.candidates.length,1);
 assert.equal(copy.candidates[0].capturedAt,at);
 const partial={generatedAt:new Date(now).toISOString(),status:'partial',candidates:[{...record,recommended:false}]};
 assert.match(selectBoard(partial,copy,now).fallbackLabel,/이전 검증 자료.*01.02.*15:00/);
 assert.equal(selectBoard(valid,copy,now),valid);
 for(const time of [now-7200000,now+7*86400000])assert.equal(selectBoard(partial,copy,time),partial);
 assert.equal(selectBoard({...partial,status:'ok'},copy,now).fallbackLabel,undefined);
 assert.equal(reserveBoard({...valid,candidates:[{...record,capturedAt:'bad'}]},now),null);
 assert.equal(selectBoard(partial,null,now),partial);
});
test('200 members get diverse top three for equally credible opportunities, keeping real schedules first',()=>{
 const pool=Array.from({length:35},(_,i)=>({keyword:'보험 가격 '+i,searchVolume:3000,documentCount:i<3?300:1400,week:1,seatAt:now,
   measuredAt:at,trend:{recentChangePct:60,asOf:'2027-01-01'},questions:['보험 가격 '+i+' 비교'],bid:1500,target:'2027-01-03'}));
 const data={pool,tomorrow:pool,calendar:[{keyword:'확인 일정',starts:now+10000}]};
 const sets={live:new Set(),money:new Set(),next:new Set()};
 for(let i=0;i<200;i++){
   const lanes=strategyLanes(data,{now,seed:String(i)});
   assert.equal(lanes.next[0].keyword,'확인 일정');
   for(const [key,s] of Object.entries(sets))s.add(lanes[key].slice(0,3).map(r=>r.keyword).sort().join(','));
 }
 for(const [key,s] of Object.entries(sets))assert.ok(s.size>50,key+' '+s.size);
});
test('fresh benchmark sources and product signals spread across readers, related titles kept apart',()=>{
 const rows=Array.from({length:25},(_,i)=>({keyword:'장보기'+i+' 가격',searchVolume:1500,documentCount:600,week:1,seatAt:now,
   measuredAt:at,bid:i?50:1800,overlap:3,signalAt:now-3600000,sources:['a','b'].map(name=>({url:'https://'+name+'.org/4',publishedAt:at}))}));
 const data={pool:rows,watch:rows,tomorrow:['가나라마 요금제','가나라마 패밀리 요금','가나다라 혜택'].map(keyword=>({keyword,target:'2027-01-03'}))};
 const seen=[new Set(),new Set()];
 for(let i=0;i<99;i++){
   const {next,money,watch}=strategyLanes(data,{now,seed:String(i)});
   assert.notEqual(next[0].keyword.slice(0,4),next[1].keyword.slice(0,4));
   seen[0].add(money[0].keyword);seen[1].add(watch[0].keyword);
 }
 assert.ok(seen.every(s=>s.size>16));
});
test('legacy members who open their connected blog reach the site login',()=>{
 const src=readFileSync(new URL('../src/components/auth/LewordGate.tsx',import.meta.url),'utf8');
 assert.match(src,/!site\.community && \(!site\.leword \|\| trialRequested\)/);
});
