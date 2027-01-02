import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planPost, measuredPoints, verifiedPost} from '../src/lib/trialPerformance.mjs';
const now=Date.parse('2027-01-02T12:01:00Z');
const url='https://blog.naver.com/mine/98';
const blog={id:'mine',postsAvailable:true,posts:[{url,title:'차박 준비물 리스트',date:'2027-01-01'}]};
const rank={keyword:'차박 준비물',rank:13,checked:20,updated:now,available:true,url,
 history:[{at:now-1,rank:5,checked:20},{at:now,rank:13,checked:20}]};
const plan=(row={},b=blog)=>planPost({...rank,...row},b,now);
test('verified posts require an unambiguous Naver permalink from the connected blog',()=>{
 assert.equal(verifiedPost('mine',url+'?from=naver'),url);
 assert.equal(verifiedPost('mine','https://m.blog.naver.com/PostView.naver?blogId=mine&logNo=98'),url);
 for(const u of ['http://blog.naver.com/mine/98','https://evil.tld/mine/98','javascript:alert(1)','https://x@blog.naver.com/mine/98',
   'https://blog.naver.com/PostView.naver?blogId=mine&logNo=98&blogId=other','https://blog.naver.com/mine/0',
   'https://blog.naver.com/other/98',url+'/extra','',null])assert.equal(verifiedPost('mine',u),null);
});
test('limited observation points do not fabricate milestones, failures, unknown ranks, or future readings',()=>{
 const rows=measuredPoints({...rank,history:[...rank.history,{at:now+1,rank:1,checked:20},
  {at:now-2,rank:21,checked:20},{at:now-3,rank:null,checked:20},{at:now,rank:11,checked:20}]},now);
 assert.deepEqual(rows.map(x=>x.rank),[null,5,11]);assert.equal(measuredPoints({...rank,available:false},now).length,0);
 assert.equal(measuredPoints({...rank,history:undefined},now).length,1);
 assert.equal(measuredPoints({...rank,history:undefined,updated:0},now).length,0);
});
test('prioritizes repair and duplicate prevention and never infers a click or purchase',()=>{
 assert.equal(plan().label,'기존 글 보강');assert.ok(plan().request.includes('차박 준비물'));
 assert.equal(plan({rank:6}).label,'상위 글 유지');
 assert.equal(plan({rank:6,previousRank:2}).label,'하락 원인 점검');
 assert.equal(plan({rank:null,url:''}).label,'기존 글 먼저 확인');
 assert.equal(plan({rank:null,url:'',history:[{at:now-1,rank:5,checked:20},{at:now,rank:null,checked:20}]}).prior,5);
 assert.equal(plan({rank:null,url:'',keyword:'차박 준비물 '},{...blog,postsAvailable:false}).href,null);
 assert.equal(plan({rank:null,url:''},{...blog,posts:[{...blog.posts[0],date:'2032-01-01'}]}).href,null);
 assert.equal(plan({rank:null,url:'',keyword:'없는 제목'}).label,'노출 여부 재확인');
 assert.equal(plan({rank:null,url:'',checked:0}).label,'검색 결과 없음');
 assert.equal(plan({available:false}),null);assert.equal(plan({rank:undefined}),null);
 assert.equal(plan({rank:21}),null);assert.equal(plan({updated:now+1}),null);
 assert.equal(plan({switched:true}).label,'노출 글 변경');
});
test('uses verified titles and measured gaps only, keeps competitor samples out of automation text',()=>{
 const comparison={size:7,dated:4,recent:2,counts:{price:5,comparison:4,route:2},ownTitle:'차박 준비물 가격'};
 const p=plan({comparison});
 assert.match(p.signal,/비교.*4개/);assert.match(p.edit,/같은 조건/);
 assert.doesNotMatch(p.request,/경쟁|순위|blog.naver/);
 assert.equal(plan({comparison:{...comparison,size:1}}).signal,'');
 assert.equal(plan({comparison:{...comparison,counts:{price:8}}}).signal,'');
 assert.equal(plan({comparison,url:'https://blog.naver.com/other/98'}).href,null);
 assert.match(plan({comparison:{...comparison,counts:{price:3}}}).signal,/가격/);
 assert.match(plan({comparison:{...comparison,counts:{unknown:3}}}).edit,/항목/);
});
