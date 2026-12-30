import { describe, expect, it } from 'vitest';
import { isShopArticle } from '../renderer/modules/photoKindPicker.js';

/** [2026-12-30] The shop's card belongs under the shop's own articles only. */
describe('whose article it is', () => {
  it.each(['work', 'promo'])('photos of the shop (%s) make it the shop\'s in any mode', (kind) => {
    for (const mode of ['business', 'seo', undefined]) expect(isShopArticle(kind, mode)).toBe(true);
  });

  it.each(['travel', 'food', 'cafe', 'lodging', 'daily', 'review'])('%s photos never do, also while the shop mode is on', (kind) => {
    for (const mode of ['business', 'homefeed']) expect(isShopArticle(kind, mode)).toBe(false);
  });

  it('goes by the mode without photos', () => {
    expect(isShopArticle(undefined, 'business')).toBe(true);
    expect(isShopArticle(undefined, 'homefeed')).toBe(false);
  });
});
