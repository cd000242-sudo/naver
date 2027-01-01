import test from 'node:test';
import assert from 'node:assert/strict';
import { arrange, memberBucket, personalize, tomorrowOrder } from '../src/lib/goldenDiversity.mjs';
import { assess, liveEvidence, compileBrief } from '../src/lib/goldenGap.mjs';

const now=Date.parse('2027-01-02T11:00:00+09:00');
const day='2027-01-02';
const users=Array.from({length:200},(_,i)=>memberBucket('test-member-'+i));
const grades=['priority','priority','priority','priority','review','review'];
const list=grades.map((tier,i)=>({keyword:'주제'+i,tier,source:'live'}));
test('newly verified rows do not reshuffle the relative order of existing cards',()=>{
  for(const id of users){
    const updated=arrange([...list,{...list[4],keyword:'새 글'}],id,day);
    assert.deepEqual(updated.filter(r=>list.includes(r)),arrange(list,id,day));
  }
});
test('200 accounts split the first recommendation within quality bands, keeping every row and stable revisits',()=>{
  const counts=new Map();
  for(const id of users){
    const out=arrange(list,id,day);
    assert.deepEqual(out,arrange(list,id,day));
    assert.deepEqual(out.map(x=>x.tier),grades);
    assert.equal(new Set(out).size,list.length);
    counts.set(out[0].keyword,1+(counts.get(out[0].keyword)||0));
  }
  assert.equal(counts.size,4);
  assert.ok(Math.max(...counts.values())<78);
  assert.ok(users.some(id=>arrange(list,id,day)[0]!==arrange(list,id,'2027-01-03')[0]));
  assert.equal(list[0].keyword,'주제0');
  assert.deepEqual(arrange(list,0,day),list);
});
const seed={keyword:'소카 렌터카 요금',topic:'자동차',subKeywords:[{keyword:'소카 주행요금',searchVolume:210}]};
const titles=Array.from({length:10},(_,i)=>'소카 가격 비교 '+i);
const gap=assess(seed,liveEvidence(seed,titles,now),now);
test('different writing assignments change the question, lead and concrete work, not the measured numbers or competition',()=>{
  const rows=users.map(id=>personalize(gap,id,day));
  for(const key of ['title','lead','need','steps'])assert.ok(new Set(rows.map(r=>JSON.stringify(r.angle[key]))).size>=3);
  for(const r of rows){
    assert.equal(r.angle.confidence,gap.angle.confidence);
    assert.equal(r.tier,gap.tier);
    assert.equal(r.angle.mentions,gap.angle.mentions);
    assert.equal(r.angle.volume,210);
    const brief=compileBrief(r);
    assert.ok(brief.copy.includes(r.angle.title)&&brief.copy.includes(brief.lead));
    assert.ok(r.angle.title.startsWith(seed.keyword));
    assert.doesNotMatch(brief.copy,/test-member/);
  }
});
test('no made up variants for unsupported hints, expired or pending topics, copied or crowded angles',()=>{
  for(const item of [{...gap,state:'pending'},{...gap,overlap:true},{...gap,checkedBy:'공식'},{...gap,source:'saved'},{...gap,angle:{...gap.angle,confidence:0}}]){
    for(const id of users)assert.equal(personalize(item,id,day),item);
  }
  const copied=[...new Set(users.map(id=>personalize(gap,id,day).angle.title))].filter(t=>t!==gap.angle.title);
  const occupied={...gap,titles:[...titles,...copied]};
  for(const id of users)assert.equal(personalize(occupied,id,day).angle.title,gap.angle.title);
});
test('tomorrow keeps dated events ahead of trends and all prepared pairs ahead of additional lookups',()=>{
  const pool=Array.from({length:11},(_,i)=>({keyword:'주제'+i,niche:'틈새'+i,kind:i===0?'event':'trend'}));
  const order=users.map(id=>tomorrowOrder(pool,id,day));
  for(const rows of order){
    assert.equal(rows[0],pool[0]);
    assert.equal(rows[10],pool[10]);
    assert.equal(new Set(rows).size,pool.length);
  }
  assert.ok(new Set(order.map(rows=>rows[1])).size>=7);
});
test('later verified pairs are considered without drawing in unchecked topics',()=>{
  const rows=Array.from({length:16},(_,i)=>({keyword:'주제'+i,niche:'틈새'+i,kind:'trend'}));
  for(const id of users.slice(0,10)){
    const sorted=tomorrowOrder(rows,id,day,r=>r===rows[14]?'open':'unknown');
    assert.equal(sorted[0],rows[14]);assert.equal(sorted[15],rows[15]);assert.equal(sorted[11],rows[10]);
    assert.equal(new Set(sorted).size,rows.length);
  }
});
test('tomorrow keeps the same confirmed niche and uses the selected outline in card and copy',()=>{
  const item={...gap,keyword:'봄 축제',niche:'봄 축제 예약',angle:{...gap.angle,title:'봄 축제 예약, 당일 입장 조건',terms:'당일 예약 · 현장 접수 · 보호자 · 총비용 · 동반 요금'},state:'busy',base:{titles},tight:{titles}};
  const variants=users.map(id=>personalize(item,id,day));
  assert.ok(new Set(variants.map(r=>r.angle.title)).size>=3);
  for(const r of variants.filter(r=>r!==item)){
    assert.equal(r.state,'busy');
    assert.equal(r.niche,item.niche);
    assert.ok(r.angle.title.startsWith(item.niche));
    assert.ok(r.brief.copy.includes(r.angle.title));
  }
});
test('never place the only verified question outside the first five, even with incomplete samples',()=>{
  const rows=Array.from({length:10},(_,i)=>({keyword:'주제'+i,niche:'틈새'+i,kind:'trend'}));
  for(const id of users){
    const ranked=tomorrowOrder(rows,id,day,r=>r===rows[9]?'open':r===rows[6]?'busy':'pending');
    assert.equal(ranked[0],rows[9]);
    assert.equal(ranked[1],rows[6]);
    assert.equal(tomorrowOrder(rows,id,day,r=>r===rows[8]?'busy':'pending')[0],rows[8]);
  }
});
test('a variant already in two titles cannot inherit the priority grade',()=>{
  const occupied={...gap,tier:'priority',titles:['반납 시 정산','반납 뒤 비용',...titles.slice(2)]};
  for(const id of users)assert.doesNotMatch(personalize(occupied,id,day).angle.title,/반납 뒤 주행요금/);
});
test('a second proven question changes the reader task without borrowing a different demand signal',()=>{
  const entry={keyword:'생활지원금',topic:'복지',subKeywords:[{keyword:'생활지원금 신청 서류',searchVolume:300},{keyword:'생활지원금 자격',searchVolume:410}]};
  const evidence=Array.from({length:10},(_,i)=>'생활지원금 소식 '+i);
  const item={...entry,titles:evidence,source:'live',tier:'priority',angle:{title:'생활지원금 신청 서류',confidence:3,terms:'서류 · 증빙 · 발급 · 제출처'}};
  const chosen=users.map(id=>personalize(item,id,day));
  const other=chosen.find(r=>r.angle.word==='생활지원금 자격');
  assert.ok(other);
  assert.equal(other.angle.volume,410);
  assert.match(other.angle.title,/대상|조건/);
});
