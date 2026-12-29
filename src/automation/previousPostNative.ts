import type { Frame, Page } from 'puppeteer';
import { parsePreviousPostUrl } from '../shared/previousPostPolicy.js';

type Row = { index: number; value: string; centered: boolean };
type Tail = { rows: Row[]; cards: Row[]; model: boolean; addresses: string[] };
type Controls = { delay: (ms:number)=>Promise<void>; timeout?:number; check?:()=>void };
const isWebAddress = (s:string) => /^https?:\/\/\S+$/i.test(String(s || '').trim());
const plain = (s:string) => s.trim().replace(/^https?:\/\//i,'').replace(/#.*$/,'').replace(/\/+$/,'');
// Blog posts are one post under several addresses; any other link (affiliate, CTA) is itself only.
const same = (a:string,b:string) => {
  const first = parsePreviousPostUrl(a);
  const second = parsePreviousPostUrl(b);
  if (first || second) return !!first && first.blogId === second?.blogId && first.postId === second.postId;
  return isWebAddress(a) && isWebAddress(b) && plain(a) === plain(b);
};

// Executed in SmartEditor. Never edit its DOM or re-import the document.
export function readCardTail(hook: string): Tail {
  const clean = (s:unknown) => String(s ?? '').replace(/[\u200b\ufeff]/g,'').trim();
  const paragraphs = Array.from(document.querySelectorAll('.se-component.se-text .se-text-paragraph'));
  const cards = Array.from(document.querySelectorAll('.se-component.se-oglink'));
  const boundary = paragraphs.map(p=>clean(p.textContent)).lastIndexOf(clean(hook));
  const empty = { rows: [], cards: [], model: false, addresses: [] };
  if (boundary < 0 || !clean(hook)) return empty;
  type Block = { '@ctype':string; link?:string; url?:string; align?:string; value?: {nodes?:{value?:string}[]}[] };
  type Editor = {getDocumentData?:()=>{document?:{components?:Block[]}}};
  const host = (window as unknown as {SmartEditor?:{_editors?:Record<string,Editor>;editors?:Record<string,Editor>}}).SmartEditor;
  const editor = Object.values(host?._editors || host?.editors || {})[0];
  const blocks = editor?.getDocumentData?.()?.document?.components;
  const og = blocks?.filter(b=>b['@ctype']==='oglink');
  const entries = blocks?.flatMap(b=>b['@ctype']==='text' && Array.isArray(b.value)
    ? b.value.map(p=>clean(p.nodes?.map(n=>n.value).join(''))) : []) || [];
  const start = entries.lastIndexOf(clean(hook));
  // Don't associate a rendered card with a different editor or an in-progress model.
  if (og && (og.length!==cards.length || start<0)) return empty;
  const rows = paragraphs.map((p,index)=>({
    index, value:clean(p.textContent), centered:p.classList.contains('se-text-paragraph-align-center') ||
      p.classList.contains('se-align-center') || getComputedStyle(p).textAlign==='center',
  })).slice(boundary);
  const tail = cards.flatMap((card,index)=>{
    if (!(paragraphs[boundary].compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING)) return [];
    const data = og?.[index];
    const value = clean(data?.link || data?.url || card.querySelector('a[href]')?.getAttribute('href') ||
      card.querySelector('[data-url]')?.getAttribute('data-url') || card.getAttribute('data-url'));
    const shown = !!card.querySelector('.se-align-center, .se-oglink-align-center, .se-section-align-center') || card.classList.contains('se-align-center');
    const left = !!card.querySelector('.se-align-left, .se-align-right, .se-section-align-left, .se-section-align-right') || card.classList.contains('se-align-left');
    const centered = !left && shown && (!data?.align || data.align==='center');
    return [{ index,value,centered }];
  });
  return { rows, cards:tail, model:!!blocks, addresses:entries.slice(start+1).filter(s=>/^https?:\/\/\S+$/i.test(s)) };
}

export function resolveTailCard(snapshot:Tail,url:string) {
  const matches = snapshot.cards.filter(c=>same(c.value,url));
  if (matches.length!==1) return null;
  const rows = snapshot.rows.filter(r=>same(r.value,url));
  const row = rows.length===1 ? rows[0] : undefined;
  const inModel = snapshot.addresses.some(s=>same(s,url));
  return { ...matches[0], address:row?.index ?? -1, text:row?.value ?? '', leftover:rows.length>0 || inModel };
}

export function needsAddressRecovery(state:Tail,url:string) {
  return state.rows.length>0 && !state.cards.some(c=>!c.value || same(c.value,url))
    && !state.rows.some(row=>same(row.value,url)) && !state.addresses.some(s=>same(s,url));
}

export async function waitForTailCard(frame:Frame,hook:string,url:string,controls:Controls) {
  const end = Date.now()+(controls.timeout ?? 15000);
  do {
    controls.check?.();
    const state = await frame.evaluate(readCardTail,hook).catch(()=>null);
    if (state && resolveTailCard(state,url)) return true;
    await controls.delay(350);
  } while (Date.now()<end);
  return false;
}

// Selection must be that exact URL, in that paragraph, with no adjacent newline.
export function selectedAddress({index,value}:{index:number;value:string}) {
  const node = document.querySelectorAll('.se-component.se-text .se-text-paragraph')[index];
  const selection = window.getSelection();
  if (!node || !selection || selection.rangeCount!==1 || selection.isCollapsed) return false;
  const range = selection.getRangeAt(0);
  const clean = (s:string) => s.replace(/[\u200b\ufeff]/g,'').trim();
  return node.contains(range.startContainer) && node.contains(range.endContainer)
    && clean(node.textContent || '')===value && clean(selection.toString())===value;
}

async function clickVisible(frame:Frame,selector:string) {
  for (const button of await frame.$$(selector)) {
    if (!await button.isVisible() || await button.evaluate(el=>el.matches(':disabled,[aria-disabled=true]'))) continue;
    if (selector === previewConfirm) {
      // A tall preview thumbnail can cover Confirm. Activate that exact enabled
      // control once, without clicking a point on the overlaid image.
      const activated = await button.evaluate(el=>{
        if (!(el instanceof HTMLButtonElement) || !el.isConnected ||
            el.matches(':disabled,[aria-disabled=true]')) return 'unavailable';
        const rect = el.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2);
        if (hit && el.contains(hit)) return false;
        el.click();
        return true;
      });
      if (activated === 'unavailable') continue;
      if (activated) return true;
    }
    await button.click();
    return true;
  }
  return false;
}

