import sharp from 'sharp';
import { MUSE_MAX_IMAGE_BYTES, MuseWebError, type MuseClientState, type MuseImage } from './types.js';

export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new MuseWebError('MUSE_INVALID_REQUEST');
  return value as Record<string, unknown>;
}
export function clientIdOf(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{8,128}$/.test(value)) throw new MuseWebError('MUSE_INVALID_REQUEST');
  return value;
}
export function pollInput(value: unknown): { clientId: string; state: MuseClientState } {
  const data = record(value);
  const clientId = clientIdOf(data.clientId);
  if (!['ready', 'login-required', 'busy'].includes(String(data.state))) throw new MuseWebError('MUSE_INVALID_REQUEST');
  return { clientId, state: data.state as MuseClientState };
}
export function validateMuseText(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || Buffer.byteLength(value, 'utf8') > 1024 * 1024) {
    throw new MuseWebError('MUSE_INVALID_RESULT');
  }
  return value;
}
function matchesSignature(bytes: Buffer, mime: string): boolean {
  if (mime === 'image/png') return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mime === 'image/jpeg') return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  return mime === 'image/webp' && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
}
export async function validateMuseImage(value: unknown): Promise<MuseImage> {
  const fail = () => new MuseWebError('MUSE_INVALID_RESULT');
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw fail();
  const { base64, mimeType } = value as Record<string, unknown>;
  if (typeof base64 !== 'string' || typeof mimeType !== 'string' || base64.length > Math.ceil(MUSE_MAX_IMAGE_BYTES / 3) * 4
    || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64)) throw fail();
  const bytes = Buffer.from(base64, 'base64');
  if (!bytes.length || bytes.length > MUSE_MAX_IMAGE_BYTES || !matchesSignature(bytes, mimeType)) throw fail();
  try {
    const options = { limitInputPixels: 32_000_000, failOn: 'warning' as const };
    const metadata = await sharp(bytes, options).metadata();
    if (!metadata.width || !metadata.height || (metadata.pages ?? 1) !== 1) throw fail();
    await sharp(bytes, options).raw().toBuffer();
    return { bytes, mimeType };
  } catch { throw fail(); }
}
