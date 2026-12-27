/**
 * Posts nobody is watching (daily publishing, multi-account runs of the main process) are written like the ones made with the button
 * (2026-12-26). They had stayed on the long instruction because only the button's handler set `agentHarmony`.
 *
 * The session is switched on only where the one-page instruction is used, so every other mode and engine keeps what it did before.
 * The independent title review of the daily pipeline stays as it is.
 */
import { resolveAgentHarmonyFlag, resolveAgentHarmonyRequest } from '../agentHarmony/harmonyRuntime.js';
import { resolveCompactMode, type CompactSource } from './compactSelect.js';

export function writesLikeTheButton(
  source: CompactSource & { readonly contentMode?: string },
  provider: string,
  config: { readonly agentHarmonyMode?: unknown; readonly compactPromptMode?: unknown } | null | undefined,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const mode = String(source.contentMode || '');
  const harmony = resolveAgentHarmonyRequest({ flag: resolveAgentHarmonyFlag(config, env), provider, isV3Prompt: false, mode, compact: true });
  // Thin material is searched for first (searchStudy), as with the button.
  return resolveCompactMode({ harmony, provider, mode, source, config, env, beforeStudy: true }) !== null;
}
