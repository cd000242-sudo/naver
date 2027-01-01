import { beforeEach, describe, expect, it, vi } from 'vitest';
import { insertBusinessCard } from '../automation/businessCardTail.js';
import { resolveNaverRunOptions } from '../automation/runOptionsPolicy.js';
import { AutomationService } from '../main/services/AutomationService.js';
import { executePublishing } from '../main/services/BlogExecutor.js';
vi.mock('../main/utils/ipcHelpers.js', () => ({ sendLog: vi.fn(), sendStatus: vi.fn(), sendProgress: vi.fn() }));

const SHOP = { name: '한결타일', phone: '01012345678', serviceArea: 'regional', region: '부산' };

/** Publishes with a stand-in for the browser part, which resolves its options as the real one does and then writes the end of the article. */
async function publish(extra: Record<string, unknown>): Promise<string[]> {
  const pictures: string[] = [];
  const run = vi.fn(async (options: Record<string, unknown>) => {
    const resolved = resolveNaverRunOptions({ runOptions: options as never, defaults: {}, log: vi.fn() });
    await insertBusinessCard(
      { log: () => undefined, delay: async () => undefined, insertBase64ImageAtCursor: async (file) => { pictures.push(file); } },
      { keyboard: { press: async () => undefined } }, resolved, resolved.structuredContent, 'end',
      async (card) => `${card.name} ${card.rows[0].value}`,
    );
    return { success: true, url: 'https://blog.naver.com/blog/124' };
  });
  await executePublishing({ run } as never, { postId: 'p', title: '제목', content: '본문입니다.', ...extra } as never, []);
  expect(run).toHaveBeenCalledTimes(1);
  return pictures;
}

describe('the shop form from the publish button to the editor', () => {
  beforeEach(() => { AutomationService.resetCancelFlag(); });

  it('reaches the end of a shop article as its card', async () => {
    expect(await publish({ contentMode: 'business', businessInfo: SHOP })).toEqual(['한결타일 010-1234-5678']);
  });

  it('adds nothing to an article without a shop', async () => {
    expect(await publish({ contentMode: 'homefeed' })).toEqual([]);
  });
});
