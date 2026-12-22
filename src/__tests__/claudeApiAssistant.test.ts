import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const config = vi.hoisted(() => vi.fn());
const track = vi.hoisted(() => vi.fn());
vi.mock('../configManager.js', () => ({ loadConfig: config }));
vi.mock('../apiUsageTracker.js', () => ({ trackApiUsage: track }));
vi.mock('../agents/chatContext.js', () => ({
  chatContext: {
    addUserMessage: vi.fn(), learnFromQuestion: vi.fn(), addAssistantMessage: vi.fn(),
    getLastMessages: () => [], getContext: () => ({}),
  },
}));
vi.mock('../agents/intentMatcher.js', () => ({ matchIntent: (message: string) => message === '트렌드' ? 'TREND' : 'GENERAL', isAppScopeMessage: () => false }));
vi.mock('../agents/trendAnalyzer.js', () => ({ trendAnalyzer: { getSmartTrends: async () => ({ success: false, keywords: [] }) } }));

const base = { primaryGeminiTextModel: 'claude-opus', claudeApiKey: 'test-key' };
const response = () => new Response(JSON.stringify({
  content: [{ type: 'thinking', thinking: 'private' }, { type: 'text', text: '제목부터 정해요.' }],
  usage: { input_tokens: 13, output_tokens: 21, cache_creation_input_tokens: 3, cache_read_input_tokens: 2 },
}));
const send = vi.fn();

describe('Claude API helper', () => {
  beforeEach(() => {
    vi.stubEnv('GEMINI_API_KEY', '');
    vi.stubEnv('CLAUDE_API_KEY', '');
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    vi.stubGlobal('fetch', send);
    send.mockReset().mockImplementation(async () => response());
    track.mockClear();
    config.mockResolvedValue(base);
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  it('answers without Gemini, on the selected model, counting real usage once', async () => {
    const { MasterAgent } = await import('../agents/masterAgent');
    const r = await new MasterAgent().processMessage('짧은 글의 첫 단계를 알려줘');
    expect(r.response).toBe('제목부터 정해요.');
    expect(r.metadata?.model).toBe('claude-opus-5-6');
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toBe('https://api.anthropic.com/v1/messages');
    const payload = JSON.parse(send.mock.calls[0][1].body);
    expect(payload.model).toBe('claude-opus-5-6');
    expect(payload).not.toHaveProperty('temperature');
    expect(track).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith('claude', {
      model: 'claude-opus-5-6', inputTokens: 13, outputTokens: 21, cacheCreationTokens: 3, cacheReadTokens: 2,
    });
  });

  it('answers a knowledge question on pinned 5.5 and retains the manual on failure', async () => {
    config.mockResolvedValue({ ...base, primaryGeminiTextModel: 'claude-opus-5-5', geminiApiKey: 'unused' });
    const { MasterAgent } = await import('../agents/masterAgent');
    const agent = new MasterAgent();
    const items = [{ title: '검수 기준', content: '원고에서 주제를 고릅니다.' }];
    expect(await agent['answerFromKnowledge']('어디서 고르죠?', items)).toBe('제목부터 정해요.');
    const payload = JSON.parse(send.mock.calls[0][1].body);
    expect(payload.model).toBe('claude-opus-5-5');
    expect(payload.messages[0].content).toContain(items[0].content);
    send.mockResolvedValueOnce(new Response('', { status: 401 }));
    expect(await agent['answerFromKnowledge']('어디서 고르죠?', items)).toBeNull();
    expect(track).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('recommends topics with the selected Claude model when live trends are unavailable', async () => {
    config.mockResolvedValue({ ...base, geminiApiKey: 'unused' });
    send.mockResolvedValue(new Response(JSON.stringify({
      content: [{ type: 'text', text: '[{"keyword":"경주 산책","reason":"주말"}]' }],
      usage: { input_tokens: 9, output_tokens: 11 },
    })));
    const { MasterAgent } = await import('../agents/masterAgent');
    const result = await new MasterAgent().processMessage('트렌드');
    expect(result.response).toContain('경주 산책');
    expect(result.response).toContain('실시간 크롤링 일시 불가');
    expect(result.metadata?.agentChain).toContain('claude-api');
    expect(send).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledTimes(1);
  });

  it('counts only the successful retry if the API declines an optional effort setting', async () => {
    config.mockResolvedValue({ ...base, primaryGeminiTextModel: 'claude-haiku' });
    send.mockResolvedValueOnce(new Response('output_config.effort unsupported', { status: 400 }));
    const { MasterAgent } = await import('../agents/masterAgent');
    const result = await new MasterAgent().processMessage('짧은 글의 첫 단계를 알려줘');
    expect(result.response).toBe('제목부터 정해요.');
    expect(send).toHaveBeenCalledTimes(2);
    expect(track).toHaveBeenCalledTimes(1);
  });

  it('never falls through to a cached Gemini session when settings are unavailable', async () => {
    config.mockResolvedValue({});
    const { MasterAgent } = await import('../agents/masterAgent');
    const agent = new MasterAgent();
    Object.assign(agent, { geminiModel: {}, genAI: {} });
    const otherVendor = vi.spyOn(agent as any, 'generateWithModelFallback').mockRejectedValue(new Error('unexpected Gemini'));
    await (agent as any).processWithGemini('제목 추천');
    expect(otherVendor).not.toHaveBeenCalled();
  });

  it.each([undefined, '', 'enc:unreadable', 'test-key'])('does not use another vendor on missing credentials or a failed call (%s)', async (key) => {
    vi.stubEnv('CLAUDE_API_KEY', 'unused-key');
    config.mockResolvedValue({ ...base, claudeApiKey: key, geminiApiKey: 'unused' });
    send.mockResolvedValue(new Response('', { status: 429 }));
    const { MasterAgent } = await import('../agents/masterAgent');
    const agent = new MasterAgent();
    const otherVendor = vi.spyOn(agent as any, 'generateWithModelFallback');
    const result = await agent.processMessage('짧은 글의 첫 단계를 알려줘');
    expect(result.response).toContain('Claude API');
    expect(send).toHaveBeenCalledTimes(key === 'test-key' ? 1 : 0);
    expect(otherVendor).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
  });
});
