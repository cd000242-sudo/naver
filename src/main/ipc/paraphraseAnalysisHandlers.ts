// paraphraseAnalysisHandlers.ts — stage 1 of the paraphrase chain, main-process side.
//
// 렌더러는 모델을 직접 부르지 못한다. 이 핸들러가 사용자가 고른 엔진으로 원본 글을 읽고
// "왜 떴는가" 분석 JSON을 돌려준다. 실패는 예외가 아니라 success:false 로 나간다 —
// 분석은 보조 단계이고, 페러프레이징은 재료 없이도 계속 가야 한다.

import { ipcMain } from 'electron';
import { trackApiUsage } from '../../apiUsageTracker.js';
import {
  PARAPHRASE_ANALYSIS_SCHEMA,
  analyzeParaphraseSource,
  buildParaphraseUpgradeBrief,
  type ParaphraseAnalysisInput,
} from '../../content/paraphraseSourceAnalysis.js';
import {
  CLAUDE_MODELS,
  GEMINI_TEXT_MODELS,
  OPENAI_TEXT_MODELS,
  resolveTextModelProfileForVendor,
} from '../../runtime/modelRegistry.js';
import { resolveAgentModel } from '../../runtime/agentModelPolicy.js';
import { isOpenAiReasoningModel } from '../../runtime/openaiReasoningFamily.js';
import { buildGeminiModelChain } from '../../contentGeminiModelPolicy.js';
import { describeClaudeReplyShape, pickClaudeAnswerText } from './claudeAnswerText.js';
import {
  claudeEffortField,
  initialClaudeEffort,
  isClaudeEffortRejection,
  rememberClaudeEffortRejected,
  type ClaudeEffort,
} from '../../content/claudeEffortRequest.js';

/**
 * Utility-tier models: cheap models for mechanical side work (paraphrase source
 * analysis, image search-term tweaks). Quality-critical stages (blueprint, fact
 * check, throughline judge, heading repair, issue discipline) must NOT use these —
 * they call resolveSelectedEngineRoute(..., { tier: 'quality' }).
 * [2026-09-22 audit P0] The user selects Terra/Fable but quality stages silently ran
 * on mini/haiku/flash-lite and rewrote the body. Quality tier resolves the user's
 * own primary model for the selected vendor.
 */
const OPENAI_ANALYSIS_MODEL: string = OPENAI_TEXT_MODELS.GPT_41_MINI;
const CLAUDE_ANALYSIS_MODEL: string = CLAUDE_MODELS.HAIKU;
const GEMINI_ANALYSIS_MODEL: string = GEMINI_TEXT_MODELS.FLASH_LITE;
const ANALYSIS_TIMEOUT_MS = 90_000;
const MAX_INPUT_CHARS = 20_000;
// Default output cap for side calls. Callers that need a longer structured answer (the 설계도) pass maxTokens.
const DEFAULT_MAX_OUTPUT_TOKENS = 2048;

export interface AnalysisCallOptions {
  readonly maxTokens?: number;
  readonly signal?: AbortSignal;
  /** Subscription CLIs are far slower than an API call; a caller that can wait says so. */
  readonly timeoutMs?: number;
}

function resolveTimeout(options?: AnalysisCallOptions): number {
  const requested = Number(options?.timeoutMs);
  return Number.isFinite(requested) && requested > 0 ? Math.min(600_000, Math.floor(requested)) : ANALYSIS_TIMEOUT_MS;
}

function resolveMaxTokens(options?: AnalysisCallOptions): number {
  const requested = Number(options?.maxTokens);
  return Number.isFinite(requested) && requested > 0 ? Math.min(16_384, Math.floor(requested)) : DEFAULT_MAX_OUTPUT_TOKENS;
}

export interface ParaphraseAnalysisHandlerDeps {
  loadConfig: () => Promise<Record<string, unknown>>;
}

function requireText(value: unknown, limit: number): string {
  return typeof value === 'string' ? value.slice(0, limit) : '';
}

async function callOpenAi(prompt: string, apiKey: string, options?: AnalysisCallOptions, model: string = OPENAI_ANALYSIS_MODEL): Promise<string> {
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: prompt }],
      // max_completion_tokens: 최신 모델은 max_tokens 를 거부한다 (2026-07 교훈).
      max_completion_tokens: resolveMaxTokens(options),
      // [2026-11-03] gpt-6-luna is a reasoning model: low effort keeps the budget for the answer (empty-reply guard).
      ...(isOpenAiReasoningModel(model) ? { reasoning_effort: 'low' } : {}),
    }),
    signal: options?.signal,
  });
  if (!response.ok) throw new Error(`OpenAI ${response.status}`);
  const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return data.choices?.[0]?.message?.content || '';
}

