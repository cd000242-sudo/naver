import { describe, it, expect, vi } from 'vitest';
import { reviewSections, serializeSources } from '../crawler/issueHarness/sectionReviewWindow.js';

describe('overlap review only, preserve article order and usage', () => {
  it('reserves distinct shares and returns unused allowance to later work',async()=>{
    const shared={maxImages:120,inspected:8};
    const shares:number[]=[];
    const commit=vi.fn();
    await reviewSections(3,shared,20,true,undefined,async(i,b)=>{
      shares.push(b.maxImages);
      b.inspected=i===0?1:b.maxImages;
      return i;
    },commit);
    expect(shares).toEqual([4,4,7]);
    expect(shared.inspected).toBe(20);
    expect(commit.mock.calls.map(([i])=>i)).toEqual([0,1,2]);
  });
  it('leaves a serial route serial and preserves rollover',async()=>{
    let active=0;
    const shared={maxImages:20,inspected:8};
    const shares:number[]=[];
    await reviewSections(3,shared,24,false,undefined,async(i,b,limit)=>{
      expect(++active).toBe(1);
      shares.push(limit-b.inspected);
      await Promise.resolve();
      b.inspected+=i===0?1:limit-b.inspected;
      active--;
    },()=>{});
    expect(shares).toEqual([4,6,5]);
    expect(shared.inspected).toBe(20);
  });
  it('joins in-flight work and never commits a later result on failure',async()=>{
    const shared={maxImages:9,inspected:0};
    const commit=vi.fn(),done=vi.fn();
    await expect(reviewSections(3,shared,9,true,undefined,async(i,b)=>{
      b.inspected++;
      if(!i)throw new Error('unavailable');
      await new Promise(resolve=>setTimeout(resolve,10));
      done();
    },commit)).rejects.toThrow('unavailable');
    expect(done).toHaveBeenCalledOnce();
    expect(commit).not.toHaveBeenCalled();
    expect(shared.inspected).toBe(2);
  });
  it('does not start another section after cancellation',async()=>{
    const controller=new AbortController();
    const received:number[]=[];
    await reviewSections(4,{maxImages:4,inspected:0},4,true,controller.signal,async i=>i,
      i=>{received.push(i);controller.abort();});
    expect(received).toEqual([0]);
  });
  it('shares at most one browser even while an earlier review is pending',async()=>{
    const calls:number[]=[];
    const read=serializeSources(async(i:number,more:boolean)=>{
      calls.push(i);
      await Promise.resolve();
      calls.push(i+10);
      return more;
    });
    expect(await Promise.all([read(0,true),read(1,false)])).toEqual([true,false]);
    expect(calls).toEqual([0,10,1,11]);
  });
});
it('signals a queued review to stop on engine failure while propagating the original error',async()=>{
  const stop=new AbortController();
  let checked=false;
  await expect(reviewSections(3,{inspected:0,maxImages:12},12,true,undefined,async i=>{
    if (i===0) throw new Error('lost login');
    await new Promise(resolve=>setTimeout(resolve,5));
    if (!stop.signal.aborted) checked=true;
  },vi.fn(),stop)).rejects.toThrow('lost login');
  expect(checked).toBe(false);
});
