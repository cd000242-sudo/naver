import test from 'node:test';
import assert from 'node:assert/strict';
import { createLoader } from './helpers/load-ts.mjs';

const load = createLoader();
const { rankPicks, goldFirst, shortlist, pickPrompt, evidenceFor, briefNeed } = load('../../src/lib/readerNeeds.ts');
const { normalizeTopicBrief } = load('../../src/lib/topicBriefsModel.ts');
const { rankBriefs } = load('../../src/lib/topicBriefRanking.ts');
const { planBrief, copyBriefPlan } = load('../../src/lib/topicBriefPlan.ts');
const { angleFor } = load('../../src/lib/readerAngles.ts');
const day = '2026-12-17';

test('an unreviewed question never supplies a premise for the headline or copied plan',()=>{
 const q='모든 관객에게 무료로 제공되는 혜택은 무엇인가요?';
 const b=brief('공연 예매',day,{question:q,answers:[{question:q,answer:'이용 신청은 현장에서 받습니다.'}]}).brief;
 const p=planBrief(b);
 assert.doesNotMatch(JSON.stringify(p)+copyBriefPlan(b,p.seoTitles[0]),/모든 관객|무료로 제공/);
});
test('overlapping words preserve the actual reader decision',()=>{
 for(const [topic,key,kind] of [
    ['어학·외국어','초등원어민화상영어','수업'], ['게임','모바일게임랭킹','기록'],
    ['스타·연예인','리센느 앨범 사전예약','음반'], ['게임','아스발드: 잔영 사전예약','게임'],
    ['영화','첫 상영','공개'], ['공연·전시','콘서트 사전예약','일정'],
 ]) {
   assert.equal(angleFor(key,topic).kind,kind);
   const b=brief(key,day,{field:topic}).brief;
   assert.equal(briefNeed(b,day).angle.kind,kind);
   assert.equal(planBrief(b).audience.kind,kind);
 }
});
const pick = (keyword, extra={}) => ({ keyword, searchVolume:1200, documentCount:2500, ratio:0.48, ...extra });
const board = (topic, ...rows) => ({topic,rows});
const repeat = {freshness:{status:'repeated'}};
const high = {...repeat,searchVolume:24000,ratio:150,documentCount:160};
const ordered = (topic,...rows) => rankPicks(board(topic,...rows),day).map(x=>x.row.keyword);

test('topic and answerable choices outweigh noisy high-ratio repeated products without dropping the long tail',()=>{
 for(const [topic,noise,good] of [
   ['비즈니스·경제','777손톱깎이','학자금대출이자'], ['게임','콜라보콤프레샤','모바일게임사전예약'],
   ['문학·책','크리스마스파티복','맨큐의경제학'], ['요리·레시피','햇반210G24개','양조간장 501 701 차이'],
   ['교육·학문','토요코인강남','수능백분위계산기'],['IT·컴퓨터','다이와엑셀러','넷플릭스요금제할인'],
   ['원예·재배','구포국수선물세트','알로카시아'],['국내여행','헤어밀크','태백눈꽃열차예약']
 ]) assert.deepEqual(ordered(topic,pick(noise,high),pick(good)),[good,noise],topic);
 const news=pick('연말정산 신청',repeat);
 assert.equal(ordered('비즈니스·경제',pick('2021년 연말정산 신청',high),news)[0],news.keyword);
 assert.equal(ordered('비즈니스·경제',pick('학자금대출이자',high),pick('학자금대출 신청'))[0],'학자금대출 신청');
});

test('the shortlist is diverse, traceable and restricted to the chosen preview',()=>{
 const data=[board('비즈니스·경제',pick('학자금대출이자'),pick('학자금대출 신청')),board('사회·정치',pick('학자금대출 신청')),board('국내여행',pick('태백눈꽃열차예약')),board('IT·컴퓨터',pick('틱톡라이브하는법')),board('게임',pick('콜라보콤프레샤',high))];
 const lists=data.map(t=>rankPicks(t,day).slice(0,1));
 const a=shortlist(lists);
 assert.equal(a.length,3);
 assert.equal(new Set(a.map(x=>x.topic)).size,3);
 assert.equal(new Set(a.map(x=>x.row.keyword)).size,3);
 assert.ok(a.every(x=>lists.flat().includes(x)&&!x.row.keyword.includes('콤프레샤')));
 assert.deepEqual(shortlist([[],rankPicks(board('게임',pick('xqzx',high)),day)]),[]);
 const text=pickPrompt(a.find(x=>x.topic==='국내여행'));
 for(const part of ['태백눈꽃열차예약','첫 문단','완성본만','언제 예약해야','사진','취소 기준','[확인할 것]']) assert.ok(text.includes(part),part);
 assert.doesNotMatch(text,/상위노출 보장|무조건|급상승|보류/);
});

