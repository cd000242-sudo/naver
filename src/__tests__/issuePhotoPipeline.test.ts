import { describe, expect, it, vi } from 'vitest';
import { createLookahead, orderedLanes } from '../crawler/issueHarness/photoPipeline.js';

describe('photo search pipeline', () => {
  it('overlaps independent sources, keeping same-lane order and original candidate order', async () => {
    const events: string[] = [];
    let release!: () => void;
    const hold = new Promise<void>(resolve => { release = resolve; });
    const result = orderedLanes(['video','naver','date','instagram'], s => s==='naver'||s==='date'?'api':'browser', async s => {
      events.push(s);
      if(s==='video') await hold;
      return [s,s+'2'];
    });
    await vi.waitFor(()=>expect(events).toEqual(['video','naver','date']));
    release();
    expect(await result).toEqual(['video','video2','naver','naver2','date','date2','instagram','instagram2']);
  });

  it('starts at most one search ahead, joins it once, and cleans up on cancellation', async () => {
    const load = vi.fn(async (index:number)=>[index]);
    const controller = new AbortController();
    const queue = createLookahead(load,controller.signal);
    expect(await queue.take(0)).toEqual([0]);
    queue.start(1); queue.start(2);
    expect(load).toHaveBeenCalledTimes(2);
    expect(await queue.take(1)).toEqual([1]);
    expect(load).toHaveBeenCalledTimes(2);
    controller.abort();
    queue.start(2); await queue.close();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('waits for a pending fetch before browser disposal and observes an early failure', async () => {
    let release!: () => void;
    const queue = createLookahead(async () => new Promise<string[]>(resolve=>{release=()=>resolve(['x']);}));
    queue.start(1);
    const closed=vi.fn();
    const done=queue.close().then(closed);
    await Promise.resolve(); expect(closed).not.toHaveBeenCalled();
    release(); await done; expect(closed).toHaveBeenCalledTimes(1);
    const fail = createLookahead(async () => { throw Error('failed'); });
    fail.start(1);
    await expect(fail.take(1)).rejects.toThrow('failed');
    await fail.close();
  });
});