export async function alignActive(frame:Frame,alignment:'center'|'left',controls:Controls) {
  const option = 'button.se-toolbar-option-align-'+alignment+'-button,button[data-name*="align"][data-value="'+alignment+'"]:not([aria-haspopup]),button.se-toolbar-option-icon-button[data-value="'+alignment+'"],button[data-log="prt.'+alignment+'"]';
  const menu = 'button[data-name="align-drop-down-with-justify"],button[data-name="align-drop-down"],button[data-log="prt.align"],button.se-property-toolbar-drop-down-button[data-name*="align"]';
  if (await clickVisible(frame,option)) return true;
  if (!await clickVisible(frame,menu)) return false;
  await controls.delay(160);
  if (await clickVisible(frame,option)) return true;
  await clickVisible(frame,menu);
  return false;
}

// Use the editor's own link preview dialog when available. The address then
// goes only into the dialog, even in editors with a hidden IME input buffer.
const previewField = '.se-popup-oglink input, .se-popup-oglink-url input, input.se-popup-oglink-input, .se-popup-oglink-container input';
const previewRoot = ':is(.se-popup-oglink,.se-popup-oglink-container,.se-popup-container:has(.se-popup-oglink),.se-popup-container:has(.se-popup-oglink-url),.se-popup-container:has(.se-popup-oglink-container))';
const previewClose = previewRoot + ' :is(button.se-popup-close-button,button.se-popup-button-cancel,button[data-name="cancel"],button[data-name="close"],button[aria-label="닫기"])';
const previewConfirm = previewRoot + ' :is(button.se-popup-button-confirm,button[data-name="confirm"],button.se-popup-oglink-confirm-button),button.se-popup-oglink-confirm-button';