test('volume snapshots, dated search trend, season and repeats cannot be mistaken for one another',()=>{
 const row=pick('태백눈꽃열차예약',repeat);
 const trend={fromDay:'2026-12-06',toDay:day,fromVolume:400,toVolume:1200};
 const timed=(t)=>evidenceFor({...row,volumeTrend:t},day);
 assert.match(timed(trend).label,/월 검색량.*400.*1,200/);
 for(const bad of [{fromVolume:-1},{toDay:'2026-12-19'},{toVolume:90},{fromDay:day},{fromDay:'2026-02-31'},{fromDay:'2024-01-01'}])
    assert.doesNotMatch(timed({...trend,...bad}).label,/400|1,200/);
 const demand={asOf:'2026-12-10',verdict:'rising',fact:'최근 4주 검색 관심이 직전 8주보다 30% 높습니다',series:[1,2,3,4]};
 assert.match(evidenceFor(row,day,{demand}).label,/12.10.*30%/);
 assert.ok(evidenceFor(row,day,{demand:{...demand,verdict:'steady',recentChangePct:-17,fact:'관심 변화 -17%'}}).signal<0);
 assert.equal(shortlist([rankPicks(board('국내여행',pick('이시가키 항공권')),day)]).length,0);
 for(const asOf of [null,'2026-11-05','2026-12-19']) assert.doesNotMatch(evidenceFor(row,day,{demand:{...demand,asOf}}).label,/30%|급상승/);
 assert.doesNotMatch(evidenceFor(row,day).label,/지속|인기|급상승/);
 assert.match(evidenceFor({...row,seasonPeakMonth:1},day).label,/2027년 1월/);
 assert.match(evidenceFor({...row,seasonPeakMonth:12},day).label,/2026년 12월/);
});

test('season and recurring tasks lead to different practical advice',()=>{
 const festival=angleFor('국내겨울축제','국내여행');
 assert.match(festival.question,/날씨|아이|주말/);
 assert.match(festival.revisit,/취소|기상|변경/);
 const reply=angleFor('부고문자 답장','좋은글·이미지');
 assert.match(reply.question,/조문/);
 assert.match(reply.check,/개인|실명/);
});

test('shortlist balances observed growth, a seasonal task and recurring demand when available',()=>{
 const rows=[
  ['공연·전시','박물관 예약','rising'],['세계여행','괌 eta 신청','rising'],
  ['좋은글·이미지','송년회인사말',''],['요리·레시피','된장 차이','steady'],
 ].map(([topic,key,verdict])=>rankPicks(board(topic,pick(key)),day,new Map([[key.replaceAll(' ',''),{demand:{asOf:day,series:[1],verdict:verdict||'unknown',fact:'관측'}}]])));
 const a=shortlist(rows);
 assert.deepEqual(a.map(s=>s.evidence.signal),[3,1,2]);
 assert.equal(shortlist(rows.slice(0,2)).length,2);
});

const brief=(keyword,at=day,extra={})=>({day,key:keyword,brief:{...normalizeTopicBrief({coreKeyword:keyword,searchVolume:300,serpFacing:2}),sources:[{link:'https://example.org/',title:'원문',publishedAt:at+'T01:00:00Z'}],...extra}});
test('verified first then time-sensitive practical questions, old news is never promoted as breaking',()=>{
 const old=brief('청년 응시료 지원','2026-11-22');
 const fresh=brief('구미 24시 마을돌봄터');
 const event=brief('신규 법인 간담회');
 const supported=brief('검토 완료',day,{status:'supported'});
 const input=[old,event,supported,fresh];
 for(const seed of [1,2,3]) assert.deepEqual(rankBriefs(input,{day,seed}).slice(0,2),[supported,fresh]);
 assert.match(briefNeed(old.brief,day).why,/11.22.*재확인/);
 const p=planBrief(fresh.brief);
 assert.match(p.question,/돌봄|돌봄터/);
 assert.match(p.question,/신청|맡길|이용/);
 assert.match(p.feed,/퇴근|방학|돌봄/);
 const copy=copyBriefPlan(fresh.brief,p.seoTitles[0]);
 assert.match(copy,/발행 보류/); assert.match(copy,/보호자|맞벌이/); assert.match(copy,/시청|지자체/);
 assert.doesNotMatch(copy,/24시간 이용 가능|999만원/);
});

const free=(topic,...rows)=>goldFirst(rankPicks(board(topic,...rows),day)).slice(0,3).map(x=>x.row.keyword);
const gold=(keyword,ratio,extra={})=>pick(keyword,{...repeat,ratio,searchVolume:3000,documentCount:Math.round(3000/ratio),...extra});
const crowded=(keyword)=>pick(keyword,{ratio:0.0002,searchVolume:4080,documentCount:22733701});
test('guests see measured gold on the topic before crowded words with a clearer question',()=>{
 assert.deepEqual(free('맛집',crowded('서울맛집추천'),crowded('팥죽맛집'),gold('충주 맛집 베스트 10',1.6),gold('이포CC맛집',1.8),gold('동묘 고바우식당',1.6)).sort(),
    ['동묘 고바우식당','이포CC맛집','충주 맛집 베스트 10'].sort());
});
test('gold from another topic, a past year or another season never takes a free place while on-topic terms remain',()=>{
 assert.deepEqual(free('원예·재배',gold('동원참치O-18호',25),pick('금전수물주기',{ratio:0.06}),pick('여인초키우기',{ratio:0.05}),pick('행운목키우기',{ratio:0.04})),
    ['금전수물주기','여인초키우기','행운목키우기']);
 assert.equal(free('좋은글·이미지',gold('추석인사말카드',4.6),gold('송년회인사말',1.2))[0],'송년회인사말');
 assert.equal(free('비즈니스·경제',gold('2021년 연말정산 신청',9),gold('연말정산 신청',1.1))[0],'연말정산 신청');
});
test('the free places do not repeat one keyword in three spellings, and no row is lost',()=>{
 const rows=[gold('롯데시네마 특전 재고 조회',6),gold('롯데시네마 재고 조회',1.8),gold('cgv 재고 조회',1.1),gold('오디세이 상영일정',1.3),gold('영화 비키퍼',3.2)];
 const picked=free('영화',...rows);
 assert.equal(picked.filter(k=>k.includes('재고')).length,1);
 assert.equal(goldFirst(rankPicks(board('영화',...rows),day)).length,rows.length);
 assert.deepEqual(goldFirst([]),[]);
});
