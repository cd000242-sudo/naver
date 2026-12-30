/**
 * [2026-12-01] The recommended format pastes its body in the editor's default colour instead of the app's brown
 * (#5f4b45). The colour travels profile -> plan -> bodyTextColorFor(state) -> buildMobileRichHtml({ bodyTextColor }),
 * the same road bodyFontSize takes. These tests call the real functions; only the editorHelpers wiring is a source check.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  bodyFontSizeFor,
  bodyTextColorFor,
  createArticleFormatState,
  planFromProfile,
  richPasteOptionsFor,
  withFormatStage,
} from '../automation/articleBodyStyle';
import {
  RECOMMENDED_FORMAT_PROFILE,
  resolveBodyTextColor,
  type RecommendedFormatProfile,
} from '../automation/recommendedFormatProfile';
import {
  bodyColorDeclarations,
  buildMobileRichHtml,
  pickSoftHeadingTheme,
  pickSoftHighlightTheme,
  pickSoftTableTheme,
} from '../automation/richTextPaste';

const BROWN = '#5f4b45';
const fixed = () => 0;
const themes = {
  tableTheme: pickSoftTableTheme(fixed),
  highlightTheme: pickSoftHighlightTheme(fixed),
  headingTheme: pickSoftHeadingTheme(fixed),
};
const KEYWORD = 'SES 슈 외모 변화';
const BODY = [
  '최근 다시 화제가 된 SES 슈 외모 변화를 보면서 저는 전후 사진보다 생활 습관이 더 눈에 들어오더라고요.',
  '전문가는 피부 장벽의 손상을 짚었어요. **"관리하면 달라진다"**는 말도 덧붙였고요.',
  '',
  '그래서 SES 슈 외모 변화를 두고 함부로 추측할 필요는 없어 보여요.',
  '',
  '- 첫째 항목입니다',
  '- 둘째 항목입니다',
  '',
  '| 구분 | 내용 |',
  '| --- | --- |',
  '| 가 | 나 |',
  '| 다 | 라 |',
].join('\n');
const CLOSING = '결국 지금의 자신을 관리하는 게 더 중요하지 않을까요?\n\n여러분은 피부 케어와 생활 습관 중 어느 쪽이 더 중요하다고 생각하시나요?';

const profileWith = (changes: Partial<RecommendedFormatProfile>): RecommendedFormatProfile => ({
  ...RECOMMENDED_FORMAT_PROFILE,
  ...changes,
});
const stateFor = (
  setting?: string,
  profile?: RecommendedFormatProfile,
  stage: 'body' | 'conclusion' = 'body',
  contentMode = 'homefeed',
) => withFormatStage(createArticleFormatState({
  contentMode,
  setting,
  profile,
  structured: { primaryKeyword: KEYWORD },
  title: 't',
}), stage);
type State = ReturnType<typeof stateFor>;

/** The options typeBodyWithRetry hands to buildMobileRichHtml for one post state. */
const paste = (text: string, state: State, withColour = true) => buildMobileRichHtml(text, {
  ...themes,
  fontSizePx: bodyFontSizeFor(state),
  ...richPasteOptionsFor(state),
  ...(withColour ? { bodyTextColor: bodyTextColorFor(state) } : {}),
});
const tableOf = (html: string) => html.match(/<table[\s\S]*?<\/table>/)?.[0] ?? '';

describe('body text colour: the profile value', () => {
  it('the recommended profile asks for the editor default colour', () => {
    expect(RECOMMENDED_FORMAT_PROFILE.bodyTextColor).toBe('default');
  });

  it('accepts only "default" and #rrggbb; everything else reads as the old brown', () => {
    expect(resolveBodyTextColor('default')).toBe('default');
    expect(resolveBodyTextColor('#222222')).toBe('#222222');
    expect(resolveBodyTextColor('#AABBCC')).toBe('#aabbcc');
    for (const bad of ['brown', '#fff', '#12345', '#1234567', '#12345g', '222222', 'Default', ' default', '', undefined, null, 5]) {
      expect(resolveBodyTextColor(bad)).toBe('legacy');
    }
  });
});

describe('body text colour: the format plan', () => {
  it('recommended reads the colour from the profile', () => {
    expect(stateFor().plan.bodyTextColor).toBe('default');
    expect(planFromProfile(profileWith({ bodyTextColor: '#222222' })).bodyTextColor).toBe('#222222');
    expect(bodyTextColorFor(stateFor())).toBe('default');
  });

  it('a profile value in the wrong shape falls back to the old brown', () => {
    expect(planFromProfile(profileWith({ bodyTextColor: 'brown' })).bodyTextColor).toBe('legacy');
    expect(planFromProfile(profileWith({ bodyTextColor: '#fff' })).bodyTextColor).toBe('legacy');
  });

  it('classic, new format, shopping posts and a missing state keep the old brown', () => {
    expect(bodyTextColorFor(stateFor('classic'))).toBe('legacy');
    expect(bodyTextColorFor(stateFor('modern'))).toBe('legacy');
    expect(bodyTextColorFor(stateFor(undefined, undefined, 'body', 'affiliate'))).toBe('legacy');
    expect(bodyTextColorFor(null)).toBe('legacy');
    expect(bodyTextColorFor(undefined)).toBe('legacy');
  });
});

