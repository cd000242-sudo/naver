/**
 * claudeEffortRequest.test.ts
 *
 * Field report (2026-12-08): "[Claude] OUTPUT_TRUNCATED (stop_reason=max_tokens, 4294자)" after 16,384 output tokens and
 * 110 seconds. The adaptive-thinking models think by default and the thinking shares max_tokens with the body.
 * These tests pin the pure decisions: when output_config.effort is sent, what counts as the server refusing it,
 * and when a truncated reply may be asked again.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { OutputTruncatedError, isOutputTruncatedError } from '../content/outputTruncation';
import {
  claudeEffortField,
  describeClaudeResponse,
  effortAfterTruncation,
  finalizeClaudeTruncation,
  initialClaudeEffort,
  isClaudeEffortRejection,
  isClaudeEffortRejectionError,
  rememberClaudeEffortRejected,
  resetClaudeEffortMemory,
} from '../content/claudeEffortRequest';
import { CLAUDE_MODELS } from '../runtime/textModelConstants';

const ADAPTIVE_MODELS = ['claude-fable-5-1', 'claude-opus-5-6', 'claude-sonnet-5-5', 'claude-haiku-5-5'];

describe('initialClaudeEffort', () => {
  beforeEach(() => resetClaudeEffortMemory());

  it('is sent for every adaptive-thinking model the app offers', () => {
    expect(new Set(Object.values(CLAUDE_MODELS))).toEqual(new Set(ADAPTIVE_MODELS));
    for (const model of ADAPTIVE_MODELS) {
      expect(initialClaudeEffort(model, 'medium')).toBe('medium');
      expect(initialClaudeEffort(model, 'low')).toBe('low');
    }
  });

  it('is never sent to older models (they answer a 400) or to unknown names', () => {
    for (const model of ['claude-sonnet-4-5', 'claude-haiku-4-5', 'claude-3-5-sonnet-20241022', 'gpt-6.1-terra', '', undefined]) {
      expect(initialClaudeEffort(model, 'medium')).toBeNull();
    }
  });

  it('stops being sent to a model the server already refused it for, and only to that model', () => {
    rememberClaudeEffortRejected('claude-sonnet-5-5');
    expect(initialClaudeEffort('claude-sonnet-5-5', 'medium')).toBeNull();
    expect(initialClaudeEffort('claude-opus-5-6', 'medium')).toBe('medium');
    expect(initialClaudeEffort('claude-opus-5-5', 'medium')).toBe('medium');
    resetClaudeEffortMemory();
    expect(initialClaudeEffort('claude-sonnet-5-5', 'medium')).toBe('medium');
  });
});

describe('claudeEffortField', () => {
  it('puts effort inside the top-level output_config, and nothing at all when there is no effort', () => {
    expect(claudeEffortField('medium')).toEqual({ output_config: { effort: 'medium' } });
    expect(claudeEffortField('low')).toEqual({ output_config: { effort: 'low' } });
    expect(claudeEffortField(null)).toEqual({});
  });

  it('never carries the thinking field (a 400 on Sonnet 5.5 / Opus 5.5 / Fable)', () => {
    expect(Object.keys(claudeEffortField('medium'))).toEqual(['output_config']);
  });
});

describe('isClaudeEffortRejection', () => {
  it('is true for a 400 whose text names output_config or effort', () => {
    expect(isClaudeEffortRejection(400, 'output_config: Extra inputs are not permitted')).toBe(true);
    expect(isClaudeEffortRejection(400, '{"error":{"message":"output_config.effort: unsupported value"}}')).toBe(true);
    expect(isClaudeEffortRejection(400, 'This model does not support the EFFORT parameter')).toBe(true);
  });

  it('is false for any other 400, and for non-400 statuses even when the text matches', () => {
    expect(isClaudeEffortRejection(400, 'max_tokens: 99999 > 16384, which is the maximum allowed')).toBe(false);
    expect(isClaudeEffortRejection(400, 'Your credit balance is too low')).toBe(false);
    expect(isClaudeEffortRejection(401, 'output_config effort')).toBe(false);
    expect(isClaudeEffortRejection(429, 'output_config effort')).toBe(false);
    expect(isClaudeEffortRejection(500, 'output_config effort')).toBe(false);
    expect(isClaudeEffortRejection(undefined, 'output_config effort')).toBe(false);
    expect(isClaudeEffortRejection(400, undefined)).toBe(false);
  });
});

describe('isClaudeEffortRejectionError (SDK error objects)', () => {
  const sdkError = (status: unknown, message: string, body?: unknown) =>
    Object.assign(new Error(message), { status, ...(body === undefined ? {} : { error: body }) });

  it('reads the status and the text from the SDK error', () => {
    expect(isClaudeEffortRejectionError(sdkError(400, '400 output_config: Extra inputs are not permitted'))).toBe(true);
    expect(isClaudeEffortRejectionError(sdkError(400, '400 invalid_request_error', { error: { message: 'output_config.effort not allowed' } }))).toBe(true);
  });

  it('is false for other failures', () => {
    expect(isClaudeEffortRejectionError(sdkError(400, '400 max_tokens too large'))).toBe(false);
    expect(isClaudeEffortRejectionError(sdkError(401, '401 effort'))).toBe(false);
    expect(isClaudeEffortRejectionError(new Error('socket hang up'))).toBe(false);
    expect(isClaudeEffortRejectionError(null)).toBe(false);
  });
});

describe('effortAfterTruncation', () => {
  it('lowers medium to low exactly once; a low, refused or absent effort has nothing left to lower', () => {
    expect(effortAfterTruncation('medium')).toBe('low');
    expect(effortAfterTruncation('low')).toBeNull();
    expect(effortAfterTruncation(null)).toBeNull();
  });
});

describe('finalizeClaudeTruncation', () => {
  const truncated = () => new OutputTruncatedError('claude', 'claude-sonnet-5-5', 'max_tokens', 'x'.repeat(4294), 16_384);

  it('keeps the OUTPUT_TRUNCATED error and adds the thinking explanation for an adaptive model', () => {
    const failure = finalizeClaudeTruncation(truncated(), 'low');
    expect(failure).toBeInstanceOf(OutputTruncatedError);
    expect(isOutputTruncatedError(failure)).toBe(true);
    expect(failure.message).toContain('OUTPUT_TRUNCATED: claude/claude-sonnet-5-5 stopped at max_tokens');
    expect(failure.message).toContain('생각');
    expect(failure.message).toContain('다시');
  });

  it('says the retry already happened only when effort had been lowered', () => {
    expect(finalizeClaudeTruncation(truncated(), 'low').message).toContain('1회 다시 불렀');
    expect(finalizeClaudeTruncation(truncated(), 'medium').message).not.toContain('1회 다시 불렀');
    expect(finalizeClaudeTruncation(truncated(), null).message).toContain('생각');
  });

  it('leaves an older model alone: nothing was thinking there', () => {
    const legacy = new OutputTruncatedError('claude', 'claude-sonnet-4-5', 'max_tokens', 'x'.repeat(100), 8192);
    expect(finalizeClaudeTruncation(legacy, null)).toBe(legacy);
  });
});

describe('describeClaudeResponse', () => {
  it('names the stop reason, the output tokens, the block kinds and the effort (never their contents)', () => {
    const line = describeClaudeResponse({
      stop_reason: 'max_tokens',
      usage: { output_tokens: 16_384 },
      content: [{ type: 'thinking', thinking: 'secret reasoning' }, { type: 'text', text: '본문' }],
    }, 'medium');
    expect(line).toContain('stop=max_tokens');
    expect(line).toContain('output_tokens=16384');
    expect(line).toContain('blocks=[thinking,text]');
    expect(line).toContain('effort=medium');
    expect(line).not.toContain('secret reasoning');
  });

  it('survives a reply with no usage and no effort', () => {
    const line = describeClaudeResponse({ content: [] }, null);
    expect(line).toContain('output_tokens=?');
    expect(line).toContain('effort=none');
  });
});
