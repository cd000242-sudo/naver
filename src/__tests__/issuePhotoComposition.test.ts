import { describe, expect, it } from 'vitest';
import { parseVerdicts } from '../crawler/issueHarness/visionGate.js';
import { createPhashRegistry, rankDistinctCandidates, registerPlacedPhotos } from '../crawler/issueHarness/funnel.js';
import type { FetchedCandidate } from '../crawler/issueHarness/candidateFetcher.js';
import { applyCreditedFallback, addOverlayOnly, createCreditedFallbackSink } from '../crawler/issueHarness/creditedFallback.js';

function photo(dhash: bigint, composition: string | undefined, relevanceScore = 92): FetchedCandidate {
  return { dhash, composition, relevanceScore, qualityScore: 90, evidenceLevel:'direct',
    width:800, height:600, buffer:Buffer.alloc(0), candidate:{sourceName:'naver',url:'https://example.com/'+dhash+'.jpg',pageUrl:'https://example.com/photo'} } as FetchedCandidate;
}
const used=photo(0n,'press');
const similar=photo(0xaaaaaaaaaaaaaaaan,'press');
const other=photo(0x5555555555555555n,'action',88);
function previous(){
  const registry=createPhashRegistry();
  registerPlacedPhotos(registry,[used]);
  return registry;
}
describe('post-wide composition selection',()=>{
  it('demotes a second briefing even if the logo wall changed, keeping it as fallback',()=>{
    expect(rankDistinctCandidates([similar,other],true,[],previous())).toEqual([other,similar]);
    expect(rankDistinctCandidates([similar],true,[],previous())).toEqual([similar]);
    expect(rankDistinctCandidates([similar,other],true,[],createPhashRegistry())).toEqual([similar,other]);
  });
  it('compares multiple photos in the same heading too',()=>{
    expect(rankDistinctCandidates([used,similar,other])).toEqual([used,other,similar]);
  });
  it('uses perceptual proximity without vision clues but does not reject the only match',()=>{
    const near=photo(0x7ffn,undefined);
    expect(rankDistinctCandidates([near,other],true,[],previous())).toEqual([other,near]);
    expect(rankDistinctCandidates([near],true,[],previous())).toEqual([near]);
  });
  it('keeps the verified role, evidence tier, quality floor and hard dedupe intact',()=>{
    const role={...similar,verifiedRoles:['group' as const]};
    expect(rankDistinctCandidates([role,other],true,['group'],previous())[0]).toBe(role);
    for(const worse of [{...other,qualityScore:66},{...other,relevanceScore:70},{...other,evidenceLevel:'context' as const}]){
      expect(rankDistinctCandidates([similar,worse],true,[],previous())[0]).toBe(similar);
    }
    expect(rankDistinctCandidates([similar,{...other,dhash:similar.dhash ^ 1n}],true,[],previous())).toEqual([similar]);
  });
  it('accepts only known shot labels from the vision response',()=>{
    const values=['press','full-front','action','not-a-valid-label'];
    const result=parseVerdicts(JSON.stringify(values.map((composition,i)=>({index:i+1,composition,relevant:true,sectionRelevant:true,isPhoto:true,clean:true}))),4);
    expect(result.map(x=>x.composition)).toEqual(['press','full-front','action',undefined]);
  });
  it('diversifies credited fallback without discarding the sole eligible photo',()=>{
    const sink=createCreditedFallbackSink();
    addOverlayOnly(sink,'one',used);addOverlayOnly(sink,'two',similar);addOverlayOnly(sink,'two',other);
    const result=applyCreditedFallback({images:{},candidates:{},stats:{}} as never,sink,['one','two']);
    expect(result.result.images.two).toEqual([other.candidate.url]);
  });
  it('compares the fallback to frames in clean positions, not only previous credits',()=>{
    const sink=createCreditedFallbackSink();
    addOverlayOnly(sink,'two',similar);addOverlayOnly(sink,'two',other);
    const result=applyCreditedFallback({images:{},candidates:{},stats:{}} as never,sink,['two'],[used.dhash],['press']);
    expect(result.result.images.two).toEqual([other.candidate.url]);
  });
});
describe('shot type confidence',()=>{
  it('will not replace a known repeat with an unclassified photo or collage',()=>{
    for(const frame of [undefined,'collage']){
      const candidate=photo(other.dhash,frame,90);
      expect(rankDistinctCandidates([similar,candidate],true,[],previous())[0]).toBe(similar);
    }
  });
  it('prefers a single frame only within the same evidence and score thresholds',()=>{
    const mixed=photo(0n,'collage',93);
    expect(rankDistinctCandidates([mixed,other])[0]).toBe(other);
    expect(rankDistinctCandidates([mixed,{...other,qualityScore:84}])[0]).toBe(mixed);
    expect(rankDistinctCandidates([mixed,{...other,relevanceScore:87}])[0]).toBe(mixed);
    expect(rankDistinctCandidates([mixed,{...other,evidenceLevel:'context'}])[0]).toBe(mixed);
    expect(rankDistinctCandidates([mixed])[0]).toBe(mixed);
    expect(parseVerdicts('[{"index":1,"composition":"collage"}]',1)[0].composition).toBe('collage');
  });
});
