import { describe, expect, it, vi } from 'vitest';
const generate = vi.hoisted(() => vi.fn(async () => 'Muse result'));
vi.mock('../museWeb/index.js', () => ({ generateMuseWebText: generate }));
import { resolveSelectedEngineRoute } from '../main/ipc/paraphraseAnalysisHandlers';

describe('Muse side tasks keep the selected web engine', () => {
  it('uses Muse even with other API keys configured and forwards cancellation', async () => {
    const route = resolveSelectedEngineRoute('muse-web', { openaiApiKey: 'test-only', geminiApiKey: 'test-only' });
    expect(route?.engine).toBe('Muse 웹');
    const signal = new AbortController().signal;
    expect(await route!.callModel('분석', { signal, timeoutMs: 1000 })).toBe('Muse result');
    expect(generate).toHaveBeenCalledWith('분석', expect.objectContaining({ signal: expect.any(AbortSignal), timeoutMs: 1000 }));
  });
});
