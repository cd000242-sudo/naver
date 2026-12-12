import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

function fixture() {
  const data: any = { token: 'x'.repeat(32), clientId: 'client-123' };
  const session: any = { ownedTabId: 7 };
  const area = (target: any) => ({
    setAccessLevel: vi.fn(async () => {}),
    get: vi.fn(async () => ({ ...target })),
    set: vi.fn(async (values: any) => { Object.assign(target, values); }),
    remove: vi.fn(async (keys: any) => { for (const key of typeof keys === 'string' ? [keys] : keys) delete target[key]; }),
  });
  const chrome = {
    runtime: { id: 'extension', getURL: (p: string) => `chrome-extension://extension/${p}` },
    storage: { local: area(data), session: area(session) },
    tabs: { create: vi.fn(async () => ({ id: 8 })), update: vi.fn(async () => {}), sendMessage: vi.fn(async () => {}) },
  };
  const fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, job: null }) }));
  const sandbox: any = { URL, Set, Uint8Array, crypto: { randomUUID: () => 'client-generated' }, AbortSignal, setTimeout, clearTimeout, chrome, fetch };
  for (const file of ['core.js', 'worker-core.js']) vm.runInNewContext(readFileSync(path.resolve('integrations/ldb-muse', file), 'utf8'), sandbox, { filename: path.resolve('integrations/ldb-muse', file) });
  const worker = sandbox.createBlnMuseWorker(chrome, fetch, chrome.storage.local, chrome.storage.session);
  const sender = { id: 'extension', url: 'https://muse.ai/thread/new', frameId: 0, tab: { id: 7 } };
  const popup = { id: 'extension', url: 'chrome-extension://extension/sidepanel.html#connect' };
  return { worker, chrome, fetch, data, session, sender, popup };
}
const job = { id: 'job-123', kind: 'text', prompt: 'test', beginMarker: 'BEGIN_123', endMarker: 'END_12345' };

