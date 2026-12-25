// Calls that touch the article follow the model the person picked for the agent; small helper calls keep the light default.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { generateWithAgent } = vi.hoisted(() => ({ generateWithAgent: vi.fn(async (_request: Record<string, unknown>) => ({ text: 'ok', durationMs: 1 })) }));
vi.mock('electron', () => ({ ipcMain: { handle: vi.fn() } }));
vi.mock('../agentCli/index.js', () => ({ generateWithAgent }));

import { resolveSelectedEngineRoute } from '../main/ipc/paraphraseAnalysisHandlers';

const config = { agentClaudeModel: 'claude-sonnet-5-6', agentCodexModel: 'gpt-6-luna' };
const sent = () => generateWithAgent.mock.calls[0]?.[0];
beforeEach(() => generateWithAgent.mockClear());

describe('side calls and the picked agent model', () => {
  it('uses the picked model for the stages that touch the article', async () => {
    await resolveSelectedEngineRoute('agent-claude', config, { tier: 'quality' })!.callModel('봐 주세요');
    expect(sent()).toMatchObject({ provider: 'claude', model: 'claude-sonnet-5-6', tier: 'main' });
  });

  it('leaves the app default in place when nothing is picked, and for the small helper calls', async () => {
    await resolveSelectedEngineRoute('agent-claude', {}, { tier: 'quality' })!.callModel('봐 주세요');
    expect(sent()?.model).toBeUndefined();
    generateWithAgent.mockClear();
    await resolveSelectedEngineRoute('agent-codex', config)!.callModel('골라 주세요');
    expect(sent()).toMatchObject({ provider: 'codex', tier: 'light' });
    expect(sent()?.model).toBeUndefined();
  });
});
