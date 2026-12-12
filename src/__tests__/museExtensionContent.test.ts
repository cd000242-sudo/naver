import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { Window } from 'happy-dom';

function fixture() {
  const window = new Window({ url: 'https://muse.ai/thread/new' });
  Object.defineProperty(window.HTMLElement.prototype, 'getClientRects', { configurable: true, value() { return this.hidden || this.style.display === 'none' ? [] : [{}]; } });
  window.document.body.innerHTML = '<button aria-label="새로운 사이드 채팅"></button><div role="log"></div><textarea placeholder="메시지 보내기"></textarea><button aria-label="보내기"></button>';
  const send = vi.fn(async () => ({ ok: true, job: null }));
  const fetch = vi.fn(async () => ({ ok: true, blob: async () => new Blob(['image'], { type: 'image/png' }) }));
  const sandbox: any = { URL, Set, Uint8Array, Blob, FileReader: window.FileReader, document: window.document,
    location: window.location, HTMLTextAreaElement: window.HTMLTextAreaElement, Event: window.Event,
    KeyboardEvent: window.KeyboardEvent, setTimeout, clearTimeout, fetch, AbortSignal,
    btoa: (s: string) => Buffer.from(s, 'binary').toString('base64') };
  for (const file of ['core.js', 'content-runner.js']) vm.runInNewContext(readFileSync(path.resolve('integrations/ldb-muse', file), 'utf8'), sandbox, { filename: path.resolve('integrations/ldb-muse', file) });
  let ticks = 0;
  const runner = sandbox.createBlnMuseRunner({ send, sleep: async () => { ticks++; if (ticks > 4) throw new Error('fixture timeout'); }, doc: window.document, location: window.location, fetch });
  return { window, document: window.document, runner, send, fetch };
}
const job = { id: 'job-abc', kind: 'text', prompt: '한국어 글 생성', beginMarker: 'BEGIN_123', endMarker: 'END_12345' };

describe('Muse extension content runner', () => {
  it('detects login-required, available composer and an ongoing generation', () => {
    const f = fixture();
    expect(f.runner.state()).toBe('ready');
    const stop = f.document.createElement('button'); stop.setAttribute('aria-label', '중지'); f.document.body.append(stop);
    expect(f.runner.state()).toBe('busy');
    f.document.querySelector('textarea')!.remove();
    expect(f.runner.state()).toBe('login-required');
  });
  it('submits once, extracts only new final response, and returns a bounded result', async () => {
    const f = fixture();
    const composer = f.document.querySelector('textarea')!;
    let sends = 0;
    f.document.querySelector('button[aria-label="보내기"]')!.addEventListener('click', () => {
      sends++;
      expect(composer.value).toContain(job.prompt);
      f.document.querySelector('[role="log"]')!.innerHTML = '<div data-message-role="assistant" data-message-id="new">BEGIN_123 완성한 글 END_12345</div>';
    });
    await f.runner.start(job);
    expect(sends).toBe(1);
    expect(f.send).toHaveBeenCalledWith({ type: 'result', id: job.id, text: '완성한 글' });
    await f.runner.start(job);
    expect(sends).toBe(1);
  });
  it('does not submit into an existing conversation when the new-chat control is missing', async () => {
    const f = fixture();
    f.window.location.href = 'https://muse.ai/thread/existing';
    f.document.querySelector('button')!.remove();
    const keydown = vi.fn(); f.document.querySelector('button[aria-label="보내기"]')!.addEventListener('click', keydown);
    await f.runner.start(job);
    expect(keydown).not.toHaveBeenCalled();
    expect(f.send).toHaveBeenCalledWith(expect.objectContaining({ type: 'result', id: job.id, error: expect.any(String) }));
  });
  it('halts extraction after matching cancellation and never clicks a global stop control', async () => {
    const f = fixture();
    const stop = f.document.createElement('button'); stop.setAttribute('aria-label', '중지');
    const click = vi.fn(); stop.addEventListener('click', click);
    f.document.querySelector('button[aria-label="보내기"]')!.addEventListener('click', () => {
      f.document.body.append(stop); f.runner.cancel(job.id);
    });
    await f.runner.start(job);
    expect(click).not.toHaveBeenCalled();
    expect(f.send).not.toHaveBeenCalled();
  });
  it('reads the generated image by its title, not a preceding avatar, from a labelled dialog', async () => {
    const f = fixture();
    const hiddenDialog = f.document.createElement('div'); hiddenDialog.setAttribute('role', 'dialog'); hiddenDialog.style.display = 'none';
    f.document.body.append(hiddenDialog);
    f.document.querySelector('button[aria-label="보내기"]')!.addEventListener('click', () => {
      const answer = f.document.createElement('div');
      answer.setAttribute('data-message-role', 'assistant'); answer.setAttribute('data-message-id', 'image-new');
      answer.innerHTML = '<button aria-label="생성된 작은 책상 사진 이미지 열기"></button>';
      answer.querySelector('button')!.addEventListener('click', () => {
        const dialog = f.document.createElement('div'); dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-labelledby', 'image-title');
        dialog.innerHTML = '<h2 id="image-title">작은 책상 사진</h2><img alt="" src="blob:https://muse.ai/avatar"><img alt="작은 책상 사진" src="blob:https://muse.ai/generated"><button aria-label="닫기"></button>';
        for (const img of dialog.querySelectorAll('img')) { Object.defineProperty(img, 'naturalWidth', { value: 1600 }); Object.defineProperty(img, 'naturalHeight', { value: 1600 }); }
        dialog.querySelector('button')!.addEventListener('click', () => dialog.remove());
        f.document.body.append(dialog);
      });
      f.document.querySelector('[role="log"]')!.append(answer);
    });
    await f.runner.start({ ...job, kind: 'image' });
    expect(f.fetch).toHaveBeenCalledWith('blob:https://muse.ai/generated', expect.any(Object));
    expect(f.send).toHaveBeenCalledWith({ type: 'result', id: job.id, image: { mimeType: 'image/png', base64: Buffer.from('image').toString('base64') } });
    expect(f.document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    expect(f.document.querySelector('[role="dialog"]')).toBe(hiddenDialog);
  });
});

it('opens the compact thread picker before starting another job, preserving existing messages', async () => {
  const f=fixture();
  const doc=f.document;
  const fresh=doc.querySelector('button[aria-label="새로운 사이드 채팅"]')!;
  fresh.remove();
  const history=doc.querySelector('[role="log"]')!;
  history.innerHTML='<div data-message-id="old">old</div>';
  const menu=doc.createElement('button');
  menu.setAttribute('aria-haspopup','dialog');
  menu.textContent='이전 채팅 및 사이드 채팅 열기';
  menu.addEventListener('click',()=>doc.body.append(fresh));
  fresh.addEventListener('click',()=>history.replaceChildren());
  doc.body.append(menu);
  doc.querySelector('button[aria-label="보내기"]')!.addEventListener('click',()=>{
    history.innerHTML='<div data-message-id="new" data-message-role="assistant">BEGIN_123 다음 글 END_12345</div>';
  });
  await f.runner.start(job);
  expect(f.send).toHaveBeenCalledWith({type:'result',id:job.id,text:'다음 글'});
});