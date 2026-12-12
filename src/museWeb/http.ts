import http from 'http';
import { timingSafeEqual } from 'crypto';
import { MuseWebService } from './service.js';
import { MUSE_MAX_IMAGE_BYTES, MuseWebError, type MuseErrorCode } from './types.js';

const MAX_BODY_BYTES = Math.ceil(MUSE_MAX_IMAGE_BYTES / 3) * 4 + 4096;
const errorStatus = (code: MuseErrorCode): number => ({ MUSE_AUTH_REQUIRED: 401, MUSE_ORIGIN_DENIED: 403,
  MUSE_REQUEST_TOO_LARGE: 413, MUSE_STALE_RESULT: 409, MUSE_NOT_FOUND: 404 } as Partial<Record<MuseErrorCode, number>>)[code] ?? 400;

function reply(res: http.ServerResponse, status: number, value: unknown, origin?: string): void {
  if (res.writableEnded || res.destroyed) return;
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff', ...(origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {}),
    'Access-Control-Allow-Headers': 'content-type, authorization', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Private-Network': 'true' });
  res.end(status === 204 ? undefined : JSON.stringify(value));
}
function authorized(header: string | undefined, token: string): boolean {
  const actual = Buffer.from(header ?? '');
  const expected = Buffer.from(`Bearer ${token}`);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
async function readBody(req: http.IncomingMessage): Promise<unknown> {
  if (Number(req.headers['content-length']) > MAX_BODY_BYTES) throw new MuseWebError('MUSE_REQUEST_TOO_LARGE');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += bytes.length;
    if (size > MAX_BODY_BYTES) throw new MuseWebError('MUSE_REQUEST_TOO_LARGE');
    chunks.push(bytes);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new MuseWebError('MUSE_INVALID_REQUEST'); }
}

/** Token capability is isolated from LDB/account/publishing APIs and pinned to one extension per app run. */
export function createMuseHttpServer(service: MuseWebService, token: string): http.Server {
  let pinnedOrigin: string | null = null;
  const server = http.createServer((req, res) => {
    const origin = req.headers.origin;
    void (async () => {
      const address = server.address();
      const port = address && typeof address === 'object' ? address.port : 0;
      if (req.headers.host !== `127.0.0.1:${port}` || (origin !== undefined && !/^chrome-extension:\/\/[a-p]{32}$/.test(origin))
        || (origin && pinnedOrigin && origin !== pinnedOrigin)) throw new MuseWebError('MUSE_ORIGIN_DENIED');
      if (req.method === 'OPTIONS') { reply(res, 204, null, origin); return; }
      if (!authorized(req.headers.authorization, token)) throw new MuseWebError('MUSE_AUTH_REQUIRED');
      if (origin && !pinnedOrigin) pinnedOrigin = origin;
      if (req.method === 'GET' && req.url === '/v1/status') {
        reply(res, 200, { ok: true, ...service.status() }, origin); return;
      }
      if (req.method !== 'POST' || !['/v1/poll', '/v1/result'].includes(req.url ?? '')) throw new MuseWebError('MUSE_NOT_FOUND');
      const body = await readBody(req);
      if (req.url === '/v1/poll') reply(res, 200, { ok: true, ...service.poll(body) }, origin);
      else { await service.result(body); reply(res, 200, { ok: true }, origin); }
    })().catch((error: unknown) => {
      const safe = error instanceof MuseWebError ? error : new MuseWebError('MUSE_INVALID_REQUEST');
      // Do not reflect a website Origin or raw exceptions (which can include paths or content).
      const allowedOrigin = origin && /^chrome-extension:\/\/[a-p]{32}$/.test(origin) && (!pinnedOrigin || pinnedOrigin === origin) ? origin : undefined;
      reply(res, errorStatus(safe.code), { ok: false, code: safe.code, error: safe.message }, allowedOrigin);
    });
  });
  server.requestTimeout = 30_000;
  server.headersTimeout = 10_000;
  return server;
}
