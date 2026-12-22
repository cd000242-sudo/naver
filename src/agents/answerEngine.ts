// The helper follows the writing engine. A Claude API selection never falls through to another vendor.
import { loadConfig } from '../configManager.js';
import { isAgentTextProvider } from '../runtime/modelRegistry.js';

const LOG = '[AnswerEngine]';
/** 채팅 답변은 대기 체감이 크므로 글 생성보다 짧게 끊는다. */
const AGENT_ANSWER_TIMEOUT_MS = 90_000;

export type AnswerEngineKind = 'claude-api' | 'agent-claude' | 'agent-codex' | 'agent-gemini' | 'gemini-api' | 'none';

export interface AnswerEngineSelection {
  kind: AnswerEngineKind;
  /** UI/로그 표기용 이름 */
  label: string;
  model?: string;
  ask?: (prompt: string) => Promise<string | null>;
}

/** 설정의 글 생성 엔진을 그대로 따른다 (별도 도우미 엔진 설정을 만들지 않는다). */
export async function resolveAnswerEngine(): Promise<AnswerEngineSelection> {
  let claudeSelected = false;
  try {
    const config = await loadConfig();
    const textEngine = String((config as any).primaryGeminiTextModel || '').trim();
    if (isAgentTextProvider(textEngine)) {
      const label = textEngine === 'agent-claude'
        ? 'Claude 구독'
        : textEngine === 'agent-codex'
          ? 'ChatGPT 구독'
          : 'Google 구독';
      return { kind: textEngine as AnswerEngineKind, label };
    }
    // Do not use a Gemini credential on a missing key or failed Claude call.
    claudeSelected = textEngine.startsWith('claude-') || textEngine === 'claude' || (!textEngine && config.defaultAiProvider === 'claude');
    if (claudeSelected) {
      const { resolveSelectedEngineRoute } = await import('../main/ipc/paraphraseAnalysisHandlers.js');
      const claudeApiKey = (config.claudeApiKey == null ? [process.env.ANTHROPIC_API_KEY] : [config.claudeApiKey])
        .map(value => value?.trim()).find(value => value && !value.startsWith('enc:'));
      const route = resolveSelectedEngineRoute('claude', { primaryGeminiTextModel: textEngine, claudeApiKey }, { tier: 'quality' });
      const label = 'Claude API';
      if (!route) return { kind: 'claude-api', label };
      return {
        kind: 'claude-api', label, model: route.engine,
        ask: async (prompt) => {
          try {
            const text = await route.callModel(prompt, { timeoutMs: AGENT_ANSWER_TIMEOUT_MS, maxTokens: 4096 });
            return text.trim() || null;
          } catch {
            console.warn(LOG, 'Claude API 답변 실패');
            return null;
          }
        },
      };
    }
    const hasGeminiKey = !!String((config as any).geminiApiKey || '').trim();
    return hasGeminiKey
      ? { kind: 'gemini-api', label: 'Gemini API' }
      : { kind: 'none', label: '없음' };
  } catch (error) {
    if (claudeSelected) return { kind: 'claude-api', label: 'Claude API' };
    console.warn(`${LOG} 설정 로드 실패: ${(error as Error).message}`);
    return { kind: 'none', label: '없음' };
  }
}

/**
 * 구독 CLI로 답변 생성. 실패 시 null.
 * 프롬프트는 Gemini 경로와 동일한 것을 쓴다 — 엔진만 바뀌고 근거·규칙은 같다.
 */
export async function answerWithAgentCli(
  kind: AnswerEngineKind,
  prompt: string,
): Promise<string | null> {
  try {
    if (kind === 'agent-claude') {
      const { runClaude } = await import('../agentCli/claudeRunner.js');
      return (await runClaude(prompt, { tier: 'light', timeoutMs: AGENT_ANSWER_TIMEOUT_MS })).trim() || null;
    }
    if (kind === 'agent-codex') {
      const { runCodex } = await import('../agentCli/codexRunner.js');
      return (await runCodex(prompt, { tier: 'light', timeoutMs: AGENT_ANSWER_TIMEOUT_MS })).trim() || null;
    }
    if (kind === 'agent-gemini') {
      const { runGemini } = await import('../agentCli/geminiRunner.js');
      return (await runGemini(prompt, { timeoutMs: AGENT_ANSWER_TIMEOUT_MS })).trim() || null;
    }
    return null;
  } catch (error) {
    console.warn(`${LOG} ${kind} 답변 실패: ${(error as Error).message}`);
    return null;
  }
}
