import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { TrendKeyword } from '../agents/trendAnalyzer';

const trends = vi.hoisted(() => vi.fn());
vi.mock('../configManager.js', () => ({ loadConfig: async () => ({}) }));
vi.mock('../agents/trendAnalyzer.js', () => ({ trendAnalyzer: { getSmartTrends: trends } }));
vi.mock('../agents/intentMatcher.js', () => ({ matchIntent: () => 'TREND' }));
vi.mock('../agents/chatContext.js', () => ({
  chatContext: { addUserMessage: vi.fn(), learnFromQuestion: vi.fn(), addAssistantMessage: vi.fn() },
}));

async function render(keywords: TrendKeyword[]) {
  const { masterAgent } = await import('../agents/masterAgent');
  trends.mockResolvedValue({ success: true, keywords, dataSource: ['test'] });
  return (await masterAgent.processMessage('실시간 트렌드')).response;
}

describe('트렌드 지표 표시', () => {
  beforeAll(() => { vi.stubEnv('GEMINI_API_KEY', ''); });
  afterAll(() => { vi.unstubAllEnvs(); });

  it('shows measured search counts even without document data, and distinguishes zero from missing', async () => {
    const text = await render([
      { keyword: '인물', searchVolume: 12345 },
      { keyword: '방송', searchVolume: 0 },
      { keyword: '무대', documentCount: 34 },
    ]);
    expect(text).toContain('검색량: 12,345');
    expect(text).toContain('검색량: 0');
    expect(text).toContain('검색량: 조회불가 | 문서량: 34');
    expect(text).not.toMatch(/블루오션|황금비율|트래픽/);
  });

  it('displays the measured ratio and its interpretation alongside opportunity rows', async () => {
    const text = await render([{ keyword: '인물', searchVolume: 30, documentCount: 10, goldenRatio: 3, isBlueOcean: true }]);
    expect(text).toContain('검색량: 30 | 문서량: 10 | 황금비율: 3');
    expect(text).toContain('황금비율 해석');
  });
});
