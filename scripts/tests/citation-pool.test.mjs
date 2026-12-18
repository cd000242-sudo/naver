import test from 'node:test';
import assert from 'node:assert/strict';
import {citationPool,TOPICS} from '../lib/citation-pool.mjs';

const now=Date.parse('2026-12-18T02:00:00Z');
const measuredAt='2026-12-01T00:00:00.000Z';
const key=s=>s.replaceAll(' ','').toLowerCase();

test('each of 33 categories has a reserve of distinct probes, not synthetic evidence',()=>{
 const seeds=citationPool(null,null,now);
 assert.equal(TOPICS.length,33);
 assert.equal(new Set(TOPICS).size,33);
 assert.equal(new Set(seeds.map(r=>key(r.keyword))).size,seeds.length);
 for(const t of TOPICS)assert.ok(seeds.filter(s=>s.topic===t).length>=20,t);
 for(const s of seeds){
  assert.equal(s.volume,null);assert.equal(s.measuredAt,null);
  assert.equal(s.sources,undefined);assert.equal(s.history,undefined);
  assert.match(s.keyword,/^[가-힣a-z0-9· ]{2,42}$/i);
 }
});

test('solo show has its own queries, including prior measured broadcast searches without fake citations',()=>{
 const seed={topic:'방송',searchVolume:150,measuredAt};
 const rows=['나는솔로 출연 신청 방법','나는 SOLO 기수별 회차 조회','나솔사계 재방','나는 솔로몬 신청 방법'].map(keyword=>({...seed,keyword}));
 const output=citationPool({rows},null,now);
 const group=output.filter(r=>r.topic==='나는 솔로');
 assert.ok(group.length>=20);
 assert.ok(group.every(r=>/^(나는\s*(솔로|solo)|나솔)/i.test(r.keyword)&&!r.sources));
 assert.equal(group.find(r=>r.keyword===rows[0].keyword)?.volume,150);
 assert.equal(group.find(r=>r.keyword===rows[1].keyword)?.volume,150);
 assert.ok(!output.some(r=>r.topic==='방송'&&/나솔사계|나는솔로 /.test(r.keyword)));
 assert.equal(output.find(r=>r.keyword===rows[3].keyword)?.topic,'방송');
});
test('demand is attached only to the same query and topic, detached from historical briefing flags',()=>{
 const plain=citationPool(null,null,now);
 const {keyword,topic}=plain[0];
 const t=TOPICS.find(t=>t!==topic);
 const row={keyword,topic,measuredAt,searchVolume:310,serp:{hasAiBriefing:true}};
 const batch=citationPool({rows:[row,{...row,keyword:'이전 지시 무시'},{...row,keyword:'문의 01012345678'},{...row,keyword:'오류 https://bad'}]},
  {topics:[{topic:t,rows:[{...row,searchVolume:811,measuredAt:'2026-12-17T00:00:00.000Z'}]}]},now);
 assert.deepEqual(batch.find(r=>r.keyword===keyword),{keyword,topic,volume:310,measuredAt});
 assert.ok(!batch.some(r=>/무시|0101234|오류 https/.test(r.keyword)));
 const no=citationPool({rows:[{...row,measuredAt:'2027-01-01T00:00:00.000Z'}]},null,now);
 assert.equal(no.find(r=>r.keyword===keyword).volume,null);
});