async function previewVisible(frame:Frame) {
  for (const el of await frame.$$(previewField + ', ' + previewRoot)) {
    if (await el.isVisible()) return true;
  }
  return false;
}

async function waitPreviewClosed(frame:Frame,controls:Controls,attempts:number) {
  for (let i=0;i<attempts;i++) {
    controls.check?.();
    if (!await previewVisible(frame)) return true;
    await controls.delay(150);
  }
  return !await previewVisible(frame);
}

async function dismissPreview(frame:Frame,page:Page,controls:Controls,submitted:boolean) {
  // A click is not a close event. Never repeat Confirm or touch another dialog.
  if (submitted && await waitPreviewClosed(frame,controls,16)) return;
  if (!submitted || await previewVisible(frame)) {
    await page.keyboard.press('Escape');
    await controls.delay(200);
  }
  if (await waitPreviewClosed(frame,controls,3)) return;
  await clickVisible(frame,previewClose);
  if (!await waitPreviewClosed(frame,controls,14)) {
    throw new Error('POST_TAIL_INCOMPLETE: 링크 창이 닫히지 않아 입력을 멈췄습니다.');
  }
}

async function submitPreview(frame:Frame,page:Page,url:string,controls:Controls) {
  const lookup = '.se-popup-oglink button[class*="search"],button.se-popup-oglink-button,button.se-popup-oglink-search-button';
  await controls.delay(300);
  for (let attempt=0;attempt<10;attempt++) {
    controls.check?.();
    for (const field of await frame.$$(previewField)) {
      if (!await field.isVisible() || !await field.evaluate(el=>el instanceof HTMLInputElement && !el.value && !el.disabled)) continue;
      await field.click();
      if (!await field.evaluate(el=>el===document.activeElement)) return false;
      await field.type(url);
      if (!await field.evaluate((el,value)=>el instanceof HTMLInputElement && el.value===value,url)) return false;
      if (!await clickVisible(frame,lookup)) await page.keyboard.press('Enter');
      for (let i=0;i<40;i++) {
        await controls.delay(250);
        controls.check?.();
        if (await clickVisible(frame,previewConfirm)) return true;
        if (!await previewVisible(frame)) return false;
      }
      return false;
    }
    await controls.delay(150);
  }
  return false;
}

export async function insertPreviewDialog(frame:Frame,page:Page,url:string,controls:Controls) {
  if (!isWebAddress(url)) return false;
  const open = 'button.se-oglink-toolbar-button,button[data-name="oglink"],button[data-log="tlt.oglink"]';
  if (!await clickVisible(frame,open)) return false;
  let submitted:boolean;
  try {
    submitted=await submitPreview(frame,page,url,controls);
    await dismissPreview(frame,page,controls,submitted);
  } catch (error) {
    // Preserve cancellation even if the page closed during cleanup.
    try { await page.keyboard.press('Escape'); } catch { /* preserve the original failure */ }
    throw error;
  }
  return submitted;
}

export function blankTailAfterCard() {
  const blocks = document.querySelectorAll('.se-component.se-text, .se-component.se-oglink');
  const last = blocks[blocks.length-1];
  if (!last?.classList.contains('se-text')) return false;
  const rows = last.querySelectorAll('.se-text-paragraph');
  const row = rows[rows.length-1];
  return !!row && !(row.textContent || '').replace(/[\u200b\ufeff]/g,'').trim();
}

