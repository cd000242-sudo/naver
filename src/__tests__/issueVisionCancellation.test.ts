import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks=vi.hoisted(()=>({judge:vi.fn(), encode:vi.fn(), mark:vi.fn()}));
vi.mock('../crawler/issueHarness/visionJudges.js',()=>({judgeImagesWithRoute:mocks.judge}));
vi.mock('../crawler/issueHarness/candidateFetcher.js',async load=>({
  ...(await load<typeof import('../crawler/issueHarness/candidateFetcher.js')>()),
  fetchAndValidateCandidate:async(candidate:unknown)=>({candidate,buffer:Buffer.alloc(0),dhash:1n,width:800,height:600}),
  toVisionJpegBase64:mocks.encode,
}));
vi.mock('../crawler/issueHarness/watermarkCheck.js',()=>({detectWatermark:mocks.mark}));
import { runVisionGate, createVisionBudget } from '../crawler/issueHarness/visionGate.js';
import { refineHeadingCandidates, createPhashRegistry } from '../crawler/issueHarness/funnel.js';

const route={vendor:'agent-claude',model:'agent-claude',apiKey:'',label:'Claude',free:true,fellBack:false} as const;
const ctx={mainSubject:'주인공',heading:'인터뷰'};
const items=Array.from({length:9},(_,i)=>({candidate:{url:'https://img.example.com/'+i+'.jpg',sourceName:'naver' as const,query:'q'},buffer:Buffer.alloc(0),dhash:1n,width:800,height:600}));
const json=JSON.stringify([{index:1,isPhoto:true,relevant:true,sectionRelevant:true,clean:true,relevanceScore:90,qualityScore:90}]);
beforeEach(()=>{
  vi.clearAllMocks();
  mocks.judge.mockResolvedValue(json);
  mocks.encode.mockResolvedValue('AA');
});
describe('cancelled image review',()=>{
  it('skips AI when the last download was validated as cancellation arrived',async()=>{
    const abort=new AbortController();
    mocks.mark.mockImplementationOnce(async()=>{abort.abort();return {suspected:false}});
    const result=await refineHeadingCandidates([items[0].candidate],{
      phashRegistry:createPhashRegistry(),visionRoute:route,visionBudget:createVisionBudget(),subjectContext:ctx,signal:abort.signal,
    });
    expect(mocks.mark).toHaveBeenCalledTimes(1);
    expect(result.clean).toEqual([]);
    expect(result.visionUsed).toBe(false);
    expect(mocks.judge).not.toHaveBeenCalled();
  });
  it('checks the signal after encoding before calling AI',async()=>{
    const abort=new AbortController();
    mocks.encode.mockImplementationOnce(async()=>{abort.abort();return 'AA'});
    expect(await runVisionGate(items,route,createVisionBudget(),ctx,undefined,undefined,undefined,undefined,abort.signal)).toEqual([]);
    expect(mocks.judge).not.toHaveBeenCalled();
  });
  it('returns nothing from earlier batches when cancelled during the last call',async()=>{
    const abort=new AbortController();
    mocks.judge.mockResolvedValueOnce(json).mockImplementationOnce(async()=>{abort.abort();return json});
    const picked=await runVisionGate(items,route,createVisionBudget(),ctx,undefined,undefined,undefined,undefined,abort.signal);
    expect(picked).toEqual([]);
    expect(mocks.judge).toHaveBeenCalledTimes(2);
  });
  it('does not accept an overlay alternative or send the next batch after cancellation',async()=>{
    const abort=new AbortController(),credit=vi.fn();
    mocks.judge.mockImplementationOnce(async()=>{abort.abort();return json.replace('"clean":true','"watermark":true')});
    expect(await runVisionGate(items,route,createVisionBudget(),ctx,undefined,undefined,credit,undefined,abort.signal)).toEqual([]);
    expect(mocks.judge).toHaveBeenCalledTimes(1);
    expect(credit).not.toHaveBeenCalled();
  });
  it('does not spend any budget on pre-cancelled work',async()=>{
    const abort=new AbortController(),budget=createVisionBudget();
    abort.abort();
    expect(await runVisionGate(items,route,budget,ctx,undefined,undefined,undefined,undefined,abort.signal)).toEqual([]);
    expect(budget.inspected).toBe(0);
    expect(mocks.judge).not.toHaveBeenCalled();
  });
});
