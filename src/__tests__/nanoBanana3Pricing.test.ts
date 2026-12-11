import { describe, expect, it, vi } from 'vitest';
vi.mock('../configManager.js', () => ({ loadConfig: vi.fn(), saveConfig: vi.fn() }));
import { estimateImageCostUSD, estimateTextCostUSD } from '../apiUsageTracker';

describe('Nano Banana 3 standard 1K image output estimate', () => {
  it.each(['gemini-nano-banana-3', 'gemini-nano-banana-2.1'])('counts image output for %s', model => {
    expect(estimateImageCostUSD('gemini', model, 1)).toBeCloseTo(0.0336);
    expect(estimateImageCostUSD('gemini', model, 6)).toBeCloseTo(0.2016);
    expect(estimateImageCostUSD('gemini', model, 0)).toBe(0);
  });
  it('preserves unrelated text token billing', () => {
    expect(estimateTextCostUSD('gemini', { model: 'gemini-2.5-flash', inputTokens: 1000000 })).toBe(0.3);
  });
});
