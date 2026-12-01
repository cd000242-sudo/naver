// @vitest-environment happy-dom
/**
 * [2026-12-01] 사장님: "누구나 쓰는 거라 섞어서 나오게 하는 게 낫지 않니, 선택해서 사용 가능하게?"
 * 발행 화면의 '글 서식' 칸(섞어서 · 색 글씨 소제목 · 인용구 소제목)이 config.bodyStyle 하나로 저장되고,
 * 다시 열면 그대로 채워지고, 고른 값이 자동화(BLN_BODY_STYLE)까지 이어진다.
 * 키가 없거나 모르는 값이면 섞어서로 보인다.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  articleBodyStyleChoiceBind,
  articleBodyStyleChoiceLoad,
  articleBodyStyleChoiceValue,
} from '../renderer/modules/articleBodyStyleChoice.js';
import { bodyStyleEnvValue, createArticleFormatState, normalizeBodyStyleSetting } from '../automation/articleBodyStyle';

const read = (rel: string) => readFileSync(resolve(__dirname, '../..', rel), 'utf8').replace(/\r\n/g, '\n');
const html = read('public/index.html');
const modal = read('src/renderer/modules/priceInfoModal.ts');
const copyStatic = read('scripts/copy-static.mjs');
const choiceSource = read('src/renderer/modules/articleBodyStyleChoice.ts');

const SELECT_ID = 'article-body-style-select';
const rowStart = html.indexOf('<div id="article-body-style-choice"');
const block = () => html.slice(rowStart, html.indexOf('</select>', rowStart) + '</select>'.length) + '</div>';
const select = () => document.getElementById(SELECT_ID) as HTMLSelectElement;
const pick = (value: string) => {
  select().value = value;
  select().dispatchEvent(new Event('change', { bubbles: true }));
};

describe('발행 화면: 글 서식 칸', () => {
  beforeEach(() => { document.body.innerHTML = block(); });

  it('shows three short choices, 섞어서 first and selected in the markup', () => {
    const options = [...select().options];
    expect(options.map((o) => o.value)).toEqual(['mix', 'modern', 'classic']);
    expect(options.map((o) => o.textContent?.trim())).toEqual(['섞어서', '색 글씨 소제목', '인용구 소제목']);
    expect(select().value).toBe('mix');
    expect(document.querySelector(`label[for="${SELECT_ID}"]`)?.textContent).toContain('글 서식');
  });

  it('has no long explanation on screen', () => {
    const text = (document.body.textContent ?? '').replace(/\s+/g, ' ').trim();
    expect(text.length).toBeLessThanOrEqual(40);
  });

  it('is one select, placed in the 발행 모드 box under the 팩트체크 엔진 row (no new section)', () => {
    expect(html.split(`id="${SELECT_ID}"`)).toHaveLength(2);
    const box = html.indexOf('<div id="publish-mode-top-section"');
    const factCheck = html.indexOf('🔎 팩트체크 엔진', box);
    const nextSection = html.indexOf('<div id="ftc-disclosure-section"', box);
    expect(box).toBeGreaterThan(-1);
    expect(rowStart).toBeGreaterThan(factCheck);
    expect(rowStart).toBeLessThan(nextSection);
  });

  it('text colors come from theme tokens only (readable on every theme)', () => {
    const colors = [...block().matchAll(/(?:^|[;"\s])color:\s*([^;"]+)/g)].map((m) => m[1].trim());
    expect(colors.length).toBeGreaterThan(0);
    for (const color of colors) expect(color).toMatch(/^var\(--[a-z0-9-]+\)$/);
  });
});

describe('load → pick → save', () => {
  beforeEach(() => { document.body.innerHTML = block(); });

  it.each([
    [undefined, 'mix'], [null, 'mix'], ['', 'mix'], ['mix', 'mix'], ['modern', 'modern'],
    ['classic', 'classic'], [' Classic ', 'classic'], ['garbage', 'mix'], [7, 'mix'],
  ])('a saved %j shows as %s, with the same rule the automation applies', (saved, expected) => {
    articleBodyStyleChoiceLoad(saved === undefined ? {} : { bodyStyle: saved });
    expect(articleBodyStyleChoiceValue()).toBe(expected);
    expect(normalizeBodyStyleSetting(saved)).toBe(expected);
  });

  it('a missing config shows 섞어서', () => {
    pick('classic');
    articleBodyStyleChoiceLoad(null);
    expect(articleBodyStyleChoiceValue()).toBe('mix');
  });

  it('picking a choice saves exactly { bodyStyle } once per change', () => {
    const save = vi.fn(async () => ({}));
    articleBodyStyleChoiceBind(save, vi.fn());
    pick('classic');
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenLastCalledWith({ bodyStyle: 'classic' });
    pick('mix');
    expect(save).toHaveBeenLastCalledWith({ bodyStyle: 'mix' });
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('binding twice does not save twice', () => {
    const save = vi.fn(async () => ({}));
    articleBodyStyleChoiceBind(save, vi.fn());
    articleBodyStyleChoiceBind(save, vi.fn());
    pick('modern');
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('a failed save is reported to the user, not swallowed', async () => {
    const onError = vi.fn();
    articleBodyStyleChoiceBind(vi.fn(async () => { throw new Error('disk full'); }), onError);
    pick('modern');
    await Promise.resolve();
    await Promise.resolve();
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('a synchronous save error is reported too', () => {
    const onError = vi.fn();
    articleBodyStyleChoiceBind(() => { throw new Error('bridge missing'); }, onError);
    pick('modern');
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('without the select on screen nothing is read, saved or thrown', () => {
    document.body.innerHTML = '';
    const save = vi.fn();
    expect(articleBodyStyleChoiceValue()).toBeUndefined();
    expect(() => articleBodyStyleChoiceLoad({ bodyStyle: 'classic' })).not.toThrow();
    expect(() => articleBodyStyleChoiceBind(save, vi.fn())).not.toThrow();
    expect(save).not.toHaveBeenCalled();
  });

  it('what is picked reaches the automation: saved patch → env value → article format', () => {
    const patches: Array<{ bodyStyle: string }> = [];
    articleBodyStyleChoiceBind(async (patch) => { patches.push(patch); return {}; }, vi.fn());
    const styleFor = (choice: string, roll: number) => {
      pick(choice);
      const env = bodyStyleEnvValue(patches[patches.length - 1]);
      return createArticleFormatState({ contentMode: 'homefeed', setting: env, random: () => roll }).style;
    };
    expect(styleFor('modern', 0.9)).toBe('modern');
    expect(styleFor('classic', 0.1)).toBe('classic');
    expect(styleFor('mix', 0.1)).toBe('modern');
    expect(styleFor('mix', 0.9)).toBe('classic');
  });
});

describe('wiring', () => {
  it('the settings loader fills the choice from the saved config and binds the save', () => {
    expect(modal).toContain(
      "import { articleBodyStyleChoiceBind, articleBodyStyleChoiceLoad } from './articleBodyStyleChoice.js';",
    );
    expect(modal).toContain('articleBodyStyleChoiceLoad(config as any);');
    expect(modal).toContain('articleBodyStyleChoiceBind(');
  });

  it('the module is inlined into the renderer bundle', () => {
    expect(copyStatic).toContain("'articleBodyStyleChoice.js',");
  });

  it('every top-level name in the module carries the unique prefix (single-scope bundle)', () => {
    const names = [...choiceSource.matchAll(/^(?:export\s+)?(?:async\s+)?(?:const|let|function|class|type|interface)\s+([A-Za-z_$][\w$]*)/gm)]
      .map((m) => m[1]);
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) expect(name.startsWith('articleBodyStyleChoice'), name).toBe(true);
  });

  it('the module uses no dynamic import', () => {
    expect(choiceSource).not.toMatch(/\bimport\s*\(/);
  });
});
