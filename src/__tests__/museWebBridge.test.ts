import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import path from 'path';
import sharp from 'sharp';
import http from 'http';
import { randomBytes } from 'crypto';
import { MuseWebService } from '../museWeb/service.js';
import { MuseWebError } from '../museWeb/types.js';
import { validateMuseImage } from '../museWeb/validation.js';
import { startMuseWebBridge, stopMuseWebBridge, getMuseWebConnectionInfo, getMuseWebStatus, generateMuseWebText, generateMuseWebImage } from '../museWeb/index.js';

const clientId = 'client_fixture_1';
const ready = { clientId, state: 'ready' as const };
const origin = `chrome-extension://${'a'.repeat(32)}`;
afterEach(async () => { vi.useRealTimers(); await stopMuseWebBridge(); });

describe('Muse job lifecycle', () => {
  it('preserves terminal machine codes when IPC transports only the error message', () => {
    for (const code of ['MUSE_TIMEOUT', 'MUSE_CANCELLED', 'MUSE_STALE_RESULT', 'MUSE_GENERATION_FAILED'] as const) {
      const original = new MuseWebError(code);
      expect(original.message).toMatch(new RegExp(`^\\[${code}\\] `));
      const transported = new Error(`Error invoking remote method: ${original.message}`);
      expect(String(transported)).toContain(`[${code}]`);
    }
  });
  it('requires a current ready heartbeat, marks busy and claims only once', async () => {
    let now = 100;
    const service = new MuseWebService(() => now);
    await expect(service.generate('text', 'hello')).rejects.toMatchObject({ code: 'MUSE_NOT_CONNECTED' });
    service.poll(ready);
    const result = service.generate('text', '한국어 글');
    const job = service.poll(ready).job!;
    expect(job).toMatchObject({ kind: 'text', prompt: '한국어 글' });
    expect(job.beginMarker).toContain(job.id);
    expect(service.status().state).toBe('busy');
    expect(service.poll(ready).job).toBeNull();
    await expect(service.generate('text', 'again')).rejects.toMatchObject({ code: 'MUSE_BUSY' });
    await expect(service.result({ clientId: 'other_client', id: job.id, text: 'wrong' })).rejects.toMatchObject({ code: 'MUSE_STALE_RESULT' });
    await service.result({ clientId, id: job.id, text: '완성된 글' });
    expect(await result).toBe('완성된 글');
    await expect(service.result({ clientId, id: job.id, text: 'duplicate' })).rejects.toMatchObject({ code: 'MUSE_STALE_RESULT' });
    now += 15_001;
    expect(service.status().state).toBe('disconnected');
  });

  it('does not steal a tab lease or claim while logged out or busy', async () => {
    const service = new MuseWebService();
    service.poll({ ...ready, state: 'login-required' });
    await expect(service.generate('text', 'x')).rejects.toMatchObject({ code: 'MUSE_LOGIN_REQUIRED' });
    service.poll(ready);
    const result = service.generate('text', 'x');
    expect(service.poll({ clientId: 'another_client', state: 'ready' }).job).toBeNull();
    expect(service.poll({ ...ready, state: 'busy' }).job).toBeNull();
    const job = service.poll(ready).job!;
    await service.result({ clientId, id: job.id, error: { code: 'LIMIT', message: 'secret raw exception' } });
    await expect(result).rejects.toMatchObject({ code: 'MUSE_GENERATION_FAILED' });
  });

  it('aborts without resending and rejects late results', async () => {
    const service = new MuseWebService();
    service.poll(ready);
    const controller = new AbortController();
    const result = service.generate('text', 'x', { signal: controller.signal }).catch(e => e);
    const job = service.poll(ready).job!;
    controller.abort();
    expect((await result).code).toBe('MUSE_CANCELLED');
    expect(service.poll(ready)).toMatchObject({ job: null, cancelJobId: job.id });
    await expect(service.result({ clientId, id: job.id, text: 'late' })).rejects.toMatchObject({ code: 'MUSE_STALE_RESULT' });
    await expect(service.generate('text', 'x', { signal: controller.signal })).rejects.toMatchObject({ code: 'MUSE_CANCELLED' });
  });

  it('expires jobs, rejects invalid prompts and cancels on shutdown', async () => {
    vi.useFakeTimers();
    const service = new MuseWebService();
    service.poll(ready);
    for (const prompt of ['', ' '.repeat(3), 'x'.repeat(100_001), 7]) {
      await expect(service.generate('text', prompt as string)).rejects.toMatchObject({ code: 'MUSE_INVALID_REQUEST' });
    }
    const expired = service.generate('text', 'x', { timeoutMs: 100 }).catch(e => e);
    await vi.advanceTimersByTimeAsync(101);
    expect((await expired).code).toBe('MUSE_TIMEOUT');
    service.poll(ready);
    const stopped = service.generate('text', 'x').catch(e => e);
    service.close();
    expect((await stopped).code).toBe('MUSE_CANCELLED');
    expect(service.status().state).toBe('disconnected');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('validates results before completing a job', async () => {
    const service = new MuseWebService();
    service.poll(ready);
    const result = service.generate('text', 'x');
    const job = service.poll(ready).job!;
    for (const text of ['', 'x'.repeat(1024 * 1024 + 1), 42]) {
      await expect(service.result({ clientId, id: job.id, text })).rejects.toMatchObject({ code: 'MUSE_INVALID_RESULT' });
    }
    await service.result({ clientId, id: job.id, text: 'okay' });
    expect(await result).toBe('okay');
    expect(() => service.poll({ clientId: '../bad', state: 'ready' })).toThrow();
    expect(() => service.poll({ clientId, state: 'unknown' })).toThrow();
  });
});

describe('Muse image validation', () => {
  it('accepts a realistic large generated image without a regex stack overflow', async () => {
    const bytes = await sharp(randomBytes(800 * 800 * 3), { raw: { width: 800, height: 800, channels: 3 } }).png().toBuffer();
    expect(bytes.length).toBeGreaterThan(1024 * 1024);
    expect((await validateMuseImage({ base64: bytes.toString('base64'), mimeType: 'image/png' })).bytes.equals(bytes)).toBe(true);
  });
  it.each(['png', 'jpeg', 'webp'] as const)('fully decodes %s pixels and preserves bytes', async format => {
    const bytes = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#fff' } }).toFormat(format).toBuffer();
    const image = await validateMuseImage({ base64: bytes.toString('base64'), mimeType: `image/${format}` });
    expect(image.bytes).toEqual(bytes);
    expect(image.mimeType).toBe(`image/${format}`);
  });
  it('rejects fake, oversized, malformed, truncated and mismatched images', async () => {
    const bytes = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#fff' } }).png().toBuffer();
    for (const image of [null, {}, { base64: '!!!!', mimeType: 'image/png' }, { base64: 'eA==', mimeType: 'image/png' },
      { base64: bytes.toString('base64'), mimeType: 'image/jpeg' }, { base64: bytes.subarray(0, 40).toString('base64'), mimeType: 'image/png' },
      { base64: 'A'.repeat(16 * 1024 * 1024 + 4), mimeType: 'image/png' }, { base64: bytes.toString('base64'), mimeType: 'image/svg+xml' }]) {
      await expect(validateMuseImage(image)).rejects.toMatchObject({ code: 'MUSE_INVALID_RESULT' });
    }
  });
});

describe('Muse localhost HTTP boundary', () => {
  let directory: string;
  afterEach(async () => { await stopMuseWebBridge(); if (directory) await rm(directory, { recursive: true, force: true }); });
  async function setup() {
    directory = await mkdtemp(path.join(tmpdir(), 'muse-bridge-test-'));
    const tokenFile = path.join(directory, 'token');
    const handle = await startMuseWebBridge({ tokenFile, port: 0 });
    const info = getMuseWebConnectionInfo();
    const base = `http://127.0.0.1:${info.port}`;
    const request = (route: string, body?: unknown, headers: Record<string, string> = {}) => fetch(base + route, {
      method: body === undefined ? 'GET' : 'POST', headers: { authorization: `Bearer ${info.token}`, origin, 'content-type': 'application/json', ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { handle, info, base, request, tokenFile };
  }
  it('authenticates, pins extension Origin and blocks websites, host rebinding and other clients', async () => {
    const { request, base } = await setup();
    expect((await fetch(base + '/v1/status')).status).toBe(401);
    expect((await request('/v1/status', undefined, { origin: 'https://muse.ai' })).status).toBe(403);
    const rebound = await new Promise<number | undefined>((resolve, reject) => {
      const req = http.get(base + '/v1/status', { headers: { host: 'attacker.example' } }, res => { res.resume(); resolve(res.statusCode); });
      req.on('error', reject);
    });
    expect(rebound).toBe(403);
    expect((await request('/v1/status')).status).toBe(200);
    expect((await request('/v1/status', undefined, { origin: `chrome-extension://${'b'.repeat(32)}` })).status).toBe(403);
    expect((await request('/missing')).status).toBe(404);
    expect((await request('/v1/poll', { ...ready, state: 'bad' })).status).toBe(400);
    expect((await fetch(base + '/v1/poll', { method: 'OPTIONS', headers: { origin } })).status).toBe(204);
    expect((await fetch(base + '/v1/poll', { method: 'OPTIONS', headers: { origin: 'https://evil.example' } })).status).toBe(403);
  });
  it('returns text and real image bytes via the public API without leaking token in status', async () => {
    const { request, info } = await setup();
    await request('/v1/poll', ready);
    const result = generateMuseWebText('write');
    const { job } = await (await request('/v1/poll', ready)).json();
    expect((await request('/v1/result', { clientId, id: job.id, text: '한국어 결과' })).status).toBe(200);
    expect(await result).toBe('한국어 결과');
    const imageResult = generateMuseWebImage('photo');
    const next = await (await request('/v1/poll', ready)).json();
    const bytes = await sharp({ create: { width: 12, height: 12, channels: 3, background: '#fff' } }).png().toBuffer();
    expect((await request('/v1/result', { clientId, id: next.job.id, image: { base64: bytes.toString('base64'), mimeType: 'image/png' } })).status).toBe(200);
    expect((await imageResult).bytes).toEqual(bytes);
    const status = JSON.stringify(await (await request('/v1/status')).json());
    expect(status).not.toContain(info.token);
    expect(getMuseWebStatus().state).toBe('ready');
  });
  it('persists its separate token, handles malformed JSON and idempotent start/stop', async () => {
    const { tokenFile, handle, info, base } = await setup();
    expect((await readFile(tokenFile, 'utf8')).trim()).toBe(info.token);
    expect(await startMuseWebBridge({ tokenFile, port: 0 })).toBe(handle);
    expect((await fetch(base + '/v1/poll', { method: 'POST', headers: { authorization: `Bearer ${info.token}`, origin }, body: '{bad' })).status).toBe(400);
    await stopMuseWebBridge();
    expect(getMuseWebStatus().state).toBe('disconnected');
    expect(() => getMuseWebConnectionInfo()).toThrow();
    await expect(generateMuseWebText('x')).rejects.toMatchObject({ code: 'MUSE_NOT_CONNECTED' });
    await expect(generateMuseWebImage('x')).rejects.toMatchObject({ code: 'MUSE_NOT_CONNECTED' });
    await startMuseWebBridge({ tokenFile, port: 0 });
    expect(getMuseWebConnectionInfo().token).toBe(info.token);
    await stopMuseWebBridge();
    await writeFile(tokenFile, 'invalid');
    await startMuseWebBridge({ tokenFile, port: 0 });
    expect(getMuseWebConnectionInfo().token).not.toBe(info.token);
  });
  it('fails closed on a conflicting port or invalid token-file path', async () => {
    const { tokenFile, handle } = await setup();
    const port = handle.port;
    await stopMuseWebBridge();
    const occupied = http.createServer();
    await new Promise<void>(resolve => occupied.listen(port, '127.0.0.1', resolve));
    try { await expect(startMuseWebBridge({ tokenFile, port })).rejects.toMatchObject({ code: 'MUSE_START_FAILED' }); }
    finally { await new Promise<void>(resolve => occupied.close(() => resolve())); }
    await expect(startMuseWebBridge({ tokenFile: directory, port: 0 })).rejects.toMatchObject({ code: 'MUSE_START_FAILED' });
    await expect(startMuseWebBridge({ tokenFile, port: -1 })).rejects.toMatchObject({ code: 'MUSE_START_FAILED' });
    expect(getMuseWebStatus().state).toBe('disconnected');
  });
});
