/**
 * claudeEffortWiring.test.ts
 *
 * Drives the real callClaude (fake SDK, no paid call) and the side-call Claude helper (stubbed fetch).
 * The adaptive-thinking models spend max_tokens on thinking; output_config.effort bounds it, and the request must
 * survive a server that refuses the field.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sdk = vi.hoisted(() => ({ create: vi.fn() }));
const usage = vi.hoisted(() => ({ track: vi.fn() }));

vi.mock('electron', () => ({ ipcMain: { handle: vi.fn() } }));
vi.mock('@anthropic-ai/sdk', () => ({
  default: class FakeAnthropic {
    messages = { create: sdk.create };
  },
}));
// The real config must not decide this test: a machine without a saved Claude key stopped at "API key not set" before
// any request, and a developer PC would have handed its real key to the fake SDK.
vi.mock('../configManager.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  loadConfig: async () => ({ claudeApiKey: 'sk-ant-test-0123456789abcdef0123456789abcdef', primaryGeminiTextModel: '' }),
  applyConfigToEnv: () => undefined,
}));
vi.mock('../apiUsageTracker', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  trackApiUsage: usage.track,
}));

import { callClaude } from '../contentGenerator';
import { resolveSelectedEngineRoute } from '../main/ipc/paraphraseAnalysisHandlers';
import { resetClaudeEffortMemory } from '../content/claudeEffortRequest';
import { isOutputTruncatedError } from '../content/outputTruncation';
import { setActiveGenerationRun } from '../quality/generationRunStore';

const MODEL = 'claude-sonnet-5-5';
const BODY = '{"selectedTitle":"한글 제목","content":"본문입니다"}';

const okReply = () => ({
  content: [{ type: 'thinking', thinking: 'hmm' }, { type: 'text', text: BODY }],
  stop_reason: 'end_turn',
  usage: { input_tokens: 1200, output_tokens: 900 },
});
const truncatedReply = () => ({
  content: [{ type: 'thinking', thinking: 'hmm' }, { type: 'text', text: '한글 일부 본문'.repeat(40) }],
  stop_reason: 'max_tokens',
  usage: { input_tokens: 1200, output_tokens: 16_384 },
});
const effortRefused = () => Object.assign(
  new Error('400 {"type":"error","error":{"type":"invalid_request_error","message":"output_config: Extra inputs are not permitted"}}'),
  { status: 400 },
);
const otherBadRequest = () => Object.assign(
  new Error('400 {"type":"error","error":{"type":"invalid_request_error","message":"max_tokens: Input should be a valid integer"}}'),
  { status: 400 },
);

describe('callClaude — effort, refusal fallback and truncation retry (fake SDK)', () => {
  const savedEnv = { ...process.env };
  let script: Array<() => unknown>;

  const sentBodies = () => sdk.create.mock.calls.map((call) => call[0] as Record<string, any>);
  const run = (modelOverride: string = MODEL) => callClaude('p', 0.9, 2400, undefined, { modelOverride });

  beforeEach(() => {
    process.env.CLAUDE_MIN_INTERVAL_MS = '0';
    resetClaudeEffortMemory();
    usage.track.mockReset();
    sdk.create.mockReset();
    script = [];
    sdk.create.mockImplementation(async () => {
      const next = script.shift();
      if (!next) throw new Error('unexpected extra Claude request');
      const value = next();
      if (value instanceof Error) throw value;
      return value;
    });
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.env = { ...savedEnv };
  });

  it('1. sends output_config.effort=medium (and no thinking field) to an adaptive model', async () => {
    script = [okReply];
    await expect(run()).resolves.toBe(BODY);
    const [body] = sentBodies();
    expect(body.model).toBe(MODEL);
    expect(body.output_config).toEqual({ effort: 'medium' });
    expect(body).not.toHaveProperty('thinking');
    expect(body.max_tokens).toBe(16_384);
  });

  it('1b. never sends effort to an older model, and keeps its temperature', async () => {
    script = [okReply];
    await run('claude-sonnet-4-5');
    const [body] = sentBodies();
    expect(body).not.toHaveProperty('output_config');
    expect(body.temperature).toBe(0.9);
    expect(body.max_tokens).toBe(8192);
  });

  it('2. a server 400 that refuses effort: the same model is asked once more without it, then succeeds', async () => {
    script = [effortRefused, okReply];
    await expect(run()).resolves.toBe(BODY);
    const bodies = sentBodies();
    expect(bodies).toHaveLength(2);
    expect(bodies[0].output_config).toEqual({ effort: 'medium' });
    expect(bodies[1]).not.toHaveProperty('output_config');
    expect(bodies[1].model).toBe(bodies[0].model);
  });

  it('2b. after a refusal the same process does not send effort to that model again', async () => {
    script = [effortRefused, okReply, okReply];
    await run();
    await run();
    const bodies = sentBodies();
    expect(bodies).toHaveLength(3);
    expect(bodies[2]).not.toHaveProperty('output_config');
  });

  it('2c. any other 400 still fails at once, with a single request', async () => {
    script = [otherBadRequest];
    const error = await run().then(() => null, (e: Error) => e);
    expect(String(error?.message)).toContain('Claude API 오류');
    expect(sdk.create).toHaveBeenCalledTimes(1);
  });

  it('3. truncated at max_tokens: one more request to the same model with effort=low, then success', async () => {
    script = [truncatedReply, okReply];
    await expect(run()).resolves.toBe(BODY);
    const bodies = sentBodies();
    expect(bodies).toHaveLength(2);
    expect(bodies[0].output_config).toEqual({ effort: 'medium' });
    expect(bodies[1].output_config).toEqual({ effort: 'low' });
    expect(bodies[1].model).toBe(bodies[0].model);
    expect(bodies[1].max_tokens).toBe(bodies[0].max_tokens);
  });

  // [2026-12-08 review] The run was flagged truncated before the retry, so an article the retry recovered still went to
  // manual review (pipelineIntegrityGate OUTPUT_NOT_TRUNCATED). Only a truncation nothing recovered may flag the run.
  const flaggedRun = () => {
    const updateMeta = vi.fn();
    setActiveGenerationRun({ meta: {}, updateMeta, recordModel: vi.fn(), writeModelOutput: vi.fn() } as never);
    return updateMeta;
  };

  it('3b. a truncation the low-effort retry recovers does not flag the run as truncated', async () => {
    const updateMeta = flaggedRun();
    script = [truncatedReply, okReply];
    try { await expect(run()).resolves.toBe(BODY); } finally { setActiveGenerationRun(null); }
    expect(updateMeta).not.toHaveBeenCalledWith(expect.objectContaining({ outputTruncated: true }));
  });

  it('3c. thinking used the whole budget (no text, stop_reason=max_tokens): same lower-effort retry, not a bare empty-reply error', async () => {
    script = [() => ({ content: [{ type: 'thinking', thinking: 'hmm' }], stop_reason: 'max_tokens', usage: { input_tokens: 1200, output_tokens: 16_384 } }), okReply];
    await expect(run()).resolves.toBe(BODY);
    expect(sentBodies().map((body) => body.output_config)).toEqual([{ effort: 'medium' }, { effort: 'low' }]);
  });

  it('3d. an empty reply that did not hit the cap is still the plain empty-reply error, one request', async () => {
    script = [() => ({ content: [{ type: 'thinking', thinking: 'hmm' }], stop_reason: 'end_turn', usage: { input_tokens: 1200, output_tokens: 300 } })];
    const error = await run().then(() => null, (e: Error) => e);
    expect(isOutputTruncatedError(error)).toBe(false);
    expect(sdk.create).toHaveBeenCalledTimes(1);
  });

  it('4a. truncated twice: only then is the run flagged truncated', async () => {
    const updateMeta = flaggedRun();
    script = [truncatedReply, truncatedReply];
    try { await run().catch(() => undefined); } finally { setActiveGenerationRun(null); }
    expect(updateMeta).toHaveBeenCalledWith(expect.objectContaining({ outputTruncated: true }));
  });
  it('4. truncated twice: OUTPUT_TRUNCATED with the thinking explanation, exactly two requests', async () => {
    script = [truncatedReply, truncatedReply];
    const error = await run().then(() => null, (e: Error) => e);
    expect(isOutputTruncatedError(error)).toBe(true);
    expect(String(error?.message)).toContain('OUTPUT_TRUNCATED');
    expect(String(error?.message)).toContain('생각');
    expect(sdk.create).toHaveBeenCalledTimes(2);
  });

  it('4b. truncated after the server refused effort: no lowering is possible, so no extra request', async () => {
    script = [effortRefused, truncatedReply];
    const error = await run().then(() => null, (e: Error) => e);
    expect(isOutputTruncatedError(error)).toBe(true);
    expect(sdk.create).toHaveBeenCalledTimes(2);
  });

  it('4c. an older model that is truncated fails at once (nothing to lower)', async () => {
    script = [truncatedReply];
    const error = await run('claude-sonnet-4-5').then(() => null, (e: Error) => e);
    expect(isOutputTruncatedError(error)).toBe(true);
    expect(sdk.create).toHaveBeenCalledTimes(1);
  });

  it('5. a truncated (failed) call is still counted in the usage tracker', async () => {
    script = [truncatedReply, truncatedReply];
    await run().then(() => null, () => null);
    expect(usage.track).toHaveBeenCalledTimes(2);
    expect(usage.track.mock.calls.every((call) => call[0] === 'claude' && call[1].outputTokens === 16_384)).toBe(true);
  });

  it('5b. a successful call is counted exactly once', async () => {
    script = [okReply];
    await run();
    expect(usage.track).toHaveBeenCalledTimes(1);
  });

  it('logs the stop reason, output tokens and block kinds of every reply', async () => {
    script = [truncatedReply, okReply];
    await run();
    const logged = vi.mocked(console.log).mock.calls.map((call) => call.join(' ')).join('\n');
    expect(logged).toContain('stop=max_tokens');
    expect(logged).toContain('output_tokens=16384');
    expect(logged).toContain('blocks=[thinking,text]');
  });
});

describe('side-call Claude helper (stubbed fetch)', () => {
  const savedEnv = { ...process.env };
  let fetchMock: ReturnType<typeof vi.fn>;
  let replies: Array<() => unknown>;
  const sentBodies = () => fetchMock.mock.calls.map((call) => JSON.parse(String((call[1] as { body: string }).body)));
  const good = () => ({ ok: true, status: 200, json: async () => ({ content: [{ type: 'text', text: '답' }], stop_reason: 'end_turn' }) });
  const refused = (status: number, text: string) => () => ({ ok: false, status, text: async () => text });
  const call = () => resolveSelectedEngineRoute('claude', { claudeApiKey: 'sk-ant-test-0123456789abcdef0123456789abcdef' })!
    .callModel('질문', { maxTokens: 400 });

  beforeEach(() => {
    resetClaudeEffortMemory();
    replies = [];
    fetchMock = vi.fn(async () => {
      const next = replies.shift();
      if (!next) throw new Error('unexpected extra request');
      return next();
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    process.env = { ...savedEnv };
  });

  it('sends output_config.effort=low to the default (adaptive) side model', async () => {
    replies = [good];
    await expect(call()).resolves.toBe('답');
    const [body] = sentBodies();
    expect(body.model).toBe('claude-haiku-5-5');
    expect(body.output_config).toEqual({ effort: 'low' });
    expect(body.max_tokens).toBe(400);
  });

  it('a 400 that refuses effort: the same request is repeated once without that field', async () => {
    replies = [refused(400, '{"error":{"message":"output_config.effort: Extra inputs are not permitted"}}'), good];
    await expect(call()).resolves.toBe('답');
    const bodies = sentBodies();
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).not.toHaveProperty('output_config');
    expect(bodies[1].model).toBe(bodies[0].model);
    expect(bodies[1].max_tokens).toBe(bodies[0].max_tokens);
  });

  it('any other 400 still fails as before, with a single request', async () => {
    replies = [refused(400, '{"error":{"message":"max_tokens: Input should be a valid integer"}}')];
    await expect(call()).rejects.toThrow('Claude 400');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
