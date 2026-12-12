import { beforeEach, describe, expect, it, vi } from 'vitest';
const generate = vi.hoisted(() => vi.fn());
const generateCli = vi.hoisted(() => vi.fn());
const loadConfig = vi.hoisted(() => vi.fn());
const aggregate = vi.hoisted(() => vi.fn());
vi.mock('../museWeb/index.js', () => ({ generateMuseWebText: generate }));
vi.mock('../configManager.js', async original => ({ ...(await original<typeof import('../configManager.js')>()), loadConfig }));
vi.mock('../agentCli/index.js', () => ({ generateWithAgent: generateCli }));
vi.mock('../imageNarrative/inferenceAggregator/aggregator', () => ({ aggregateInferences: aggregate }));
import { generateStructuredContent, generateTitleOnlyPatch } from '../contentGenerator.js';

beforeEach(() => {
  generate.mockReset().mockRejectedValue(new Error('MUSE_WEB_REACHED'));
  generateCli.mockReset();
  loadConfig.mockReset().mockResolvedValue({ primaryGeminiTextModel: 'muse-web' });
  aggregate.mockReset();
});

describe('Muse text dispatch', () => {
  it('never resubmits a failed Muse title request when cost saving is disabled', async () => {
    loadConfig.mockResolvedValue({ primaryGeminiTextModel: 'muse-web', costSaverMode: false });
    generate.mockRejectedValue(new Error('MUSE_TIMEOUT_AFTER_ACCEPTED'));
    const result = await generateTitleOnlyPatch({ sourceType: 'custom_text', title: '책상 정리', rawText: '작은 책상을 정리하는 방법입니다.', contentMode: 'seo', generator: 'muse-web' }, 'seo', undefined, 'muse-web');
    expect(result).toEqual({});
    expect(generate).toHaveBeenCalledTimes(1);
    expect(generateCli).not.toHaveBeenCalled();
  });
  it('submits to Muse, forwards cancellation and never enters the CLI/API fallback', async () => {
    const signal = new AbortController().signal;
    await expect(generateStructuredContent({ sourceType: 'custom_text', rawText: '작은 책상을 편하게 쓰는 방법과 정리 순서에 관한 블로그 원문입니다.', contentMode: 'seo', generator: 'muse-web' }, { signal }))
      .rejects.toThrow('MUSE_WEB_REACHED');
    expect(generate).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ signal }));
    expect(generateCli).not.toHaveBeenCalled();
  });

  it('rejects unsupported image analysis before it can spend another API account', async () => {
    await expect(generateStructuredContent({ sourceType: 'custom_text', rawText: '사진 분석', contentMode: 'image-narrative', generator: 'muse-web', imageNarrative: { images: [{ buffer: Buffer.from('img'), mimeType: 'image/png' }], provider: 'gemini' } }))
      .rejects.toThrow('Muse 웹은 사진 분석');
    expect(aggregate).not.toHaveBeenCalled();
    expect(generateCli).not.toHaveBeenCalled();
  });

  it('uses explicit Muse override and the same cancellation signal for blueprint side calls', async () => {
    const signal = new AbortController().signal;
    await expect(generateStructuredContent({ sourceType: 'custom_text', rawText: '작은 책상에는 자주 쓰는 물건만 두고 책과 화분은 손에 닿기 쉽게 정리한다. '.repeat(12), contentMode: 'seo', generator: 'gemini' }, { provider: 'muse-web', signal }))
      .rejects.toThrow('MUSE_WEB_REACHED');
    expect(generate.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(generate.mock.calls.every(call => call[1]?.signal === signal)).toBe(true);
    expect(generateCli).not.toHaveBeenCalled();
  });
});
