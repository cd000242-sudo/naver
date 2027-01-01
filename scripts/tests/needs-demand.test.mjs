import test from 'node:test';
import assert from 'node:assert/strict';
import { industries } from '../lib/needs-seeds.mjs';
import { intentOf, measure, mergeRows, sequence, runBatch } from '../lib/needs-demand.mjs';
const by = id => industries.find(t=>t.id===id);
const now='2027-01-01T09:00:00.000Z';
const url='https://kin.naver.com/qna/detail.naver?dirId=123&docId=3312211';
const make=(title, id=3312211)=>({title,url:url.replace('3312211',String(id))});
const question=make('변기 막힘 출장 견적 요청은 어떻게 하나요?');
const ac=['변기 막힘 비용','변기 막힘 업체 추천','변기 막힘','변기 막힘 후기','화장실 조명 비용','변기막힘 비용'];

test('rejects abusive shorthand and profanity in public questions and autocomplete including stored rows',()=>{
 for(const ending of ['ㅆㅂ','ㅆ ㅂ','시발','씨발','ㅅ.ㅂ']) {
   const phrase='변기 막힘 견적 요청 '+ending;
   assert.equal(intentOf(phrase),null);
   assert.deepEqual(measure(by('drain'),'변기 막힘',[phrase],[make(phrase)],now),[]);
 }
});

test('classification uses intent in observed text, rejects irrelevant or unsafe questions',()=>{
 assert.equal(intentOf('회의실 홈페이지 제작 견적 요청').intent,'quote');
 assert.equal(intentOf('공방 단체 예약 문의').intent,'booking');
 assert.equal(intentOf('소프트웨어 라이선스 구매 문의').intent,'buy');
 assert.equal(intentOf('블로그 프로그램 무료체험 있나요').intent,'trial');
 for(const s of ['사용 중 오류','라이선스','설치','블로그','블로그 운영 꿀팁'])assert.equal(intentOf(s),null);
 const rows=measure(by('drain'),'변기막힘 견적',ac,[question,make('변기 물이 안 내려가요',3),make('휴대폰 수리비용',4),make('변기 판매합니다 연락 010-1234-5678',5)],now);
 assert.equal(rows.filter(r=>r.kind==='kin').length,1);
 assert.equal(rows.filter(r=>r.kind==='search').length,2);
 assert.equal(rows.find(r=>r.kind==='kin').signal,'견적');
});
test('a measured exact match outranks generic comparison, deduplicates and expires old evidence',()=>{
 const rows=measure(by('drain'),'변기 막힘',ac,[question,question, make(question.title,1012)],now);
 const prev=rows.map(r=>({...r,firstSeenAt:'2026-12-22T13:00:00.000Z'}));
 const list=mergeRows(prev,rows,now);
 assert.equal(list.length,3);
 assert.equal(list[0].kind,'kin');
 assert.equal(list[0].firstSeenAt,prev[0].firstSeenAt);
 assert.equal(mergeRows(list,[],'2027-02-05T00:00:00Z').length,0);
 assert.equal(mergeRows(list,[],now)[0].seenAt,now);
});
test('the 3 hour rotation covers every industry and includes all seed expressions in a day',()=>{
 for(const t of industries){
   const found=new Set(Array.from({length:8},(_,i)=>sequence(t,i,1)).flat());
   assert.equal(found.size,t.seeds.length);
 }
});
test('partial source outages preserve earlier rows without advancing their timestamps or claiming a zero',async()=>{
 const prev=measure(by('drain'),'변기 막힘',[],[question],now);
 const next='2027-01-01T12:00:00.000Z';
 const io={queryKin:async()=>null,queryAutocomplete:async()=>ac,queryVolume:async()=>({'변기막힘비용':350}),pause:async()=>{}};
 const result=await runBatch([{...by('drain'),seeds:['변기 막힘']}],{trades:[{id:'drain',rows:prev}]},io,1,next);
 const rows=result.trades[0].rows;
 assert.equal(rows.find(r=>r.kind==='kin').seenAt,now);
 assert.equal(rows.find(r=>r.keyword==='변기 막힘 비용').volume,350);
 assert.equal(rows.find(r=>r.keyword==='변기 막힘 업체 추천').volume,undefined);
 assert.equal(result.stats.kin,0);
 assert.equal(result.stats.search,1);
});
test('total failure does not overwrite last snapshot',async()=>{
 const none=async()=>null;
 const io={queryKin:none,queryAutocomplete:none,queryVolume:none,pause:none};
 await assert.rejects(runBatch([by('drain')],{trades:[]},io,1,now),/응답|자료|수집/);
});

