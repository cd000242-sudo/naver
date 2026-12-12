import type http from 'http';
import { randomBytes } from 'crypto';
import { readFile, writeFile, lstat } from 'fs/promises';
import { createMuseHttpServer } from './http.js';
import { MuseWebService } from './service.js';
import { MUSE_WEB_PORT, MuseWebError, type MuseGenerateOptions, type MuseImage, type MuseWebStatus } from './types.js';
export { MUSE_WEB_PORT, MuseWebError } from './types.js';
export type { MuseGenerateOptions, MuseImage, MuseWebStatus } from './types.js';

export interface MuseBridgeHandle { server: http.Server; port: number; stop: () => Promise<void> }
interface Runtime { handle: MuseBridgeHandle; token: string; service: MuseWebService }
let runtime: Runtime | null = null;
let starting: Promise<MuseBridgeHandle> | null = null;

async function loadToken(file: string): Promise<string> {
  try {
    const stat = await lstat(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 1024) throw new MuseWebError('MUSE_START_FAILED');
    const saved = (await readFile(file, 'utf8')).trim();
    if (/^[A-Za-z0-9_-]{43}$/.test(saved)) return saved;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw new MuseWebError('MUSE_START_FAILED');
  }
  const token = randomBytes(32).toString('base64url');
  await writeFile(file, token, { encoding: 'utf8', mode: 0o600 });
  return token;
}

export async function startMuseWebBridge(options: { tokenFile: string; port?: number }): Promise<MuseBridgeHandle> {
  if (runtime) return runtime.handle;
  if (starting) return starting;
  starting = start(options);
  try { return await starting; } finally { starting = null; }
}
async function start(options: { tokenFile: string; port?: number }): Promise<MuseBridgeHandle> {
  const service = new MuseWebService();
  let server: http.Server | null = null;
  try {
    const port = options.port ?? MUSE_WEB_PORT;
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new MuseWebError('MUSE_START_FAILED');
    const token = await loadToken(options.tokenFile);
    server = createMuseHttpServer(service, token);
    const active = server;
    await new Promise<void>((resolve, reject) => {
      active.once('error', reject);
      active.listen(port, '127.0.0.1', () => { active.removeListener('error', reject); resolve(); });
    });
    active.on('error', () => { service.close(); });
    const address = active.address();
    if (!address || typeof address === 'string') throw new MuseWebError('MUSE_START_FAILED');
    const handle = { server: active, port: address.port, stop: stopMuseWebBridge };
    runtime = { handle, token, service };
    return handle;
  } catch {
    service.close();
    server?.close();
    throw new MuseWebError('MUSE_START_FAILED');
  }
}

export function getMuseWebStatus(): MuseWebStatus {
  return runtime?.service.status() ?? { state: 'disconnected', lastSeenAt: null };
}
/** Trusted app IPC only. Never include this token in logs or the remote Muse page. */
export function getMuseWebConnectionInfo(): { port: number; token: string } {
  if (!runtime) throw new MuseWebError('MUSE_NOT_CONNECTED');
  return { port: runtime.handle.port, token: runtime.token };
}
export async function generateMuseWebText(prompt: string, options?: MuseGenerateOptions): Promise<string> {
  if (!runtime) throw new MuseWebError('MUSE_NOT_CONNECTED');
  return await runtime.service.generate('text', prompt, options) as string;
}
export async function generateMuseWebImage(prompt: string, options?: MuseGenerateOptions): Promise<MuseImage> {
  if (!runtime) throw new MuseWebError('MUSE_NOT_CONNECTED');
  return await runtime.service.generate('image', prompt, options) as MuseImage;
}
export async function stopMuseWebBridge(): Promise<void> {
  if (starting) await starting.catch(() => undefined);
  const current = runtime;
  runtime = null;
  if (!current) return;
  current.service.close();
  current.handle.server.closeAllConnections();
  await new Promise<void>(resolve => current.handle.server.close(() => resolve()));
}
