import { beforeEach, describe, expect, it, vi } from 'vitest';

const pasteMock = vi.fn();
vi.mock('../automation/richTextPaste.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../automation/richTextPaste.js')>();
  return { ...actual, pasteRichHtmlAtCursor: (...args: unknown[]) => pasteMock(...args) };
});

import { createArticleFormatState, withFormatStage, MODERN_ACCENT_COLOR } from '../automation/articleBodyStyle';
import {
  PULL_QUOTE_FONT_SIZE,
  buildModernSubtitleHtml,
  typeBodyWithPullQuotes,
  typeModernSubtitle,
} from '../automation/modernEditorSteps';

function fakeSelf(style: 'homefeed' | 'affiliate' = 'homefeed') {
  return {
    __articleFormat: createArticleFormatState({ contentMode: style, setting: 'modern', structured: {}, title: 't' }),
    log: vi.fn(),
    setFontSize: vi.fn(async () => undefined),
    typeSubtitleWithRetry: vi.fn(async (_f: unknown, _p: unknown, text: string) => text),
    getAttachedFrame: vi.fn(async () => ({ id: 'live' })),
    ensureNotCancelled: vi.fn(),
  };
}

describe('buildModernSubtitleHtml', () => {
  it('pastes a left-aligned coloured bold paragraph followed by a typing-style reset', () => {
    const { html, plainText } = buildModernSubtitleHtml('민낯으로 <마주한> 변화', MODERN_ACCENT_COLOR, 28);
    expect(plainText).toBe('민낯으로 <마주한> 변화');
    expect(html).toContain(`color:${MODERN_ACCENT_COLOR}`);
    expect(html).toContain('font-size:28px');
    expect(html).toContain('font-weight:700');
    expect(html).toContain('text-align:left');
    expect(html).not.toContain('text-align:center');
    expect(html).toContain('민낯으로 &lt;마주한&gt; 변화');
    expect(html).toContain('data-rich-style-reset="true"');
  });
});

describe('typeModernSubtitle', () => {
  beforeEach(() => pasteMock.mockReset());

  it('pastes the heading and returns the normalised title (same value the quotation path returns)', async () => {
    pasteMock.mockResolvedValue({ ok: true });
    const self = fakeSelf();
    const applied = await typeModernSubtitle(self, {} as any, {} as any, '## 2. 가장 만족한 상은', 28);
    expect(applied).toBe('가장 만족한 상은');
    expect(self.setFontSize).toHaveBeenCalledWith(28, false);
    expect(self.typeSubtitleWithRetry).not.toHaveBeenCalled();
    expect(pasteMock.mock.calls[0][3]).toBe('가장 만족한 상은');
  });

  it('falls back to the quotation heading when the paste rolled back safely', async () => {
    pasteMock.mockResolvedValue({ ok: false, safeToFallback: true, reason: 'clipboard api unavailable' });
    const self = fakeSelf();
    await typeModernSubtitle(self, {} as any, {} as any, '실책 기록의 차이', 28);
    expect(self.typeSubtitleWithRetry).toHaveBeenCalledWith(expect.anything(), expect.anything(), '실책 기록의 차이', 28, 'line');
  });

  it('stops instead of typing twice when the paste may have partly landed', async () => {
    pasteMock.mockResolvedValue({ ok: false, safeToFallback: false, reason: 'rollback unverified' });
    await expect(typeModernSubtitle(fakeSelf(), {} as any, {} as any, '제목', 28))
      .rejects.toThrow('EDITOR_PARTIAL_INSERT_UNRECOVERED');
  });
});

describe('typeBodyWithPullQuotes', () => {
  const body = '앞 문단입니다.\n\n“내 얼굴이 왜 이래?”\n\n뒤 문단입니다.';

  it('types text pieces as body and the remark as a quotation 1 block', async () => {
    const self = fakeSelf();
    const typeBody = vi.fn(async (_f: unknown, _p: unknown, text: string) => text);
    const applied = await typeBodyWithPullQuotes(self, {} as any, {} as any, body, 19, typeBody);
    expect(typeBody.mock.calls.map((call) => call[2])).toEqual(['앞 문단입니다.', '뒤 문단입니다.']);
    expect(self.typeSubtitleWithRetry).toHaveBeenCalledWith(expect.anything(), expect.anything(), '“내 얼굴이 왜 이래?”', PULL_QUOTE_FONT_SIZE, 'bracket');
    expect(applied).toBe('앞 문단입니다.\n\n“내 얼굴이 왜 이래?”\n\n뒤 문단입니다.');
    expect(self.__articleFormat.pullQuoteLeft).toBe(1);
  });

  it('pastes the section in one piece for classic posts and in the conclusion', async () => {
    for (const self of [fakeSelf('affiliate'), { ...fakeSelf(), __articleFormat: withFormatStage(fakeSelf().__articleFormat, 'conclusion') }]) {
      const typeBody = vi.fn(async (_f: unknown, _p: unknown, text: string) => text);
      await typeBodyWithPullQuotes(self, {} as any, {} as any, body, 19, typeBody);
      expect(typeBody).toHaveBeenCalledTimes(1);
      expect(self.typeSubtitleWithRetry).not.toHaveBeenCalled();
    }
  });
});
