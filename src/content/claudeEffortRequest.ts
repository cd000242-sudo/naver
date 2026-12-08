// [2026-12-08] Claude adaptive-thinking models (Sonnet 5.5, Opus 5.5, Fable, Haiku 5.5) think by default, and the
// thinking shares max_tokens with the visible body: a field report spent 16,384 output tokens for 4,294 visible
// characters (stop_reason=max_tokens). `output_config.effort` bounds the thinking depth.
//
// The field goes only to those models (older ones answer a 400), never with the `thinking` field (a 400 on 5.5), and
// never as a reason to change model or vendor. If the server still refuses it, the caller repeats the SAME request
// once without it (a 400 is not billed) and this module remembers the refusal for the rest of the process.
import { describeClaudeReplyShape } from '../main/ipc/claudeAnswerText.js';
import { supportsClaudeTemperature } from '../runtime/modelRegistry.js';
import { OutputTruncatedError } from './outputTruncation.js';

export type ClaudeEffort = 'low' | 'medium';

const refusedModels = new Set<string>();
const modelKey = (model: unknown): string => String(model ?? '').trim().toLowerCase();

/** The effort to send, or null: not an adaptive-thinking model, or the server already refused effort for it. */
export function initialClaudeEffort(model: unknown, effort: ClaudeEffort): ClaudeEffort | null {
  return !supportsClaudeTemperature(model) && !refusedModels.has(modelKey(model)) ? effort : null;
}

/** Request-body fragment: spread it into the request. Empty when there is no effort to send. */
export function claudeEffortField(effort: ClaudeEffort | null): { output_config?: { effort: ClaudeEffort } } {
  return effort ? { output_config: { effort } } : {};
}

export function rememberClaudeEffortRejected(model: unknown): void {
  refusedModels.add(modelKey(model));
}

/** Test hook: forget every refusal. */
export function resetClaudeEffortMemory(): void {
  refusedModels.clear();
}

/** True for an HTTP 400 whose text names output_config or effort. Any other 400 is a different problem. */
export function isClaudeEffortRejection(status: unknown, detail: unknown): boolean {
  return Number(status) === 400 && /output_config|effort/i.test(String(detail ?? ''));
}

/** Same check on a thrown SDK error (status + message + parsed body). */
export function isClaudeEffortRejectionError(error: unknown): boolean {
  const failure = error as { status?: unknown; message?: unknown; error?: unknown; response?: { status?: unknown } } | null;
  if (!failure || typeof failure !== 'object') return false;
  let body = '';
  try { body = JSON.stringify(failure.error ?? ''); } catch { /* unserializable body: the message still counts */ }
  return isClaudeEffortRejection(failure.status ?? failure.response?.status, `${String(failure.message ?? '')} ${body}`);
}

/** The effort for the one same-model retry after a max_tokens cut, or null when nothing is left to lower. */
export function effortAfterTruncation(effort: ClaudeEffort | null): ClaudeEffort | null {
  return effort === 'medium' ? 'low' : null;
}

/** The terminal OUTPUT_TRUNCATED error, with the likely cause named. An older model has no thinking to blame. */
export function finalizeClaudeTruncation(error: OutputTruncatedError, effort: ClaudeEffort | null): OutputTruncatedError {
  if (supportsClaudeTemperature(error.model)) return error;
  const tried = effort === 'low'
    ? '생각을 줄여 같은 모델로 1회 다시 불렀지만 또 잘렸습니다.'
    : '생각 깊이를 줄이지 못한 채 잘렸습니다.';
  const failure = new OutputTruncatedError(error.provider, error.model, error.finishReason, error.partialText, error.outputTokens);
  failure.message = `${error.message} — 생각(사고)에 출력 분량을 많이 써서 본문이 잘렸을 수 있습니다. ${tried} 잠시 뒤 다시 시도하거나 다른 모델을 골라 주세요.`;
  return failure;
}

/** One diagnostic line per reply: stop reason, output tokens, block kinds, effort. Never the contents. */
export function describeClaudeResponse(response: unknown, effort: ClaudeEffort | null): string {
  const tokens = (response as { usage?: { output_tokens?: unknown } } | null)?.usage?.output_tokens;
  return `응답 진단: ${describeClaudeReplyShape(response)} output_tokens=${tokens ?? '?'} effort=${effort ?? 'none'}`;
}
