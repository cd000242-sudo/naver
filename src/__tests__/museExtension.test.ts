import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { Window } from 'happy-dom';

const directory = path.resolve('integrations/ldb-muse');
function core(): any {
  const sandbox: any = { URL, Set, Uint8Array };
  vm.runInNewContext(readFileSync(path.join(directory, 'core.js'), 'utf8'), sandbox, { filename: path.join(directory, 'core.js') });
  return sandbox.BlnMuseCore;
}
function documentWith(html: string): any {
  const window = new Window();
  window.document.body.innerHTML = html;
  return window.document;
}
const job = { id: 'request-123', kind: 'text', prompt: '글을 작성하세요', beginMarker: 'BLN_START_123', endMarker: 'BLN_END_123' };

describe('Muse extension request boundaries', () => {
  it('accepts only valid bounded jobs and markers', () => {
    const c = core();
    expect(c.validJob(job)).toBe(true);
    for (const invalid of [null, {}, { ...job, kind: 'api' }, { ...job, prompt: '' },
      { ...job, prompt: 'x'.repeat(100001) }, { ...job, id: '../secret' },
      { ...job, beginMarker: '\n' }, { ...job, endMarker: job.beginMarker }]) {
      expect(c.validJob(invalid)).toBe(false);
    }
  });
  it('validates exact Muse origins and top-level senders', () => {
    const c = core();
    expect(c.isMuseSender({ id: 'ext', frameId: 0, tab: { id: 3 }, url: 'https://muse.ai/thread/new' }, 'ext')).toBe(true);
    for (const url of ['https://muse.ai.evil.test/', 'http://muse.ai/', 'https://other.test/', 'not-url']) {
      expect(c.isMuseSender({ id: 'ext', frameId: 0, tab: { id: 3 }, url }, 'ext')).toBe(false);
    }
    expect(c.isMuseSender({ id: 'ext', frameId: 1, tab: { id: 3 }, url: 'https://muse.ai/' }, 'ext')).toBe(false);
    expect(c.isMuseSender({ id: 'other', frameId: 0, tab: { id: 3 }, url: 'https://muse.ai/' }, 'ext')).toBe(false);
  });
  it('requests exact text markers and real downloadable image output', () => {
    const c = core();
    const text = c.buildPrompt(job);
    expect(text).toContain(job.prompt);
    expect(text).toContain(job.beginMarker);
    expect(text).toContain(job.endMarker);
    expect(c.buildPrompt({ ...job, kind: 'image' })).toContain('PNG');
  });
});

describe('Muse extension final response extraction', () => {
  it('ignores historical assistant messages and user prompt echoes', () => {
    const c = core();
    const doc = documentWith(`<div role="log"><div data-message-role="assistant" data-message-id="old">BLN_START_123 오래된 글 BLN_END_123</div><div data-message-role="user" data-message-id="user">BLN_START_123 프롬프트 BLN_END_123</div><div data-message-role="assistant" data-message-id="new">BLN_START_123 새 글 BLN_END_123</div></div>`);
    expect(c.extractText(doc, new Set(['old']), job)).toBe('새 글');
    expect(c.messageIds(doc)).toEqual(['old', 'user', 'new']);
  });
  it('waits for complete markers and refuses missing or oversized final text', () => {
    const c = core();
    const doc = documentWith('<div role="log"><div data-message-role="assistant" data-message-id="new">BLN_START_123 아직 작성 중</div></div>');
    expect(c.extractText(doc, new Set(), job)).toBeNull();
    doc.querySelector('[data-message-id]').textContent = 'BLN_START_123 ' + 'x'.repeat(1048577) + ' BLN_END_123';
    expect(() => c.extractText(doc, new Set(), job)).toThrow();
  });
  it('finds only image controls belonging to a newly generated assistant message', () => {
    const c = core();
    const doc = documentWith('<div role="log"><div data-message-role="assistant" data-message-id="old"><button aria-label="생성된 과거 사진 이미지 열기"></button></div><div data-message-role="assistant" data-message-id="new"><button aria-label="생성된 새 사진 이미지 열기"></button></div></div>');
    expect(c.findImageButton(doc, new Set(['old']))?.getAttribute('aria-label')).toBe('생성된 새 사진 이미지 열기');
    expect(c.findImageButton(doc, new Set(['old', 'new']))).toBeNull();
  });
  it('permits only same-origin blob images with supported MIME and bounded payload', () => {
    const c = core();
    expect(c.validBlobUrl('blob:https://muse.ai/abc')).toBe(true);
    for (const url of ['https://muse.ai/a.png', 'blob:https://evil.test/a', 'data:image/png;base64,a', 'file:///a']) expect(c.validBlobUrl(url)).toBe(false);
    expect(c.validImageMeta('image/png', 200)).toBe(true);
    expect(c.validImageMeta('image/jpeg', 200)).toBe(true);
    expect(c.validImageMeta('image/webp', 200)).toBe(true);
    for (const pair of [['image/svg+xml', 200], ['image/png', 0], ['image/png', 13 * 1024 * 1024]]) expect(c.validImageMeta(...pair)).toBe(false);
  });
});

it('integrates in the LDB sidepanel without a standalone extension or broad page injection', () => {
  const worker = readFileSync(path.join(directory,'background.mjs'),'utf8');
  expect(worker).toContain('ldb-muse-v1');
  expect(worker).toContain('return false');
  expect(worker).toContain('chrome.scripting.executeScript');
  expect(worker).toContain('ownedTabId');
  expect(worker).toContain("origin !== 'https://muse.ai'");
  const panel = readFileSync(path.join(directory,'panel.js'),'utf8');
  expect(panel).toContain('chrome.permissions.request');
  expect(panel).toContain('https://muse.ai/*');
  expect(panel).not.toContain('<all_urls>');
  expect(panel).not.toContain('innerHTML');
});