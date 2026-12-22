import { focusConcertSearch } from '../crawler/issueHarness/concertSearch.js';
import { describe, expect, it, vi } from 'vitest';
import { collectWithAutoWiden } from '../main/services/issueCollectWiden.js';
import { orderSectionPhotos } from '../crawler/issueHarness/sceneResearch.js';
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

it('tries new fast queries before the browser fallbacks and returns to all sources on persistent blanks',async()=>{
  const {done,collect}=run([50,61,87]);
  expect((await done).images[heading]).toEqual([photo('slot2',87).url]);
  expect(collect.mock.calls.map(([,o])=>Boolean(o.quickSourcePass))).toEqual([true,true,false]);
});
it('offers an unused reserve to a different heading with no inherited verdict, and uses only the new verdict',async()=>{
  const reserve=photo('reserve',94);
  const first={...result([],true),candidates:{[heading]:[],'🖼️ 썸네일':[cover,reserve]}};
  let n=0;
  const collect=vi.fn(async(_p:unknown,o:IssueHarnessOptions)=>{
    if(!n++)return first;
    const allowed=(o.scenePhotos||[]).filter(x=>o.scope?.candidateFilter?.(x));
    const candidate=allowed.find(c=>c.url===reserve.url);
    return result(candidate?[photo('reserve',n===2?69:83)]:[]);
  });
  const out=await collectWithAutoWiden(payload,{visionRoute:route as never,pursueSectionPhotos:true},
    {collect,plan:async()=>plan,newRegistry:()=>({hashes:[]})});
  expect(collect.mock.calls[1][1].scope?.candidateFilter?.(cover)).toBe(false);
  expect(collect.mock.calls[1][1].scenePhotos?.map(x=>x.url)).toEqual([reserve.url]);
  expect(collect.mock.calls[1][1].scenePhotos?.[0].relevanceScore).toBeUndefined();
  expect(out.images[heading]).toEqual([reserve.url]);
  expect(out.candidates[heading][0].relevanceScore).toBe(83);
  expect(out.images['🖼️ 썸네일']).toEqual([cover.url]);
});

describe('public event photo discovery', () => {
  it('ranks schedule posters ahead of a generic portrait only for an explicit tour schedule',()=>{
    const venue = {...photo('venue',0),photoCaption:'투어 포스터'};
    const generic = {...photo('portrait',0),photoCaption:'아이유 신곡 공개'};
    expect(orderSectionPhotos([generic,venue],'방콕 공연 일정표·투어 포스터 또는 관련 무대',new Set())[0]).toBe(venue);
    expect(orderSectionPhotos([generic,venue],'신곡 공개',new Set())[0]).toBe(generic);
  });
  const concert = '정규 앨범 발매 뒤 방콕 무대가 기다려요';
  const show = {...plan,querySets:[{...plan.querySets[1],heading:concert,koreanQuery:'아이유 Unknown Person 트랙리스트'}]};
  it('keeps specific queries, unrelated events, private subjects and non-schedules unchanged',()=>{
    for(const title of ['부산 공연이 취소됐다는 발표','방콕 생활 중인 배우','뉴욕 무대 의상 발표','방콕 공연 당일','공연 일정 발표','도쿄에서 만난 사람']) {
      const q={...show.querySets[0],heading:title};
      expect(focusConcertSearch({...show,querySets:[q]}).querySets[0]).toBe(q);
    }
    const specific={...show.querySets[0],koreanQuery:'아이유 방콕 콘서트 포스터'};
    expect(focusConcertSearch({...show,querySets:[specific]}).querySets[0]).toBe(specific);
    const privatePlan={...show,subjectType:'private' as const};
    expect(focusConcertSearch(privatePlan)).toBe(privatePlan);
    const tokyo = {...show.querySets[0],heading:'도쿄에서 콘서트 개최 예정'};
    expect(focusConcertSearch({...show,querySets:[tokyo]}).querySets[0].koreanQuery).toBe('아이유 도쿄 콘서트');
  });
  it('starts with the concert and its location when the plan drifted to the album',async()=>{
    const collect=vi.fn(async (_p:unknown,o:IssueHarnessOptions)=>({
      ...result([]),images:{[concert]:[cover.url]},candidates:{[concert]:[cover]},
    }));
    await collectWithAutoWiden({...payload,headings:[{title:concert,body:'개인메모 12345678'}]},
      {pursueSectionPhotos:true,visionRoute:route as never},{plan:async()=>show,collect,newRegistry:()=>({hashes:[]})});
    const q=collect.mock.calls[0][1].plan!.querySets[0];
    expect(q.koreanQuery).toBe('아이유 방콕 콘서트');
    expect(q.eventQuery).toContain('투어 일정');
    expect(q.focusedQuery).toBe(q.koreanQuery);
    expect(q.sceneNeed).toContain('방콕');
    expect(JSON.stringify(q)).not.toContain('12345678');
    expect(show.querySets[0].koreanQuery).toContain('트랙리스트');
  });
});

