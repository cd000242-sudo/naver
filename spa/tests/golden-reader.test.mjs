import test from 'node:test';
import assert from 'node:assert/strict';
import { assess, liveEvidence, planAngle } from '../src/lib/goldenGap.mjs';
import { readerPlan, compileBrief, readerSources } from '../src/lib/goldenReader.mjs';
test('additional subjects require a matching reader task, specific steps and room in the checked titles',()=>{
 const question=(title)=>({title,link:'https://kin.naver.com/qna/detail.naver?id=1'});
 for(const [keyword,text,needle] of [
  ['별빛 기숙','별빛 기숙 대기 문의','대기'],
  ['마켓컬리 알바 신청','마켓컬리 알바 신청 후 확정 문자 언제 오나요','확정'],
  ['듀오링고 패밀리 요금제','듀오링고 패밀리 초대 요청','초대'],
  ['군포 초막골 캠핑장 예약','군포 초막골 캠핑장 취사되나요','취사'],
  ['노을 넷플릭스','넷플릭스 노을 회차','회차'],
  ['교외체험학습 보고서 양식','교외체험학습 보고서 양식 사진 첨부','사진'],
  ['중드 별빛','중드 별빛 몇부작','회차'],
  ['샘플 노래 신청','샘플 노래방 노래 신청 후 등록 시기','등록'],
 ]){
   const item={keyword,topic:'일반',kinTop:[question(text)]};
   const p=readerPlan(item,[]);
   assert.ok(p?.title.includes(needle),keyword);
   assert.equal(p.question.title,text);assert.equal(p.steps.length,3);
   assert.equal(readerPlan({...item,kinTop:[question('다른 주제 '+needle)]},[]),null);
   assert.equal(readerPlan(item,[1,2,3].map(n=>needle+n)),null);
   assert.equal(readerPlan({...item,kinTop:[question(keyword+' 문의합니다')]},[]),null);
 }
});
const product={keyword:'웁시 와이퍼 단점',topic:'자동차',subKeywords:[
  {keyword:'타사 와이퍼 리필',searchVolume:50000},{keyword:'웁시 와이퍼 리필',searchVolume:830},
  {keyword:'웁시 와이퍼 후기',searchVolume:330},{keyword:'웁시 와이퍼 교체 방법',searchVolume:100}]};