async function readErrorText(response: Response): Promise<string> {
  try { return await response.text(); } catch { return ''; }
}

async function callClaude(prompt: string, apiKey: string, options?: AnalysisCallOptions, model: string = CLAUDE_ANALYSIS_MODEL): Promise<string> {
  // [2026-12-08] An adaptive-thinking model spends max_tokens on thinking and can return no text at all: low effort keeps the
  //   budget for the answer. A server that refuses the field gets the same request once more without it (a 400 is not billed).
  const send = (effort: ClaudeEffort | null): Promise<Response> => fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: resolveMaxTokens(options),
      ...claudeEffortField(effort),
      messages: [{ role: 'user', content: prompt }],
    }),
    signal: options?.signal,
  });
  const effort = initialClaudeEffort(model, 'low');
  let response = await send(effort);
  if (!response.ok && effort && isClaudeEffortRejection(response.status, await readErrorText(response))) {
    rememberClaudeEffortRejected(model);
    response = await send(null);
  }
  if (!response.ok) throw new Error(`Claude ${response.status}`);
  // [2026-11-27] Every text block, wherever it sits (the first block is not always text). An empty answer is logged
  //   with the block types so the next empty reply names its cause.
  const data = (await response.json()) as unknown;
  // A successful Messages response is billed even if it contains no visible text.
  const usage = (data as { usage?: Record<string, unknown> } | null)?.usage;
  const count = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0;
  trackApiUsage('claude', {
    model,
    inputTokens: count(usage?.input_tokens),
    outputTokens: count(usage?.output_tokens),
    cacheCreationTokens: count(usage?.cache_creation_input_tokens),
    cacheReadTokens: count(usage?.cache_read_input_tokens),
  });
  const text = pickClaudeAnswerText(data);
  if (!text) console.warn(`[SideTask] Claude 응답에 글자가 없습니다 (${describeClaudeReplyShape(data)})`);
  return text;
}

async function callGemini(prompt: string, apiKey: string, model: string, options?: AnalysisCallOptions): Promise<string> {
  const { GoogleGenerativeAI } = await import('@google/generative-ai');
  options?.signal?.throwIfAborted();
  const client = new GoogleGenerativeAI(apiKey);
  const generative = client.getGenerativeModel({
    model,
    generationConfig: { temperature: 0.2, maxOutputTokens: resolveMaxTokens(options) },
  });
  const result = await generative.generateContent(prompt, { signal: options?.signal, timeout: resolveTimeout(options) });
  options?.signal?.throwIfAborted();
  return result.response.text();
}

/** 구독 에이전트(codex/claude/gemini)로 분석. 스키마를 주면 CLI가 JSON을 강제한다. */
async function callAgent(provider: 'codex' | 'claude' | 'gemini', prompt: string): Promise<string> {
  const { generateWithAgent } = await import('../../agentCli/index.js');
  const { createAgentProductPolicyContext } = await import('../../agentCli/productPolicy.js');
  const result = await generateWithAgent(
    { provider, prompt, schema: PARAPHRASE_ANALYSIS_SCHEMA, timeoutMs: ANALYSIS_TIMEOUT_MS },
    createAgentProductPolicyContext({ allowClaudeSubscription: true }),
  );
  return result.json ? JSON.stringify(result.json) : result.text;
}

/** 구독 에이전트로 자유 형식 텍스트 답을 받는다 — 스키마가 분석용이라 다른 보조 작업에는 맞지 않는다. */
async function callAgentText(provider: 'codex' | 'claude' | 'gemini', prompt: string, options?: AnalysisCallOptions, agentTier: 'main' | 'light' = 'main', model?: string): Promise<string> {
  const { generateWithAgent } = await import('../../agentCli/index.js');
  const { createAgentProductPolicyContext } = await import('../../agentCli/productPolicy.js');
  options?.signal?.throwIfAborted();
  const result = await generateWithAgent(
    { provider, prompt, model, tier: agentTier, timeoutMs: resolveTimeout(options), signal: options?.signal },
    createAgentProductPolicyContext({ allowClaudeSubscription: true }),
  );
  options?.signal?.throwIfAborted();
  return result.text;
}

