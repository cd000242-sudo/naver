import assert from 'node:assert/strict';
import test from 'node:test';
import { createLoader } from './helpers/load-ts.mjs';

const load = createLoader();
const { normalizeTopicBrief } = load('../../src/lib/topicBriefsModel.ts');
const { demandFloor, distinctBriefs, rankBriefs } = load('../../src/lib/topicBriefRanking.ts');
const day = '2024-12-14';
const row = (key, props = {}) => ({
    key, day, brief: {
        ...normalizeTopicBrief({ coreKeyword:key, title:key, searchVolume:500, serpFacing:2 }),
        status:'supported', ...props,
    },
});
const order = (rows, options = {}) => rankBriefs(rows, { day, ...options }).map(r => r.key);
const source = {link:'https://example.com/news', publishedAt:day+'T01:00:00Z'};
const summary = '행사 개막일은 12월 17일이고 입장료는 무료입니다.';

test('range lower bounds and actual SERP overlap govern sorting without promoting unmeasured or research cards', () => {
    assert.equal(demandFloor({searchVolume:null}), null);
    assert.equal(demandFloor({searchVolume:123,searchVolumeEvidence:{totalMin:0}}), 0);
    const tight = row('tight', {core:{searchVolume:2000000,serpFacing:10}});
    const open = row('open', {core:{searchVolume:null,searchVolumeEvidence:{totalMin:200},serpFacing:1}});
    const unknown = row('missing', {core:{searchVolume:null,serpFacing:null}});
    const unverified = row('research', {status:'needs_research',recommended:true});
    const input = [unverified,unknown,tight,open];
    for (const seed of [undefined,12,98]) assert.deepEqual(order(input,{ seed }), ['open','tight','missing','research']);
    assert.equal(input[0],unverified);
});

test('within comparable evidence and demand prefer current trends, recent sources and concrete homepage material', () => {
    const plain = row('plain');
    const hot = row('hot');
    const dated = row('dated', {sources:[source]});
    const home = row('축제', {sources:[source],summary,guide:{homeTitles:['입장료는 무료일까? 축제 개막 일정'],images:[{url:source.link}]}});
    const enrich = new Map([['hot',{demand:{verdict:'rising'}}]]);
    assert.deepEqual(order([plain,dated,home,hot], { enrich }),['hot','축제','dated','plain']);
    assert.deepEqual(order([{...plain,day:'2024-12-11'},row('new')]),['new','plain']);
    const peers = Array.from({length:12},(_,n)=>row('peer'+n));
    assert.deepEqual(order(peers,{seed:2}),order(peers,{seed:2}));
    assert.notDeepEqual(order(peers,{seed:2}),order(peers,{seed:3}));
});

test('retain unique articles and distinct questions on the same source, combine exact repeated evidence', () => {
    const base = {sources:[source],summary};
    const rows = [row('행사 개막일',base),row('행사 입장료',base),
        row('다른 원문',{...base,sources:[{...source,link:'https://example.com/other'}]}),
        row('행사',{...base,summary:'다른 사실을 전하는 별도의 요약'})];
    const sameEvidence = {...rows[0],key:'copy',brief:{...rows[0].brief,core:{...rows[0].brief.core,keyword:'행사 개막일 안내'}}};
    assert.deepEqual(distinctBriefs([...rows,sameEvidence]).map(r=>r.key),rows.map(r=>r.key));
    assert.deepEqual(distinctBriefs([rows[0],{...rows[0],key:'old'}]).map(r=>r.key),[rows[0].key]);
});

test('merge repeated coverage only for nested keywords with exactly matching sources, summary and answers', () => {
    const same = {sources:[source],summary,answers:[{answer:summary}]};
    const detailed = row('전국 장미 축제 12회 일정', {...same,core:{keyword:'전국 장미 축제 12회 일정',searchVolume:null,serpFacing:0}});
    const broader = row('전국 장미 축제 일정',same);
    const distinct = row('전국 장미 축제 13회 일정',{...same,answers:[{answer:'다른 답변'}]});
    const different = row('전국 장미 축제 입장료',same);
    assert.deepEqual(distinctBriefs([detailed,broader,distinct,different]),[broader,distinct,different]);
});
