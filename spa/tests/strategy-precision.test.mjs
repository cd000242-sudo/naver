import {test} from 'node:test';
import assert from 'node:assert/strict';
import {strategyBrief} from '../src/lib/strategyBrief.mjs';
import {strategyLanes} from '../src/lib/dailyStrategy.mjs';
import {trialInSeason,trialShelf} from '../src/lib/trialRecommendations.mjs';
import {buildTrialFeed} from '../scripts/build-trial-feed.mjs';
const now=Date.parse('2027-01-02T03:15:00Z');
const at=new Date(now-86400000).toISOString();
test('precise reader questions should displace a generic or unrelated stored brief',()=>{
 for(const [keyword,category,question,must] of [
  ['롤mmr 확인 사이트','게임','롤 mmr 확인 사이트 정확한 곳은?',/추정|정확/],
  ['강남대성 기숙','교육·학문','강남대성 기숙 총(추가비용) 얼마나 나가나요?',/비용|수강료/],
  ['화초당 예약','방송','',/접수|마감|예약 창/],
  ['마켓컬리 알바 신청','비즈니스·경제','',/근무|확정/],
  ['닌텐도 e숍','게임','닌텐도e숍 미성년자 부모님 계정 사용',/자녀|보호자/],
  ['메디홈 실비청구','건강·의학','',/서류|접수/],
  ['듄 파트1 OTT','영화','듄 파트1 OTT 어디서 보나요?',/구독|대여|서비스/],
 ]){
  const title=keyword+' 실제 사례로 보는 핵심과 예외';
  const request='이렇게 쓰세요: «'+title+'»\n노릴 검색어: '+keyword+'\n반드시 들어갈 내용:\n- 핵심 질문 — 소개\n- 배경 — 소개\n- 간단한 사례 — 소개\n넣지 않을 내용:\n- 소문\n작성 전 확인:\n- 출처';
  const result=strategyBrief({keyword,category,title,request,questions:[question]},now,'user');
  assert.match(result.title,must);
  assert.doesNotMatch(result.request,/핵심과 예외/);
  assert.match(result.request,must);
 }
});
test('first-open boards distribute across 200 accounts while respecting priority, category and daily reservation',()=>{
 const rows=Array.from({length:120},(_,i)=>({category:'주제'+(i%6),keyword:'동급 키워드 '+i,searchVolume:1500,documentCount:120}));
 const small={...rows[0],keyword:'비황금',documentCount:2000};
 const get=id=>trialShelf([small,...rows],'golden',String(id),'2027-01-02').slice(0,6);
 const first=Array.from({length:200},(_,id)=>get(id)[0].keyword);
 assert.ok(new Set(first).size>=70);
 assert.equal(new Set(get(8).map(x=>x.category)).size,6);
 assert.deepEqual(get(8),get(8));assert.ok(!first.includes(small.keyword));
 assert.deepEqual(trialShelf(rows,'issue','a','day'),rows);
 const saturated={...small,week:9,searchVolume:400};
 assert.equal(trialShelf([saturated,{...rows[0],week:1}],'naver','a','day')[0].keyword,rows[0].keyword);
});
test('use the demonstrated need instead of broad category defaults or boilerplate request',()=>{
 for(const [keyword,category,question,must,never] of [
  ['실조찬','영화','영화 실조찬 OST 아시는 분?',/삽입곡|OST/,/처음 접한다면/],
  ['영통역자이프라시엘','비즈니스·경제','',/실거래|전용면적/,/처음 접한다면/],
  ['안산교차로구인구직','비즈니스·경제','',/채용|마감|구인/,/한 가지 사례/],
  ['포키무료게임 사이트','게임','',/설치|브라우저/,/서버/],
  ['금영노래방 노래검색','음악','',/곡번호/,/처음 접한다면/],
  ['인스타 폰트 변환','좋은글·이미지','',/글꼴|복사/,/한 가지 사례/],
  ['크린토피아 입주청소','일상·생각','',/청소|견적/,/한 가지 사례/],
  ['톤틴연금 가입나이','금융','',/가입|연령/,/한 가지 사례/],
  ['양장피 팔보채 차이','요리·레시피','',/재료|주문|식감/,/어떤 차이가 선택/],
  ['삽살개 분양','반려동물','',/돌봄|입양/,/한 가지 사례/],
  ['GD 드라이버','스포츠','',/스윙|클럽/,/처음 접한다면/],
  ['아이돌 음원','음악','',/가수|음원/,/처음 접한다면/],
 ]){
   const title=keyword+' 처음 접한다면 어디서부터 볼까';
   const request='이렇게 쓰세요: «'+title+'»\n노릴 검색어: '+keyword+'\n반드시 들어갈 내용:\n- 핵심 질문 — 소개\n- 배경 — 소개\n- 간단한 사례 — 소개\n넣지 않을 내용:\n- 소문\n작성 전 확인:\n- 출처';
   for(const seed of ['a','b','c','d']){
     const plan=strategyBrief({keyword,category,title,request,questions:[question]},now,seed);
     assert.doesNotMatch(plan.title,never);
     assert.match(plan.request,must);
     assert.ok(plan.request.includes(plan.title));
   }
 }
});
test('matching query keeps linked source, suppresses unrelated article, old greeting and stale title',()=>{
 const adsense={candidates:[{keyword:'국민연금',capturedAt:at,category:'금융',recommended:true,
    sources:[{title:'산재보험 기준',url:'https://example.org/wrong'},{title:'국민연금 기준',url:'https://example.org/right'}]}]};
 assert.equal(buildTrialFeed({adsense},now,()=>{}).adsense[0].sourceUrl,'https://example.org/right');
 assert.equal(trialInSeason('크리스마스 이모티콘 복사',now),false);
 assert.equal(trialInSeason('크리스마스 영화 추천',now),true);
 const sample={keyword:'전기차 충전비',measuredAt:at,searchVolume:1500,documentCount:50,category:'자동차',week:4,seatAt:now-12000};
 const old={...sample,keyword:'가입',questions:['무관한 단어'],titles:['무관한 제목'],at:now-2*86400000};
 const lanes=strategyLanes({pool:[old,sample]},{now});
 assert.equal(lanes.live[0].keyword,sample.keyword);
});
