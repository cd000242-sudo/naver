// [2026-12-08] OpenAI reasoning models can spend the whole output limit on reasoning and hand back an
// empty body with finish_reason=length (field report: output_tokens=4080, reasoning_tokens=4080).
//
// An empty body that stopped on the output cap is a truncation, not a generic empty response: it takes the
// existing "raise the limit once and call the SAME model again" path (OutputTruncatedError). If the retry is
// also empty it still ends as a terminal [OPENAI_REQUEST_FAILED:EMPTY_RESPONSE] — the outer pipeline treats
// that tag as terminal, so it never re-bills — but the message now says why. No other model or vendor is tried.
import { buildOpenAiGenerationFailureMessage } from '../contentErrorDiagnostics.js';
import { OutputTruncatedError, isOutputTruncatedError, isTruncatedFinishReason } from './outputTruncation.js';

/** True for an empty body whose finish reason says the output limit was reached. */
export function isOpenAiEmptyTruncation(text: string, finishReason: unknown, responsesIncompleteReason?: string): boolean {
  if (String(text ?? '').trim()) return false;
  // The Responses API (search models) reports status "incomplete" for every early stop, a content filter included:
  // there only the output cap counts, or a filtered reply would be re-billed and blamed on reasoning.
  if (responsesIncompleteReason !== undefined) return responsesIncompleteReason === 'max_output_tokens';
  return isTruncatedFinishReason('openai', finishReason);
}

/** Empty body + output cap. Subclass of OutputTruncatedError so the existing one-shot retry catches it. */
export class OpenAiEmptyTruncationError extends OutputTruncatedError {
  constructor(
    model: string,
    finishReason: string,
    outputTokens: number,
    /** The original "OpenAI 빈 응답 (finish_reason=…, output_tokens=…, reasoning_tokens=…)" error. */
    readonly emptyResponseError: Error,
  ) {
    super('openai', model, finishReason, '', outputTokens);
    this.name = 'OpenAiEmptyTruncationError';
  }
}

/**
 * Error to throw once the truncation retry is spent (or not allowed). A capped-empty failure becomes the
 * terminal EMPTY_RESPONSE message with the real cause; every other truncation is returned unchanged.
 */
export function finalizeOpenAiTruncation(error: OutputTruncatedError, modelName: string, retried: boolean): Error {
  if (!(error instanceof OpenAiEmptyTruncationError)) return error;
  const message = buildOpenAiGenerationFailureMessage(error.emptyResponseError, modelName, {
    requestCount: retried ? 2 : 1,
    automaticRetryCount: retried ? 1 : 0,
  });
  // Keep the OUTPUT_TRUNCATED code so isOutputTruncatedError() still recognizes it downstream.
  return Object.assign(new Error(message), { code: error.code });
}

/**
 * The "quota exceeded" warning checks the error text for '429'. A truncation message carries
 * "(partial 4294 chars)" and "after 24290 output tokens", which contain 429 and raised a false
 * "claude quota exceeded" warning. Truncation is never a quota error.
 */
export function isQuotaExceededMessage(error: unknown, message: string): boolean {
  if (isOutputTruncatedError(error) || message.includes('OUTPUT_TRUNCATED')) return false;
  return message.includes('429')
    || message.includes('quota')
    || message.includes('limit: 0')
    || message.includes('사용량 초과');
}
