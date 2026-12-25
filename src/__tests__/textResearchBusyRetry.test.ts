import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { askAgainWhenBusy } from '../crawler/textResearch/askAgainWhenBusy.js';

describe('search refused by the per-second limit', () => {
  it('asks once more and returns the second answer', async () => {
    const ask = vi.fn().mockResolvedValueOnce({ status: 429 }).mockResolvedValueOnce({ status: 200 });
    expect(await askAgainWhenBusy(ask, 1)).toEqual({ status: 200 });
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('gives up after the second refusal and never repeats other answers', async () => {
    const busy = vi.fn().mockResolvedValue({ status: 429 });
    expect(await askAgainWhenBusy(busy, 1)).toEqual({ status: 429 });
    expect(busy).toHaveBeenCalledTimes(2);
    const denied = vi.fn().mockResolvedValue({ status: 401 });
    await askAgainWhenBusy(denied, 1);
    expect(denied).toHaveBeenCalledTimes(1);
  });

  it('is what the writing search goes through', () => {
    const source = readFileSync(new URL('../sourceAssembler.ts', import.meta.url), 'utf8');
    expect(source).toMatch(/const response = await askAgainWhenBusy\(\(\) => naverSearchResponse\(\s*searchType/);
  });
});
