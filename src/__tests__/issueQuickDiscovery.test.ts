import {beforeEach,expect,it,vi} from 'vitest';
const spies=vi.hoisted(()=>({daum:vi.fn(),web:vi.fn(),check:vi.fn(),instagram:vi.fn()}));
vi.mock('../crawler/issueHarness/sources/daumImageSource.js',()=>({daumImageSource:{name:'daum',search:spies.daum}}));
vi.mock('../crawler/issueHarness/sources/naverApiSource.js',()=>({naverApiSource:{name:'naver',search:spies.web},naverApiDateSource:{name:'naver-date',search:vi.fn()}}));
vi.mock('../crawler/issueHarness/sources/instagramSource.js',()=>({createInstagramSource:()=>({name:'instagram',search:spies.instagram})}));
vi.mock('../crawler/issueHarness/funnel.js',async importActual=>({
  ...(await importActual<typeof import('../crawler/issueHarness/funnel.js')>()),
  refineHeadingCandidates:spies.check,
}));
import {collectIssueImages} from '../crawler/issueHarness/harness.js';
import type {IssueHarnessOptions} from '../crawler/issueHarness/types.js';
const titles=['🖼️ 썸네일','새 앨범 발매일','타이틀곡 작곡가'];
const payload={title:'아이유 신곡',headings:titles.map(title=>({title}))};
const route={vendor:'agent-codex',free:true} as never;
const opts:IssueHarnessOptions={pursueSectionPhotos:true,quickSourcePass:true,visionRoute:route,scope:{allowedSources:['naver','daum']},
  plan:{mainSubject:'아이유',contextSummary:'',programName:'',romanizedSubject:'',aiGenerated:true,subjectType:'celebrity',
    querySets:titles.map(heading=>({heading,koreanQuery:'아이유 신곡',englishQuery:'',broaderQuery:'',eventQuery:'',fandomQuery:''}))}};
const images=Array.from({length:14},(_,i)=>({url:'https://example.com/'+i+'.jpg',query:'아이유',sourceName:'naver'}));
const empty={clean:[],fetched:0,duplicates:0,watermarkRejected:0,visionUsed:true,attemptedUrls:[]};
beforeEach(()=>{
  vi.resetAllMocks();
  spies.web.mockResolvedValue(images);spies.daum.mockResolvedValue([]);
  spies.check.mockResolvedValue(empty);
  vi.spyOn(Math,'random').mockReturnValue(0);
});
it('tries more relevant search terms before opening a slow browser but retains the expanded search',async()=>{
  await collectIssueImages(payload,opts);
  expect(spies.daum).not.toHaveBeenCalled();
  await collectIssueImages(payload,{...opts,quickSourcePass:false});
  expect(spies.daum).toHaveBeenCalledTimes(3);
});
it('does not remove an explicitly selected sole source', async()=>{
  await collectIssueImages(payload,{...opts,scope:{allowedSources:['daum']}});
  expect(spies.daum).toHaveBeenCalledTimes(3);
});
it('can start checking a rich first pool while Instagram warms and later judges the late photo',async()=>{
  const candidate={url:'https://example.com/late.jpg',query:'아이유',sourceName:'instagram'};
  let release!:()=>void;
  const warm=new Promise<void>(r=>{release=r;});
  spies.instagram.mockImplementationOnce(async()=>{await warm;return [candidate]}).mockResolvedValue([]);
  const fallback=setTimeout(release,2500);
  let checkedBeforeRelease=false;
  spies.check.mockImplementationOnce(async(pool:typeof images)=>{
    checkedBeforeRelease=!pool.some(c=>c.url===candidate.url);release();
    return empty;
  });
  try{
    await collectIssueImages(payload,{...opts,instagramPhotoCapture:true,scope:{allowedSources:['naver','instagram']}});
    expect(checkedBeforeRelease).toBe(true);
    expect(spies.check.mock.calls.slice(1).some(([pool])=>pool.some((x:{url:string})=>x.url===candidate.url))).toBe(true);
  }finally{clearTimeout(fallback);release()}
});

it('runs a required Instagram query after a cold cover request without overlapping login',async()=>{
  const {createPhotoWarmup}=await import('../crawler/issueHarness/photoWarmup.js');
  let resolve!:()=>void;
  const gate=new Promise<void>(r=>{resolve=r;});
  const read=vi.fn(async(index:number)=>{if(index===0)await gate; return [images[index]];});
  const session=createPhotoWarmup(read);
  session.start(0);
  expect(await session.take(true,0)).toEqual([]);
  session.start(1);
  const pending=session.take(false,1);
  expect(read).toHaveBeenCalledTimes(1);
  resolve();
  expect(await pending).toEqual([images[1],images[0]]);
  expect(read.mock.calls).toEqual([[0],[1]]);
  expect(session.busy()).toBe(false);
});

it('overlaps two subscription checks, commits in order, and rejects a resized copy seen while in flight',async()=>{
  let finish!:()=>void;
  const gate = new Promise<void>(resolve=>{finish=resolve});
  const timeout = setTimeout(finish,2400);
  const order:string[]=[];
  const started:number[]=[];
  let firstDone=false;
  let overlapped=false;
  const item=(i:number,dhash:bigint)=>({candidate:images[i],dhash,width:900,height:800,relevanceScore:94,qualityScore:92,evidenceLevel:'direct'});
  spies.check.mockImplementation(async(_pool,ctx)=>{
    const i=titles.indexOf(ctx.subjectContext.heading);
    started.push(i);
    if (i===0){await gate;firstDone=true;}
    if (i===1){overlapped=!firstDone;finish();}
    ctx.visionBudget.inspected+=2;
    const clean=i===0?[item(0,0n)]:i===1?[item(1,1n),item(2,65535n)]:[item(3,0xFFFF0000n)];
    return {...empty,clean};
  });
  const budget={maxImages:6,inspected:0};
  try{
    const result=await collectIssueImages(payload,{...opts,visionBudget:budget,onPhotosPlaced:h=>{order.push(h)}});
    expect(overlapped).toBe(true);
    expect(order).toEqual(titles);
    expect(started).toEqual([0,1,2]);
    expect(result.images[titles[1]]).toEqual([images[2].url]);
    expect(budget.inspected).toBe(6);
    expect(result.stats.visionInspected).toBe(6);
  }finally{clearTimeout(timeout);finish();}
});
