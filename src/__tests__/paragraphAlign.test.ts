import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { setupMobileViewAndCenterAlign } from '../automation/editorHelpers';
import { PARAGRAPH_ALIGN } from '../automation/paragraphAlign';
import { buildMobileRichHtml, buildPastePreviewHtml, buildTypingStyleResetHtml } from '../automation/richTextPaste';
import { EDITOR_SELECTORS } from '../automation/selectors/editorSelectors';

/**
 * [2026-12-30 사장님] "중앙정렬로 부탁해, 지금 글쓰기가 전부 좌측정렬이야." 9/2 의 왼쪽 정렬을 되돌린다.
 * 9/2 때 에디터 버튼만 바꾸고 붙여넣기 HTML 을 빠뜨려 발행글이 그대로였다. 그래서 길마다 하나씩 잠근다.
 */
const PROSE = '첫 문장입니다. 둘째 문장입니다.\n\n셋째 문장입니다. 넷째 문장입니다.';
const ROOT = resolve(__dirname, '..');
const read = (rel: string) => readFileSync(resolve(ROOT, ...rel.split('/')), 'utf-8').replace(/\r/g, '');
const paragraphsOf = (html: string) => html.match(/<p[^>]*>/g) || [];

/** A fake editor frame: only the align menu and its options exist, and every press is written down. */
function fakeEditor() {
  const pressed: string[] = [];
  const button = (name: string) => ({
    click: async () => { pressed.push(name); },
    isVisible: async () => true,
    evaluate: async () => true,
  });
  const find = async (selector: string) => {
    if (selector.includes('align-center') || selector.includes('"center"')) return button('center');
    if (selector.includes('align-left') || selector.includes('"left"')) return button('left');
    if (selector.includes('align')) return button('menu');
    return null;
  };
  const frame = { $: find, $$: async (s: string) => { const one = await find(s); return one ? [one] : []; }, evaluate: async () => [] };
  const self = { getAttachedFrame: async () => frame, log: vi.fn(), delay: async () => undefined };
  return { self, pressed };
}

describe('문단은 어느 길로 넣어도 가운데 정렬이다', () => {
  it('정렬 값은 한 곳에 있고 가운데다', () => {
    expect(PARAGRAPH_ALIGN).toBe('center');
  });

  it('에디터를 열면 정렬 메뉴에서 가운데를 누르고 왼쪽은 누르지 않는다', async () => {
    const { self, pressed } = fakeEditor();
    await setupMobileViewAndCenterAlign(self);
    expect(pressed).toEqual(['menu', 'center']);
  });

  it('레지스트리에 두 정렬 단추가 다 있다', () => {
    expect(EDITOR_SELECTORS.alignCenterButton.primary).toContain('align-center');
    expect(EDITOR_SELECTORS.alignLeftButton.primary).toContain('align-left');
  });

  it('붙여넣는 문단과 빈 줄에 왼쪽이 하나도 없다', () => {
    const paragraphs = paragraphsOf(buildMobileRichHtml(PROSE, { highlight: false }).html);
    expect(paragraphs.length).toBeGreaterThan(0);
    expect(paragraphs.every((tag) => tag.includes('text-align:center'))).toBe(true);
  });

  it('왼쪽을 분명히 달라고 하면 왼쪽이다', () => {
    const paragraphs = paragraphsOf(buildMobileRichHtml(PROSE, { highlight: false, centerAlign: false }).html);
    expect(paragraphs.every((tag) => tag.includes('text-align:left'))).toBe(true);
  });

  it('이어서 타이핑할 자리와 앱 미리보기도 같은 정렬이다', () => {
    expect(buildTypingStyleResetHtml()).toContain('text-align:center');
    expect(paragraphsOf(buildPastePreviewHtml(PROSE)).every((tag) => tag.includes('text-align:center'))).toBe(true);
  });

  it('앱 화면 묶음에도 등록돼 있다 — 빠지면 미리보기가 실행 중에 멈춘다', () => {
    const copied = readFileSync(resolve(ROOT, '..', 'scripts', 'copy-static.mjs'), 'utf-8');
    const [value, user] = [copied.indexOf("label: 'automation/paragraphAlign.js'"), copied.indexOf("label: 'automation/richTextPaste.js'")];
    expect(value).toBeGreaterThan(0);
    expect(user).toBeGreaterThan(value);
  });

  it('링크 카드 뒤에 이어 쓰는 줄도 같은 값을 읽는다', () => {
    for (const file of ['automation/editorTailActions.ts', 'automation/tailNativeCard.ts']) {
      expect(read(file)).toContain('PARAGRAPH_ALIGN,');
      expect(read(file)).not.toMatch(/alignActive\([^)]*'left'/u);
    }
  });
});
