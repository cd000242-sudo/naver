// @vitest-environment happy-dom
/**
 * [2026-11-04] Owner: "화면밝기도 초록 파랑으로 해주세요 눈아프다고하시는분들이계셔서 그래요 눈에 최대한 좋고 눈부시지않게
 * 글자도 잘보이도록" + "기본은 다크로" (2026-12-01: default became light, the switch a dropdown). The soft green and blue screens
 * live in theme-naver-tint.css: no pure white surface, no pure black text, body text ≥ 7:1, smaller text ≥ 4.5:1.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';

const read = (rel: string) => readFileSync(resolve(__dirname, '../..', rel), 'utf8').replace(/\r\n/g, '\n');
const html = read('public/index.html');
const light = read('public/theme-naver.css');
const tint = read('public/theme-naver-tint.css');

const block = (css: string, selector: string) => {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`no block for ${selector}`);
  return css.slice(start, css.indexOf('}', start));
};
const hex = (css: string, name: string) => {
  const m = css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!m) throw new Error(`--${name} is not a hex literal`);
  return m[1];
};
const lum = (value: string) => {
  const n = parseInt(value.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe.each(['green', 'blue'])('%s eye-comfort screen', (name) => {
  const root = block(tint, `:root[data-theme="${name}"]`);

  it('re-points every colour token of the light :root', () => {
    const tokens = [...new Set([...block(light, ':root').matchAll(/(--nv-[a-z0-9-]+):/g)].map((m) => m[1]))]
      .filter((t) => t !== '--nv-font' && t !== '--nv-none');
    for (const token of tokens) expect(root, token).toContain(`${token}:`);
  });

  it('low glare: no pure white surface, no pure black text, a soft (not saturated) page', () => {
    for (const t of ['nv-page', 'nv-card', 'nv-sunken']) expect(hex(root, t).toUpperCase(), t).not.toBe('#FFFFFF');
    expect(hex(root, 'nv-ink').toUpperCase()).not.toBe('#000000');
    expect(lum(hex(root, 'nv-card'))).toBeLessThan(0.9); // white is 1.0
    expect(lum(hex(root, 'nv-page'))).toBeGreaterThan(0.6);
  });

  it('readable: body ≥ 7:1, every smaller text token ≥ 4.5:1 on card and page, white on the action fill ≥ 4.5:1', () => {
    const card = hex(root, 'nv-card'), page = hex(root, 'nv-page'), sunken = hex(root, 'nv-sunken');
    for (const bg of [card, page, sunken]) expect(contrast(hex(root, 'nv-ink'), bg)).toBeGreaterThanOrEqual(7);
    for (const t of ['nv-ink-2', 'nv-ink-3', 'nv-ink-4', 'nv-green-text', 'nv-select-ink', 'nv-blue', 'nv-amber', 'nv-red', 'nv-log-ink']) {
      for (const bg of [card, page, sunken]) expect(contrast(hex(root, t), bg), `${t} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast('#FFFFFF', hex(root, 'nv-fill'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#FFFFFF', hex(root, 'nv-fill-hover'))).toBeGreaterThanOrEqual(4.5);
  });
});

describe('tint sheet wiring', () => {
  // 2026-12-01: theme-naver-more.css (cream · gray · navy) now follows it; its rules are scoped to other screens.
  it('comes right after the dark sheet, followed only by the 2026-12-01 screens', () => {
    const sheets = [...html.matchAll(/<link\s+rel="stylesheet"\s+href="([^"]+)"/g)].map((m) => m[1]).filter((h) => !/^https?:/.test(h));
    expect(sheets.slice(-3)).toEqual(['theme-naver-dark.css', 'theme-naver-tint.css', 'theme-naver-more.css']);
  });

  it('every rule is scoped to the green or blue screen (light and dark untouched)', () => {
    const selectors = [...tint.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{[^{}]*\}/g)].map((m) => m[1].trim());
    expect(selectors.length).toBeGreaterThan(5);
    for (const group of selectors) expect(group, group.slice(0, 80)).toMatch(/^:root(\[data-theme="(green|blue)"\]|:is\(\[data-theme="green"\], \[data-theme="blue"\]\))/);
  });

  it('white inline surfaces are covered by the tint card (no bright patches)', () => {
    expect(tint).toMatch(/\[style\*="background: #fff" i\][\s\S]*?\{\s*background: var\(--nv-card\) !important;/);
  });
});

// 2026-12-01: the four buttons became one dropdown and the default became light (themeMore1201.test.ts has the full
// dropdown spec). Here: the green and blue screens are still offered and restored.
describe('green and blue in the screen dropdown', () => {
  const start = html.indexOf('<label id="theme-mode-switch"');
  const markup = html.slice(start, html.indexOf('</script>', start) + '</script>'.length);
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    document.body.innerHTML = '';
  });
  const mount = () => {
    document.body.innerHTML = markup.slice(0, markup.indexOf('<script>'));
    new Function(markup.slice(markup.indexOf('<script>') + 8, markup.lastIndexOf('</script>')))();
    return document.getElementById('theme-mode-select') as HTMLSelectElement;
  };
  const headScript = () => {
    const head = html.slice(html.indexOf('<head>'), html.indexOf('</head>'));
    const s = head.slice(head.indexOf('<script>try { var nvTheme'));
    return s.slice('<script>'.length, s.indexOf('</script>'));
  };

  it('offers 초록 and 파랑', () => {
    const options = [...mount().options].map((o) => [o.value, o.textContent]);
    expect(options).toContainEqual(['green', '🌿 초록']);
    expect(options).toContainEqual(['blue', '💧 파랑']);
  });

  it('head script restores a stored green or blue screen', () => {
    for (const stored of ['green', 'blue']) {
      document.documentElement.removeAttribute('data-theme');
      localStorage.setItem('nv-theme', stored);
      new Function(headScript())();
      expect(document.documentElement.getAttribute('data-theme'), stored).toBe(stored);
    }
  });

  it('picking green or blue sets it and remembers it', () => {
    const select = mount();
    for (const choice of ['green', 'blue']) {
      select.value = choice;
      select.dispatchEvent(new Event('change'));
      expect(document.documentElement.getAttribute('data-theme')).toBe(choice);
      expect(localStorage.getItem('nv-theme')).toBe(choice);
    }
  });
});