describe('body text colour: the real paste HTML', () => {
  it('recommended: body paragraphs, list items and blank spacer lines carry no brown', () => {
    const result = paste(BODY, stateFor());
    expect(result.html).not.toContain(BROWN);
    const paragraphs = result.html.match(/<p\b[^>]*style="[^"]*"/g) ?? [];
    const coloured = paragraphs.filter((tag) => tag.includes('color:#000000'));
    expect(paragraphs.length).toBeGreaterThan(4);
    expect(coloured).toHaveLength(paragraphs.length);
    expect(result.html).toMatch(/data-rich-spacer="true" style="[^"]*color:#000000/);
  });

  it('recommended conclusion is not brown either', () => {
    expect(paste(CLOSING, stateFor(undefined, undefined, 'conclusion')).html).not.toContain(BROWN);
  });

  it('the colour is the only difference from the old paste: text and layout are untouched', () => {
    const state = stateFor();
    const colourful = paste(BODY, state);
    const legacy = paste(BODY, state, false);
    expect(legacy.html).toContain(BROWN);
    expect(colourful.html.split('color:#000000').join(`color:${BROWN}`)).toBe(legacy.html);
    expect(colourful.plainText).toBe(legacy.plainText);
    expect(colourful.paragraphCount).toBe(legacy.paragraphCount);
  });

  it('a profile colour is used as given, and a malformed one pastes the old brown', () => {
    expect(paste(BODY, stateFor(undefined, profileWith({ bodyTextColor: '#222222' }))).html).toContain('color:#222222');
    const wrong = stateFor(undefined, profileWith({ bodyTextColor: 'brown' }));
    expect(paste(BODY, wrong).html).toBe(paste(BODY, wrong, false).html);
  });

  it.each([
    ['classic', stateFor('classic')],
    ['new format', stateFor('modern')],
    ['shopping post', stateFor(undefined, undefined, 'body', 'affiliate')],
  ])('%s: the paste is exactly what it was, brown included', (_name, state) => {
    const result = paste(BODY, state);
    expect(result.html).toBe(paste(BODY, state, false).html);
    expect(result.html).toContain(`text-align:center;color:${BROWN};background-color:#ffffff;word-break:keep-all`);
    expect(result.html).not.toContain('color:#000000');
  });

  it('with no format state at all the paste is exactly what it was', () => {
    const plain = buildMobileRichHtml(BODY, { ...themes });
    const explicit = buildMobileRichHtml(BODY, { ...themes, bodyTextColor: bodyTextColorFor(null) });
    expect(explicit.html).toBe(plain.html);
    expect(plain.html).toContain(`text-align:center;color:${BROWN};background-color:#ffffff;word-break:keep-all`);
    expect(plain.html).not.toContain('color:#000000');
  });

  it('other colours stay: tables, the accent phrase, the pastel highlight, the question heading', () => {
    expect(tableOf(paste(BODY, stateFor()).html)).toBe(tableOf(paste(BODY, stateFor('classic')).html));
    expect(tableOf(paste(BODY, stateFor()).html)).not.toBe('');

    const accent = paste(CLOSING, stateFor(undefined, profileWith({ emphasis: 'bold', closingQuestionColor: true }), 'conclusion'));
    expect(accent.html).toContain('color:#9c5270;font-weight:700');
    expect(accent.html).not.toContain(BROWN);

    const highlight = paste(BODY, stateFor(undefined, profileWith({ emphasis: 'highlight' })));
    expect(highlight.html).toContain(themes.highlightTheme.background);
    expect(highlight.html).not.toContain(BROWN);

    const qa = paste('Q1. 정말 그럴까요?\n\nA. 네 그렇습니다.', stateFor());
    expect(qa.html).toContain('color:#5a3f35');
    expect(qa.html).not.toContain(BROWN);
  });
});

describe('body text colour: the one switch between "no colour" and "#000000"', () => {
  it('the editor default pastes as #000000 today', () => {
    expect(bodyColorDeclarations('default')).toEqual(['color:#000000']);
  });

  it('flipping the editor default to null drops the colour, and only for "default"', () => {
    expect(bodyColorDeclarations('default', null)).toEqual([]);
    expect(bodyColorDeclarations('#222222', null)).toEqual(['color:#222222']);
    expect(bodyColorDeclarations('legacy', null)).toEqual([`color:${BROWN}`]);
  });

  it('a missing or malformed value is the old brown', () => {
    expect(bodyColorDeclarations(undefined)).toEqual([`color:${BROWN}`]);
    expect(bodyColorDeclarations('legacy')).toEqual([`color:${BROWN}`]);
    expect(bodyColorDeclarations('brown' as never)).toEqual([`color:${BROWN}`]);
  });
});

describe('editorHelpers wiring', () => {
  const source = readFileSync(new URL('../automation/editorHelpers.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

  it('the body paste takes its colour from the format state, once', () => {
    expect(source.match(/bodyTextColor: bodyTextColorFor\(self\.__articleFormat\)/g)).toHaveLength(1);
  });
});
