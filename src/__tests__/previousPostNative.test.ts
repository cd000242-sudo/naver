// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { needsAddressRecovery, finishCardTail, formatTailCard, blankTailAfterCard, alignActive, insertPreviewDialog, readCardTail, resolveTailCard, selectedAddress, waitForTailCard } from '../automation/previousPostNative.js';

const hook = '함께 보면 좋은 이전 글입니다';
const url = 'https://blog.naver.com/leader_248/224522924090';
const alias = 'https://m.blog.naver.com/PostView.naver?logNo=224522924090&blogId=leader_248';
const card = (link: string) => ({ '@ctype': 'oglink', link, align: 'center' });
const text = (...lines: string[]) => ({ '@ctype': 'text', value: lines.map(value => ({
  nodes: [{ value: value.slice(0,8) }, { value: value.slice(8) }],
})) });
const line = (s: string) => '<p class="se-text-paragraph">'+s+'</p>';
const rewrite = vi.fn();
function install(link = alias, address = url, centered = true) {
  document.body.innerHTML = '<div class="se-component se-text">'+line(url)+'</div><div class="se-component se-oglink"></div>'+
    '<div class="se-component se-text">'+line(hook)+line(address)+'</div>'+
    '<div class="se-component se-oglink"><div class="se-section '+(centered?'se-align-center':'')+'"></div></div>';
  const components = [text(url),card(url),text(hook,address),card(link)];
  Object.assign(window,{SmartEditor:{_editors:{blog:{getDocumentData:()=>({document:{components}}), setDocumentData:rewrite}}}});
}
afterEach(()=>{document.body.innerHTML=''; Reflect.deleteProperty(window,'SmartEditor');expect(rewrite).not.toHaveBeenCalled()});
describe('previous post native editing',()=>{
  it('uses the dedicated card dialog and never types a URL into the body', async()=>{
    const click=vi.fn();
    const input={isVisible:async()=>click.mock.calls.length<3, evaluate:async()=>true,click:vi.fn(),type:vi.fn()};
    const frame={$$:async (selector:string)=>selector.includes('input')?[input]:[{isVisible:async()=>true,evaluate:async()=>false,click}]};
    const page={keyboard:{press:vi.fn()}};
    expect(await insertPreviewDialog(frame as never,page as never,url,{delay:vi.fn()})).toBe(true);
    expect(input.type).toHaveBeenCalledWith(url);
    expect(page.keyboard.press).not.toHaveBeenCalled();
    expect(click).toHaveBeenCalledTimes(3);
  });
  it.each(['slow', 'close', 'escape'] as const)('waits for a confirmed preview to close, even when it needs %s',async(mode)=>{
    let elapsed=0, submitted=false, visible=true;
    const confirm=vi.fn(async()=>{submitted=true});
    const close=vi.fn(async()=>{visible=false});
    const press=vi.fn(async(key:string)=>{if(mode==='escape' && key==='Escape')visible=false});
    const button=(click:()=>unknown=vi.fn())=>({isVisible:async()=>visible,evaluate:async()=>false,click});
    const input={isVisible:async()=>visible,evaluate:async()=>true,click:vi.fn(),type:vi.fn()};
    const frame={$$:async(s:string)=>{
      if(s.includes('input'))return [input];
      if(s.includes('cancel')||s.includes('close-button'))return mode==='close'?[button(close)]:[];
      if(s.includes('confirm'))return [button(confirm)];
      return [button()];
    }};
    const delay=async(ms:number)=>{if(submitted)elapsed+=ms;if(mode==='slow'&&elapsed>=850)visible=false};
    expect(await insertPreviewDialog(frame as never,{keyboard:{press}} as never,url,{delay})).toBe(true);
    expect(visible).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(input.type).toHaveBeenCalledTimes(1);
    if(mode==='slow')expect(press).not.toHaveBeenCalled();
    if(mode==='close')expect(close).toHaveBeenCalledTimes(1);
  });
  it('leaves the keyboard route available without a native preview button',async()=>{
    expect(await insertPreviewDialog({$$:async()=>[]} as never,{} as never,url,{delay:vi.fn()})).toBe(false);
  });
  it('waits for the actual card and supports cancellation',async()=>{
    install(url+'1');
    const frame={evaluate:async()=>readCardTail(hook)};
    const delay=vi.fn();
    expect(await waitForTailCard(frame as never,hook,url,{timeout:0,delay})).toBe(false);
    await expect(waitForTailCard(frame as never,hook,url,{delay,check:()=>{throw new Error('cancel')}})).rejects.toThrow('cancel');
  });
  it('checks the active dropdown, its options and empty tail independently', async()=>{
    install();
    expect(blankTailAfterCard()).toBe(false);
    document.body.insertAdjacentHTML('beforeend','<div class="se-component se-text">'+line('')+'</div>');
    expect(blankTailAfterCard()).toBe(true);
    const click=vi.fn();
    const button={click,isVisible:async()=>true,evaluate:async()=>false};
    const delay=vi.fn();
    const frame={$$:async(s:string)=>s.includes('property-toolbar')?[button]:[]};
    expect(await alignActive(frame as never,'center',{delay})).toBe(false);
    expect(click).toHaveBeenCalledTimes(2);
    expect(await alignActive({$$:async()=>[]} as never,'left',{delay})).toBe(false);
  });
  it('closes a missing dialog field and rejects a stuck popup before typing into the post',async()=>{
    const click=vi.fn();
    const input={isVisible:async()=>true,evaluate:async()=>false};
    const frame={$$:async(s:string)=>s.includes('input')?[input]:[{click,isVisible:async()=>true,evaluate:async()=>false}]};
    const press=vi.fn();
    await expect(insertPreviewDialog(frame as never,{keyboard:{press}} as never,url,{delay:vi.fn()})).rejects.toThrow('POST_TAIL_INCOMPLETE');
    expect(press).toHaveBeenCalledWith('Escape');
    expect(await insertPreviewDialog(frame as never,{} as never,'https://other.example',{delay:vi.fn()})).toBe(false);
  });
  it.each([true,false])('only removes an exact, verified selection, including wrapped URLs (%s)',async(exact)=>{
    install(alias,url,false);
    const row=document.querySelectorAll('.se-text-paragraph')[2];
    const press=vi.fn(async(key:string)=>{
      const selection=window.getSelection()!;
      if(key==='End'){
        const range=document.createRange();
        range.selectNodeContents(row);
        range.setEnd(row.firstChild!,url.length-1);
        selection.removeAllRanges();selection.addRange(range);
      }
      if(key==='ArrowRight' && exact) {
        const range=document.createRange();
        range.selectNodeContents(row);
        selection.removeAllRanges();selection.addRange(range);
      }
      if(key==='Backspace') {
        selection.removeAllRanges();
        install(alias,'',false);
      }
    });
    const click=vi.fn();
    const button={isVisible:async()=>true,click:async()=>document.querySelector('.se-section')?.classList.add('se-align-center'),evaluate:async()=>false};
    const frame={
      $$:async(s:string)=>s.includes('button')?[button]:Array.from(document.querySelectorAll(s)).map(el=>({click,evaluate:(fn:Function,v:string)=>fn(el,v)})),
      evaluate:async(fn:Function,arg:unknown)=>fn(arg),
    };
    const page={keyboard:{press,down:vi.fn(),up:vi.fn()}};
    const result=await formatTailCard(frame as never,page as never,hook,url,{delay:vi.fn()});
    expect(result?.leftover).toBe(!exact);
    expect(result?.centered).toBe(true);
    expect(press.mock.calls.some(c=>c[0]==='Backspace')).toBe(exact);
    expect(page.keyboard.up).toHaveBeenCalledWith('Shift');
    expect(document.querySelector('.se-text-paragraph')?.textContent).toBe(url);
    expect(await formatTailCard(frame as never,page as never,hook,url+'1',{delay:vi.fn()})).toBeNull();
    window.getSelection()?.removeAllRanges();
  });
  it('rechecks late previews, scopes edits to the current hook and restores focus',async()=>{
    install(alias,'',true);
    const frame={
      $$:async(s:string)=>s.includes('button')?[]:Array.from(document.querySelectorAll(s)).map(el=>({click:vi.fn(),evaluate:(fn:Function,v:string)=>fn(el,v)})),
      evaluate:async(fn:Function,arg:unknown)=>fn(arg),
    };
    const result=await finishCardTail(frame as never,{} as never,hook,[url,url+'1'],{delay:vi.fn()});
    expect(result.confirmed).toEqual([url]);
    expect(result.unresolved).toEqual([]);
    expect(result.touched).toBe(true);
  });
  it('cancels a native search that closes before confirmation',async()=>{
    const press=vi.fn();
    const input={isVisible:async()=>!press.mock.calls.length,evaluate:async()=>true, click:vi.fn(),type:vi.fn()};
    const frame={$$:async(s:string)=>s.includes('input')?[input]:s.includes('toolbar-button')?[{isVisible:async()=>true,evaluate:async()=>false,click:vi.fn()}]:[]};
    expect(await insertPreviewDialog(frame as never,{keyboard:{press}} as never,url,{delay:vi.fn()})).toBe(false);
    expect(press).toHaveBeenCalledWith('Escape');
  });
  it('recognizes the SmartEditor section alignment without reselecting a correct card',()=>{
    install(url,'',true);
    document.querySelector('.se-section')!.className='se-section se-section-oglink se-section-align-center';
    expect(resolveTailCard(readCardTail(hook),url)?.centered).toBe(true);
  });
  it('can identify the exact preview when the editor only exposes a DOM card',()=>{
    install();
    Reflect.deleteProperty(window,'SmartEditor');
    document.querySelectorAll('.se-oglink')[1].setAttribute('data-url',alias);
    expect(resolveTailCard(readCardTail(hook),url)?.address).toBe(2);
  });
  it('recovers a missing dialog card only with a proven hook and no surviving link',()=>{
    install();
    const state=readCardTail(hook);
    expect(needsAddressRecovery(state,url)).toBe(false);
    expect(needsAddressRecovery({...state,cards:[]},url)).toBe(false);
    expect(needsAddressRecovery({...state,cards:[],addresses:[],rows:state.rows.slice(0,1)},url)).toBe(true);
    expect(needsAddressRecovery(readCardTail('missing hook'),url)).toBe(false);
  });
  it('matches only the new card, even when already present on the first poll',async()=>{
    install();
    const snapshot=readCardTail(hook);
    expect(resolveTailCard(snapshot,url)).toMatchObject({index:1,address:2,centered:true});
    const delay=vi.fn();
    expect(await waitForTailCard({evaluate:async()=>snapshot} as never,hook,url,{delay,timeout:50})).toBe(true);
    expect(delay).not.toHaveBeenCalled();
  });
  it.each([url+'1',url.replace('leader_248','leader_249'),'https://other.example/leader_248/224522924090'])('rejects other links %s',other=>{
    install(other);
    expect(resolveTailCard(readCardTail(hook),url)).toBeNull();
  });
  it('needs a real tail boundary, not an older inline link',()=>{
    install();
    expect(resolveTailCard(readCardTail('not present'),url)).toBeNull();
  });
  it('protects explanatory text and checks both document and visible alignment',()=>{
    install(alias,'참고 '+url,false);
    expect(resolveTailCard(readCardTail(hook),url)).toMatchObject({address:-1,centered:false});
  });
  it('requires an exact selection inside the matching paragraph even when lines repeat',()=>{
    install();
    const range=document.createRange();
    const sel=window.getSelection()!;
    const p=document.querySelectorAll('.se-text-paragraph');
    range.selectNodeContents(p[0]);sel.addRange(range);
    expect(selectedAddress({index:2,value:url})).toBe(false);
    sel.removeAllRanges();range.selectNodeContents(p[2]);sel.addRange(range);
    expect(selectedAddress({index:2,value:url})).toBe(true);
    expect(selectedAddress({index:2,value:url+'1'})).toBe(false);
    sel.removeAllRanges();
  });
});