const titles=['웁시 와이퍼 단점과 사용 후기','웁시 와이퍼 리필 교체 후기','신형 와이퍼 후기','와이퍼 비교 A','와이퍼 품질 B','와이퍼 내구성 C','웁시 비교 D','웁시 신제품 E','웁시 H','와이퍼 J'];
test('a broad query alone must not validate an unrelated question and travel gets usable headings',()=>{
  const fake=planAngle({keyword:'소풍 지원금',subKeywords:[{keyword:'소풍 지원금 뉴스',searchVolume:5000}]},titles);
  assert(!fake.confidence);
  const a=planAngle({keyword:'소풍 공원',topic:'국내여행',subKeywords:[{keyword:'소풍 공원 주차',searchVolume:100}]},titles);
  assert(a.confidence>0);
  assert.match(a.headings.join(' '),/주차/);
  assert.match(a.lead,/소풍 공원/);
});
const q=(title)=>({title,link:'https://kin.naver.com/qna/detail.naver?docId=5'});
test('a shopping channel schedule cannot turn product instructions into a TV guide',()=>{
 const item={keyword:'씨드비 물염색 방법',topic:'패션·미용',extra:{items:[{keyword:'씨드비 물염색 홈쇼핑 일정',searchVolume:20}]}};
 const samples=Array.from({length:10},(_,i)=>'씨드비 물염색 사용 후기 '+i);
 const unsupported=planAngle(item,samples);
 assert.doesNotMatch(unsupported.title,/시청|공개 일정/);
 assert.ok(!unsupported.confidence);
 const question=q('씨드비 물염색은 염색 부작용(알레르기)이 없나요?');
 const plan=planAngle({...item,kinTop:[question]},samples);
 assert.equal(plan.question?.title,question.title);
 assert.match(plan.title,/주의사항/);assert.match(plan.steps.join(' '),/설명서/);
 assert.doesNotMatch(plan.title,/시청|홈쇼핑|부작용 없/);
 const other=planAngle({keyword:'솜빛 운동화',topic:'패션·미용',extra:{items:[{keyword:'솜빛 운동화 판매 일정',searchVolume:140}]}},samples);
 assert.doesNotMatch(other.title,/시청/);
 const broadcast=planAngle({keyword:'별빛 여름',topic:'드라마',extra:{items:[{keyword:'별빛 여름 방송 일정',searchVolume:140}]}},samples);
 assert.match(broadcast.title,/시청/);
});
test('uses measured refill interest, names the tradeoff, shows evidence and gives an inline draft',()=>{
  const a=readerPlan(product,titles);
  assert.equal(a.mentions,1);
  assert.equal(a.word,'웁시 와이퍼 리필'); assert.equal(a.volume,830);
  assert.match(a.title,/리필/);assert.match(a.title,/전체|통째/);
  const b=compileBrief({...product,titles,angle:a});
  assert.equal(b.examples.length,2);assert(b.examples.every(t=>titles.includes(t)));
  assert.match(b.focus,/후기/); assert.match(b.lead,/리필/);
  assert.equal(b.outline.length,3);
  assert(b.outline.every(o=>o.heading && o.text));
  assert.match(b.copy,/월 830/);assert.match(b.copy,/추천 제목/);
  assert(!b.copy.includes(titles[0]));
});
test('rechecks the same need against competing answers, no parroting or unrelated volume',()=>{
  const crowded=[...titles.slice(0,7),'와이퍼 리필 교체 방법','와이퍼 리필 교체 순서','와이퍼 리필 교체법'];
  assert.doesNotMatch(readerPlan(product,crowded)?.title||'',/리필/);
  assert(!readerSources(product).some(s=>s.text.startsWith('타사')));
  const dupe=readerPlan(product,titles).title;
  assert.notEqual(readerPlan(product,[dupe,...titles.slice(1)])?.title,dupe);
});
test('requires two observed needs before narrowing a popular angle and explains both counts',()=>{
  const sample=[...titles.slice(0,7),'와이퍼 리필 비교','웁시 리필 가격','와이퍼 리필 장단점'];
  const a=readerPlan(product,sample);
  assert.equal(a.mentions,0);assert.match(a.title,/교체 방법/);
  const b=compileBrief({...product,angle:a,titles:sample});
  assert.match(b.contrast,/4개/);assert.match(b.contrast,/0개/);
  assert.match(b.source,/830/);assert.match(b.source,/100/);
  assert(!readerPlan({...product,subKeywords:product.subKeywords.slice(0,2)},sample));
});
test('question and measured phrase may have the same wording and both count as distinct sources',()=>{
  const a=readerPlan({keyword:'듀오링고 요금제',subKeywords:[{keyword:'듀오링고 환불',searchVolume:1520}],kinTop:[q('듀오링고 환불')]},titles);
  assert.equal(a.volume,1520);assert.equal(a.question.title,'듀오링고 환불');
});
test('refund demand beats a vague price headline and carries through to the body',()=>{
  const item={keyword:'듀오링고 요금제',topic:'어학',subKeywords:[{keyword:'듀오링고 환불',searchVolume:1520},{keyword:'듀오링고 슈퍼 가격',searchVolume:1180}],
    enrich:{kinQuestions:[q('듀오링고 무료 체험 후 결제, 환불 가능한가요?')]}};
  const a=readerPlan(item,['듀오링고 슈퍼 요금 비교','듀오링고 가격표','듀오링고 가족 요금제']);
  assert.equal(a.question.title,item.enrich.kinQuestions[0].title);
  assert.equal(a.volume,1520);assert.match(a.title,/환불/);
  assert.match(a.steps.join(' '),/결제 경로/);
});
test('rejects different editions, weak anchors, speculative labels and drifted terms',()=>{
 const item={keyword:'서일페 2027',enrich:{kinQuestions:[q('서일페 2023 티켓 현장 예매 가능한가요?'),q('다른 행사 2027 서일페스트')]},
   subKeywords:[{keyword:'서일페 2026 예매',searchVolume:900},{keyword:'서일페 2027 티켓',searchVolume:null},{keyword:'서일페 2027 입장',searchVolume:90,drifted:true}]};
 assert.equal(readerSources(item).length,0);
 assert(!readerSources({keyword:'암살자들 vod',kinTop:[q('명탐정 코난 눈동자 속의 암살자')]}).length);
 assert(!readerSources({keyword:'소카 렌터카 요금',kinTop:[{title:'소카 가격',link:'javascript:123'}]}).length);
 const live=liveEvidence(product,titles,1);
 assert.equal(assess(product,live,1).tier,'priority');
 assert.equal(assess({...product,subKeywords:[]},live,1).tier,'review');
});
test('a real question outranks mere overlap with a templated category',()=>{
 const item={keyword:'바다 도서 지원금',topic:'경제',kinTop:[q('바다 도서 지원금 신청 서류는 어디서 발급하나요?')]};
 const a=readerPlan(item,['바다 도서 신청 대상','바다 도서 지원금 안내']);
 assert.match(a.title,/서류/);assert.match(a.lead,/서류/);
 assert.equal(a.headings.length,3);
 assert.equal(a.question.title,item.kinTop[0].title);
 const brief=compileBrief({...item,angle:a,titles:['도서 A','도서 B']});
 assert.doesNotMatch(brief.focus,/0개|대부분/);
});
test('a previously unseen topic earns a specific title only when the reader request and editorial comparison agree',()=>{
 const r={keyword:'노을축제',topic:'행사',subKeywords:[{keyword:'노을축제 셔틀버스',searchVolume:410}],
   enrich:{solves:['셔틀버스를 어디서 탈지 모름 → 승차장·배차간격·막차 표로 정리']}};
 const p=readerPlan(r,['노을축제 입장료 안내','축제 공연 순서','노을축제 막차 안내']);
 assert.match(p.title,/노을축제.*셔틀버스.*승차장.*막차/);
 assert.equal(p.volume,410);assert.equal(p.mentions,1);
 assert.deepEqual(p.headings,['승차장','배차간격','막차']);
 assert(!readerPlan({...r,subKeywords:[{keyword:'노을축제 주차',searchVolume:500}]},titles));
 assert(!readerPlan({...r,enrich:{solves:['셔틀버스를 어디서 탈지 모름 → 5월·확정·보장 표로 정리']}},titles));
 assert(!readerPlan(r,['노을축제 승차장','노을축제 배차 간격','막차']));
});
test('a vague question without a clear anchor must not support specific claims',()=>{
 const r={keyword:'서비스 후기',topic:'앱',kinTop:[q('서비스 궁금해요')],enrich:{solves:['출금이 가능한가 → 최소액·수단·지급일 확인']}};
 assert(!readerPlan(r,titles));
});
const pillow={keyword:'모니브 베개 단점',topic:'상품리뷰',
  enrich:{solves:['남대문과 공구 중 어디서 살지 고민 → 가격·구성·반품 조건을 나란히 비교']},
  subKeywords:[{keyword:'모니브 베개 후기',searchVolume:320},{keyword:'모니브 베개 남대문 가격',searchVolume:40}]};
