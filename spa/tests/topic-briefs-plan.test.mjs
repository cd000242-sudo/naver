import test from 'node:test';
import assert from 'node:assert/strict';
import { createLoader } from './helpers/load-ts.mjs';
const load = createLoader();
const { normalizeTopicBrief } = load('../../src/lib/topicBriefsModel.ts');
const { planBrief, copyBriefPlan, copyBriefImages } = load('../../src/lib/topicBriefPlan.ts');
const sentence = '처음 스케이트를 타는 아이들도 빙판을 찾았습니다.';
const link = 'https://example.org/source';
function make(extra={}, review={}) {
  const coreKeyword = extra.coreKeyword || '잠실 아이스링크';
  return normalizeTopicBrief({
    title: coreKeyword+' 소식', coreKeyword, serpFacing: 2, searchVolume: 400, primaryIntent: '처음 온 아이들도 있었을까?',
    facts: [{id:'f1',title:'현장 취재',link,snippet:sentence,publishedAt:'2026-11-02T01:00:00Z'}],
    editorial: {version:2,status:'supported',summary:sentence,missing:[],review:{passed:true,issues:[]},
      answers:[{question:'처음 온 아이들도 있었을까?',answer:sentence,factIds:['f1'],excerpts:[{factId:'f1',text:sentence}]}],
      outline:['빙판 위 첫걸음','아이들의 겨울 나들이'],...review},
    writingGuide:{version:1,homeTitles:['"겨울 추억" 잠실 아이스링크 처음 온 아이도'],avoid:['직접 방문한 것처럼 쓰지 않는다.']}, ...extra
  });
}
test('현장 근거를 한 번 인용하고 방문 조건을 추가 조사로 구분한다',()=>{
  const b=make(), p=planBrief(b);
  assert.match(p.search,/2개/);assert.match(p.feed,/빙판|스케이트/);
  assert.equal(p.sections.length,3);assert.ok(p.homeTitles.length>=1);assert.doesNotMatch(p.homeTitles[0],/^["“]/);
  const t=p.homeTitles[0], copy=copyBriefPlan(b,t);
  assert.ok(copy.includes('제목: '+t));assert.equal(copy.split(sentence).length,2);
  assert.equal(copy.split(link).length,2);
  for(const part of ['첫 문단','추가 확인','이용 연령','대여','대표','본문','직접 방문','소제목','노출','출처','제목','검색','홈판'])assert.ok(copy.includes(part),part);
  const images=copyBriefImages(b,t);
  for(const part of ['제목: '+t,'스케이트','800×800','콜라주금지','실존 인물','3.']) assert.ok(images.includes(part),part);
});
test('조사 단계에서 탈락한 단정과 내부 오류를 게시용 제목이나 복사본으로 넘기지 않는다',()=>{
  const b=make({title:'공개 확정 999만원',writingGuide:{version:1,direction:'999만원을 지급한다',homeTitles:['"오늘" 지급 확정 999만원'],seoTitles:['999만원 확정']}},
    {status:'needs_research',summary:'공개 확정 999만원',answers:[],missing:['검색 제목: 근거에 없는 숫자 999','대상 확인 필요','f23에서 설명한 대로 써야 합니다.']});
  const p=planBrief(b), copy=copyBriefPlan(b,p.seoTitles[0]);
  assert.match(copy,/발행 보류/);assert.match(copy,/대상 확인 필요/);
  assert.doesNotMatch(copy+together(p)+copyBriefImages(b,p.seoTitles[0]),/999|f23|조사 출발점|근거에 없는 숫자/);
  assert.match(p.search,/확인/);
  function together(p){return [...p.homeTitles,...p.seoTitles,p.feed].join(' ')}
});
test('검색량 범위와 제목 겹침을 구분하고 추정 수치로 채우지 않는다',()=>{
  const keyword='잠실 아이스링크';
  const evidence={source:'naver-searchad',keyword,measuredAt:new Date().toISOString(),pc:null,mobile:null,pcUnder10:true,mobileUnder10:true,totalMin:0,totalMax:18,status:'range'};
  assert.match(planBrief(make({searchVolumeEvidence:evidence})).search,/0~18.*작/);
  assert.match(planBrief(make({searchVolume:null,serpFacing:null})).search,/미측정/);
  assert.match(planBrief(make({serpFacing:10})).search,/10개.*좁/);
  assert.match(planBrief(make({serpFacing:null})).search,/미측정/);
  assert.match(planBrief(make({serpFacing:4})).search,/4개/);
});
test('후보가 비어도 검색 질문과 홈판 장면, 다른 소제목과 그림을 제공한다',()=>{
  for(const coreKeyword of ['혼인 지원금','나 혼자 산다 시청률','미국 비트코인 현물 ETF','연극 개봉','경로 안내','공연 예매','야구 경기','제품 출시','우수작 경진대회','영유아 건강검진']){
    const b=make({coreKeyword,writingGuide:null,primaryIntent:'',titles:[]},{outline:[]});
    const p=planBrief(b);
    assert.ok(p.seoTitles[0].includes(coreKeyword));assert.ok(p.homeTitles[0].includes(coreKeyword));
    assert.notEqual(p.homeTitles[0],p.seoTitles[0]);
    assert.equal(new Set(p.sections.map(s=>s.heading)).size,3);
    assert.equal(new Set(p.sections.map(s=>s.scene)).size,3);
    assert.doesNotMatch(copyBriefPlan(b,p.seoTitles[0]),/undefined|null|작성 안내 준비 중/);
  }
});
test('아이스링크 자체를 아이 동반 근거로 쓰지 않고, 앞서 선택한 제목의 지시를 남기지 않는다',()=>{
  const b=make();b.summary='아이스링크에서 차가운 겨울 바람을 맞는다.';b.outline=[];b.answers[0].question='어떤 빙판일까?';
  const p=planBrief(b);assert.doesNotMatch(p.homeTitles[0],/아이와/);
  const headline=p.homeTitles.at(-1);
  assert.ok(planBrief(b,headline).feed.includes(headline));
  b.status='needs_research';b.sources=[...b.sources,...b.sources];assert.ok(planBrief(b).checks.length>0);
});
test('집계 기준, 기능 비교, 영화 일정과 독자 상황에 맞춰 검증할 조건과 그림을 다르게 고른다',()=>{
 const fixtures=[
 ['미국 현물 ETF','전주 순유출과 이번 주 순유입을 비교한다.', /집계 기간은 같을까/,/통화/],
 ['구독 서비스','전화로 묻거나 대신 전화를 거는 기능을 설명한다.', /전화로 묻기/,/통신사/],
 ['혼인 지원금','법안 심사가 예정돼 있다.', /신청/,/접수/],
 ['공연 개봉','개봉을 예정했다.', /날짜/,/확정 날짜/],
 ['극장 시청률','전국 평균을 집계했다.', /기록/,/집계/],
 ['김밥 협업','협업 메뉴의 이름을 공개했다.', /메뉴/,/판매/],
 ['미스터리 소설','종합 베스트셀러 순위가 상승했다.', /순위/,/집계/],
 ];
 for(const [coreKeyword,summary,hook,check] of fixtures){
  const b=make({coreKeyword});b.summary=summary;
  const p=planBrief(b);assert.match(p.homeTitles[0],hook);assert.match(p.sections[2].body,check);
 }
});
test('조사 단계에는 출처에 대조할 독자 질문을 살리되 근거가 없는 금액은 복사하지 않는다',()=>{
  const question='어디에서 몇 장까지 예매할 수 있나요?';
  const b=make({primaryIntent:question,coreKeyword:'공연 예매'},{status:'needs_research',missing:['f1에서 근거 확인 필요']});
  const p=planBrief(b);assert.ok(p.question.includes(question));assert.ok(p.checks[0].includes('예매'));
  assert.doesNotMatch(copyBriefPlan({...b,question:'999만원을 지급하나요?'},p.seoTitles[0]),/999만원/);
  assert.ok(p.seoTitles[0].includes('예매'));
});
test('자료가 전혀 없는 이전 카드에 근거를 만들어 붙이지 않는다',()=>{
  const b=normalizeTopicBrief({title:'근거 미확보',coreKeyword:'이슈',facts:[{link:'javascript:alert(1)'}]});
  const copy=copyBriefPlan(b,planBrief(b).seoTitles[0]);assert.match(copy,/원문 확보/);assert.doesNotMatch(copy,/javascript:|근거 검토 완료/);
});
