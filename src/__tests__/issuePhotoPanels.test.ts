import { describe, expect, it } from 'vitest';
import { createPhashRegistry, registerPlacedPhotos, rankDistinctCandidates } from '../crawler/issueHarness/funnel.js';
import { makePanelPrint, sharesPanel } from '../crawler/issueHarness/candidateFetcher.js';
import { addOverlayOnly, applyCreditedFallback, createCreditedFallbackSink } from '../crawler/issueHarness/creditedFallback.js';

function make(side:string, muted=false) {
  const b=Buffer.alloc(18*16*3);
  const vertical=side==='top'||side==='bottom';
  const ratio=side==='full'?1:vertical?0.5:2;
  for(let y=0;y<16;y++)for(let x=0;x<18;x++){
    const match=side==='full'||(side==='left'?x<9:side==='right'?x>=9:side==='top'?y<8:y>=8);
    const a=side==='full'||vertical?Math.floor(x/2):x%9;
    const c=side==='full'||!vertical?Math.floor(y/2):y%8;
    const intensity=muted?77:((a*53+c*81)%180)+24;
    const off=3*(y*18+x);
    b.fill(match?intensity+(side==='full'?0:3):219,off,off+3);
  }
  return makePanelPrint(b,ratio);
}
describe('credited fallback panel matching', () => {
  const empty = {images:{}, candidates:{}, stats:{}} as never;
  const entry = (side: string, dhash: bigint, muted = false) => ({
    candidate: { url: 'https://img.example.com/' + dhash + '.jpg', pageUrl: 'https://example.com/article' },
    width: 800, height: 600, dhash, panelPrint: make(side, muted),
  }) as never;
  it('excludes a split photo containing a previously placed clean photo', () => {
    const sink = createCreditedFallbackSink();
    addOverlayOnly(sink, 'scene', entry('left', 0xffffn));
    expect(applyCreditedFallback(empty, sink, ['scene'], [0n], [], [make('full')]).count).toBe(0);
  });
  it.each([['top', 'full'], ['full', 'right']])('checks %s against later %s and picks a distinct alternative', (first, second) => {
    const sink = createCreditedFallbackSink();
    addOverlayOnly(sink, 'a', entry(first, 0n));
    addOverlayOnly(sink, 'b', entry(second, 0xffffn));
    addOverlayOnly(sink, 'b', entry(second, 0xffff0000n, true));
    const { result } = applyCreditedFallback(empty, sink, ['a', 'b']);
    expect(result.images.b).toEqual(['https://img.example.com/4294901760.jpg']);
    expect(result.candidates.a[0]).not.toHaveProperty('panelPrint');
  });
});
describe('avoid repeating a placed photo inside a split frame',()=>{
  it.each(['left','right','top','bottom'])('detects a copy on the %s even with small colour drift',side=>{
    expect(sharesPanel(make('full'),make(side))).toBe(true);
    expect(sharesPanel(make(side),make('full'))).toBe(true);
  });
  it('ignores low contrast, different shapes and different colours',()=>{
    expect(sharesPanel(make('full',true),make('right',true))).toBe(false);
    expect(sharesPanel(make('full'),make('full'))).toBe(false);
    expect(sharesPanel(make('full'),make('left',true))).toBe(false);
  });
  it('does not compare separate posts or block a real alternative',()=>{
    const full={panelPrint:make('full'),dhash:3n,width:800,height:600,candidate:{sourceName:'naver'}} as never;
    const mixed={panelPrint:make('left'),dhash:0xaaaaaaaan,width:800,height:600,candidate:{sourceName:'naver'}} as never;
    const other={panelPrint:make('left',true),dhash:0x55555555n,width:800,height:600,candidate:{sourceName:'naver'}} as never;
    const registry=createPhashRegistry();
    registerPlacedPhotos(registry,[full]);
    expect(rankDistinctCandidates([mixed,other],true,[],registry)).toEqual([other]);
    expect(rankDistinctCandidates([mixed],true,[],createPhashRegistry())).toEqual([mixed]);
  });
});
