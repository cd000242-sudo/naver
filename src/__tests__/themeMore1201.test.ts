// @vitest-environment happy-dom
/**
 * [2026-12-01] Owner: "위에 테마는 몇 개 더 추가해서 드롭다운 형식으로 변경해 주고 기본 테마를 라이트로 수정해."
 * Seven screens in one dropdown (light first), three new ones (cream · gray · navy) in theme-naver-more.css, and the
 * default (nothing stored, unknown value, storage blocked) is the light screen. A stored "dark" stays dark.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';

const read = (rel: string) => readFileSync(resolve(__dirname, '../..', rel), 'utf8').replace(/\r\n/g, '\n');
const html = read('public/index.html');
const light = read('public/theme-naver.css');
const dark = read('public/theme-naver-dark.css');
const more = read('public/theme-naver-more.css');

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
const tokensOf = (css: string) => [...new Set([...css.matchAll(/(--nv-[a-z0-9-]+):/g)].map((m) => m[1]))]
  .filter((t) => t !== '--nv-font' && t !== '--nv-none');

const SCREENS = [
  { name: 'cream', selector: ':root[data-theme="cream"]', base: block(light, ':root') },
  { name: 'gray', selector: ':root[data-theme="gray"]', base: block(light, ':root') },
  { name: 'navy', selector: ':root[data-theme="dark"][data-theme-variant="navy"]', base: block(dark, ':root[data-theme="dark"]') },
];

describe.each(SCREENS)('$name screen', ({ selector, base }) => {
  const root = block(more, selector);
  it('re-points every colour token of the screen it is built on', () => {
    for (const token of tokensOf(base)) expect(root, token).toContain(`${token}:`);
  });
  it('readable: body ≥ 7:1, every smaller text token ≥ 4.5:1 on card, page and sunken, white on the fill ≥ 4.5:1', () => {
    const surfaces = ['nv-card', 'nv-page', 'nv-sunken'].map((t) => hex(root, t));
    for (const bg of surfaces) expect(contrast(hex(root, 'nv-ink'), bg)).toBeGreaterThanOrEqual(7);
    for (const t of ['nv-ink-2', 'nv-ink-3', 'nv-ink-4', 'nv-green-text', 'nv-select-ink', 'nv-blue', 'nv-amber', 'nv-red', 'nv-log-ink']) {
      for (const bg of surfaces) expect(contrast(hex(root, t), bg), `${t} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast('#FFFFFF', hex(root, 'nv-fill'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#FFFFFF', hex(root, 'nv-fill-hover'))).toBeGreaterThanOrEqual(4.5);
  });
});

describe('theme-naver-more.css wiring', () => {
  it('is linked last, after the dark and tint sheets', () => {
    const sheets = [...html.matchAll(/<link\s+rel="stylesheet"\s+href="([^"]+)"/g)].map((m) => m[1]).filter((h) => !/^https?:/.test(h));
    expect(sheets.slice(-3)).toEqual(['theme-naver-dark.css', 'theme-naver-tint.css', 'theme-naver-more.css']);
  });
  it('every rule is scoped to one of the three new screens', () => {
    const selectors = [...more.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{[^{}]*\}/g)].map((m) => m[1].trim());
    expect(selectors.length).toBeGreaterThan(5);
    for (const group of selectors) {
      expect(group, group.slice(0, 80)).toMatch(/^:root(\[data-theme="(cream|gray)"\]|\[data-theme="dark"\]\[data-theme-variant="navy"\]|:is\(\[data-theme="cream"\], \[data-theme="gray"\]\))/);
    }
  });
});

describe('screen dropdown (default light)', () => {
  const start = html.indexOf('<label id="theme-mode-switch"');
  const markup = html.slice(start, html.indexOf('</script>', start) + '</script>'.length);
  const rootEl = () => document.documentElement;
  beforeEach(() => {
    localStorage.clear();
    rootEl().removeAttribute('data-theme');
    rootEl().removeAttribute('data-theme-variant');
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
  const applied = () => [rootEl().getAttribute('data-theme'), rootEl().getAttribute('data-theme-variant')];

  it('one labelled select, seven screens from bright to dark', () => {
    const select = mount();
    expect(select.tagName).toBe('SELECT');
    expect(select.getAttribute('aria-label')).toBe('화면 색 선택');
    expect(document.getElementById('theme-mode-switch')!.textContent).toContain('화면 색');
    expect([...select.options].map((o) => o.value)).toEqual(['light', 'cream', 'gray', 'green', 'blue', 'dark', 'navy']);
    expect([...select.options].map((o) => o.textContent!.replace(/^\S+\s/, ''))).toEqual(['라이트', '크림', '그레이', '초록', '파랑', '다크', '네이비']);
    expect(select.value).toBe('light');
  });

  it('head script: nothing stored → light; each stored screen restored; navy = dark + variant; unknown → light', () => {
    new Function(headScript())();
    expect(applied()).toEqual([null, null]);
    const cases: Array<[string, Array<string | null>]> = [
      ['light', [null, null]], ['cream', ['cream', null]], ['gray', ['gray', null]], ['green', ['green', null]],
      ['blue', ['blue', null]], ['dark', ['dark', null]], ['navy', ['dark', 'navy']], ['purple', [null, null]],
    ];
    for (const [stored, expected] of cases) {
      rootEl().removeAttribute('data-theme');
      rootEl().removeAttribute('data-theme-variant');
      localStorage.setItem('nv-theme', stored);
      new Function(headScript())();
      expect(applied(), stored).toEqual(expected);
    }
  });

  it('picking a screen applies it at once, remembers it, and clears the navy variant when leaving navy', () => {
    const select = mount();
    for (const [choice, expected] of [['navy', ['dark', 'navy']], ['cream', ['cream', null]], ['dark', ['dark', null]], ['light', [null, null]]] as const) {
      select.value = choice;
      select.dispatchEvent(new Event('change'));
      expect(applied(), choice).toEqual(expected);
      expect(localStorage.getItem('nv-theme')).toBe(choice);
    }
  });

  it('shows the screen the page opened with', () => {
    rootEl().setAttribute('data-theme', 'dark');
    rootEl().setAttribute('data-theme-variant', 'navy');
    expect(mount().value).toBe('navy');
    rootEl().removeAttribute('data-theme-variant');
    rootEl().setAttribute('data-theme', 'gray');
    expect(mount().value).toBe('gray');
  });
});
