// @vitest-environment happy-dom
import {describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import ts from 'typescript';
import {generationStopIsEngineLevelError,generationStopMuseImageRequest,generationStopRememberMuseImage,generationStopRunImages} from '../renderer/modules/generationStopImages';
import * as imageGate from '../renderer/modules/generationStopGate';
import {gstopFillShoppingSlots} from '../generationStop/shoppingSlots';
import {gstopCreateLedger} from '../generationStop/stageGate';

describe('Muse UI never silently resubmits an uncertain generation',()=>{
  it.each([
    new Error('[MUSE_TIMEOUT] 시간이 초과되었습니다.'),
    "Error invoking remote method 'image:generate': Error: [MUSE_DISCONNECTED] 연결이 끊겼습니다.",
    {code:'MUSE_INVALID_RESULT',message:'결과 확인 실패'},
  ])('treats serialized Muse failures as terminal before generic retries',error=>{
    expect(generationStopIsEngineLevelError(error)).toBe(true);
  });
  it('also prevents resubmission of an outer timeout when the known engine is Muse',()=>{
    expect(generationStopIsEngineLevelError(new Error('이미지 생성 타임아웃'), 'muse-web-image')).toBe(true);
    expect(generationStopIsEngineLevelError(new Error('network timeout'), 'openai-image')).toBe(false);
  });
  it('makes one request, gives an uncertain transport failure a stable IPC marker, and permits only a new explicit call',async()=>{
    const request=vi.fn().mockRejectedValueOnce(new Error('fetch timeout')).mockResolvedValueOnce({success:true,images:[{filePath:'image.png'}]});
    await expect(generationStopMuseImageRequest(request)).rejects.toThrow('[MUSE_REQUEST_FAILED]');
    expect(request).toHaveBeenCalledTimes(1);
    await expect(generationStopMuseImageRequest(request)).resolves.toMatchObject({success:true});
    expect(request).toHaveBeenCalledTimes(2);
  });
  it('does not retry an empty/failure payload and preserves an existing Muse failure',async()=>{
    const failed=vi.fn(async()=>({success:false,message:'no result',images:[]}));
    await expect(generationStopMuseImageRequest(failed)).rejects.toThrow('[MUSE_REQUEST_FAILED]');
    expect(failed).toHaveBeenCalledOnce();
    const error=new Error('[MUSE_TIMEOUT] 이미 작업이 실행되었을 수 있습니다.');
    await expect(generationStopMuseImageRequest(async()=>{throw error;})).rejects.toBe(error);
  });
  it('holds an incomplete successful batch without silently drawing missing slots again',async()=>{
    const items=[{heading:'A'},{heading:'B'}],ledger=gstopCreateLedger();
    const batch=vi.fn(async()=>[{heading:'A',filePath:'a.png'}]); const single=vi.fn(async()=>null);
    await expect(gstopFillShoppingSlots({items,ledger,batch,single,match:()=>new Map([[0,{heading:'A',filePath:'a.png'}]]),accept:()=>true,isEngineLevelError:()=>false,noAutoRetry:true})).rejects.toThrow('자동 재시도');
    expect(batch).toHaveBeenCalledOnce(); expect(single).not.toHaveBeenCalled(); expect(ledger.size).toBe(1);
  });
  it('does not retry a single missing image or a generic batch exception in a no-retry run',async()=>{
    const single=vi.fn(async()=>null),batch=vi.fn(async()=>{throw new Error('connection lost');});
    const base={ledger:gstopCreateLedger(),single,batch,match:()=>new Map(),accept:()=>true,isEngineLevelError:()=>false,noAutoRetry:true};
    await expect(gstopFillShoppingSlots({...base,items:[{heading:'A'}]})).rejects.toThrow('자동 재시도');
    expect(single).toHaveBeenCalledOnce(); single.mockClear();
    await expect(gstopFillShoppingSlots({...base,items:[{heading:'A'},{heading:'B'}]})).rejects.toThrow('connection lost');
    expect(batch).toHaveBeenCalledOnce(); expect(single).not.toHaveBeenCalled();
  });
  it('saves each Muse result through a separate IPC and resumes only the unfinished slot',async()=>{
    const items=[{heading:'A'},{heading:'B'},{heading:'C'}],ledger=gstopCreateLedger();
    const failure=new Error('[MUSE_TIMEOUT] 결과 확인 필요');
    const batch=vi.fn(async()=>{throw failure;});
    const single=vi.fn().mockResolvedValueOnce({heading:'A',filePath:'a.png'}).mockResolvedValueOnce({heading:'B',filePath:'b.png'}).mockRejectedValueOnce(failure);
    const input={items,ledger,batch,single,match:()=>new Map(),accept:()=>true,isEngineLevelError:generationStopIsEngineLevelError,noAutoRetry:true,sequentialOnly:true};
    await expect(gstopFillShoppingSlots(input)).rejects.toBe(failure);
    expect(batch).not.toHaveBeenCalled();expect(ledger.size).toBe(2);expect(single).toHaveBeenCalledTimes(3);
    single.mockResolvedValueOnce({heading:'C',filePath:'c.png'});
    expect((await gstopFillShoppingSlots(input)).images).toHaveLength(3);
    expect(single).toHaveBeenCalledTimes(4);expect(single.mock.calls[3][0]).toEqual({heading:'C'});
  });
  it('keeps two confirmed image slots when the following Muse request fails',async()=>{
    const saved=new Map<string,unknown>(); const save=vi.fn((heading:string,image:unknown)=>saved.set(heading,image));
    const generate=vi.fn().mockResolvedValueOnce({heading:'A',url:'a.png'}).mockResolvedValueOnce({heading:'B',url:'b.png'}).mockRejectedValueOnce(new Error('[MUSE_TIMEOUT] 확인 필요'));
    await expect((async()=>{for(let i=0;i<3;i++)generationStopRememberMuseImage(await generate(),i,save);})()).rejects.toThrow('[MUSE_TIMEOUT]');
    expect([...saved.keys()]).toEqual(['A','B']); expect(saved.get('A')).toMatchObject({filePath:'a.png',provider:'muse-web-image',headingIndex:0});
    generationStopRememberMuseImage(null,3,save); expect(save).toHaveBeenCalledTimes(2);
  });
  it('keeps explicit engine changes behind the existing user-decision stage and preserves its image ledger',async()=>{
    const ledger=gstopCreateLedger(),progress=vi.fn();
    const stage=vi.spyOn(imageGate,'generationStopRunStage').mockImplementation(async(_stage,_engine,_ctx,run)=>({value:await run('openai-image',2),engine:'openai-image'}) as any);
    try {
      const run=vi.fn(async(engine:string,used:unknown)=>({engine,used}));
      const result=await generationStopRunImages('muse-web-image','제목',{imageLedger:ledger,onProgress:progress,stopContext:{kind:'full-auto',label:'',noRecord:true}},run);
      expect(result).toEqual({engine:'openai-image',used:ledger});expect(progress).toHaveBeenCalledOnce();
      await generationStopRunImages('muse-web-image',undefined,undefined,async()=>1);
      stage.mockImplementation(async(_stage,_engine,_ctx,job)=>({value:await job('muse-web-image',1),engine:'muse-web-image'}) as any);
      await generationStopRunImages('muse-web-image','제목',{stopContext:{kind:'full-auto',label:'기존 제목',ledger}},async()=>2);
    } finally {stage.mockRestore();}
  });
  it('handles absent error fields and preserves complete image metadata',async()=>{
    expect(generationStopIsEngineLevelError(null)).toBe(false);expect(generationStopIsEngineLevelError({})).toBe(false);
    expect(generationStopIsEngineLevelError('원인 코드: rate_limited')).toBe(true);
    await expect(generationStopMuseImageRequest(async()=>({success:false}))).rejects.toThrow('[MUSE_REQUEST_FAILED]');
    const save=vi.fn();generationStopRememberMuseImage({heading:'A',filePath:'a.webp',provider:'muse-web-image',isThumbnail:true},0,save);
    expect(save).toHaveBeenCalledWith('A',expect.objectContaining({filePath:'a.webp',isThumbnail:true}));
    generationStopRememberMuseImage({heading:'A'},1,save);expect(save).toHaveBeenCalledOnce();
  });
  it('propagates terminal errors from the real empty-heading helper only for batch callers',async()=>{
    const source=readFileSync(resolve(__dirname,'../renderer/modules/headingImageGen.ts'),'utf8');
    const start=source.indexOf('async function regenerateSingleImageForHeading('),end=source.indexOf('// ✅ 소제목 이미지 건너뛰기',start);
    const compiled=ts.transpileModule(source.slice(start,end),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
    const error=new Error('[MUSE_TIMEOUT] 작업 결과 확인 필요');
    const toast={info:()=>{throw error;},error:vi.fn()};
    const helper=new Function('toastManager','appendLog','generationStopIsEngineLevelError','console',`${compiled}; return regenerateSingleImageForHeading;`)(toast,vi.fn(),generationStopIsEngineLevelError,{error:vi.fn()});
    await expect(helper(0,'A','prompt',{stopOnEngineFailure:true,provider:'muse-web-image'})).rejects.toBe(error);
    await expect(helper(0,'A','prompt')).resolves.toBeUndefined();
  });
  it('treats a filtered odd/even Muse result as a normal skip in the real empty-heading helper',async()=>{
    const source=readFileSync(resolve(__dirname,'../renderer/modules/headingImageGen.ts'),'utf8');
    const start=source.indexOf('async function regenerateSingleImageForHeading('),end=source.indexOf('// ✅ 소제목 이미지 건너뛰기',start);
    const compiled=ts.transpileModule(source.slice(start,end),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
    document.body.innerHTML='<select id="image-source-select"><option value="muse-web-image" selected>Muse</option></select>';
    const call=vi.fn(async()=>({success:true,filteredByMode:true,expectedCount:0,images:[],message:'소제목 이미지 설정(짝수)에 따라 건너뜁니다.'}));
    const toast={info:vi.fn(),error:vi.fn()};
    const deps={document,window,toastManager:toast,appendLog:vi.fn(),generationStopIsEngineLevelError,console:{log:vi.fn(),error:vi.fn()},imgSyncBlockLocalFolderGeneration:()=>false,
      buildHeadingImageContext:()=>({sectionContent:''}),generateImagePromptByIndex:()=>'',generateEnglishPromptForHeading:async()=>'',isShoppingConnectForCurrentPost:()=>false,codexUserReferenceOptions:()=>({}),generateImagesWithCostSafety:call};
    const names=Object.keys(deps);const helper=new Function(...names,`${compiled}; return regenerateSingleImageForHeading;`)(...Object.values(deps));
    await expect(helper(1,'A','prompt',{stopOnEngineFailure:true,provider:'muse-web-image'})).resolves.toBeUndefined();
    expect(call).toHaveBeenCalledOnce();expect(toast.error).not.toHaveBeenCalled();document.body.replaceChildren();
  });
  it('routes the transport, thumbnail and per-heading failures through terminal guards',()=>{
    const read=(path:string)=>readFileSync(resolve(__dirname,'..',path),'utf8');
    expect(read('renderer/modules/costAndAutoGen.ts').includes('return generationStopMuseImageRequest(')).toBe(true);
    const full=read('renderer/modules/fullAutoFlow.ts');
    expect(full.match(/sequentialOnly: (?:currentProvider|engine) === 'muse-web-image'/g)).toHaveLength(2);
    expect(full.includes('generationStopIsEngineLevelError(imgError, currentProvider)')).toBe(true);
    expect(full.includes('generationStopIsEngineLevelError(thumbErr, currentProvider)')).toBe(true);
    const headings=read('renderer/modules/headingImageGen.ts');
    expect(headings.includes('generationStopIsEngineLevelError(error, imageSource)')).toBe(true);
    expect(headings.includes('generationStopRememberMuseImage(result,i,')).toBe(true);
    expect(headings.includes('{stopOnEngineFailure:true,provider:imageSource}')).toBe(true);
    const skipped=headings.indexOf('A heading the odd/even setting leaves out is a skip, not a failure.');
    const terminal=headings.indexOf('generationStopIsEngineLevelError(error, imageSource)',skipped);
    const skipReturn=headings.indexOf('return null;',skipped);
    expect(skipped).toBeGreaterThan(-1); expect(terminal).toBeGreaterThan(skipReturn);
    expect(read('renderer/modules/multiAccountManager.ts').includes('generationStopIsEngineLevelError(lastError, provider)')).toBe(true);
    expect(read('renderer/modules/multiAccountManager.ts').includes("sequentialOnly: provider === 'muse-web-image'")).toBe(true);
  });
});
