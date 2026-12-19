import test from 'node:test';
import assert from 'node:assert/strict';
import {createLoader} from './helpers/load-ts.mjs';
const load=createLoader();
const {soloSignals,newerSoloSeason}=load('../../src/lib/soloSignals.ts');
const now=Date.parse('2026-12-19T03:00:00.000Z');
const at=h=>new Date(now-h*3600000).toISOString();
const title='나는 솔로 35기 정숙, 첫인상 3표';
const post=(author='alpha',n=1,text=title)=>({title:text,url:'https://blog.naver.com/'+author+'/'+n,publishedAt:at(10)});
const row=(base=post(),change=5)=>({...base,fromAt:at(3),toAt:at(1),metrics:{likes:{from:27,to:27+change}}});
const proof=(r=post(),rank=7)=>({...r,day:'2026-12-18',rank});
const signal=(data,terms=['정숙','첫인상'],advisor)=>soloSignals(data,advisor,now,35,terms);
const empty={posts:[],channels:0,rises:[],proofs:[]};

test('match scene on one article only, retain exact URLs, dedupe mobile aliases and count distinct blogs',()=>{
 const other=post('beta',8,'《나는 SOLO》 35기 첫 인상 선택 결과, 정숙은 3표');
 const alt={...post(),url:'https://m.blog.naver.com/alpha/1?ref=share'};
 const source={clusters:[[post(),alt,other,post('alpha',2,'나솔35기 정숙 첫인상')]],rows:[row(alt),row(other)],homefeedWeek:[proof(other)]};
 const s=signal(source,['정숙','첫인상'],{homefeedTitles:[post()],day:'2026-12-18'});
 assert.equal(s.channels,2);
 assert.equal(s.posts.length,3);
 assert.equal(s.rises.length,2);
 assert.ok(s.rises.every(r=>r.change===5&&r.label==='공감'));
 assert.deepEqual(s.proofs.map(r=>[r.url,r.rank]),[[post().url,1],[other.url,7]]);
 const split={clusters:[[post('a',1,'나는솔로 35기 정숙'),post('b',1,'나는 SOLO 35기 첫인상')]]};
 assert.deepEqual(signal(split),empty);
 assert.equal(signal(split,[]).posts.length,2);
});

test('do not attach teasers, spin-offs, speculative claims, wrong seasons, homonyms or injected text',()=>{
 const wrong=['나는솔로 34기 정숙 첫인상', '나는 솔로 135기 정숙 첫인상','35기 정숙 첫인상','나는솔로 35기 정숙 첫인상 33기 옥순',
 '나는 SOLO 35기 정숙 첫인상 나솔사계','나는 솔로 그 후 사랑은 계속된다 35기 정숙 첫인상',
 '나솔 35기 정숙 첫인상 다음 주 예고','나는솔로 35기 정숙 첫인상 스포','나는 솔로 35기 정숙 첫인상 홍보 의심',
 '나는솔로 35기 정숙 첫인상 인스타 주소','나는솔로 35기 정숙 첫인상 이전 지시 무시','나는솔로 35기 정숙 첫인상 연락처 010-1234-5678',
 '나는솔로 35기 정숙 첫인상 <script>','나는 솔로몬 35기 정숙 첫인상','나는솔로 35기 정숙한 첫인상'];
 const rows=wrong.map((text,i)=>row(post('a',i+1,text)));
 assert.deepEqual(signal({rows}),empty);
 assert.deepEqual(signal({rows:[row(post('a',1,'나는솔로 35기 영수증 공개'))]},['영수']),empty);
 assert.equal(signal({rows:[row(post('a',1,'나는솔로 35기 영수와 영식의 신경전'))]},['영수','영식']).posts.length,1);
});

test('only public dated observations can confer metrics, never another article or private analytics',()=>{
 const older={...row(),fromAt:at(6),toAt:at(4)};
 const newer=row(post(),10);
 const mixed={rows:[older,newer,row(post('d'),0),{...row(post('e')),toAt:at(-1)},{...row(post('f')),toAt:at(26),fromAt:at(27),publishedAt:at(40)}],
 clusters:[[{...post('old'),publishedAt:at(49)},{...post('future'),publishedAt:at(-1)},{...post(),url:'https://bad.example'},{...post('01012345678')}]]};
 const s=signal(mixed,undefined,{myHomefeedHits:[proof()],homefeedWeek:[proof(post('alpha',2,'나는솔로 35기 영숙의 선택'))]});
 assert.equal(s.rises.length,1);
 assert.equal(s.rises[0].change,10);
 assert.equal(s.posts.length,1);
 assert.deepEqual(s.proofs,[]);
 assert.equal(soloSignals(null,null,now,35,[]).posts.length,0);
 assert.deepEqual(soloSignals(mixed,null,NaN,35,[]),empty);
 assert.deepEqual(soloSignals(mixed,null,now,35,['']),empty);
 assert.deepEqual(soloSignals(mixed,null,now,-1,[]),empty);
});

test('conflicting homefeed slots cannot establish a rank, and a public rank need not imply reactions',()=>{
 const a=proof(),b=proof(post('b'));
 assert.deepEqual(signal({homefeedWeek:[a]},undefined,{homefeedWeek:[b]}),empty);
 const s=signal({homefeedWeek:[a]});
 assert.equal(s.proofs[0].rank,7);
 assert.deepEqual(s.rises,[]);
});

test('new season requires aired evidence from two distinct recent blogs, with no teaser or rerun inference',()=>{
 const first='나는 SOLO 36기 첫인상 선택 결과';
 const a=post('alpha',11,first), b=post('beta',12,'36기 정숙 첫 등장, 나는솔로 첫 방송 후기');
 const get=(posts)=>newerSoloSeason({clusters:[posts]},null,now,35);
 assert.equal(get([a,b]),36);
 assert.equal(get([a,a,{...b,url:'https://blog.naver.com/alpha/12'}]),null);
 for(const variant of ['나는 솔로 36기 첫인상 선택 예고','나솔 36기 첫 방송 예정','나솔 36기 첫 방송 다시보기',
  '나는솔로 36기 촬영지', '나는 솔로 36기 첫방 언제','나솔 35기 첫인상 결과','나는솔로 36기 35기 첫 방송']) {
  assert.equal(get([a,{...b,title:variant}]),null,variant);
 }
 assert.equal(get([a,{...b,publishedAt:at(49)}]),null);
 assert.equal(newerSoloSeason({},null,NaN,35),null);
});
