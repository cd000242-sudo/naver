// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildBodyProbes, collectPrePublishStats, DuplicateArticleError } from '../automation/prePublishAssertion';

const body = Array.from({ length: 13 }, (_, i) =>
  `산책길 ${i + 1}번째로 만난 풍경에는 ${35 + i}개의 작은 등불이 걸려 있었어요.`).join(' ');
const probes = buildBodyProbes(body);
const frame = { evaluate: async (read: Function, args: unknown) => read(args) } as any;
const paragraph = '<div class="se-component se-component-text"><div class="se-module-text" contenteditable="true">' +
  '<p class="se-text-paragraph">' + body + '</p></div></div>';
const photo = '<div class="se-component se-module-image"><img class="se-image-resource"></div>';

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return new DOMRect(0, 0, 800, this.closest('[hidden]') ? 0 : 90);
  });
});
afterEach(() => { document.body.replaceChildren(); vi.restoreAllMocks(); });

describe('SmartEditor single article verification before publish', () => {
  it('blocks the real repeated text after an image even if component collection de-duplicates it', async () => {
    document.body.innerHTML = '<article class="se-components-wrap">' + paragraph + photo + paragraph + '</article>';
    expect(probes.length).toBeGreaterThanOrEqual(3);
    await expect(collectPrePublishStats(frame, undefined, probes)).rejects.toBeInstanceOf(DuplicateArticleError);
  });
  it('reads one visible editor root and excludes previews, duplicate parent nodes and hidden graphics', async () => {
    document.body.innerHTML = '<div class="se-main-container">' + paragraph +
      '<article class="se-components-wrap">' + paragraph + photo + '<div class="se-component se-component-table"><table></table></div>' +
      '<div class="se-component se-oglink"><div class="se-module-oglink"></div></div><img class="se-image-resource" hidden>' +
      '<p class="se-text-paragraph"><span class="se-placeholder">도움말</span></p></article></div>' +
      '<article class="se-components-wrap" hidden>' + paragraph.repeat(3) + '</article>';
    const stats = await collectPrePublishStats(frame, undefined, probes);
    expect(stats).toMatchObject({ imageCount: 1, tableCount: 1, linkCardCount: 1 });
    expect(stats.bodyCandidateChars?.componentText).toBe(body.length);
  });
  it('can still read a plain editable when the document shell has not loaded', async () => {
    document.body.innerHTML = '<div contenteditable="true">' + body + '</div>' +
      '<header><div contenteditable="true">제외</div></header><button contenteditable="true">제외</button>';
    expect((await collectPrePublishStats(frame, undefined, probes)).bodyText).toBe(body);
  });
});
