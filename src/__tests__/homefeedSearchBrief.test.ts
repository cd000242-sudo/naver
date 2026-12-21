import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildContentQualityV3Prompt } from '../contentQualityV3/prompt.js';
import { homefeedSearchBrief } from '../content/homefeedSearchBrief.js';
import { orderedWindow } from '../crawler/issueHarness/orderedWindow.js';

describe('homefeed plus search',()=>{
  const source={rawText:'아이유 앨범 소식',homefeedSeo:true, title:'아이유'};
  it('preserves all other modes and rejects truthy non-boolean flags',()=>{
    for(const flag of [null,1,'true',{},false,undefined]) expect(homefeedSearchBrief('homefeed',flag)).toBe('');
    expect(homefeedSearchBrief('seo',true)).toBe('');
    expect(buildContentQualityV3Prompt({source,mode:'seo'})).not.toContain('[홈판 + 검색]');
    expect(buildContentQualityV3Prompt({source:{...source,homefeedSeo:false},mode:'homefeed'})).not.toContain('[홈판 + 검색]');
  });
  it('gives search intent, date and personal evidence their own roles in a single call',()=>{
    const actual = buildContentQualityV3Prompt({source,mode:'homefeed'});
    const brief=homefeedSearchBrief('homefeed',true);
    expect(brief).toContain('첫 두 문단');
    expect(brief).toContain('직접 경험');
    expect(brief).toContain('날짜');
    expect(actual.split(brief)).toHaveLength(2);
  });
  it('keeps homefeed personal memo separate from crawled sources, and uses both prompt paths',()=>{
    const main=readFileSync('src/main.ts','utf8');
    expect(main).toContain("contentMode === 'homefeed' && (payload.assembly as any).homefeedSeo === true");
    expect(main).toMatch(/if \(contentMode !== 'homefeed'\) \{\s*source.rawText = /);
    expect(readFileSync('src/contentGenerator.ts','utf8')).toContain('homefeedSearchBrief(contentMode, source.homefeedSeo)');
  });
});

describe('network preparation without changing candidate order',()=>{
  it('limits simultaneous requests, keeps order and stops at the same winner count',async()=>{
    let active=0, peak=0;
    const kept:number[]=[], started:number[]=[];
    await orderedWindow([1,2,3,4,5,6,7,8],3,()=>4-kept.length,async n=>{
      active++;peak=Math.max(peak,active);started.push(n);
      await new Promise(r=>setTimeout(r,10-n)); active--;return n;
    },n=>{if(n!==2)kept.push(n)});
    expect(peak).toBe(3);expect(kept).toEqual([1,3,4,5]);expect(started).toEqual([1,2,3,4,5]);
  });
  it('stops on cancellation and never submits excess candidates',async()=>{
    let called=0;
    const ac=new AbortController();
    await orderedWindow([1,2,3,4],2,()=>3,async n=>{called++;return n},()=>ac.abort(),ac.signal);
    expect(called).toBe(2);
    await orderedWindow([1],4,()=>0,async n=>++called,()=>{});
    expect(called).toBe(2);
  });
  it('rejects a failed preparation before submitting partial results',async()=>{
    await expect(orderedWindow([1,2],2,()=>2,async()=>{throw new Error('offline')},()=>{})).rejects.toThrow('offline');
  });
});
