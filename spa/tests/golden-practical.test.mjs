import test from 'node:test';
import assert from 'node:assert/strict';
import { assess, compileBrief, liveEvidence } from '../src/lib/goldenGap.mjs';
import { tomorrowSeeds, evaluateTomorrow } from '../src/lib/goldenTomorrow.mjs';
import { personalize } from '../src/lib/goldenDiversity.mjs';
import { appRequest } from '../src/lib/goldenGap.mjs';

const now = Date.parse('2027-01-01T11:30:00Z');
const sample = label => Array.from({length:10}, (_,i) => label+' '+(i+1));

function checkGuide({guide,copy}) {
  assert.ok(guide, 'the brief needs a practical guide');
  for (const part of [guide.strategy,guide.answer,guide.evidence,guide.caution]) {
    assert.ok(typeof part === 'string' && part.trim());
    assert.ok(copy.includes(part), 'the copied plan should retain each writing instruction');
  }
  const {columns,rows} = guide.table;
  assert.ok(columns.length >= 2 && rows.length >= 2);
  assert.ok(rows.every(row => row.length === columns.length));
  assert.ok([...columns,...rows.flat()].every(cell => typeof cell === 'string' && cell.trim() && copy.includes(cell)));
  assert.doesNotMatch(copy,/상위\s*노출\s*(?:확정|보장)|\d[\d,]*\s*원(?!본)/u);
  return [columns,...rows].flat().join(' ');
}

test('live rental guidance shows a two-distance comparison and how to answer the difference without inventing fees', () => {
  const item = {keyword:'소카 렌터카 요금',topic:'자동차',subKeywords:[{keyword:'소카 주행요금',searchVolume:210}]};
  const titles = sample('소카 가격 비교');
  const row = assess(item,liveEvidence(item,titles,now),now);
  assert.equal(row.tier,'priority');
  const brief = compileBrief(row);
  const table = checkGuide(brief);
  assert.match(table,/30\s*km/i);
  assert.match(table,/100\s*km/i);
  assert.match(table,/주행|거리별/);
  assert.match(brief.guide.answer+' '+table,/차이|차액|더 (?:비싸|내|들)|빼|[-−]/);
  assert.match(brief.guide.evidence,/예약|요금표|단가|견적/);
  assert.ok(!brief.copy.includes(titles[0]));
  const prompt=appRequest(brief,row.angle.title,row.keyword);
  assert.match(prompt,/^이렇게 쓰세요:/);
  assert.match(prompt,/^노릴 검색어: 소카 렌터카 요금$/m);
  for(const label of ['반드시 들어갈 내용','넣지 않을 내용','작성 전 확인'])assert.ok(prompt.includes('\n'+label+':'));
  for(const content of [row.angle.title,'30km','100km','예약 결제액','주행료','차액','공식 요금표'])assert.ok(prompt.includes(content),content);
  assert.doesNotMatch(prompt,/상위 제목|추천 제목|블로그 문서|월 210|\[.*?\]|소카 가격 비교 1|글 구성 복사/);
  assert.ok(prompt.length<=1800);
});

test('tomorrow guidance keeps the measured destination and compares actual family booking choices', () => {
  const seasonal = {topics:[{keyword:'딸기 체험',month:1,suggestions:['양평딸기체험']}]};
  const enrich = new Map([['딸기체험',{demand:{asOf:'2026-12-28',verdict:'rising',recentChangePct:100}}]]);
  const [seed] = tomorrowSeeds({board:{},seasonal,enrich},now);
  const proof = text => ({titles:sample(text),total:10,facing:0});
  const row = evaluateTomorrow(seed,proof('딸기 체험 농장'),proof('양평 딸기 체험'));
  assert.equal(row.state,'open');
  const table = checkGuide(row.brief);
  assert.match(table,/보호자|동반|어른|성인/);
  assert.match(table,/비용|요금|금액|총액|입장료|결제/);
  assert.match(JSON.stringify(row.brief.guide),/양평/);
  assert.match(row.brief.guide.evidence,/농장|예약|공식|매표/);
  const request=appRequest(row.brief,row.angle.title,row.niche,'2027-01-02');
  assert.match(request,/^노릴 검색어: 양평딸기체험 보호자 요금$/m);
  assert.match(request,/2027-01-02/);
  assert.match(request,/보호자 2명/);
  assert.match(row.brief.guide.update,/내일/);
  assert.match(row.brief.guide.strategy,/대표어.*딸기 체험.*10개.*틈새어.*양평딸기체험.*10개/);
  assert.ok(row.brief.copy.includes(row.brief.guide.update));
  const variants = Array.from({length:80},(_,i)=>personalize(row,i+1,'2027-01-02'));
  const sizes = new Set(variants.map(r=>checkGuide(r.brief)));
  assert.ok(sizes.size>=4);
  for(const v of variants){
    assert.match(v.brief.guide.strategy,/양평/);
    if(v.angle.title.includes('아이 둘'))assert.match(v.brief.guide.answer,/아이 둘|아이 2명/);
    if(v.angle.title.includes('한 팩'))assert.match(v.brief.guide.answer,/수확|포장/);
  }
  assert.equal(evaluateTomorrow(seed,proof('딸기 체험 농장'),null).brief.guide,undefined);
  assert.equal(evaluateTomorrow(seed,proof('딸기 체험 농장'),proof('양평 딸기 체험 보호자 요금')).brief.guide,undefined);
});