describe('Muse extension worker isolation and delivery', () => {
  it('restricts secret storage before any credential read and returns no token to content', async () => {
    const f = fixture();
    const result = await f.worker.handle({ type: 'heartbeat', state: 'ready' }, f.sender);
    expect(f.chrome.storage.local.setAccessLevel).not.toHaveBeenCalled();
    expect((await f.worker.handle({type:'panel-open'}, {...f.popup,url:'chrome-extension://extension/other.html'})).ok).toBe(false);
    expect(result).toEqual({ ok: true, job: null });
    expect(JSON.stringify(result)).not.toContain(f.data.token);
    expect(f.fetch).toHaveBeenCalledWith('http://127.0.0.1:47635/v1/poll', expect.objectContaining({ method: 'POST' }));
  });
  it('rejects foreign senders, frames, arbitrary tabs and panel impersonation before network access', async () => {
    const f = fixture();
    for (const sender of [{ ...f.sender, url: 'https://evil.test/' }, { ...f.sender, frameId: 1 }, { ...f.sender, tab: { id: 99 } }]) {
      expect((await f.worker.handle({ type: 'heartbeat', state: 'ready' }, sender)).ok).toBe(false);
    }
    expect((await f.worker.handle({ type: 'panel-connect', token: 'y'.repeat(32) }, f.sender)).ok).toBe(false);
    expect(f.fetch).not.toHaveBeenCalled();
  });
  it('claims only once and never repeats a job after content reload', async () => {
    const f = fixture();
    f.fetch.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ ok: true, job }) });
    expect((await f.worker.handle({ type: 'heartbeat', state: 'ready' }, f.sender)).job).toEqual(job);
    expect(f.session.activeJob.id).toBe(job.id);
    const repeated = await f.worker.handle({ type: 'heartbeat', state: 'ready' }, f.sender);
    expect(repeated.job).toBeNull();
    expect(JSON.parse(f.fetch.mock.calls[1][1]!.body).error).toBeTruthy();
    expect(f.session.activeJob).toBeUndefined();
  });
  it('delivers owned result only once and validates the requested result kind', async () => {
    const f = fixture();
    f.session.activeJob = { id: job.id, kind: 'text', tabId: 7 };
    expect((await f.worker.handle({ type: 'result', id: job.id, image: { base64: 'abc', mimeType: 'image/png' } }, f.sender)).ok).toBe(false);
    expect((await f.worker.handle({ type: 'result', id: job.id, text: '완성한 글' }, f.sender)).ok).toBe(true);
    expect((await f.worker.handle({ type: 'result', id: job.id, text: '중복' }, f.sender)).ok).toBe(false);
    expect(f.fetch).toHaveBeenCalledTimes(1);
  });
  it('clears a lost job even when the app already expired or cancelled it', async () => {
    const f = fixture();
    f.session.activeJob = { id: job.id, kind: 'text', tabId: 7 };
    f.fetch.mockResolvedValueOnce({ ok: false, status: 409, json: async () => ({ ok: false, code: 'STALE_RESULT' }) });
    expect((await f.worker.handle({ type: 'heartbeat', state: 'ready' }, f.sender)).ok).toBe(false);
    expect(f.session.activeJob).toBeUndefined();
    expect((await f.worker.handle({ type: 'heartbeat', state: 'ready' }, f.sender)).ok).toBe(true);
  });
  it('propagates cancellation without giving the page extension credentials', async () => {
    const f = fixture();
    f.session.activeJob = { id: job.id, kind: 'text', tabId: 7 };
    f.fetch.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ ok: true, job: null, cancelJobId: job.id }) });
    expect(await f.worker.handle({ type: 'heartbeat', state: 'busy', activeJobId: job.id }, f.sender)).toEqual({ ok: true, job: null, cancelJobId: job.id });
    expect(f.session.activeJob).toBeUndefined();
  });
  it('rejects oversized images and bounds bridge failures to a safe message', async () => {
    const f = fixture();
    f.session.activeJob = { id: job.id, kind: 'image', tabId: 7 };
    expect((await f.worker.handle({ type: 'result', id: job.id, image: { mimeType: 'image/png', base64: 'x'.repeat(17 * 1024 * 1024) } }, f.sender)).ok).toBe(false);
    f.fetch.mockRejectedValueOnce(new Error('sensitive-token-in-error'));
    const response = await f.worker.handle({ type: 'heartbeat', state: 'busy', activeJobId: job.id }, f.sender);
    expect(response.ok).toBe(false);
    expect(response.error).not.toContain('sensitive');
  });
  it('allows only LDB sidepanel to pair and create its dedicated Muse tab', async () => {
    const f = fixture();
    expect((await f.worker.handle({ type: 'panel-connect', token: 'y'.repeat(32) }, f.popup)).ok).toBe(true);
    expect(f.data.token).toBe('y'.repeat(32));
    expect((await f.worker.handle({ type: 'panel-open' }, f.popup)).ok).toBe(true);
    expect(f.chrome.tabs.create).toHaveBeenCalledWith({ url: 'https://muse.ai/thread/new', active: true });
    expect(f.session.ownedTabId).toBe(8);
  });
  it('reports unpaired state and prevents opening a work tab without app credentials', async () => {
    const f = fixture(); delete f.data.token;
    expect((await f.worker.handle({ type: 'panel-status' }, f.popup)).message).toContain('연결 코드');
    expect((await f.worker.handle({ type: 'panel-open' }, f.popup)).ok).toBe(false);
    expect(f.fetch).not.toHaveBeenCalled();
    expect(f.chrome.tabs.create).not.toHaveBeenCalled();
  });
  it('allows idle disconnection but protects an active generation from pairing changes', async () => {
    const f = fixture(); f.session.activeJob = { id: job.id, kind: 'text', tabId: 7 };
    for (const type of ['panel-disconnect', 'panel-open', 'panel-connect']) {
      expect((await f.worker.handle({ type, token: 'y'.repeat(32) }, f.popup)).ok).toBe(false);
    }
    expect((await f.worker.handle({ type: 'panel-status' }, f.popup)).message).toContain('생성 중');
    delete f.session.activeJob;
    expect((await f.worker.handle({ type: 'panel-status' }, f.popup)).message).toContain('연결되었습니다');
    expect((await f.worker.handle({ type: 'panel-disconnect' }, f.popup)).ok).toBe(true);
    expect(f.data.token).toBeUndefined();
    expect(f.data.clientId).toBe('client-123');
    expect(f.session.ownedTabId).toBeUndefined();
  });
  it('reuses its non-secret client identity across immediate disconnect and reconnect', async () => {
    const f = fixture();
    expect((await f.worker.handle({ type: 'panel-disconnect' }, f.popup)).ok).toBe(true);
    expect(f.data.token).toBeUndefined();
    expect((await f.worker.handle({ type: 'panel-connect', token: 'y'.repeat(32) }, f.popup)).ok).toBe(true);
    expect(f.data.clientId).toBe('client-123');
    expect(f.data.token).toBe('y'.repeat(32));
    await f.worker.handle({ type: 'panel-open' }, f.popup);
    await f.worker.handle({ type: 'heartbeat', state: 'ready' }, { ...f.sender, tab: { id: 8 } });
    expect(JSON.parse(f.fetch.mock.calls[1][1]!.body).clientId).toBe('client-123');
  });
  it('rejects malformed messages, states, pairing tokens and claimed jobs', async () => {
    const f = fixture();
    expect((await f.worker.handle(null, f.sender)).ok).toBe(false);
    expect((await f.worker.handle({ type: 'heartbeat', state: 'execute' }, f.sender)).ok).toBe(false);
    expect((await f.worker.handle({ type: 'panel-connect', token: 'short' }, f.popup)).ok).toBe(false);
    expect((await f.worker.handle({ type: 'unknown' }, f.popup)).ok).toBe(false);
    f.fetch.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ ok: true, job: { ...job, prompt: '' } }) });
    expect((await f.worker.handle({ type: 'heartbeat', state: 'ready' }, f.sender)).ok).toBe(false);
    expect(f.session.activeJob).toBeUndefined();
  });
  it('accepts a valid generated image payload and sanitizes content-reported errors', async () => {
    const f = fixture(); f.session.activeJob = { id: job.id, kind: 'image', tabId: 7 };
    expect((await f.worker.handle({ type: 'result', id: job.id, image: { base64: 'aW1hZ2U=', mimeType: 'image/png' } }, f.sender)).ok).toBe(true);
    f.session.activeJob = { id: 'second-job', kind: 'text', tabId: 7 };
    expect((await f.worker.handle({ type: 'result', id: 'second-job', error: 'page-content-secret' }, f.sender)).ok).toBe(true);
    expect(JSON.parse(f.fetch.mock.calls[1][1]!.body).error).not.toContain('page-content-secret');
  });
});

it('does not claim readiness when the actual Muse tab requires login or the job expired', async () => {
  const f=fixture();
  f.session.activeJob={id:job.id,kind:'text',tabId:7};
  f.fetch.mockResolvedValueOnce({ok:true,status:200,json:async()=>({ok:true,job:null,state:'login-required'})});
  expect((await f.worker.handle({type:'panel-status'},f.popup)).message).toContain('로그인');
  expect(f.session.activeJob).toBeUndefined();
});
it('clears the matching closed work tab but ignores unrelated tab closure', async () => {
  const f=fixture();
  await f.worker.closed(8);
  expect(f.session.ownedTabId).toBe(7);
  await f.worker.closed(7);
  expect(f.session.ownedTabId).toBeUndefined();
});