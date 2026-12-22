import {it,expect,vi} from 'vitest';
import { collectWithAutoWiden } from '../main/services/issueCollectWiden.js';
import type {IssueQueryPlan,IssueHarnessOptions,IssueCandidateImage} from '../crawler/issueHarness/types.js';
const { judge }=vi.hoisted(()=>({judge:vi.fn()}));
vi.mock('../crawler/issueHarness/visionJudges.js',()=>({judgeImagesWithRoute:judge}));
vi.mock('../crawler/issueHarness/candidateFetcher.js',()=>({toVisionJpegBase64:async()=> 'photo'}));
const first='곡명을 소품에 담았어요';
const last='열두 곡의 노랫말을 썼어요';
const titles=['🖼️ 썸네일',first,last];
const querySets=titles.map(heading=>({heading,koreanQuery:'아이유',englishQuery:'',eventQuery:'',broaderQuery:'',fandomQuery:'',sceneNeed:'트랙리스트'}));
const plan:IssueQueryPlan={querySets,mainSubject:'아이유',romanizedSubject:'IU',subjectType:'celebrity',contextSummary:'앨범',programName:'',aiGenerated:true};
const photos:IssueCandidateImage[]=['hero','list','extras'].map(id=>({url:'https://example.org/'+id+'.jpg',query:'가수',sourceName:'naver',relevanceScore:99,evidenceLevel:'direct'}));
const payload={title:'아이유 신곡',mainKeyword:'아이유',headings:titles.map(title=>({title,body:'곡 목록과 작사가 공개됐습니다.'}))};
async function run(score=86,required=false,extra:IssueHarnessOptions={},unavailable=false) {
  judge.mockReset().mockResolvedValue(JSON.stringify([{index:1,relevant:true,clean:true,sectionRelevant:true,isPhoto:true,musicVisual:'credits',relevanceScore:score,qualityScore:90,evidenceLevel:'context'}]));
  if (unavailable) judge.mockRejectedValue(Object.assign(new Error('usage limit'), { name:'AgentCliError', code:'rate_limited' }));
  const budget={maxImages:1,inspected:0};
  const collect=vi.fn(async(_p:unknown,o:IssueHarnessOptions)=>{
    o.onPhotosPlaced?.(first,photos.slice(1).map(candidate=>({candidate,width:800,height:600,buffer:Buffer.alloc(0),dhash:0n})));
    return {images:{[titles[0]]:[photos[0].url],[first]:photos.slice(1).map(x=>x.url),[last]:[]},
      candidates:{[titles[0]]:[photos[0]],[first]:photos.slice(1),[last]:[]},stats:{totalCandidates:3,afterFilter:3,perSource:{},aiPlanUsed:true}};
  });
  const active:IssueQueryPlan=required?{...plan,querySets:querySets.map(q=>q.heading===first?{...q,requiredRoles:['group']}:q)}:plan;
  const result=await collectWithAutoWiden(payload,{pursueSectionPhotos:true,visionRoute:{free:true,vendor:'agent-codex'} as never,visionBudget:budget,...extra},
    {plan:async()=>active,collect,newRegistry:()=>({hashes:[]})});
  return {result,collect,budget};
}
it('moves only a second photo after a fresh destination review and never reuses its old score',async()=>{
  const {result,collect,budget}=await run();
  expect(result.images[last]).toEqual([photos[2].url]);
  expect(result.images[first]).toEqual([photos[1].url]);
  expect(result.candidates[first]).toEqual([photos[1]]);
  expect(result.candidates[last][0]).toMatchObject({relevanceScore:86,evidenceLevel:'context'});
  expect(judge.mock.calls[0][1]).toContain(last);
  expect(budget.inspected).toBe(1);
  expect(collect).toHaveBeenCalledOnce();
});
it('preserves the original assignments if the second photo is below 70',async()=>{
  const {result}=await run(69);
  expect(judge).toHaveBeenCalledOnce();
  expect(result.images[last]).toEqual([]);
  expect(result.images[first]).toHaveLength(2);
});
it('leaves mandatory photos and cancelled work alone',async()=>{
  await run(92,true);
  expect(judge).not.toHaveBeenCalled();
  await run(90,false,{signal:AbortSignal.abort()});
  expect(judge).not.toHaveBeenCalled();
});
it('preserves first-pass photos and stops on a subscription limit during reassignment',async()=>{
  const {result,collect}=await run(86,false,{visionBudget:{inspected:0,maxImages:24}},true);
  expect(collect).toHaveBeenCalledOnce();
  expect(judge).toHaveBeenCalledOnce();
  expect(result.images[first]).toEqual(photos.slice(1).map(p=>p.url));
  expect(result.images[last]).toEqual([]);
  expect(result.widen?.lines.join(' ')).toContain('한도');
  expect(result.stats.visionInspected).toBe(1);
});
