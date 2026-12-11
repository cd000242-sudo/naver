import { describe, expect, it, vi } from 'vitest';
const get = vi.hoisted(() => vi.fn());
vi.mock('axios', () => ({ default: { get } }));
import { diagnoseGeminiAccess } from '../image/geminiAutoRecovery';

describe('Nano Banana model diagnostics', () => {
  it('classifies Banana model names as image models without an image suffix', async () => {
    get.mockResolvedValue({ data: { models: ['gemini-nano-banana-3', 'gemini-nano-banana-2.1', 'gemini-text-example']
      .map(name => ({ name: `models/${name}`, supportedGenerationMethods: ['generateContent'] })) } });
    const result = await diagnoseGeminiAccess('test-key');
    expect(result.success).toBe(true);
    expect(result.imageModels).toEqual(['gemini-nano-banana-3', 'gemini-nano-banana-2.1']);
    expect(result.textModels).toEqual(['gemini-text-example']);
    expect(result.appUsedModels).toContainEqual({ id: 'gemini-nano-banana-3', available: true });
  });
});