test('a shop and a question must describe the same product, including common synonyms',()=>{
 for(const [id,seed,title] of [
   ['drain','변기 막힘','싱크대 교체 비용 문의'], ['repair','액정 수리','노트북 구매 추천 부탁드려요'],
   ['car','타이어 교체','자동차 구매 가격 문의'], ['software','소프트웨어 설치','마우스 구매후 소프트웨어 설치 문의'],
   ['automation','엑셀 자동화','엑셀 프로그램 구매 문의'], ['estate','원룸 월세','원룸 월세 중도퇴실 중개보수 문의'],
   ['stay','호텔 예약','치앙마이 호텔 예약 추천'], ['development','홈페이지 제작','홈페이지 제작 견적 얼마 받아야 하나요'],
   ['stay','펜션 예약','펜션 예약 후 변경 문의'], ['stay','펜션 예약','펜션 예약했는데 날짜 오류'],
   ['blogtool','블로그 프로그램','블로그 프로그램 만드는법'], ['estate','부동산','부동산 용도변경 상담'],
   ['beauty','네일샵 예약','치앙마이 네일샵 예약 추천'], ['boiler','콘센트 교체','콘센트 교체시 연결선 구분이 안됩니다'],
   ['fitness','헬스장 가격','헬스장 가격 공개 신고'], ['automation','견적서 자동화','엑셀 고수님들 자동견적서 만들기'],
   ['online','당일출고','당일출고 뜻'], ['window','유리 교체','앞유리 교체비용 문의합니다'],
   ['tax','세무사 비용','세무사 비용 과다 청구 법적 대응 문의'],
 ]) assert.deepEqual(measure(by(id),seed,[],[make(title)],now),[],title);
 assert.equal(measure(by('car'),'자동차 덴트',[],[make('차량 덴트 견적 문의')],now).length,1);
 assert.equal(measure(by('automation'),'주문관리 프로그램',[],[make('쇼핑몰 주문관리 프로그램 추천')],now)[0].signal,'추천');
});

test('history is revalidated, sanitized and never given volumes for approximate topics',async()=>{
 const earlier = '2026-12-31T06:00:00.000Z';
 const trade = {...by('car'),seeds:['자동차 덴트']};
 const [r] = measure(trade,trade.seeds[0],[],[make('차량 덴트 견적 문의')],earlier);
 const rows = [{...r,private:'untrusted',volume:900,volumeAt:earlier},
   {...r,id:'kin:21',url:url.replace('3312211','21'),question:'차량 덴트 견적 문의 010 0000 0000'},
   {...r,id:'kin:22',url:url.replace('3312211','22'),question:'차량 덴트 견적 연락처:abcd1234'},
   {...r,id:'kin:23',url:'https://invalid.test/',question:'차량 덴트 비용 질문입니다'},null];
 const io = {queryAutocomplete:async()=>['자동차 덴트 가격'],queryKin:async()=>[],queryVolume:async words=>{
   assert.deepEqual(words,['자동차 덴트 가격']); return {};
 },pause:async()=>{}};
 const result=await runBatch([trade],{trades:[{id:'car',rows}]},io,1,now);
 assert.equal(result.trades[0].rows.length,2);
 assert.deepEqual(result.trades[0].rows.find(x=>x.kind==='kin'),r);
});

test('future and expired volumes are removed and unresolved phrases rotate',async()=>{
 const [r]=measure(by('drain'),'변기 막힘',['변기 막힘 비용'],[],now);
 for(const at of ['2027-01-02T00:00:00.000Z','2026-12-25T09:00:00.000Z']){
   assert.equal(mergeRows([{...r,volume:20,volumeAt:at}],[],now)[0].volume,undefined);
 }
 const seen=new Set();
 const io={queryKin:async()=>[],queryAutocomplete:async()=>Array.from({length:8},(_,i)=>'변기막힘 비용 '+i),
   queryVolume:async words=>{assert.ok(words.length<=5); words.forEach(w=>seen.add(w)); return {};},pause:async()=>{}};
 const first=await runBatch([by('drain')],{trades:[]},io,1,now);
 await runBatch([by('drain')],first,io,1,'2027-01-01T12:00:00.000Z');
 assert.equal(seen.size,8);
});