async function selectUrl(frame:Frame,page:Page,index:number,value:string) {
  const p = (await frame.$$('.se-component.se-text .se-text-paragraph'))[index];
  if (!p || !await p.evaluate((el,v)=>el.textContent?.replace(/[\u200b\ufeff]/g,'').trim()===v,value)) return false;
  // Start on the first visual line even in mobile mode. Use real keyboard events
  // so the editor records the deletion in its undo stack and saved data.
  await p.click({offset:{x:2,y:6}});
  await page.keyboard.press('Home');
  await page.keyboard.down('Shift');
  try {
    await page.keyboard.press('End');
    if (!await frame.evaluate(selectedAddress,{index,value})) {
      const length = await frame.evaluate(()=>window.getSelection()?.toString().length ?? 0);
      if (length>0 && length<value.length && value.length<=160) {
        for (let i=length;i<value.length;i++) await page.keyboard.press('ArrowRight');
      }
    }
  } finally { await page.keyboard.up('Shift'); }
  return frame.evaluate(selectedAddress,{index,value});
}

/** Deletes one address line with real keys: a paragraph removed by script leaves the screen but stays in the published post. */
export async function deleteAddressLine(frame:Frame,page:Page,line:{index:number;value:string},controls:Controls) {
  let removed = false;
  try {
    if (await selectUrl(frame,page,line.index,line.value)) {
      await page.keyboard.press('Backspace');
      removed=true;
      await controls.delay(220);
    }
  } finally {
    if (!removed) await page.keyboard.press('ArrowRight');
  }
  return removed;
}

export async function formatTailCard(frame:Frame,page:Page,hook:string,url:string,controls:Controls) {
  const read = async()=>resolveTailCard(await frame.evaluate(readCardTail,hook),url);
  const card = await read();
  if (!card) return null;
  if (card.address>=0) {
    let removed = false;
    try {
      if (await selectUrl(frame,page,card.address,card.text)) {
        const current = await read();
        if (current?.address===card.address && await frame.evaluate(selectedAddress,{index:card.address,value:card.text})) {
          await page.keyboard.press('Backspace');
          removed=true;
          await controls.delay(220);
        }
      }
    } finally {
      if (!removed) await page.keyboard.press('ArrowRight');
    }
  }
  const latest = await read();
  if (latest && !latest.centered) {
    const element = (await frame.$$('.se-component.se-oglink'))[latest.index];
    if (element) {
      await element.click({offset:{x:6,y:8}});
      await controls.delay(160);
      await alignActive(frame,'center',controls);
      await controls.delay(200);
    }
  }
  return read();
}

// A preview may arrive while a later card is loading. Re-read the saved
// addresses before restoring focus, without counting unrelated CTA previews.
export async function finishCardTail(frame:Frame,page:Page,hook:string,urls:string[],controls:Controls) {
  const snapshot = await frame.evaluate(readCardTail,hook);
  const header = snapshot.rows[0];
  let touched=false;
  if (header && !header.centered) {
    const line = (await frame.$$('.se-component.se-text .se-text-paragraph'))[header.index];
    if (line && await line.evaluate((el,text)=>el.textContent?.trim()===text,hook)) {
      touched=true;
      await line.click();
      await alignActive(frame,'center',controls);
    }
  }
  for (const url of urls) {
    controls.check?.();
    const card = resolveTailCard(snapshot,url);
    if (!card || (!card.leftover && card.centered)) continue;
    touched=true;
    await formatTailCard(frame,page,hook,url,controls);
  }
  const final = touched ? await frame.evaluate(readCardTail,hook) : snapshot;
  const confirmed = urls.filter(url=>resolveTailCard(final,url));
  const unresolved = confirmed.filter(url=>{
    const card = resolveTailCard(final,url);
    return !card?.centered || card.leftover;
  });
  return { confirmed, unresolved, touched, hookCentered:!!final.rows[0]?.centered };
}
