import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { CRAWL_CANCELLED_MESSAGE, onCrawlCancelled, runWithCrawlSignal, throwIfCrawlCancelled } from '../crawler/crawlCancel';
import { gstopClassify } from '../generationStop/stopClassifier';

/** [2026-12-28 라이브] 중지를 누르고 1.6초 뒤에 상품 창이 또 열린 사고 */
describe('중지는 상품을 읽는 창에도 닿는다', () => {
  it('중지 전에는 막지 않고, 중지 뒤에는 새 창을 열지 못한다', async () => {
    const controller = new AbortController();
    const steps: string[] = [];
    const run = runWithCrawlSignal(controller.signal, async () => {
      throwIfCrawlCancelled();
      steps.push('첫 창');
      controller.abort('stop');
      await Promise.resolve();
      try { throwIfCrawlCancelled(); steps.push('둘째 창'); } catch { steps.push('막힘'); }
      return '재료';
    });
    await expect(run).rejects.toThrow(CRAWL_CANCELLED_MESSAGE);
    expect(steps).toEqual(['첫 창', '막힘']);
  });

  it('열려 있던 창은 중지와 함께 한 번만 닫는다', async () => {
    const controller = new AbortController();
    const close = vi.fn();
    const forgotten = vi.fn();
    await runWithCrawlSignal(controller.signal, async () => {
      onCrawlCancelled(close);
      onCrawlCancelled(forgotten)();
      controller.abort();
      controller.abort();
    }).catch(() => undefined);
    expect(close).toHaveBeenCalledTimes(1);
    expect(forgotten).not.toHaveBeenCalled();
  });

  it('중지가 없으면 결과도 오류도 그대로 돌려준다', async () => {
    const { signal } = new AbortController();
    await expect(runWithCrawlSignal(signal, async () => 7)).resolves.toBe(7);
    await expect(runWithCrawlSignal(signal, async () => { throw new Error('원래 오류'); })).rejects.toThrow('원래 오류');
  });

  it('신호 밖에서 부르면 아무 일도 하지 않는다', () => {
    expect(() => throwIfCrawlCancelled()).not.toThrow();
    expect(() => onCrawlCancelled(() => undefined)()).not.toThrow();
  });

  it('중지는 멈춤 창을 띄우지 않는다', () => {
    expect(gstopClassify(new Error(CRAWL_CANCELLED_MESSAGE), 'text', 'agent-claude')).toBeNull();
  });

  it('창을 여는 곳과 글 생성에 이어져 있다', () => {
    const read = (file: string) => readFileSync(path.resolve(__dirname, '..', file), 'utf8');
    expect(read('crawler/crawlerBrowser.ts').match(/throwIfCrawlCancelled\(\);/g)).toHaveLength(3);
    expect(read('crawler/crawlerBrowser.ts')).toContain('onCrawlCancelled(() =>');
    expect(read('main.ts')).toMatch(/runWithCrawlSignal\([\s\S]*runWithCrawlSignal\(/);
  });
});
