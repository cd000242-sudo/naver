export type SelectableTextProvider =
  | 'gemini'
  | 'openai'
  | 'claude'
  | 'perplexity'
  | 'agent-codex'
  | 'agent-claude'
  | 'agent-gemini'
  | 'muse-code'
  | 'muse-web';

export interface SafeTextModelSelection {
  readonly model: string;
  readonly provider: SelectableTextProvider;
}

export interface PersistedTextModelMigration {
  readonly changed: boolean;
  readonly selection: SafeTextModelSelection;
  readonly config: Readonly<Record<string, unknown>>;
}

type AgentStatusProvider = 'codex' | 'claude' | 'gemini';

const SAFE_SEMVER = '(\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?(?:\\+[0-9A-Za-z.-]+)?)';
const SAFE_CODEX_VERSION = new RegExp(`^Codex CLI ${SAFE_SEMVER}$`, 'i');
const SAFE_CLAUDE_VERSION = new RegExp(`^Claude Code ${SAFE_SEMVER}$`, 'i');
const SAFE_GEMINI_VERSION = new RegExp(`^Gemini CLI ${SAFE_SEMVER}$`, 'i');
const SAFE_BARE_VERSION = new RegExp(`^v?${SAFE_SEMVER}$`, 'i');

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

/** Accept both settings selectors and version-pinned Claude API IDs, never a CLI provider. */
export function isClaudeApiTextSelector(model: string): boolean {
  return /^claude-(?:haiku|sonnet|opus|fable)(?:-\d+)*$/.test(model);
}

function modelToProvider(model: string): SelectableTextProvider {
  if (model === 'muse-web') return model;
  if (model === 'muse-code') return model;
  if (model === 'agent-codex' || model === 'agent-claude' || model === 'agent-gemini') return model;
  if (model === 'perplexity-sonar') return 'perplexity';
  if (
    model === 'openai-gpt4o'
    || model === 'openai-gpt4o-mini'
    || model === 'openai-gpt41'
    || model === 'openai-gpt4o-search'
    || model === 'openai-gpt6-astra'
  ) return 'openai';
  if (isClaudeApiTextSelector(model)) return 'claude';
  return 'gemini';
}

/** Preserve the user's selected text engine; readiness is checked at generation time. */
export function resolveTextModelSelection(
  selectedModel: string | undefined,
  _claudeApiKey: string | undefined,
  _claudeSubscriptionDisabled: boolean,
): SafeTextModelSelection {
  const model = selectedModel || DEFAULT_GEMINI_MODEL;
  return Object.freeze({ model, provider: modelToProvider(model) });
}

/**
 * Normalize the current selection without rewriting a saved Claude Code route.
 * Opening settings must never silently replace the user's chosen provider.
 */
export function resolvePersistedTextModelConfig(
  config: Readonly<Record<string, unknown>>,
  _claudeSubscriptionDisabled: boolean,
): PersistedTextModelMigration {
  const selectedModel = typeof config.primaryGeminiTextModel === 'string'
    ? config.primaryGeminiTextModel
    : undefined;
  const claudeApiKey = typeof config.claudeApiKey === 'string'
    ? config.claudeApiKey
    : undefined;
  const persistedProvider = typeof config.defaultAiProvider === 'string'
    ? config.defaultAiProvider
    : undefined;
  const selection = resolveTextModelSelection(
    selectedModel,
    claudeApiKey,
    false,
  );
  const changed = selectedModel !== undefined
    && persistedProvider !== undefined
    && persistedProvider !== selection.provider;
  if (!changed) return Object.freeze({ changed: false, selection, config });

  const synchronizedConfig = Object.freeze({
    ...config,
    primaryGeminiTextModel: selection.model,
    defaultAiProvider: selection.provider,
  });
  return Object.freeze({ changed: true, selection, config: synchronizedConfig });
}

/** Renderer-side defense for legacy or compromised status payloads. */
export function formatAgentVersionLabel(
  provider: AgentStatusProvider,
  version: unknown,
): string {
  const fallback = provider === 'codex' ? 'Codex CLI' : provider === 'gemini' ? 'Gemini CLI' : 'Claude Code';
  if (typeof version !== 'string' || version.length > 80 || /[\r\n]/.test(version)) return fallback;
  const trimmed = version.trim();
  const canonicalPattern = provider === 'codex'
    ? SAFE_CODEX_VERSION
    : provider === 'gemini'
      ? SAFE_GEMINI_VERSION
      : SAFE_CLAUDE_VERSION;
  const canonical = trimmed.match(canonicalPattern);
  if (canonical?.[1]) return `${fallback} ${canonical[1]}`;
  const bare = trimmed.match(SAFE_BARE_VERSION);
  return bare?.[1] ? `${fallback} ${bare[1]}` : fallback;
}
