import { describe, it, expect, vi, beforeEach } from 'vitest';
const { code, web, loadConfig } = vi.hoisted(() => ({ code: vi.fn(), web: vi.fn(), loadConfig: vi.fn() }));
vi.mock('../agentCli/museCode.js', () => ({ runMuseCodeText: code }));
vi.mock('../museWeb/index.js', () => ({ generateMuseWebText: web }));
vi.mock('../configManager.js', async importOriginal => ({ ...(await importOriginal<object>()), loadConfig }));
import { generateStructuredContent, generateTitleOnlyPatch } from '../contentGenerator';

const source = {
  sourceType: 'custom_text', title: '책상 정리',
  rawText: '작은 책상에는 자주 쓰는 물건만 두고 책과 화분은 손에 닿기 쉽게 정리한다. '.repeat(12),
  contentMode: 'seo', generator: 'muse-code',
} as const;

beforeEach(() => {
  code.mockReset().mockRejectedValue(new Error('Muse Code 로그인이 필요합니다.'));
  web.mockReset().mockRejectedValue(new Error('Unexpected web request'));
  loadConfig.mockReset().mockResolvedValue({ primaryGeminiTextModel: 'muse-web', costSaverMode: false });
});

describe('Muse Code text routing', () => {
  it('keeps a failed title on the CLI without browser or paid retry', async () => {
    const result = await generateTitleOnlyPatch(source, 'seo', undefined, 'muse-code');
    expect(code).toHaveBeenCalledOnce();
    expect(web).not.toHaveBeenCalled();
    expect(result.selectedTitle).toBeFalsy();
  });

  it('passes the abort signal to the selected CLI for side work and the article', async () => {
    const signal = new AbortController().signal;
    await expect(generateStructuredContent({ ...source, generator: 'muse-web' }, { provider: 'muse-code', signal }))
      .rejects.toThrow('Muse Code 로그인이 필요합니다.');
    expect(code.mock.calls.length).toBeGreaterThanOrEqual(2);
    for (const [, options] of code.mock.calls) expect(options.signal).toBe(signal);
    expect(web).not.toHaveBeenCalled();
  });

  it('rejects photo analysis before submitting to either engine', async () => {
    await expect(generateStructuredContent({ ...source, contentMode: 'image-narrative',
      imageNarrative: { images: [{ buffer: Buffer.from('img'), mimeType: 'image/png' }], provider: 'gemini' },
    })).rejects.toThrow('Muse Code는 사진 분석');
    expect(code).not.toHaveBeenCalled();
    expect(web).not.toHaveBeenCalled();
  });
});