describe('one optional comparison for a supporting portrait after all blanks',()=>{
  const portrait={...photo('fallback',72),evidenceLevel:'portrait' as const};
  const creditPlan={...plan,querySets:plan.querySets.map(set=>set.heading===heading?
    {...set,sceneNeed:'타이틀곡 작곡진과 참여 명단',koreanQuery:'아이유 노래'}:set)};
  async function compare(replacement?:IssueCandidateImage,extra:IssueHarnessOptions={},blank=false){
    let attempt=0;
    const collect=vi.fn(async(_p:unknown,o:IssueHarnessOptions)=>{
      if (blank && !attempt++)return result([],true);
      if (!o.plan!.querySets[0].koreanQuery.includes('트랙리스트'))return result([portrait],!blank);
      if(!replacement)throw new Error('offline');
      return result([replacement]);
    });
    const out=await collectWithAutoWiden(payload,{visionRoute:route as never,pursueSectionPhotos:true,...extra},
      {collect,plan:async()=>creditPlan,newRegistry:()=>({hashes:[]})});
    return {out,collect};
  }
  it('verifies the actual credit sheet and uses the remaining budget after filling blanks',async()=>{
    const direct={...photo('credits',96),evidenceLevel:'direct' as const};
    const {out,collect}=await compare(direct,{},true);
    expect(out.images[heading]).toEqual([direct.url]);
    expect(out.candidates[heading].at(-1)?.url).toBe(portrait.url);
    expect(collect).toHaveBeenCalledTimes(3);
    const last=collect.mock.calls.at(-1)![1];
    expect(last.scope?.candidateFilter?.(cover)).toBe(false);
    expect(last.scope?.candidateFilter?.(portrait)).toBe(false);
    expect(last.visionInspectionLimit).toBeLessThanOrEqual(16);
    expect(last.youtubeSceneCapture).toBe(false);
    expect(last.instagramPhotoCapture).toBe(false);
  });
  it('never loses the original to weaker, duplicated, failed or unrelated results',async()=>{
    for(const replacement of [photo('low',69),photo('worse',71),cover,{...portrait,url:'https://img.example/other',relevanceScore:95},undefined]){
      const {out,collect}=await compare(replacement);
      expect(out.images[heading]).toEqual([portrait.url]);
      expect(collect).toHaveBeenCalledTimes(2);
    }
  });
  it('does not spend extra on paid, cancelled or exhausted runs',async()=>{
    const paid={...route,free:false,vendor:'openai'} as never;
    for(const extra of [{visionRoute:paid},{signal:AbortSignal.abort()},{visionBudget:{maxImages:1,inspected:1}}]){
      const {collect}=await compare(photo('more',90),extra);
      expect(collect).toHaveBeenCalledOnce();
    }
  });
});

it('skips optional swaps after a credited fallback whose image hash is not registered',async()=>{
  const {improvePortraits}=await import('../main/services/issuePortraitReview.js');
  const original=result([{...photo('portrait',72),evidenceLevel:'portrait'}],true);
  const current={...original,stats:{...original.stats,creditedFallbacks:1}};
  const collect=vi.fn().mockResolvedValue(result([]));
  expect(await improvePortraits(payload,{visionRoute:route as never,pursueSectionPhotos:true,visionBudget:{inspected:60,maxImages:120}},plan,current,collect)).toBe(current);
  expect(collect).not.toHaveBeenCalled();
});

it('keeps album delay searches on the label announcement even if the paragraph also mentions concerts',async()=>{
  const {buildRepairPlan,initialQueryHistory}=await import('../main/services/issueRepairQueries.js');
  const title='귀 상태로 조정했던 앨범 발매 일정';
  const set={...plan.querySets[1],heading:title,koreanQuery:'아이유 소속사 공지',focusedQuery:'아이유 이관개방증 소속사 공지',eventQuery:'아이유 콘서트'};
  const original={...plan,querySets:[set]};
  const history=initialQueryHistory(original);
  const targets=new Set([title]);
  const p={...payload,headings:[{title,body:'이후 공연 일정과 앨범 일정을 조정하기로 결정했다. 비공개 12345678'}]};
  for (const round of [0,1,2,3,4,5]){
    const q=(round<3?buildRepairPlan(original,targets,round,history):followupPlan(original,p,targets,history)).querySets[0];
    expect(q.koreanQuery).toMatch(/앨범|발매|신보|음반/);
    expect(q.koreanQuery+' '+q.fandomQuery).not.toMatch(/현장|콘서트|12345678|무대|비공개/);
  }
});
