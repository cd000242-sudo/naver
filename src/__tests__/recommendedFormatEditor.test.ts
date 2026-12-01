/**
 * [2026-12-01] The recommended format reaches the editor through the same routes as the older formats,
 * switched on and off by the profile. These tests call the real functions (rich HTML builder, divider
 * step, pull-quote step) instead of matching source text; only the editorHelpers wiring is a source check.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  MODERN_ACCENT_COLOR,
  createArticleFormatState,
  richPasteOptionsFor,
  withFormatStage,
} from '../automation/articleBodyStyle';
import { RECOMMENDED_FORMAT_PROFILE, type RecommendedFormatProfile } from '../automation/recommendedFormatProfile';
import { insertDividerForFormat, typeBodyWithPullQuotes } from '../automation/modernEditorSteps';
import {
  buildMobileRichHtml,
  pickSoftHeadingTheme,
  pickSoftHighlightTheme,
  pickSoftTableTheme,
} from '../automation/richTextPaste';

const fixed = () => 0;
const themes = {
  tableTheme: pickSoftTableTheme(fixed),
  highlightTheme: pickSoftHighlightTheme(fixed),
  headingTheme: pickSoftHeadingTheme(fixed),
};
const KEYWORD = 'SES 슈 외모 변화';
const KEYWORD_BOLD = `<strong style="font-weight:700;color:inherit">${KEYWORD}</strong>`;
const BODY = [
  '최근 다시 화제가 된 SES 슈 외모 변화를 보면서 저는 전후 사진보다 생활 습관이 더 눈에 들어오더라고요.',
  '',
  '전문가는 피부 장벽의 손상을 짚었어요. "관리하면 달라진다"는 말도 덧붙였고요.',
  '',
  '그래서 SES 슈 외모 변화를 두고 함부로 추측할 필요는 없어 보여요.',
].join('\n');
const CLOSING = '결국 지금의 자신을 관리하는 게 더 중요하지 않을까요?\n\n여러분은 피부 케어와 생활 습관 중 어느 쪽이 더 중요하다고 생각하시나요?';

const profileWith = (changes: Partial<RecommendedFormatProfile>): RecommendedFormatProfile => ({
  ...RECOMMENDED_FORMAT_PROFILE,
  ...changes,
});
const stateFor = (setting?: string, profile?: RecommendedFormatProfile, stage: 'body' | 'conclusion' = 'body') =>
  withFormatStage(createArticleFormatState({
    contentMode: 'homefeed',
    setting,
    profile,
    structured: { primaryKeyword: KEYWORD },
    title: 't',
  }), stage);
const rich = (text: string, state: ReturnType<typeof stateFor>) =>
  buildMobileRichHtml(text, { ...themes, fontSizePx: 19, ...richPasteOptionsFor(state) });

describe('recommended format: paste emphasis (real buildMobileRichHtml)', () => {
  it('the classic format still paints pastel highlights, so the checks below can fail', () => {
    const result = rich(BODY, stateFor('classic'));
    expect(result.html).toContain(themes.highlightTheme.background);
    expect(result.highlightCount).toBeGreaterThan(0);
  });

  it('emphasis none: no pastel highlight, no coloured phrase, no bold keyword', () => {
    const result = rich(BODY, stateFor());
    expect(result.html).not.toContain(themes.highlightTheme.background);
    expect(result.html).not.toContain(`color:${MODERN_ACCENT_COLOR}`);
    expect(result.html).not.toContain('<strong');
    expect(result.highlightCount).toBe(0);
  });

  it('emphasis none keeps the visible text and paragraph count of the classic paste', () => {
    const classic = rich(BODY, stateFor('classic'));
    const result = rich(BODY, stateFor());
    expect(result.plainText).toBe(classic.plainText);
    expect(result.paragraphCount).toBe(classic.paragraphCount);
  });

  it('emphasis none leaves the conclusion plain too (no coloured question)', () => {
    const result = rich(CLOSING, stateFor(undefined, undefined, 'conclusion'));
    expect(result.html).not.toContain(`color:${MODERN_ACCENT_COLOR}`);
    expect(result.html).not.toContain(themes.highlightTheme.background);
  });

  it('emphasis bold: only the primary keyword is bold, once per paste', () => {
    const result = rich(BODY, stateFor(undefined, profileWith({ emphasis: 'bold' })));
    expect(result.html.split(KEYWORD_BOLD)).toHaveLength(2);
    expect(result.html).not.toContain(themes.highlightTheme.background);
    expect(result.html).not.toContain(`color:${MODERN_ACCENT_COLOR}`);
    expect(result.keywordBoldCount).toBe(1);
    expect(result.emphasisCount).toBe(0);
  });

  it('emphasis highlight: the old pastel highlight comes back', () => {
    const result = rich(BODY, stateFor(undefined, profileWith({ emphasis: 'highlight' })));
    expect(result.html).toContain(themes.highlightTheme.background);
    expect(result.html).not.toContain(`color:${MODERN_ACCENT_COLOR}`);
  });

  it('closing question colour follows the profile and only shows in the conclusion', () => {
    const profile = profileWith({ closingQuestionColor: true });
    const closing = rich(CLOSING, stateFor(undefined, profile, 'conclusion'));
    expect(closing.html).toContain(`color:${MODERN_ACCENT_COLOR};font-weight:700`);
    expect(closing.html).not.toContain(themes.highlightTheme.background);
    expect(rich(BODY, stateFor(undefined, profile, 'body')).html).not.toContain(`color:${MODERN_ACCENT_COLOR}`);
  });

  it('the new format paste options stay what they were (one coloured phrase, one bold keyword)', () => {
    const options = richPasteOptionsFor(stateFor('modern'));
    expect(options.highlight).toBe(true);
    expect(options.maxHighlights).toBe(1);
    expect(options.modern).toMatchObject({ emphasisLimit: 1, keywordBoldLimit: 1, closingQuestion: false });
    const result = rich(BODY, stateFor('modern'));
    expect(result.emphasisCount).toBe(1);
    expect(result.keywordBoldCount).toBe(1);
  });

  it('the classic and no-state paste options stay what they were (pastel, up to 6)', () => {
    expect(richPasteOptionsFor(stateFor('classic'))).toEqual({ highlight: true, maxHighlights: 6, modern: null });
    expect(richPasteOptionsFor(null)).toEqual({ highlight: true, maxHighlights: 6, modern: null });
  });
});

function fakeSelf(state: ReturnType<typeof stateFor> | undefined) {
  return {
    __articleFormat: state,
    log: vi.fn(),
    insertHorizontalLine: vi.fn(async () => undefined),
    typeSubtitleWithRetry: vi.fn(async (_f: unknown, _p: unknown, text: string) => text),
    getAttachedFrame: vi.fn(async () => ({ id: 'live' })),
    ensureNotCancelled: vi.fn(),
  };
}

describe('recommended format: divider step (real insertDividerForFormat)', () => {
  it.each(['intro', 'section'] as const)('emphasis none profile with divider off: no divider after the %s', async (where) => {
    const self = fakeSelf(stateFor());
    await expect(insertDividerForFormat(self, where)).resolves.toBe(false);
    expect(self.insertHorizontalLine).not.toHaveBeenCalled();
    expect(self.log).toHaveBeenCalledWith(expect.stringContaining('구분선 생략'));
  });

  it.each(['classic', 'modern'])('the %s format still inserts its divider', async (setting) => {
    for (const where of ['intro', 'section'] as const) {
      const self = fakeSelf(stateFor(setting));
      await expect(insertDividerForFormat(self, where)).resolves.toBe(true);
      expect(self.insertHorizontalLine).toHaveBeenCalledTimes(1);
    }
  });

  it('a profile with divider on inserts it', async () => {
    const self = fakeSelf(stateFor(undefined, profileWith({ divider: true })));
    await expect(insertDividerForFormat(self, 'section')).resolves.toBe(true);
    expect(self.insertHorizontalLine).toHaveBeenCalledTimes(1);
  });

  it('shopping posts keep the divider even with the recommended setting', async () => {
    const self = fakeSelf(createArticleFormatState({ contentMode: 'affiliate', structured: {}, title: 't' }));
    await expect(insertDividerForFormat(self, 'section')).resolves.toBe(true);
    expect(self.insertHorizontalLine).toHaveBeenCalledTimes(1);
  });

  it('without any format state the old behaviour (divider) holds', async () => {
    const self = fakeSelf(undefined);
    await expect(insertDividerForFormat(self, 'intro')).resolves.toBe(true);
    expect(self.insertHorizontalLine).toHaveBeenCalledTimes(1);
  });
});

describe('recommended format: pull quotes (real typeBodyWithPullQuotes)', () => {
  const body = '앞 문단입니다.\n\n“내 얼굴이 왜 이래?”\n\n뒤 문단입니다.';

  it('pull quote off: the section is typed in one piece, no quotation block', async () => {
    const self = fakeSelf(stateFor());
    const typeBody = vi.fn(async (_f: unknown, _p: unknown, text: string) => text);
    await typeBodyWithPullQuotes(self, {} as any, {} as any, body, 19, typeBody);
    expect(typeBody).toHaveBeenCalledTimes(1);
    expect(self.typeSubtitleWithRetry).not.toHaveBeenCalled();
    expect(self.__articleFormat?.pullQuoteLeft).toBe(2);
  });

  it('pull quote on in the profile: the remark becomes a quotation 1 block', async () => {
    const self = fakeSelf(stateFor(undefined, profileWith({ pullQuote: true })));
    const typeBody = vi.fn(async (_f: unknown, _p: unknown, text: string) => text);
    await typeBodyWithPullQuotes(self, {} as any, {} as any, body, 19, typeBody);
    expect(typeBody.mock.calls.map((call) => call[2])).toEqual(['앞 문단입니다.', '뒤 문단입니다.']);
    expect(self.typeSubtitleWithRetry).toHaveBeenCalledWith(expect.anything(), expect.anything(), '“내 얼굴이 왜 이래?”', 24, 'bracket');
  });
});

describe('editorHelpers wiring', () => {
  const source = readFileSync(new URL('../automation/editorHelpers.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

  it('routes the subheading, the paste options and both dividers through the format plan', () => {
    expect(source).toContain('subheadingQuotationStyleFor(self.__articleFormat)');
    expect(source).toContain('richPasteOptionsFor(self.__articleFormat)');
    expect(source.match(/await insertDividerForFormat\(self, '(intro|section)'\)/g)).toHaveLength(2);
  });

  it('no longer inserts a divider or picks a heading style behind the plan\'s back', () => {
    expect(source).not.toContain('await self.insertHorizontalLine()');
    expect(source).not.toContain("self.__articleFormat?.style === 'modern'");
  });

  it('shopping subheadings keep quotation 4', () => {
    expect(source).toMatch(/isShoppingConnectMode \? 'underline' : subheadingQuotationStyleFor\(self\.__articleFormat\)/);
  });
});
