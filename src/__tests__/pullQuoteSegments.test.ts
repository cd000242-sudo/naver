import { describe, expect, it } from 'vitest';
import { isPullQuoteLine, splitPullQuoteSegments } from '../automation/pullQuoteSegments';
import { buildMobileRichHtml } from '../automation/richTextPaste';

const visible = (value: string) => value.replace(/\s+/g, ' ').trim();

describe('isPullQuoteLine', () => {
  it('accepts a short line that is entirely one quoted remark', () => {
    expect(isPullQuoteLine('“내 얼굴이 왜 이래?”')).toBe(true);
    expect(isPullQuoteLine('"엄마 아이돌 같아"')).toBe(true);
  });

  it('rejects prose, long quotes and lines with text outside the quote', () => {
    expect(isPullQuoteLine('그는 "괜찮다"고 말했어요.')).toBe(false);
    expect(isPullQuoteLine(`“${'가'.repeat(45)}”`)).toBe(false);
    expect(isPullQuoteLine('“가”')).toBe(false);
    expect(isPullQuoteLine('평범한 문장입니다.')).toBe(false);
  });
});

describe('splitPullQuoteSegments', () => {
  const body = [
    '한때 원조 요정으로 불렸던 슈가 거울을 보다 놀랐어요.',
    '',
    '“내 얼굴이 왜 이래?”',
    '',
    '그런데 한 달 뒤에는 다른 말을 들었다고 전했어요.',
  ].join('\n');

  it('cuts a standalone quoted line out as its own quote segment', () => {
    const result = splitPullQuoteSegments(body, 2);
    expect(result.map((segment) => segment.kind)).toEqual(['text', 'quote', 'text']);
    expect(result[1].text).toBe('“내 얼굴이 왜 이래?”');
  });

  it('keeps the visible text identical to pasting the whole section at once', () => {
    const segments = splitPullQuoteSegments(body, 2);
    const joined = segments
      .map((segment) => (segment.kind === 'quote' ? segment.text : buildMobileRichHtml(segment.text, { highlight: false }).plainText))
      .join('\n\n');
    expect(visible(joined)).toBe(visible(buildMobileRichHtml(body, { highlight: false }).plainText));
  });

  it('respects the per-post budget and leaves everything as text when it is spent', () => {
    expect(splitPullQuoteSegments(body, 0)).toEqual([{ kind: 'text', text: body }]);
    const twoQuotes = `${body}\n\n“두 번째 한마디”\n\n끝 문장입니다.`;
    const one = splitPullQuoteSegments(twoQuotes, 1);
    expect(one.filter((segment) => segment.kind === 'quote')).toHaveLength(1);
  });

  it('does not split a quote line that sits inside a paragraph block', () => {
    const inline = '앞 문장입니다.\n“붙어 있는 인용”\n뒤 문장입니다.';
    expect(splitPullQuoteSegments(inline, 2)).toEqual([{ kind: 'text', text: inline }]);
  });

  it('leaves Q/A blocks and table-reference text alone', () => {
    const qa = `Q1. 질문인가요?\n\n“한마디”\n\nA1. 답입니다.`;
    expect(splitPullQuoteSegments(qa, 2)).toEqual([{ kind: 'text', text: qa }]);
    const tableCue = `아래 표로 정리했어요.\n\n“한마디”\n\n끝입니다.`;
    expect(splitPullQuoteSegments(tableCue, 2)).toEqual([{ kind: 'text', text: tableCue }]);
  });

  it('never returns an empty text segment when the quote is first or last', () => {
    const result = splitPullQuoteSegments('“처음 한마디”\n\n본문입니다.', 2);
    expect(result).toEqual([
      { kind: 'quote', text: '“처음 한마디”' },
      { kind: 'text', text: '본문입니다.' },
    ]);
  });
});