const reviews=Array.from({length:10},(_,i)=>'모니브 베개 내돈내산 후기 '+i);
test('a store or discount query cannot explain a reader asking about disadvantages',()=>{
  assert(!readerPlan(pillow,reviews));
  for (const name of ['모니브 베개','작은집 가습기','하루 의자']) {
    const item={...pillow,keyword:name+' 단점',subKeywords:[{keyword:name+' 남대문 할인',searchVolume:9500}]};
    assert(!planAngle(item,reviews).confidence);
    assert(!planAngle({...item,subKeywords:[{keyword:item.keyword+' 남대문 할인',searchVolume:9500}]},reviews).confidence);
  }
});
test('a concrete concern and a separate return query yield an actionable buying decision',()=>{
  const item={...pillow,extra:{items:[
    {keyword:'모니브 베개 비추',searchVolume:110},{keyword:'모니브 베개 반품',searchVolume:20}]}};
  const angle=readerPlan(item,reviews);
  assert.match(angle.title,/모니브 베개 단점,.*반품/);
  assert.doesNotMatch(angle.title,/남대문|가격|공구/);
  const b=compileBrief({...item,angle,titles:reviews});
  assert.match(b.source,/비추.*110.*반품.*20/);
  assert.match(b.focus,/후기/);assert.doesNotMatch(b.contrast,/리필/);
  assert.match(b.lead,/높이/);assert.match(b.copy,/개봉/);
  assert.match(b.outline[0].text,/모델/);
  const noReturn={...item,extra:{items:item.extra.items.slice(0,1)}};
  assert.doesNotMatch(readerPlan(noReturn,reviews)?.title||'',/반품/);
  const crowded=reviews.map((t,i)=>i<3?t+' 반품':t);
  assert.doesNotMatch(readerPlan(item,crowded)?.title||'',/반품/);
});
test('an explicit request for documents should not be answered with broad eligibility criteria',()=>{
  const item={keyword:'바다 지원금 서류',topic:'경제',subKeywords:[{keyword:'바다 지원금 대상',searchVolume:910}]};
  assert(!planAngle(item,reviews).confidence);
  assert.match(readerPlan({...item,kinTop:[q('바다 지원금 증빙은 어디서 발급하나요?')]},reviews).title,/발급/);
});
test('a request for eligibility cannot be answered by documentation demand alone',()=>{
  const item={keyword:'바다 지원금 자격',topic:'경제',subKeywords:[{keyword:'바다 지원금 서류',searchVolume:990}]};
  assert(!planAngle(item,reviews).confidence);
  assert.match(readerPlan({...item,subKeywords:[{keyword:'바다 지원금 소득 조건',searchVolume:60}]},reviews).title,/조건/);
});
test('a comparison particle or adjective cannot be its own topic',()=>{
 for(const [keyword,word] of [['환장 RPG','비슷한 게임'],['토장 된장 차이','토장과'],['석박지 깍두기 차이','깍두기랑 무슨']]){
   const r={keyword,kinTop:[q(keyword+' '+word+' 알려주세요')],enrich:{solves:[word+' 궁금 → 재료·모양·절임 비교']}};
   assert(!readerPlan(r,titles));
 }
});