async function callPerplexity(prompt: string, apiKey: string, model: string, options?: AnalysisCallOptions): Promise<string> {
  const response = await fetch('https://api.perplexity.ai/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt }], max_tokens: resolveMaxTokens(options) }),
    signal: options?.signal,
  });
  if (!response.ok) throw new Error(`Perplexity ${response.status}`);
  const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return data.choices?.[0]?.message?.content || '';
}

export interface AnalysisRoute {
  engine: string;
  /** True for the subscription CLIs — callers budget minutes, not seconds. */
  subscription?: boolean;
  /** 'quality' = the user's own primary model; 'utility' = cheap analysis model. */
  tier?: SideCallTier;
  callModel: (prompt: string, options?: AnalysisCallOptions) => Promise<string>;
}

export type SideCallTier = 'quality' | 'utility';

export interface RouteOptions {
  readonly tier?: SideCallTier;
}

/** The model the user actually selected for the vendor (quality tier). null when unresolvable. */
export function resolveQualityTierModel(generator: string, config: Record<string, unknown>): string | null {
  const primary = typeof config.primaryGeminiTextModel === 'string' ? config.primaryGeminiTextModel : '';
  try {
    if (generator === 'openai') return resolveTextModelProfileForVendor(primary, 'openai', 'openai-gpt41').model;
    if (generator === 'claude') return resolveTextModelProfileForVendor(primary, 'claude', 'claude-sonnet').model;
    if (generator === 'gemini') {
      return buildGeminiModelChain({
        primaryGeminiTextModel: primary || undefined,
        geminiModel: typeof config.geminiModel === 'string' ? config.geminiModel : undefined,
      }).primaryModel;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * 사용자가 고른 엔진을 그대로 쓴다. 에이전트면 구독으로(추가 과금 없음), API 키 모드면
 * 설정된 키 중 가장 싼 순서(openai → gemini → claude)로 — factCheckRouter 와 같은 규칙이다.
 * 이건 사용자가 고른 *본문 생성* 엔진을 몰래 바꾸는 폴백이 아니라, 보조 분석 단계의 경로다.
 */
/** [2026-08-29] URL 모드에서도 같은 라우팅을 쓰려고 export 한다 — 엔진 선택 규칙을 한 곳에 둔다. */
export function resolveRoute(generator: string, config: Record<string, unknown>): AnalysisRoute | null {
  // [2026-09-03 사장님] 예전엔 API 모드에서 "키 있는 순서(openai → gemini → claude)" 로 골랐다 — 사용자가 Gemini 를
  //   골랐어도 OpenAI 키가 있으면 OpenAI 로 갔다. 이제 고른 엔진 그대로만 간다 (아래 resolveSelectedEngineRoute).
  return resolveSelectedEngineRoute(generator, config);
}

/**
 * [2026-09-03 사장님] 보조 호출(소제목 보정 등)은 사용자가 고른 엔진 *그대로* 간다.
 * resolveRoute 와 달리 키가 있는 다른 벤더로 건너가지 않는다 — 고른 엔진의 키가 없으면 null 이고
 * 호출 측은 그 단계를 건너뛴다(조용한 폴백 금지). 에이전트면 그 구독 CLI, API 키 모드면 그 벤더의
 * 키와 그 벤더의 저비용 모델. 원래 소제목 보정기가 OpenAI 저비용 모델로 박혀 있던 것을 고친 자리.
 */
export function resolveSelectedEngineRoute(
  generator: string, config: Record<string, unknown>, routeOptions: RouteOptions = {},
): AnalysisRoute | null {
  const route = resolveEngineRoute(generator, config, routeOptions);
  if (!route) return null;
  return { ...route, async callModel(prompt, options) {
    options?.signal?.throwIfAborted();
    const controller = new AbortController();
    let rejectCancelled: (reason: unknown) => void = () => {};
    const cancelled = new Promise<never>((_, reject) => { rejectCancelled = reject; });
    const stop = (reason: unknown) => { controller.abort(reason); rejectCancelled(reason); };
    const abort = () => stop(options?.signal?.reason ?? Error('ANALYSIS_CANCELLED'));
    options?.signal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(() => stop(Error('ANALYSIS_TIMEOUT')), resolveTimeout(options));
    try {
      const result = await Promise.race([Promise.resolve().then(() => {
        controller.signal.throwIfAborted();
        return route.callModel(prompt, { ...options, signal: controller.signal });
      }), cancelled]);
      controller.signal.throwIfAborted();
      return result;
    } finally {
      clearTimeout(timer); options?.signal?.removeEventListener('abort', abort);
    }
  } };
}

function resolveEngineRoute(
  generator: string,
  config: Record<string, unknown>,
  routeOptions: RouteOptions = {},
): AnalysisRoute | null {
  const key = (name: string): string => (typeof config[name] === 'string' ? (config[name] as string).trim() : '');
  const tier: SideCallTier = routeOptions.tier === 'quality' ? 'quality' : 'utility';
  const qualityModel = tier === 'quality' ? resolveQualityTierModel(generator, config) : null;
  if (generator === 'muse-code') return {
    engine: 'Muse Code', subscription: true, tier,
    callModel: async (prompt, options) => {
      const { runMuseCodeText } = await import('../../agentCli/museCode.js');
      return runMuseCodeText(prompt, { signal: options?.signal, timeoutMs: resolveTimeout(options) });
    },
  };
  if (generator === 'muse-web') return {
    engine: 'Muse 웹', subscription: true, tier,
    callModel: async (prompt, options) => {
      const { generateMuseWebText } = await import('../../museWeb/index.js');
      return generateMuseWebText(prompt, { signal: options?.signal, timeoutMs: resolveTimeout(options) });
    },
  };
  // [2026-12-26] Calls that touch the article run on the model the person picked for the agent, like the article itself.
  //   Without this a person who chose Sonnet still spent the Opus allowance on every blueprint and desk edit.
  const agentModel = tier === 'quality' ? resolveAgentModel(generator, config) : undefined;
  const agentTier = tier === 'quality' ? 'main' : 'light';
  if (generator === 'agent-codex') return { engine: 'codex(구독)', subscription: true, tier, callModel: (p, o) => callAgentText('codex', p, o, agentTier, agentModel) };
  if (generator === 'agent-claude') return { engine: 'claude(구독)', subscription: true, tier, callModel: (p, o) => callAgentText('claude', p, o, agentTier, agentModel) };
  if (generator === 'agent-gemini') return { engine: 'gemini(구독)', subscription: true, tier, callModel: (p, o) => callAgentText('gemini', p, o, agentTier, agentModel) };
  if (generator === 'openai') {
    const openaiKey = key('openaiApiKey');
    const model = qualityModel || OPENAI_ANALYSIS_MODEL;
    return openaiKey ? { engine: model, tier, callModel: (p, o) => callOpenAi(p, openaiKey, o, model) } : null;
  }
  if (generator === 'gemini') {
    const geminiKey = key('geminiApiKey');
    if (!geminiKey) return null;
    const model = qualityModel || key('geminiModel') || GEMINI_ANALYSIS_MODEL;
    return { engine: model, tier, callModel: (p, o) => callGemini(p, geminiKey, model, o) };
  }
  if (generator === 'claude') {
    const claudeKey = key('claudeApiKey');
    const model = qualityModel || CLAUDE_ANALYSIS_MODEL;
    return claudeKey ? { engine: model, tier, callModel: (p, o) => callClaude(p, claudeKey, o, model) } : null;
  }
  if (generator === 'perplexity') {
    const perplexityKey = key('perplexityApiKey');
    if (!perplexityKey) return null;
    const model = key('perplexityModel') || 'sonar';
    return { engine: model, tier, callModel: (p, o) => callPerplexity(p, perplexityKey, model, o) };
  }
  return null;
}

export function registerParaphraseAnalysisHandlers(deps: ParaphraseAnalysisHandlerDeps): void {
  ipcMain.handle('paraphrase:analyzeSource', async (_event, payload: unknown) => {
    try {
      const source = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
      const input: ParaphraseAnalysisInput = {
        title: requireText(source.title, 300),
        body: requireText(source.body, MAX_INPUT_CHARS),
        hashtags: requireText(source.hashtags, 500) || undefined,
      };
      if (!input.body.trim()) return { success: false, reason: 'empty_body' };

      const config = await deps.loadConfig();
      const route = resolveRoute(requireText(source.generator, 40), config);
      if (!route) return { success: false, reason: 'no_engine' };

      const started = Date.now();
      const analysis = await analyzeParaphraseSource({ callModel: route.callModel }, input);
      if (!analysis) return { success: false, reason: 'unparsable', engine: route.engine };

      // 브리프까지 여기서 만든다 — 렌더러가 메인 프로세스 모듈을 import 하지 않게 하려는 것.
      return {
        success: true,
        analysis,
        brief: buildParaphraseUpgradeBrief(analysis),
        engine: route.engine,
        durationMs: Date.now() - started,
      };
    } catch (error) {
      return { success: false, reason: 'error', message: (error as Error)?.message };
    }
  });
}
