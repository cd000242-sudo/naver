import { describe, expect, it } from 'vitest';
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
const ACCENT = '#9c5270';
const modern = (overrides: Record<string, unknown> = {}) => ({
  accentColor: ACCENT,
  keyword: 'SES 슈 외모 변화',
  emphasisLimit: 1,
  keywordBoldLimit: 1,
  closingQuestion: false,
  ...overrides,
});

const BODY = [
  '최근 다시 화제가 된 SES 슈 외모 변화를 보면서 저는 전후 사진보다 생활 습관이 더 눈에 들어오더라고요.',
  '',
  '전문가는 피부 장벽의 손상을 짚었어요. "관리하면 달라진다"는 말도 덧붙였고요.',
  '',
  '그래서 SES 슈 외모 변화를 두고 함부로 추측할 필요는 없어 보여요.',
].join('\n');

describe('buildMobileRichHtml — modern format', () => {
  it('replaces the pastel highlight with one coloured bold phrase', () => {
    const classic = buildMobileRichHtml(BODY, { ...themes, highlight: true, maxHighlights: 6 });
    expect(classic.html).toContain(themes.highlightTheme.background);

    const result = buildMobileRichHtml(BODY, { ...themes, highlight: true, maxHighlights: 1, modern: modern() });
    expect(result.html).not.toContain(themes.highlightTheme.background);
    expect(result.html.match(new RegExp(`color:${ACCENT};font-weight:700`, 'g'))).toHaveLength(1);
    expect(result.emphasisCount).toBe(1);
  });

  it('bolds the primary keyword once per paste and reports it', () => {
    const result = buildMobileRichHtml(BODY, { ...themes, highlight: true, maxHighlights: 1, modern: modern() });
    expect(result.html.match(/<strong style="font-weight:700;color:inherit">SES 슈 외모 변화<\/strong>/g)).toHaveLength(1);
    expect(result.keywordBoldCount).toBe(1);
  });

  it('keeps the plain text byte-identical to the classic format (commit boundary compares it)', () => {
    const classic = buildMobileRichHtml(BODY, { ...themes, highlight: true, maxHighlights: 6 });
    const result = buildMobileRichHtml(BODY, { ...themes, highlight: true, maxHighlights: 1, modern: modern({ closingQuestion: true }) });
    expect(result.plainText).toBe(classic.plainText);
    expect(result.paragraphCount).toBe(classic.paragraphCount);
  });

  it('colours the closing reader question only when asked to', () => {
    const conclusion = '결국 지금의 자신을 관리하는 게 더 중요하지 않을까요?\n\n여러분은 피부 케어와 생활 습관 중 어느 쪽이 더 중요하다고 생각하시나요?';
    const off = buildMobileRichHtml(conclusion, { ...themes, highlight: true, maxHighlights: 0, modern: modern() });
    expect(off.html).not.toContain(`color:${ACCENT}`);
    const on = buildMobileRichHtml(conclusion, { ...themes, highlight: true, maxHighlights: 0, modern: modern({ closingQuestion: true }) });
    expect(on.html).toContain(`color:${ACCENT};font-weight:700`);
    expect(on.html).toContain('어느 쪽이 더 중요하다고 생각하시나요?</span>');
    // Only the last paragraph is the reader question; the rhetorical one above stays plain.
    expect(on.html.match(new RegExp(`color:${ACCENT}`, 'g'))).toHaveLength(1);
  });

  it('leaves the classic output untouched when no modern format is passed', () => {
    const a = buildMobileRichHtml(BODY, { ...themes, highlight: true, maxHighlights: 6 });
    expect(a.emphasisCount).toBeUndefined();
    expect(a.keywordBoldCount).toBeUndefined();
  });

  it('does not bold the keyword inside a table, heading or list', () => {
    const text = '## SES 슈 외모 변화 정리\n\n| 구분 | 내용 |\n| --- | --- |\n| SES 슈 외모 변화 | 생활 습관 |\n\n- SES 슈 외모 변화\n- 다른 항목';
    const result = buildMobileRichHtml(text, { ...themes, highlight: true, maxHighlights: 1, modern: modern() });
    expect(result.keywordBoldCount).toBe(0);
    expect(result.html).not.toContain('<strong style="font-weight:700;color:inherit">');
  });
});
