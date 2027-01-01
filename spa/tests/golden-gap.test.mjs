import test from 'node:test';
import assert from 'node:assert/strict';
import { candidates, shortlist, assess, rankGaps, liveEvidence, planAngle, shouldExpand, recurringFormats } from '../src/lib/goldenGap.mjs';
test('5화 · counts repeated wording by title without inferring the contents of posts',()=>{
  const sample=['차량 요금 비교, 가격 비교','요금별 비교와 후기','대여 비용, 허용 거리','신청 방법','후기 및 조건',null];
  assert.deepEqual(recurringFormats(sample),['가격·비용 3개','비교 2개','후기 2개']);
  assert.deepEqual(recurringFormats(['신청 서류','후기 후기 후기']),[]);
  assert.deepEqual(recurringFormats(['오픈일은 언제?', '출시일 발표', '환불 조건', '취소 방법']),['일정 2개','취소·환불 2개']);
});
test('fills a thin first batch once, never retries a failed provider or exhausts the entire category',()=>{
  assert.equal(shouldExpand(10,11,10,0),true);
  assert.equal(shouldExpand(10,300,7,1),true);
  for(const args of [[10,300,0,0],[10,300,3,1],[10,300,10,3],[10,10,10,1],[20,300,20,0]]){
    assert.equal(shouldExpand(...args),false);
  }
});
const now = Date.parse('2027-01-01T10:30:00Z');
test('a partial title response shows valid rows immediately and checks only missing rows once',async()=>{
  const {loadTitleSamples}=await import('../src/lib/goldenGap.mjs');
  const keys=['가을비','봄비','여름비'], rows=keys.map(keyword=>({keyword}));
  const titles=key=>Array.from({length:10},(_,i)=>key+' 기록 '+i);
  const seen=[],batches=[];
  await loadTitleSamples(rows,async batch=>{
    seen.push(batch);
    if(seen.length===1)return {ok:true,data:{titles:{가을비:titles('가을비'),봄비:['한건']}}};
    assert.equal(batches.length,1);
    return {ok:true,data:{titles:{가을비:titles('무관'),봄비:titles('봄비')}}};
  },(sample,retrying)=>batches.push({sample,retrying}),()=>true);
  assert.deepEqual(seen,[keys,keys.slice(1)]);
  assert.equal(batches[0].retrying,2);
  assert.equal(batches[0].sample.get('가을비').result.facing,10);
  assert.equal(batches[0].sample.size,1);
  assert.equal(batches[1].sample.size,2);
  assert.equal(batches[1].sample.get('봄비').result.facing,10);
  assert.equal(batches[1].sample.get('여름비').error,true);
  assert.equal(batches[1].retrying,0);
});
test('title repair respects provider failure, full outages and leaving a category',async()=>{
  const {loadTitleSamples}=await import('../src/lib/goldenGap.mjs');
  const items=[{keyword:'가을비'},{keyword:'봄비'}];
  const one={ok:true,data:{titles:{가을비:Array.from({length:9},(_,i)=>'사례 '+i)}}};
  for (const response of [one,{ok:false},{ok:true,data:{titles:{}}},null]){
    let calls=0;
    await loadTitleSamples(items,async()=>{calls++;if(!response)throw Error('network');return response},(sample,retrying)=>{
      assert.equal(sample.size,2);assert.equal(sample.get('봄비').error,true);assert.equal(retrying,0);
    },()=>response!==one);
    assert.equal(calls,1);
  }
});
test('a VOD search is a viewing question even under a book category',()=>{
 const item={keyword:'암살자들 vod',topic:'문학·책',enrich:{solves:['어디서 볼지 모름 → 대여·구매·구독 가능 여부 안내']}};
 const plan=planAngle(item,['제공처 소식','대여 가격']);
 assert.match(plan.title,/대여/);assert.match(plan.steps.join(' '),/구독/);
 assert.equal(plan.mentions,1);
 assert.doesNotMatch(planAngle({keyword:'신형 스마트폰 사전예약',topic:'IT·컴퓨터'},[]).title,/보상/);
});
const earlier = (hours) => new Date(now - hours*3600000).toISOString();
const seat = {seat:'open',week:4,blogCount:12,small:{visitors:108},at:earlier(2)};
const row = {keyword:'도서 지원금',topic:'생활경제',searchVolume:803,documentCount:800,measuredAt:earlier(3)};
const titles = Array.from({length:10},(_,i)=> i<2?'도서 지원금 신청 '+i:'도서 구매 방법 '+i);
const prepare = (r={},s=seat,e={})=>candidates([ {...row,...r} ],new Map([[r.keyword||row.keyword,s]]),new Map([['도서지원금',e]]),now);
const selected=()=>prepare()[0];
test('a language subscription retains the language topic when a source assigns health',()=>{
 const item={topic:'건강·의학',keyword:'듀오링고 무료체험 취소'};
 const [r]=prepare(item);
 assert.equal(r.topic,'어학·외국어');
 assert.equal(r.ratio,row.searchVolume/row.documentCount);
 assert.equal(prepare({...item,keyword:'건강관리 무료체험 취소'})[0].topic,item.topic);
 assert.equal(prepare({...item,keyword:'듀오링고 주가',topic:'비즈니스·경제'})[0].topic,'비즈니스·경제');
});
test('cancellation is not evidence of a ticket purchase or seat selection',()=>{
 const make=(keyword,query,t=[])=>planAngle({keyword,topic:'생활',extra:{items:[{keyword:query,searchVolume:20}]}},t);
 const claim=make('메디홈 실비청구','메디홈 실비청구 취소');
 assert.match(claim.title,/취소/);
 assert.match(claim.steps.join(' '),/접수/);
 assert.equal(claim.volume,20);
 for(const result of [claim,make('통신 요금제','통신 요금제 변경'),make('온라인 주문','온라인 주문 취소'),make('메디홈 실비청구','메디홈 실비청구 취소',['청구 취소1','청구 취소2','청구 취소3'])]){
   assert.doesNotMatch(JSON.stringify(result),/예매|좌석|예약처/);
 }
 assert.match(make('별빛 공연 예매','별빛 공연 예매 취소').title,/취소/);
});
test('uses raw ratio, positive verified counts and valid dates, never stale or locked pages',()=>{
 for(const patch of [{searchVolume:800},{documentCount:0},{documentCount:804},{searchVolume:null},{searchVolumeLt10:true},{measuredAt:earlier(169)},{measuredAt:'2027-02-30'},{documentCountMeasuredAt:earlier(169)},{measuredAt:earlier(-1)},{revalidation:{status:'rejected'}},{keyword:' '},{topic:''}]) assert.equal(prepare(patch).length,0);
 for(const s of [null,{...seat,week:0},{...seat,seat:'shut'},{...seat,at:earlier(48)},{...seat,at:earlier(-1)}])assert.equal(prepare({},s).length,0);
 assert.equal(prepare({},seat,{demand:{verdict:'cooling',asOf:'2027-01-01'}}).length,0);
 assert(prepare({},seat,{demand:{verdict:'past-peak',asOf:'2026-06-01'}}).length);
 assert(selected().ratio>1);
});
test('deduplicates before filtering, balances the preview and preserves category boundaries',()=>{
 const rows=[row,{...row,keyword:'도서지원금',measuredAt:earlier(1)},{...row,keyword:'여행지',topic:'여행'}];
 const c=candidates(rows,new Map(rows.map(r=>[r.keyword,seat])),new Map(),now);
 assert.equal(c.length,2); assert.equal(shortlist(c,'생활경제')[0].keyword,'도서지원금');
 assert.equal(shortlist(c,'뷰티').length,0);assert.equal(shortlist(c,'').length,2);
 assert.equal(rows[0].keyword,row.keyword);
 const many=Array.from({length:12},(_,i)=>({...selected(),keyword:'책'+i}));
 assert(shortlist([...many,...c],'',0).some(r=>r.topic==='여행'));
 assert.equal(shortlist(many,'생활경제',10).length,2);
});
test('top-page proof and blog-title competition are distinct, missing titles never count as open',()=>{
 const item=selected();
 for(const sample of [null,[],titles.slice(0,7),Array(10).fill('중복'),Array(10).fill('')])assert.equal(liveEvidence(item,sample,now),null);
 const proof=liveEvidence(item,titles,now);
 assert.equal(proof.facing,2);assert.equal(proof.total,10);assert.equal(proof.at,now);
 assert.equal(assess(item,proof,now).tier,'review');
 assert.equal(assess({...item,subKeywords:[{keyword:'도서 지원금 신청 자격',searchVolume:400}]},proof,now).tier,'priority');
 assert.equal(assess(item,proof,now+31*60000),null);
 assert.equal(assess(item,{...proof,facing:8},now),null);
 assert.equal(assess(item,{...proof,facing:4},now).tier,'review');
 assert.equal(assess(item,null,now),null);
 const missing=Array.from({length:10},(_,i)=>'전혀 다른 것 '+i);
 assert.equal(assess(item,liveEvidence(item,missing,now),now),null);
});
test('recent saved titles can back up a failed connection but may not supersede fresh measurements',()=>{
 const slots=titles.map((title,i)=>({rank:i+1,title,coverage:i<2?1:.4}));
 const r=prepare({serp:{slots}})[0];
 assert.equal(assess(r,undefined,now).source,'saved');
 const six=assess(prepare({serp:{slots:slots.slice(0,6)}})[0],undefined,now);
 assert.equal(six.total,6);
 assert.equal(six.tier,'review');
 assert.equal(assess(prepare({serp:{slots:slots.slice(0,5)}})[0],undefined,now),null);
 assert.equal(assess(r,null,now),null);
 assert.equal(assess({...r,measuredAt:earlier(26)},undefined,now),null);
 assert.equal(assess({...r,serp:{slots,measuredAt:earlier(25)}},undefined,now),null);
 assert.equal(assess({...r,serp:{slots:slots.map(s=>({...s,rank:1}))}},undefined,now),null);
 const a=assess(r,liveEvidence(r,titles,now),now);
 assert.equal(rankGaps([null,assess(r,undefined,now),a])[0].source,'live');
});
test('a specific reader need with sparse coverage drives the title and outline',()=>{
 const e={kinQuestions:[{title:'도서 지원금 신청 서류가 뭔가요?',link:'https://kin.naver.com/qna/detail.naver?docId=9'}]};
 const item=prepare({},seat,e)[0];
 const p=planAngle(item,titles);
 assert.match(p.title,/도서 지원금/); assert.match(p.title,/서류/);assert.equal(p.mentions,0);
 assert.equal(p.steps.length,3); assert.ok(p.question);
 assert(!planAngle({...item,enrich:{kinQuestions:[{title:'도서 지원금 신청',link:'javascript:1'}]}},titles).question);
 assert.match(planAngle({...selected(),keyword:'강릉 여행',topic:'국내여행'},titles).title,/강릉 여행/);
});
test('uses actual keyword research before generic templates and shows what was counted',()=>{
 const item={...selected(),keyword:'오딘큐 사전예약',topic:'게임',
  enrich:{solves:['내 폰에서 되는지 모름 → 최소·권장 사양과 기기 확인 방법 제시'],actionTitles:['오딘큐 사전예약 전에 확인할 출시일·사양·직업 비교']}};
 const p=planAngle(item,['오딘큐 최소 사양',...titles]);
 assert.match(p.title,/사양/);assert.doesNotMatch(p.title,/취소|출시일|직업/);assert.equal(p.mentions,1);
 assert.doesNotMatch(planAngle({...item,keyword:'스마트폰 사전예약',topic:'IT·컴퓨터'},titles).steps.join(' '),/플레이/);
 assert(p.terms.includes('사양'));assert.match(p.steps.join(' '),/기기/);
 assert.doesNotMatch(planAngle({...item,enrich:null},titles).title,/취소/);
 assert.match(planAngle({...item,keyword:'차량 와이퍼 단점',topic:'자동차',enrich:null},titles).steps.join(' '),/차종/);
});
test('does not promote a generic title or treat an unrelated word as competition',()=>{
 const item=selected();
 assert.equal(liveEvidence(item,['?',...Array(9).fill('!')],now),null);
 assert.equal(assess({...item,keyword:'테스트',topic:'기타'}, liveEvidence(item,titles,now),now)?.tier,'review');
 assert.equal(prepare({documentCountMeasuredAt:null}).length,0);
 assert.equal(prepare({measuredAt:earlier(3),revalidation:{status:'rejected',checkedAt:earlier(1)}}).length,0);
});
test('ties a new topic to a supported decision and an actual gap, not to the name of a category',()=>{
 const item={keyword:'블루문 공방',topic:'취미',enrich:{
    solves:['도자기를 받을 날을 모름 → 수령 일정과 배송 조건 안내','수업비에 재료가 포함되는지 모름 → 추가 금액 확인'],
    actionTitles:['블루문 공방 무조건 성공 보장','블루문 공방 수령 일정과 배송 조건 확인하는 법']}};
 const p=planAngle(item,['블루문 공방 수령 기간', ...titles]);
 assert.equal(p.title,item.enrich.actionTitles[1]); assert.equal(p.mentions,1);
 assert.match(p.steps.join(' '),/배송 조건/);
 assert.notEqual(planAngle(item,Array(10).fill('배송 조건과 수령 일정')).title,p.title);
});
test('old rejection and questions are not inherited after a newer independent measurement',()=>{
 const old={...row,kinTop:[{title:'옛 질문'}],revalidation:{status:'rejected',checkedAt:earlier(2)}};
 const [fresh]=candidates([old,{...row,measuredAt:earlier(1)}],new Map([[row.keyword,seat]]),new Map(),now);
 assert.equal(fresh.kinTop,undefined);
});
