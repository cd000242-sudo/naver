import test from 'node:test';
import assert from 'node:assert/strict';
import {recapture} from '../scripts/measure-daily.mjs';
const now=Date.parse('2026-12-18T01:00:00Z'),when=n=>new Date(now-n*60000).toISOString();
const source=n=>({url:'https://blog.naver.com/blog'+n+'/'+(200+n),title:'원문 '+n,publishedAt:when(300)});
const obs=n=>({...source(n),platform:'naver-blog',metrics:{likes:n},capturedAt:when(120)});
const reply=(id,reactions=[{count:10},{count:4}])=>({ok:true,json:async()=>({contents:[{contentsId:id,reactions}]})});
const call=(rows,fn)=>recapture(rows.map(x=>({...x,platform:'naver-blog'})),rows,{now,fetcher:fn});
test('public recheck is bounded and only accepts an exact response for the same post',async()=>{
 const rows=Array.from({length:60},(_,n)=>obs(n+1));
 let requests=0;
 const extra=await call(rows.concat(rows),async url=>{
   requests++;const target=new URL(url);assert.equal(target.origin,'https://blog.like.naver.com');
   return reply(target.searchParams.get('q').slice(5,-1));
 });
 assert.equal(requests,16);assert.equal(extra.length,16);assert.equal(extra[0].metrics.likes,14);
 assert.equal(new Set(extra.map(x=>x.url)).size,16);
 assert.equal(extra[0].capturedAt,when(0));
});
test('malformed counters, future, stale, unknown, too close, failures and wrong URL cannot act as new observations',async()=>{
 const bad=[{url:'https://evil/1'},{metrics:{likes:null}},{capturedAt:when(-5)},{capturedAt:when(2)},{capturedAt:when(1500)},{publishedAt:when(1)}];
 let n=0;
 assert.deepEqual(await call(bad.map((patch,i)=>({...obs(i+1),...patch})),()=>n++),[]);assert.equal(n,0);
 for(const fn of [()=>reply('blog1_201',[]),()=>({ok:true,json:async()=>({contents:[1,2].map(count=>({contentsId:'blog1_201',reactions:[{count}]}))})}),()=>reply('unrelated'),()=>reply('blog1_201',[{count:null}]),()=>reply('blog1_201',[{count:-1}]),()=>({ok:false}),()=>{throw new Error('offline')}])assert.deepEqual(await call([obs(1)],fn),[]);
});
