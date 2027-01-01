import test from 'node:test';
import assert from 'node:assert/strict';
import { assess, liveEvidence, planAngle } from '../src/lib/goldenGap.mjs';
import { readerPlan, compileBrief, readerSources } from '../src/lib/goldenReader.mjs';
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
