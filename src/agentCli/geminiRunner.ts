// agy (Antigravity CLI) runner — headless content generation via the user's Antigravity subscription.
//
// [v2.11.145] Migrated off `gemini` (@google/gemini-cli). Google stopped serving Gemini CLI
// requests for individual accounts on 2026-06-18, so every call failed with
// "IneligibleTierError: This client is no longer supported for Gemini Code Assist for individuals".
// agy authenticates the same Google account through the OS keyring instead.
//
// Invocation: agy --print-timeout <n>s   (prompt on stdin, UTF-8)
//   - stdin is a pipe (non-TTY) here, so agy runs in print mode and writes the answer to stdout.
//     Verified against agy 1.1.5: a piped prompt works without -p/--print.
//   - There is NO JSON-envelope flag (agy 1.1.5 --help). stdout IS the answer, so the envelope
//     parsing step that gemini needed no longer exists.
//   - --print-timeout defaults to 5m, SHORTER than the app's 6m agent deadline. Left implicit,
//     agy would cut long posts off before the caller's own timeout ever fired.
//   - --model replaces gemini's -m.
//
// Measured on agy 1.1.5 with the app's real 13,193-char prompt: exit 0, 52.4s, 4,291 chars of
// clean JSON on stdout, empty stderr.

import { mkdtemp, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { spawnCollect } from './spawnHelper.js';
import { classifyExit } from './parse.js';
import { buildGeminiSubscriptionEnv } from './subscriptionEnv.js';
import { agentCommandName } from './commandName.js';
import { AgentCliError } from './types.js';
import { buildAgentFailureMessage } from './failureMessage.js';
import { resolveAgentRunModel, type AgentTier } from './agentModelDefaults.js';

/** Let agy report its own timeout before spawnCollect SIGKILLs it. */
const PRINT_TIMEOUT_MARGIN_MS = 5_000;
const MIN_PRINT_TIMEOUT_SEC = 30;
/** agy 1.6.4, measured 2026-12-26: "invalid model selection (--model "…"): model … is not recognized as a known model". */
const WITHDRAWN_MODEL = /invalid model selection|not recognized as a known model/i;

export interface GeminiRunOptions {
  /** Provided for API symmetry with codex; agy has no output-schema flag, so it is unused here. */
  schema?: Record<string, unknown>;
  model?: string;
  /** 'light' for short helper calls; picks the default model when none is named. */
  tier?: AgentTier;
  timeoutMs?: number;
  signal?: AbortSignal;
}

function printTimeoutArgs(timeoutMs?: number): string[] {
  if (!timeoutMs || timeoutMs <= 0) return []; // no caller deadline → keep agy's own default
  const seconds = Math.max(
    MIN_PRINT_TIMEOUT_SEC,
    Math.ceil((timeoutMs - PRINT_TIMEOUT_MARGIN_MS) / 1000),
  );
  return ['--print-timeout', `${seconds}s`];
}

/**
 * Run `agy` for a single prompt and return the final response text.
 * Throws AgentCliError on failure (install / login / rate-limit / timeout / empty output).
 */
export async function runGemini(prompt: string, opts: GeminiRunOptions = {}): Promise<string> {
  const { timeoutMs, signal } = opts;
  // [2026-11-17] No model named -> the app default instead of whatever agy would pick.
  const model = resolveAgentRunModel('gemini', opts.model, opts.tier);
  const named = Boolean(String(opts.model ?? '').trim());
  // Throwaway cwd so project context files near the caller's cwd are not auto-discovered.
  const dir = await mkdtemp(join(tmpdir(), 'agentcli-gemini-'));

  try {
    const run = (modelArgs: readonly string[]) => spawnCollect({
      command: agentCommandName('gemini'),
      args: [...printTimeoutArgs(timeoutMs), ...modelArgs],
      provider: 'gemini',
      cwd: dir,
      stdin: prompt,
      timeoutMs,
      signal,
      env: buildGeminiSubscriptionEnv(),
    });
    let res = await run(model ? ['--model', model] : []);
    // agy updates itself and withdraws old names (1.6.1 dropped all of them at once). The refusal comes before a turn runs. A model the
    // PERSON named still stops with a clear message; the app's own default falls back to the model agy itself starts with.
    if (res.code !== 0 && !named && WITHDRAWN_MODEL.test(`${res.stderr}\n${res.stdout}`)) {
      console.warn(`[Agent] Gemini 기본 모델(${model})이 이 버전의 agy 에 없어 agy 가 정한 기본 모델로 다시 실행합니다.`);
      res = await run([]);
    }

    if (res.code !== 0) {
      const code = classifyExit('gemini', res.stderr, res.stdout);
      throw new AgentCliError(
        code,
        'gemini',
        buildAgentFailureMessage('gemini', code, res.stderr || res.stdout),
        (res.stderr || res.stdout || '').slice(0, 800),
      );
    }

    const text = (res.stdout ?? '').trim();
    if (!text) {
      throw new AgentCliError(
        'empty_output',
        'gemini',
        buildAgentFailureMessage('gemini', 'empty_output', res.stderr),
        (res.stderr || '').slice(0, 800),
      );
    }
    return text;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => { /* best-effort cleanup */ });
  }
}
