import { describe, expect, it } from 'vitest';

import { consumeInOrder, readConcurrency } from '../crawler/textResearch/orderedPrefetch';

const later = <T>(ms: number, value: T): Promise<T> => new Promise((resolve) => setTimeout(() => resolve(value), ms));

describe('consumeInOrder', () => {
  it('loads at most four at once and consumes in list order', async () => {
    let running = 0;
    let peak = 0;
    const seen: number[] = [];
    await consumeInOrder([40, 5, 20, 1, 1, 1, 1, 1, 1], {
      concurrency: 4, lookahead: 8, isFull: () => false, canStart: () => true,
      load: async (ms) => {
        running += 1; peak = Math.max(peak, running);
        await later(ms, null);
        running -= 1;
        return ms;
      },
      consume: (ms) => { seen.push(ms); },
    });
    expect(peak).toBe(4);
    expect(seen).toEqual([40, 5, 20, 1, 1, 1, 1, 1, 1]);
  });

  it('stops consuming at the cap and does not run far ahead', async () => {
    let loads = 0;
    const seen: number[] = [];
    await consumeInOrder(Array.from({ length: 40 }, (_, i) => i), {
      concurrency: 4, lookahead: 8, isFull: () => seen.length >= 3, canStart: () => true,
      load: async (i) => { loads += 1; return later(1, i); },
      consume: (i) => { seen.push(i); },
    });
    expect(seen).toEqual([0, 1, 2]);
    expect(loads).toBeLessThanOrEqual(11);
  });

  it('keeps what was already started when time runs out, and survives a failed load', async () => {
    let allowed = 4;
    const seen: number[] = [];
    await consumeInOrder([0, 1, 2, 3, 4, 5], {
      concurrency: 4, lookahead: 8, isFull: () => false, canStart: () => allowed-- > 0,
      load: async (i) => { if (i === 1) throw new Error('blocked'); return later(2, i); },
      consume: (i) => { seen.push(i); },
    });
    expect(seen).toEqual([0, 2, 3]);
  });
});

describe('readConcurrency', () => {
  it('reads two at a time on a small PC and four on a bigger one', () => {
    expect(readConcurrency(4, 16 * 1024 ** 3)).toBe(2);
    expect(readConcurrency(12, 8 * 1024 ** 3)).toBe(2);
    expect(readConcurrency(12, 16 * 1024 ** 3)).toBe(4);
  });
});
