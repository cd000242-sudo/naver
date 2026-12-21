import {it, expect, vi} from 'vitest';
import { orderedWindow, prepareBodyPhotos } from '../crawler/issueHarness/orderedWindow.js';
const article={mainKeyword:'아이유',title:'글',headings:[{title:'트랙',body:'노래 소개'}]};
const queries=[{heading:'트랙',eventQuery:'공개',koreanQuery:'곡',fandomQuery:'아이유',englishQuery:'IU',broaderQuery:'아이유'}];
it('starts body photo search for the first pass and keeps the section linked',async()=>{
 const research=vi.fn(async()=>[]);
 const opts={sceneResearch:research,visionRoute:{} as never};
 await prepareBodyPhotos(article,queries,opts);
 expect(research).toHaveBeenCalledWith('아이유',[expect.objectContaining({headingBody:'노래 소개'})],0,undefined);
 for(const other of [{signal:AbortSignal.abort()},{scope:{}},{scenePhotos:[]},{visionRoute:undefined}])await prepareBodyPhotos(article,queries,{...opts,...other});
 expect(research).toHaveBeenCalledTimes(1);
});
it('keeps the ordinary search when the additional search fails',async()=>{
 const sceneResearch=vi.fn(async()=>{throw Error('offline')});
 expect(await prepareBodyPhotos(article,queries,{sceneResearch,visionRoute:{} as never})).toEqual([]);
});

it('reserves page and query budgets for later headings that need a retry',async()=>{
  const sceneResearch=vi.fn(async()=>[]);
  const many=Array.from({length:10},(_,i)=>({...queries[0],heading:String(i)}));
  await prepareBodyPhotos(article,many,{sceneResearch,visionRoute:{} as never});
  expect(sceneResearch).toHaveBeenCalledWith('아이유',many.slice(0,2),0,undefined);
});

it('starts the next transfer while an earlier group still has a slow member',async()=>{
  const events:string[]=[];
  let finish!:()=>void;
  const wait = new Promise<void>(resolve=>{finish=resolve});
  const work = orderedWindow([1,2,3],2,()=>3,async n=>{
    events.push('start'+n);
    if(n===2) await wait;
    return n;
  },n=>{events.push('use'+n)});
  await new Promise(resolve=>setTimeout(resolve,5));
  const snapshot = events.slice();
  finish();
  await work;
  expect(snapshot).toContain('start3');
  expect(events.filter(e=>e.startsWith('use'))).toEqual(['use1','use2','use3']);
});
