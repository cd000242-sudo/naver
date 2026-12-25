// Loads several items at once but hands the results over strictly in list order, so every
// order-dependent decision (budgets, caps, numbering) comes out as it did when loading one by one.
import { cpus, totalmem } from 'node:os';

/** Pages read side by side. A read may fall back to its own hidden browser, so a small PC gets two instead of four. */
export function readConcurrency(cores: number = cpus().length, memoryBytes: number = totalmem()): number {
  return cores >= 8 && memoryBytes > 12 * 1024 ** 3 ? 4 : 2;
}

export interface OrderedPrefetchOptions<T, R> {
  readonly concurrency: number;
  /** How far loading may run ahead of consuming; bounds the work thrown away when a cap is reached. */
  readonly lookahead: number;
  /** Nothing more is consumed or started once true. */
  readonly isFull: () => boolean;
  /** False stops new loads; loads already running are still consumed. */
  readonly canStart: () => boolean;
  readonly load: (item: T) => Promise<R>;
  /** Not called for an item whose load failed. */
  readonly consume: (item: T, result: R) => void;
}

type Settled<R> = { readonly ok: true; readonly value: R } | { readonly ok: false };

export async function consumeInOrder<T, R>(items: readonly T[], options: OrderedPrefetchOptions<T, R>): Promise<void> {
  const started: Array<Promise<Settled<R>>> = [];
  let inFlight = 0;
  let consumed = 0;
  const fill = (): void => {
    while (
      started.length < items.length && inFlight < options.concurrency
      && started.length - consumed < options.lookahead && !options.isFull() && options.canStart()
    ) {
      inFlight += 1;
      const item = items[started.length];
      started.push(Promise.resolve()
        .then(() => options.load(item))
        .then((value): Settled<R> => ({ ok: true, value }), (): Settled<R> => ({ ok: false }))
        .finally(() => { inFlight -= 1; fill(); }));
    }
  };

  fill();
  while (consumed < started.length && !options.isFull()) {
    const settled = await started[consumed];
    const item = items[consumed];
    consumed += 1;
    if (settled.ok) {
      try {
        options.consume(item, settled.value);
      } catch {
        // One broken article must not stop the rest.
      }
    }
    fill();
  }
}