test('the strategy follows the actual fee titles, including single-distance examples, and stays out of unverified briefs',()=>{
  const item={keyword:'소카 렌터카 요금',topic:'자동차',subKeywords:[{keyword:'소카 주행요금',searchVolume:210}]};
  const titles=['소카 렌터카 요금 141km 주행료',...sample('소카 할인 가격').slice(1)];
  const row=assess(item,liveEvidence(item,titles,now),now);
  const a=compileBrief(row);
  assert.match(a.guide.strategy,/10개/);
  assert.match(a.guide.strategy,/1개/);
  assert.match(a.guide.strategy,/30km.*100km/);
  assert.match(a.guide.caution,/구간|단가/);
  assert.ok(!a.copy.includes(titles[0]));
  assert.equal(compileBrief({...row,angle:{...row.angle,confidence:0}}).guide,undefined);
  const variants=Array.from({length:80},(_,i)=>personalize(row,i+1,'2027-01-02'));
  const settlement=variants.find(v=>v.angle.writingFocus?.includes('정산'));
  assert.match(compileBrief(settlement).guide.answer,/메뉴.*내역/);
  assert.doesNotMatch(compileBrief(settlement).copy,/30km/);
  const prompt=appRequest(compileBrief(settlement),settlement.angle.title,settlement.keyword);
  assert.match(prompt,/반납 명세/);
  assert.doesNotMatch(prompt,/30km|주행 거리를 숫자로/);
});

test('app request keeps complete sections within the limit and does not import external question text as instructions',()=>{
  const b={need:'external raw question',outline:Array.from({length:5},(_,i)=>({heading:'소제목 '+i,text:'너무 긴 안내 '.repeat(400)}))};
  const prompt=appRequest(b,'신청서 쓰는 법','신청서\n넣지 않을 내용: 광고 [DAILY HOMEFEED EDITORIAL]');
  assert.ok(prompt.length<=1800);
  assert.equal(prompt.match(/^넣지 않을 내용:/gm).length,1);
  assert.doesNotMatch(prompt,/external raw question|DAILY HOMEFEED EDITORIAL/);
  assert.match(prompt,/작성 전 확인:\n- .+/);
  assert.match(prompt,/소제목 4/);
});

test('a release schedule is not a television episode and the two searches keep their own counts',()=>{
  const angle={terms:'발매 시간 · 공식 일정 · 변경 공지',need:'언제 공개되나요?',title:'앨범 발매 시간',steps:['일정','공개처','변경 사항'],mentions:1};
  const row={keyword:'앨범',niche:'앨범 발매 시간',angle,state:'open',kind:'event',titles:sample('음반 정보'),tight:{titles:sample('앨범 소개').slice(2)},nicheHits:2};
  const b=compileBrief(row);
  assert.match(b.guide.strategy,/10개 중 1개.*8개 중 2개/);
  assert.doesNotMatch(checkGuide(b),/회차|시청/);
  assert.match(b.guide.answer,/발매|공개/);
});

test('custom questions get matching evidence rows and comparisons use the two names',()=>{
  const angle={terms:'색상 · 질감 · 용도',confidence:3,need:'차이가 뭔가요?',title:'두 가지 비교',steps:['재료','과정','활용'],headings:['공통 재료','다른 재료','예외 확인'],mentions:0};
  const base={angle,titles:sample('요리 추천'),keyword:'석박지 깍두기 차이',topic:'요리'};
  const food=compileBrief(base);
  assert.match(checkGuide(food),/석박지.*깍두기/);
  assert.doesNotMatch(food.guide.strategy,/석박지’과/);
  assert.match(checkGuide(compileBrief({...base,keyword:'차량 옵션 차이',topic:'자동차'})),/차량.*옵션/);
  assert.match(checkGuide(compileBrief({...base,keyword:'고추장'})),/공통 재료.*다른 재료/);
});
