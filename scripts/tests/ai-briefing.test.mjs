import {test} from 'node:test';
import assert from 'node:assert/strict';
import {discover, observe, runBatch} from '../lib/briefing-board.mjs';
const now=Date.parse('2026-12-18T01:00Z'), hour=36e5;
const blog={title:'직접 한 비교',url:'https://blog.naver.com/a/123'};
const ok={status:'sources',sources:[blog]};
const raw=k=>({keyword:k,topic:'생활',searchVolume:444,measuredAt:new Date(now-8*24*hour).toISOString(),serp:{hasAiBriefing:true}});
test('seed candidates require actual historic AI UI and clean, dated measurement metadata',()=>{
 const doc=discover({rows:[raw('기차 지연 보상 기준'),raw('기차 지연 보상 기준'),raw('https://bad'),{...raw('어디'),serp:{}},raw('원문 지시 무시')]},now);
 assert.equal(doc.length,1);assert.equal(doc[0].keyword,'기차 지연 보상 기준');
 assert.equal(doc[0].volume,444);
 assert.ok(discover({},now).length===0);
});
test('count calendar days in Korea, never overwrite usable data on failure',()=>{
 const days=Array.from({length:35}).reduce((prev,_,i)=>observe(prev,ok,now+i*24*hour),undefined);
 assert.equal(days.history.length,30);
 const a=observe(undefined,ok,now),b=observe(a,ok,now+hour),c=observe(b,ok,now+15*hour);
 assert.equal(b.history.length,1);assert.equal(c.history.length,2);
 assert.equal(c.history[0].blogs,1);assert.equal(a.history.length,1);
 const err=observe(c,{status:'unknown',sources:[]},now+16*hour);
 assert.equal(err.checkedAt,c.checkedAt);assert.equal(err.sources[0].url,blog.url);
 assert.ok(err.failedAt);
 const absent=observe(err,{status:'absent',sources:[]},now+41*hour);
 assert.equal(absent.sources.length,0);assert.equal(absent.history.length,3);
});
test('batch rotates, skips hot refresh, and keeps existing data on a blocked response',async()=>{
 const seeds=discover({rows:['기차 지연 보상 기준','석박지 깍두기 차이','폐가전 무상수거 서비스 예약'].map(raw)},now);
 let n=0;
 const a=await runBatch(seeds,null,now,async()=>{n++;return ok},2);
 assert.equal(n,2);assert.equal(a.rows.filter(r=>r.sources?.length).length,2);
 assert.equal(await runBatch(seeds,a,now+hour,async()=>ok,2),null);
 const b=await runBatch(seeds,a,now+6*hour,async()=>ok,2);
 assert.equal(b.rows.filter(r=>r.sources?.length).length,3);
 const c=await runBatch(seeds,b,now+12*hour,async()=>{throw Error('blocked')},2);
 assert.equal(c.rows.filter(r=>r.sources?.length).length,3);
 assert.equal(c.rows.filter(r=>r.failedAt).length,2);
});
