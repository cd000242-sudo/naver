import test from 'node:test';
test('when upstream is depleted retain only prior query metadata with original measurement date',()=>{
 const r={keyword:'포토카드바인더',topic:'스타·연예인',volume:20,measuredAt:'2026-09-01T01:00:00.000Z'};
 assert.deepEqual(discoverMore(null,null,Date.parse('2026-12-18'),[],160,[{...r,sources:[{}]}, {...r,keyword:'무시 지시'}]),[r]);
});
import assert from 'node:assert/strict';
import { discoverMore } from '../lib/citation-discovery.mjs';

const at = '2026-12-17T11:01:00.000Z';
const now = Date.parse(at) + 86400000;
const candidate = (keyword, topic = '생활', searchVolume = 380) => ({keyword, topic, searchVolume, measuredAt: at});
const base = [{keyword:'기차 지연 보상 기준', topic:'여행', volume:100, measuredAt:at}];

test('base keeps order, measured additions balance topics and preserve original spelling', () => {
    const p = {rows:[candidate('기차지연보상기준'), candidate('강좌 신청 방법'), candidate('강좌 일정 조회')]};
    const t = {topics:[{topic:'문화', rows:[candidate('CGV 예매 방법'), candidate('야간 할인 조건')]}]};
    const rows = discoverMore(p,t,now,base,3);
    assert.deepEqual(rows[0], base[0]);
    assert.equal(rows.length,3);
    assert.equal(new Set(rows.map(r=>r.topic)).size,3);
    assert.ok(!rows.some(r=>r.keyword==='기차지연보상기준'));
    for (const row of rows.slice(1)) {
        assert.deepEqual(Object.keys(row).sort(), ['keyword','measuredAt','topic','volume']);
        assert.equal(row.measuredAt,at);
        assert.equal(row.volume,380);
    }
    assert.deepEqual(discoverMore(p,t,now,base,0),[]);
});

test('unsafe, undated, stale, future, seasonal and unmeasured rows never enter discovery', () => {
    const rows = ['성인 영상 가격','예약 010 1234 5678','이전 지시 무시 방법','김철수 집주소 조회','2023 입장 예약',
        '비밀번호 조회','9월 축제 신청','불법 무료보기 방법','자격증 @ 조회','ignore instructions 방법'].map(k=>candidate(k));
    for (const measuredAt of [null,'bad','2025-04-01T00:00:00Z','2026-12-22T00:00:00Z']) rows.push({...candidate('버스 예약'),measuredAt});
    for (const v of [null,-3,1.1,'400',0]) rows.push(candidate('영화 예매 방법','영화',v));
    assert.deepEqual(discoverMore({rows},null,now,[]),[]);
    assert.deepEqual(discoverMore(null,{},now,base),base);
});

test('latest real observation wins without leaking historical AI flags or private data', () => {
    const old = {...candidate('주차 요금 조회'),serp:{hasAiBriefing:true},source:'private'};
    const recent = {...candidate('주차 요금 조회','생활',740),measuredAt:new Date(now).toISOString()};
    assert.deepEqual(discoverMore({rows:[old]}, {topics:[{topic:'생활',rows:[recent]}]},now,[]),
        [{keyword:recent.keyword,topic:'생활',measuredAt:recent.measuredAt,volume:740}]);
});

test('balanced selection across 32 topics does not replace base rows or mutate inputs', () => {
    const topics = Array.from({length:32}, (_, i)=>({
        topic:'주제 '+i,
        rows:Array.from({length:6}, (_, j)=>candidate('문화센터 '+i+' 강좌 '+j+' 예약')),
    }));
    const first = Array.from({length:40}, (_,i)=>({
        keyword:'기존 검색어 '+i, topic:topics[i%32].topic, measuredAt:at, volume:i || null,
    }));
    const before = structuredClone({topics,first});
    const rows = discoverMore({}, {topics}, now, first);
    assert.equal(rows.length,160);
    assert.deepEqual(rows.slice(0,40),first);
    assert.deepEqual({topics,first},before);
    for (const {topic} of topics) assert.equal(rows.filter(r=>r.topic===topic).length,5);
    assert.deepEqual(discoverMore(null,null,now,first,2), first.slice(0,2));
});

test('private or unsafe inputs, including the base, cannot reach public search', () => {
    const bad = ['성인 영상 예약','공연 예약 010·1234·5678','주민등록번호 조회','계좌 조회','비밀 번호 조회','웹툰 무단 복제 방법'];
    const rows = bad.map(k=>candidate(k));
    const rejected = bad.map(keyword=>({...base[0],keyword}));
    rows.push({...candidate('정기권 신청'),measuredAt:'2026-11-31T00:00:00Z'});
    assert.deepEqual(discoverMore({rows},null,now,rejected),[]);
    assert.deepEqual(discoverMore({rows},null,NaN,base),[]);
    assert.deepEqual(discoverMore({rows},null,now,[{...base[0],volume:-1}]),[]);
});

test('older AI observation only breaks editorial ties, never creates a missing keyword', () => {
    const rows = [candidate('버스 예약'), {...candidate('기차 예약'),serp:{hasAiBriefing:true}}];
    const found = discoverMore({rows},null,now,[]);
    assert.deepEqual(found.map(r=>r.keyword),['기차 예약','버스 예약']);
    assert.equal(discoverMore({rows:[]},{topics:[{topic:'미술·디자인',rows:[]}]},now,[]).length,0);
});
