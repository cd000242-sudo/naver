import { randomUUID } from 'crypto';
import { MUSE_HEARTBEAT_TTL_MS, MuseWebError, type MuseGenerateOptions, type MuseImage, type MuseJob,
  type MuseJobKind, type MusePollResult, type MuseWebStatus, type MuseClientState } from './types.js';
import { clientIdOf, pollInput, record, validateMuseImage, validateMuseText } from './validation.js';

interface Client { id: string; state: MuseClientState; lastSeenAt: number }
interface Pending {
  job: MuseJob; clientId: string; claimed: boolean; completing: boolean;
  resolve: (value: string | MuseImage) => void; reject: (error: MuseWebError) => void;
  cleanup: () => void;
}

/** A claim is never retried: reconnects cannot spend credits twice for the same app request. */
export class MuseWebService {
  private client: Client | null = null;
  private pending: Pending | null = null;
  private cancelled: { clientId: string; id: string } | null = null;
  constructor(private readonly now: () => number = Date.now) {}

  status(): MuseWebStatus {
    const fresh = this.client && this.now() - this.client.lastSeenAt <= MUSE_HEARTBEAT_TTL_MS;
    return { state: this.pending ? 'busy' : fresh ? this.client!.state : 'disconnected',
      lastSeenAt: this.client?.lastSeenAt ?? null, ...(this.pending ? { activeJobId: this.pending.job.id } : {}) };
  }
  poll(input: unknown): MusePollResult {
    const next = pollInput(input);
    const occupied = this.client && this.client.id !== next.clientId
      && (this.pending || this.now() - this.client.lastSeenAt <= MUSE_HEARTBEAT_TTL_MS);
    if (occupied) return { job: null };
    this.client = { id: next.clientId, state: next.state, lastSeenAt: this.now() };
    if (this.cancelled?.clientId === next.clientId) {
      const cancelJobId = this.cancelled.id;
      this.cancelled = null;
      return { job: null, cancelJobId };
    }
    const current = this.pending;
    if (!current || current.claimed || next.state !== 'ready' || current.clientId !== next.clientId) return { job: null };
    this.pending = { ...current, claimed: true };
    return { job: { ...current.job } };
  }
  async generate(kind: MuseJobKind, prompt: string, options: MuseGenerateOptions = {}): Promise<string | MuseImage> {
    this.validateRequest(prompt, options);
    const id = randomUUID();
    const job = { id, kind, prompt, beginMarker: `BLN_MUSE_BEGIN_${id}`, endMarker: `BLN_MUSE_END_${id}` };
    return new Promise((resolve, reject) => {
      const abort = () => this.cancel(id, 'MUSE_CANCELLED');
      const timer = setTimeout(() => this.cancel(id, 'MUSE_TIMEOUT'), options.timeoutMs ?? 600_000);
      const cleanup = () => { clearTimeout(timer); options.signal?.removeEventListener('abort', abort); };
      this.pending = { job, clientId: this.client!.id, claimed: false, completing: false, resolve, reject, cleanup };
      options.signal?.addEventListener('abort', abort, { once: true });
      if (options.signal?.aborted) abort();
    });
  }
  private validateRequest(prompt: string, options: MuseGenerateOptions): void {
    if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 100_000
      || (options.timeoutMs !== undefined && (!Number.isFinite(options.timeoutMs) || options.timeoutMs <= 0 || options.timeoutMs > 1_800_000))) {
      throw new MuseWebError('MUSE_INVALID_REQUEST');
    }
    if (options.signal?.aborted) throw new MuseWebError('MUSE_CANCELLED');
    const state = this.status().state;
    if (state === 'busy') throw new MuseWebError('MUSE_BUSY');
    if (state === 'login-required') throw new MuseWebError('MUSE_LOGIN_REQUIRED');
    if (state !== 'ready') throw new MuseWebError('MUSE_NOT_CONNECTED');
  }
  async result(input: unknown): Promise<void> {
    const data = record(input);
    const clientId = clientIdOf(data.clientId);
    const current = this.pending;
    if (!current || !current.claimed || current.completing || current.clientId !== clientId || current.job.id !== data.id) {
      throw new MuseWebError('MUSE_STALE_RESULT');
    }
    if (data.error !== undefined) { this.finishError(current, new MuseWebError('MUSE_GENERATION_FAILED')); return; }
    this.pending = { ...current, completing: true };
    try {
      const value = current.job.kind === 'text' ? validateMuseText(data.text) : await validateMuseImage(data.image);
      if (this.pending?.job.id !== current.job.id) throw new MuseWebError('MUSE_STALE_RESULT');
      this.pending = null;
      current.cleanup();
      if (this.client) this.client = { ...this.client, state: 'ready' };
      current.resolve(value);
    } catch (error) {
      if (this.pending?.job.id === current.job.id) this.pending = { ...current, completing: false };
      throw error;
    }
  }
  private finishError(current: Pending, error: MuseWebError): void {
    this.pending = null;
    current.cleanup();
    current.reject(error);
  }
  private cancel(id: string, code: 'MUSE_CANCELLED' | 'MUSE_TIMEOUT'): void {
    const current = this.pending;
    if (!current || current.job.id !== id) return;
    if (current.claimed) this.cancelled = { clientId: current.clientId, id };
    this.finishError(current, new MuseWebError(code));
  }
  close(): void {
    if (this.pending) this.cancel(this.pending.job.id, 'MUSE_CANCELLED');
    this.client = null;
    this.cancelled = null;
  }
}
