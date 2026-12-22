import { describe, expect, it, vi } from 'vitest';
import { collectWithAutoWiden } from '../main/services/issueCollectWiden.js';
import { followupPlan } from '../main/services/issueSectionPursuit.js';
import { belowSectionMinimum } from '../crawler/issueHarness/sectionPhotoQuality.js';
import type { IssueCandidateImage, IssueHarnessOptions, IssueQueryPlan } from '../crawler/issueHarness/types.js';

const heading = '한 차례 미뤘던 앨범이 발매일을 잡았어요';
const subject = '아이유';
const payload = { title: '아이유 새 음반', mainKeyword: subject, headings: [
  {title:'🖼️ 썸네일'}, {title:heading,body:"정규 6집 'Unknown Person' 발매일이 공개됐습니다. 소속사는 공식 일정을 발표했습니다."},
]};
const plan:IssueQueryPlan = {mainSubject:subject,romanizedSubject:'IU',programName:'',contextSummary:'',aiGenerated:true,subjectType:'celebrity',
  querySets:payload.headings.map(({title})=>({heading:title,koreanQuery:'아이유 신보',fandomQuery:'',eventQuery:'',englishQuery:'',broaderQuery:subject,sceneNeed:'아이유 소속사의 발매 일정 공지'}))};
const photo=(name:string,score:number):IssueCandidateImage=>({url:'https://img.example/'+name,sourceName:'naver',query:'신보',relevanceScore:score,evidenceLevel:'context'});
const cover=photo('cover',94);
const result=(list:IssueCandidateImage[],first=false)=>({
  images:{[heading]:list.map(c=>c.url),...(first?{'🖼️ 썸네일':[cover.url]}:{})},
  candidates:{[heading]:list,...(first?{'🖼️ 썸네일':[cover]}:{})},
  stats:{totalCandidates:list.length,afterFilter:list.length,perSource:{},aiPlanUsed:true}
});
const route={vendor:'agent-codex',label:'test',free:true} as const;
function run(scores:number[],extra:IssueHarnessOptions={}){
  let attempt=0;
  const collect=vi.fn(async (_p:unknown,o:IssueHarnessOptions)=>{
    const step=attempt++;
    const score=scores[step];
    if(score && o.visionBudget) o.visionBudget.inspected++;
    return result(score?[photo('slot'+step,score)]:[],step===0);
  });
  const research=vi.fn(async()=>[]);
  const done=collectWithAutoWiden(payload,{visionRoute:route as never,pursueSectionPhotos:true,sceneResearch:research,...extra},
    {collect,plan:async()=>plan,newRegistry:()=>({hashes:[]})});
  return {done,collect,research};
}
describe('pursue an empty scored section',()=>{
  it('keeps the cover and follows body clues past inconclusive rounds, never settling on 50 or 69',async()=>{
    const {done,collect,research}=run([50,0,0,69,85]);
    const out=await done;
    expect(out.images[heading]).toEqual([photo('slot4',85).url]);
    expect(out.images['🖼️ 썸네일']).toEqual([cover.url]);
    expect(collect).toHaveBeenCalledTimes(5);
    const repair=collect.mock.calls.slice(1).map(([,o])=>o.plan!.querySets);
    expect(repair.every(q=>q.length===1 && q[0].heading===heading)).toBe(true);
    expect(new Set(repair.map(q=>q[0].koreanQuery)).size).toBe(4);
    expect(repair[3][0].koreanQuery).toMatch(/Unknown Person|발매일|발매 일정/);
    expect(research).toHaveBeenCalledTimes(4);
    expect(out.candidates[heading].every(c=>c.relevanceScore!>=70)).toBe(true);
  });
  it('stops immediately at 70 and does not touch a complete post',async()=>{
    const {done,collect}=run([70]);
    expect((await done).images[heading]).toHaveLength(1);
    expect(collect).toHaveBeenCalledOnce();
  });
  it('respects an explicit budget and cancellation without taking the weak fallback',async()=>{
    const short=run([58,80],{visionBudget:{inspected:0,maxImages:1}});
    expect((await short.done).images[heading]).toEqual([]);
    expect(short.collect).toHaveBeenCalledOnce();
    const abort=run([58,80],{signal:AbortSignal.abort()});
    expect((await abort.done).images[heading]).toEqual([]);
    expect(abort.collect).toHaveBeenCalledOnce();
  });
  it('applies the same floor even when the AI leaves scene and body blank',()=>{
    for(const subjectType of ['entity','celebrity'] as const) {
      expect(belowSectionMinimum({heading,mainSubject:subject,subjectType},{relevanceScore:60})).toBe(true);
    }
  });
});

it('does not turn an experience note into an external search, even in quotes',()=>{
  const history=new Map<string,Set<string>>();
  const p={...payload,headings:[{title:heading,body:"제 회원코드는 '비밀키 AB1234'입니다. 한남동 434에서 공연과 발매일을 지켜봤어요."}]};
  const repaired=Array.from({length:3},()=>followupPlan(plan,p,new Set([heading]),history));
  const text=repaired.flatMap(r=>r.querySets.flatMap(x=>[x.koreanQuery,x.fandomQuery])).join(' ');
  expect(text).not.toMatch(/AB1234|비밀키|한남동|434|회원코드/);
  expect(text).toMatch(/발매일|공연/);
});
