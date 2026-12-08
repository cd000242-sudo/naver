/**
 * openaiReasoningBudgetWiring.test.ts
 *
 * Field report (2026-12-08): "the API key is correct, why does it keep failing?"
 *   [OPENAI_REQUEST_FAILED:EMPTY_RESPONSE] OpenAI 빈 응답
 *   (finish_reason=length, output_tokens=4080, reasoning_tokens=4080)   — 4 of 14 body requests.
 *
 * Root cause: the reasoning-model check was `startsWith('gpt-5')`. After the 11/03 rename to gpt-6.x it was
 * false, the +12,000 reasoning headroom was dropped, and reasoning ate the whole 4,080-token limit.
 *
 * These tests drive the real callOpenAI with a stubbed fetch (no paid call) and pin the surrounding wiring.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

vi.mock('../configManager', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../configManager')>();
  return {
    ...actual,
    loadConfig: vi.fn(async () => ({ openaiApiKey: 'sk-test-0123456789abcdef0123', primaryGeminiTextModel: '' })),
    applyConfigToEnv: vi.fn(),
  };
});
vi.mock('../apiUsageTracker', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiUsageTracker')>();
  return { ...actual, trackApiUsage: vi.fn() };
});

// The real config must not decide this test: a machine without a saved OpenAI key (the macOS / CI runner) stopped at
// "API key not set" before any request, and a developer PC would have handed its real key to the stubbed fetch.
const TEST_OPENAI_KEY = 'sk-test-0123456789abcdef0123456789abcdef';
vi.mock('../configManager.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  loadConfig: async () => ({ openaiApiKey: 'sk-test-0123456789abcdef0123456789abcdef' }),
  applyConfigToEnv: () => undefined,
}));
import { callOpenAI } from '../contentGenerator';
import { openaiRpmThrottler } from '../utils/openaiRpmThrottler';
import { OutputTruncatedError } from '../content/outputTruncation';
import {
  OpenAiEmptyTruncationError,
  finalizeOpenAiTruncation,
  isOpenAiEmptyTruncation,
  isQuotaExceededMessage,
} from '../content/openaiEmptyTruncation';
import { OPENAI_TEXT_MODELS } from '../runtime/textModelConstants';
import { setActiveGenerationRun } from '../quality/generationRunStore';

const ROOT = path.resolve(__dirname, '..');
const generatorSrc = fs.readFileSync(path.join(ROOT, 'contentGenerator.ts'), 'utf-8');

type Reply = { content: string; finish: string; completion: number; reasoning: number };

function chatResponse(reply: Reply) {
  const payload = {
    choices: [{ message: { content: reply.content }, finish_reason: reply.finish }],
    usage: {
      prompt_tokens: 1200,
      completion_tokens: reply.completion,
      completion_tokens_details: { reasoning_tokens: reply.reasoning },
    },
  };
  return { ok: true, status: 200, headers: new Headers(), text: async () => JSON.stringify(payload) };
}

const EMPTY_CAPPED = (completion: number): Reply => ({ content: '', finish: 'length', completion, reasoning: completion });
const GOOD: Reply = { content: '{"selectedTitle":"ok"}', finish: 'stop', completion: 900, reasoning: 300 };

describe('callOpenAI — reasoning budget and capped-empty recovery (stubbed fetch)', () => {
  const savedEnv = { ...process.env };
  let fetchMock: ReturnType<typeof vi.fn>;
  let throttleSpy: ReturnType<typeof vi.spyOn>;
  let replies: Reply[];

  const sentBodies = () => fetchMock.mock.calls.map((call) => JSON.parse(String((call[1] as any).body)));

  beforeEach(() => {
    process.env.OPENAI_DIAGNOSTICS = '0';
    delete process.env.OPENAI_MIN_INTERVAL_MS;
    replies = [];
    fetchMock = vi.fn(async () => {
      const next = replies.shift();
      if (!next) throw new Error('unexpected extra OpenAI request');
      return chatResponse(next);
    });
    vi.stubGlobal('fetch', fetchMock);
    throttleSpy = vi.spyOn(openaiRpmThrottler, 'throttle').mockResolvedValue(undefined);
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    process.env = { ...savedEnv };
  });

  it('sends the reasoning headroom for gpt-6.x (the old gpt-5 prefix check dropped it)', async () => {
    replies = [GOOD];
    await callOpenAI('p', 0.7, 2400, undefined, { modelOverride: OPENAI_TEXT_MODELS.TERRA });
    expect(JSON.stringify((fetchMock.mock.calls[0][1] as any).headers)).toContain(TEST_OPENAI_KEY); // the stubbed config key, never a real one
    expect(sentBodies()[0].max_completion_tokens).toBeGreaterThanOrEqual(16_000);
  });

  // [2026-12-08 review] The run was flagged truncated before the raised-limit retry, so an article the retry recovered
  // still went to manual review. Only a truncation nothing recovered may flag the run.
  it('a cut-off body the raised-limit retry recovers does not flag the run; a second cut-off does', async () => {
    const CUT: Reply = { content: '{"selectedTitle":"잘린', finish: 'length', completion: 16080, reasoning: 300 };
    const updateMeta = vi.fn();
    const fakeRun = { meta: {}, updateMeta, recordModel: vi.fn(), writeModelOutput: vi.fn() } as never;
    setActiveGenerationRun(fakeRun);
    try {
      replies = [CUT, GOOD];
      await expect(callOpenAI('p', 0.7, 2400, undefined, { modelOverride: OPENAI_TEXT_MODELS.TERRA })).resolves.toBe(GOOD.content);
      expect(updateMeta).not.toHaveBeenCalledWith(expect.objectContaining({ outputTruncated: true }));
      replies = [CUT, CUT];
      await callOpenAI('p', 0.7, 2400, undefined, { modelOverride: OPENAI_TEXT_MODELS.TERRA }).catch(() => undefined);
      expect(updateMeta).toHaveBeenCalledWith(expect.objectContaining({ outputTruncated: true }));
    } finally {
      setActiveGenerationRun(null);
    }
  });
  it('keeps the plain 4080 limit for a non-reasoning model', async () => {
    replies = [GOOD];
    await callOpenAI('p', 0.7, 2400, undefined, { modelOverride: 'gpt-4o' });
    expect(sentBodies()[0].max_completion_tokens).toBe(4080);
  });

  it('empty body + finish_reason=length: one same-model retry with a raised limit, then success', async () => {
    replies = [EMPTY_CAPPED(16_080), GOOD];
    const text = await callOpenAI('p', 0.7, 2400, undefined, { modelOverride: OPENAI_TEXT_MODELS.TERRA });

    expect(text).toBe(GOOD.content);
    const bodies = sentBodies();
    expect(bodies).toHaveLength(2);
    expect(bodies[1].model).toBe(bodies[0].model);
    expect(bodies[1].max_completion_tokens).toBeGreaterThan(bodies[0].max_completion_tokens);
  });

  it('empty + length twice: fails after exactly two same-model requests and names the cause', async () => {
    replies = [EMPTY_CAPPED(16_080), EMPTY_CAPPED(24_120)];
    const failure = callOpenAI('p', 0.7, 2400, undefined, { modelOverride: OPENAI_TEXT_MODELS.TERRA });
    const error = await failure.then(() => null, (e: Error) => e);

    expect(error).toBeInstanceOf(Error);
    const message = String(error?.message);
    // Same terminal tag as before, so the outer pipeline still never re-bills this request.
    expect(message).toMatch(/^\[OPENAI_REQUEST_FAILED:EMPTY_RESPONSE\]/);
    expect(message).toContain('생각');
    expect(message).toContain('본문');
    expect(message).toContain('다시 시도');
    expect(message).toContain('다른 모델');
    expect(message).toContain('요청 2회');
    expect(message).toContain('자동 재호출 1회');
    expect(message).toContain(OPENAI_TEXT_MODELS.TERRA);
    const bodies = sentBodies();
    expect(bodies).toHaveLength(2);
    expect(new Set(bodies.map((b) => b.model))).toEqual(new Set([OPENAI_TEXT_MODELS.TERRA]));
  });

  it('an empty body that did NOT hit the limit is still a plain EMPTY_RESPONSE with no retry', async () => {
    replies = [{ content: '', finish: 'stop', completion: 10, reasoning: 0 }];
    const error = await callOpenAI('p', 0.7, 2400, undefined, { modelOverride: OPENAI_TEXT_MODELS.TERRA })
      .then(() => null, (e: Error) => e);

    expect(String(error?.message)).toMatch(/^\[OPENAI_REQUEST_FAILED:EMPTY_RESPONSE\]/);
    expect(String(error?.message)).not.toContain('생각');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('spaces calls by the plain output budget: body 15s, small helper 8s (headroom must not push it to 20s)', async () => {
    replies = [GOOD, GOOD];
    await callOpenAI('p', 0.7, 2400, undefined, { modelOverride: OPENAI_TEXT_MODELS.TERRA });
    await callOpenAI('p', 0.7, 450, undefined, { modelOverride: OPENAI_TEXT_MODELS.TERRA });

    expect(throttleSpy.mock.calls.map((call) => call[0])).toEqual([15_000, 8_000]);
    // ...while the request limit itself did get the headroom.
    expect(sentBodies().map((b) => b.max_completion_tokens)).toEqual([16_080, 12_810]);
  });
});

describe('isOpenAiEmptyTruncation', () => {
  it('is true only for an empty body that stopped on the output cap', () => {
    expect(isOpenAiEmptyTruncation('', 'length')).toBe(true);
    expect(isOpenAiEmptyTruncation('', 'incomplete')).toBe(true); // Responses API
    expect(isOpenAiEmptyTruncation('', 'max_output_tokens')).toBe(true);
    expect(isOpenAiEmptyTruncation('', 'stop')).toBe(false);
    expect(isOpenAiEmptyTruncation('', 'unknown')).toBe(false);
    expect(isOpenAiEmptyTruncation('{"a":1}', 'length')).toBe(false); // non-empty goes through the existing path
  });
});

describe('finalizeOpenAiTruncation', () => {
  const empty = () => new OpenAiEmptyTruncationError(
    'gpt-6.1-terra',
    'length',
    24_120,
    Object.assign(new Error('OpenAI 빈 응답 (finish_reason=length, output_tokens=24120, reasoning_tokens=24120)'), {
      status: 200,
      code: 'empty_response',
    }),
  );

  it('is still an OutputTruncatedError so the existing one-shot raised-limit retry catches it', () => {
    expect(empty()).toBeInstanceOf(OutputTruncatedError);
    expect(empty().partialText).toBe('');
  });

  it('turns a capped-empty failure into the terminal EMPTY_RESPONSE message that states the cause', () => {
    const failure = finalizeOpenAiTruncation(empty(), 'gpt-6.1-terra', true);
    expect(failure.message).toMatch(/^\[OPENAI_REQUEST_FAILED:EMPTY_RESPONSE\]/);
    expect(failure.message).toContain('생각');
    expect(failure.message).toContain('요청 2회');
    expect(failure.message).toContain('자동 재호출 1회');
    expect(failure.message).toContain('reasoning_tokens=24120');
    expect((failure as { code?: string }).code).toBe('OUTPUT_TRUNCATED');
  });

  it('reports one request / no automatic retry when the retry was not used', () => {
    const failure = finalizeOpenAiTruncation(empty(), 'gpt-6.1-terra', false);
    expect(failure.message).toContain('요청 1회');
    expect(failure.message).toContain('자동 재호출 0회');
  });

  it('leaves a truncated non-empty body untouched', () => {
    const partial = new OutputTruncatedError('openai', 'gpt-6.1-terra', 'length', '{"selectedTitle":"…', 4080);
    expect(finalizeOpenAiTruncation(partial, 'gpt-6.1-terra', true)).toBe(partial);
  });
});

describe('isQuotaExceededMessage — truncation errors are not quota errors', () => {
  it('ignores the digits in "(partial 4294 chars)" that contain 429', () => {
    const truncated = new OutputTruncatedError('claude', 'claude-sonnet-5-5', 'max_tokens', 'x'.repeat(4294), 16_384);
    expect(truncated.message).toContain('429');
    expect(isQuotaExceededMessage(truncated, truncated.message)).toBe(false);
  });

  it('ignores a message-only OUTPUT_TRUNCATED text and a capped-empty terminal failure', () => {
    expect(isQuotaExceededMessage(new Error('x'), 'OUTPUT_TRUNCATED: gemini/x stopped (partial 4294 chars)')).toBe(false);
    const finalized = finalizeOpenAiTruncation(
      new OpenAiEmptyTruncationError('gpt-6.1-terra', 'length', 24_290, Object.assign(
        new Error('OpenAI 빈 응답 (finish_reason=length, output_tokens=24290, reasoning_tokens=24290)'),
        { status: 200, code: 'empty_response' },
      )),
      'gpt-6.1-terra',
      true,
    );
    expect(isQuotaExceededMessage(finalized, finalized.message)).toBe(false);
  });

  it('still flags real quota / 429 errors', () => {
    expect(isQuotaExceededMessage(new Error('x'), '429 Too Many Requests')).toBe(true);
    expect(isQuotaExceededMessage(new Error('x'), 'You exceeded your current quota')).toBe(true);
    expect(isQuotaExceededMessage(new Error('x'), 'limit: 0')).toBe(true);
    expect(isQuotaExceededMessage(new Error('x'), '무료 사용량 초과')).toBe(true);
    expect(isQuotaExceededMessage(new Error('x'), 'socket hang up')).toBe(false);
  });
});

describe('contentGenerator wiring', () => {
  // Boolean form on purpose: a failing toMatch would dump the whole 9.7K-line source into the report.
  const has = (re: RegExp): boolean => re.test(generatorSrc);

  it('no longer decides the reasoning headroom by the gpt-5 name prefix', () => {
    expect(has(/startsWith\('gpt-5'\)/)).toBe(false);
    expect(has(/usesReasoningModel\s*=\s*modelsToTry\.some\(\(m\) => isOpenAiReasoningModel\(m\)\)/)).toBe(true);
  });

  it('spaces calls by the plain output budget and sends the padded limit separately', () => {
    expect(has(/const maxCompletionTokens = getOpenAiMaxCompletionTokens\(minChars\);/)).toBe(true);
    expect(has(/openaiRpmThrottler\.throttle\(getOpenAiMinIntervalMs\(modelName, maxCompletionTokens\), signal\)/)).toBe(true);
    expect(has(/max_completion_tokens: maxCompletionTokensRequested/)).toBe(true);
    expect(has(/maxOutputTokens: maxCompletionTokensRequested/)).toBe(true);
  });

  it('routes a capped-empty body into the existing same-model truncation retry', () => {
    expect(has(/isOpenAiEmptyTruncation\(text, finishReason, isSearchModel \?/)).toBe(true);
    expect(has(/throw finalizeOpenAiTruncation\(error, modelName, truncationRetryUsed\)/)).toBe(true);
  });

  it('keeps the truncation text out of the quota warning', () => {
    expect(has(/if \(isQuotaExceededMessage\(apiError, errorMsg\)\)/)).toBe(true);
    expect(has(/if \(errorMsg\.includes\('429'\) \|\| errorMsg\.includes\('quota'\)/)).toBe(false);
  });

  it('rewrites the homefeed title with the same corrected category the body prompt used', () => {
    expect(has(/generateTitleOnlyPatch\(\s*source,\s*'homefeed',\s*resolvePromptCategoryHint\(source, 'homefeed'\),/)).toBe(true);
    expect(has(/generateTitleOnlyPatch\(\s*source,\s*'homefeed',\s*source\.categoryHint/)).toBe(false);
  });
});

// [2026-12-08 review] Responses API (search models): status "incomplete" covers a content filter too — only the output cap is a truncation.
describe('empty body on the Responses API', () => {
  it('counts as truncation only when the incomplete reason is the output cap', async () => {
    const { isOpenAiEmptyTruncation } = await import('../content/openaiEmptyTruncation.js');
    expect(isOpenAiEmptyTruncation('', 'incomplete', 'max_output_tokens')).toBe(true);
    expect(isOpenAiEmptyTruncation('', 'incomplete', 'content_filter')).toBe(false);
    expect(isOpenAiEmptyTruncation('', 'incomplete', '')).toBe(false);
    expect(isOpenAiEmptyTruncation('', 'length')).toBe(true);
    expect(isOpenAiEmptyTruncation('본문', 'length')).toBe(false);
  });
});
