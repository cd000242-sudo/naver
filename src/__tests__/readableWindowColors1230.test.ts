/**
 * [2026-12-30] Windows whose text could not be read (owner's report: the business info form).
 *
 * The theme sheets repaint inline text colors for a light card. A window that kept its own navy gradient got dark text
 * on navy; a window whose card did turn white kept its white text. Both came from literal colors in inline styles, so
 * these windows now use the theme tokens, and this file keeps the literals out.
 */
import { describe, expect, it } from 'vitest';
import { read } from './helpers/themeNaverModalShared.js';

const html = read('public/index.html');
const DARK_GRADIENT = /background(?:-image)?:\s*linear-gradient\(\s*\d+deg,\s*(?:#[0-2][0-9a-f][0-2][0-9a-f][0-4][0-9a-f]\b|rgba\(\s*[0-3]?\d,\s*[0-4]?\d,\s*[0-5]?\d,\s*0?\.9\d*\))/i;
const PALE_TEXT = /(?<![-\w])color:\s*(?:#(?:f8fafc|f1f5f9|a7f3d0|6ee7b7|bfdbfe|fecaca)\b|rgba\(255,\s*255,\s*255,\s*0?\.\d+\))/i;

/** From the element with this id to the next anchor. */
const windowOf = (id: string, until: string) => {
  const from = html.indexOf(`id="${id}"`);
  const to = html.indexOf(until, from + 1);
  if (from < 0 || to < 0) throw new Error(`window not found: ${id} .. ${until}`);
  return html.slice(from, to);
};

describe('windows follow the chosen screen color', () => {
  it('no block in index.html paints its own dark gradient, except the panels the sheets already repaint', () => {
    const tags = html.match(/<(?!button\b)[a-z][a-z0-9]*\b[^>]*\bstyle="[^"]*"/gi) ?? [];
    expect(tags.length).toBeGreaterThan(2000);
    // `.modal-panel` is a white card in every light theme and a dark card in the dark ones (theme-naver.css).
    const left = tags.filter((tag) => DARK_GRADIENT.test(tag) && !/class="[^"]*\bmodal-panel\b/.test(tag));
    expect(left.map((tag) => tag.replace(/\s+/g, ' ').slice(0, 160))).toEqual([]);
  });

  it.each([
    ['business-global-modal', 'id="cleanup-modal"'],
    ['tools-hub-modal', 'id="best-product-modal"'],
    ['best-product-modal', '.tools-hub-scroll::-webkit-scrollbar {'],
    ['admin-modal', 'id="price-info-modal"'],
    ['price-info-modal', 'id="ai-settings-modal"'],
    ['custom-prompt-modal', 'id="shopping-connect-settings"'],
    ['cleanup-modal', 'id="generation-modal"'],
  ])('%s has no white or pale text left on its card', (id, until) => {
    expect(windowOf(id, until).match(PALE_TEXT)?.[0] ?? null).toBeNull();
  });

  it('the business info form is a card with a gray close mark and a readable cancel button', () => {
    const form = windowOf('business-global-modal', 'id="cleanup-modal"');
    expect(form).toContain('background: var(--nv-card)');
    expect(form).toMatch(/id="business-global-modal-close" style="[^"]*color: var\(--nv-ink-3\)/);
    expect(form).toMatch(/id="business-global-modal-cancel" style="[^"]*background: var\(--nv-card\)[^"]*color: var\(--nv-ink-2\)/);
  });

  it('windows built at run time use the tokens too', () => {
    const settings = read('src/renderer/components/HeadingImageSettings.ts');
    const at = (anchor: string) => settings.slice(settings.indexOf(anchor), settings.indexOf(anchor) + 1400);
    for (const anchor of ['subModal.innerHTML = `', "modal.id = 'openai-tier-warning-modal'", "modal.id = 'image-quota-dashboard-modal'", 'id="local-folder-fallback-options"']) {
      expect(settings).toContain(anchor);
      expect(at(anchor)).not.toMatch(DARK_GRADIENT);
      expect(at(anchor)).toMatch(/background: var\(--nv-(?:card|sunken)\)/);
    }
    expect(read('src/renderer/modules/priceInfoModal.ts')).not.toMatch(/linear-gradient\(135deg,rgba\(30,34,55/);
  });

  it.each(['blogPerformancePanel', 'accountManageWindow', 'accountConnectPanel', 'blogProfileForm'])('%s: status words are not mint or light yellow', (name) => {
    expect(read(`src/renderer/modules/${name}.ts`)).not.toMatch(/(?<![-\w])color:\s*#(?:6ee7b7|fcd34d)/i);
  });

  it('the API cost board reads on its card', () => {
    const src = read('src/renderer/modules/priceInfoModal.ts');
    const board = src.slice(src.indexOf('const fmtCost = (n: number)'), src.indexOf('❌ 오류: ${err?.message'));
    expect(board).toContain('통합 API 비용 대시보드');
    expect(board).not.toMatch(/(?<![-\w])color:#(?:e2e8f0|94a3b8|64748b|fca5a5)/i);
  });
});
