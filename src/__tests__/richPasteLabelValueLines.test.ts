/**
 * richPasteLabelValueLines.test.ts
 *
 * [2026-12-17] Owner's screen: a fact summary pasted as
 *   지원 금액 : 1인당 10만 원
 *   (blank paragraph)
 *   대상 : ...
 * Every "label : value" line became its own paragraph with a spacer after it. A run of such lines is one summary:
 * it stays one paragraph with <br> breaks, and a spacer goes only before and after the run.
 */
import { describe, it, expect } from 'vitest';
import { buildMobileRichHtml, buildPastePreviewText } from '../automation/richTextPaste';
import { isLabelValueLine, tightenLabelValueRuns, mergeLabelValueRuns } from '../automation/labelValueLines';

const SPACER = 'data-rich-spacer="true"';
const LEAD = '언론에 보도된 내용만 정리하면 이렇습니다.';
const ITEMS = [
  '지원 금액 : 1인당 10만 원',
  '대상 : 2026년 12월 3일부터 신청일까지 무안군에 주소를 둔 군민',
  '현장 지급 : 12월 28일~31일, 공무원이 마을을 방문해 접수·지급',
  '미수령자 신청 : 2027년 1월 4일~29일, 주소지 읍·면사무소',
];
const TAIL = '신청 기간을 놓치면 받을 수 없으니 날짜를 확인해 두세요.';

function spacerCount(html: string): number {
  return html.split(SPACER).length - 1;
}

describe('isLabelValueLine', () => {
  it('accepts short-label fact lines', () => {
    for (const line of ITEMS) expect(isLabelValueLine(line)).toBe(true);
    expect(isLabelValueLine('총액 : 4년 80억 원 (보장 60억, 옵션 20억)')).toBe(true);
    expect(isLabelValueLine('1인 가구: 10만 원')).toBe(true);
    expect(isLabelValueLine('브랜드 ： 확인되지 않음')).toBe(true);
  });

  it('rejects prose, headings, lists, tables, Q&A, times and links', () => {
    expect(isLabelValueLine(LEAD)).toBe(false);
    expect(isLabelValueLine('## 지원 대상 : 누구인가')).toBe(false);
    expect(isLabelValueLine('- 지원 금액 : 10만 원')).toBe(false);
    expect(isLabelValueLine('1. 지원 금액 : 10만 원')).toBe(false);
    expect(isLabelValueLine('| 구분 : 금액 | 10만 원 |')).toBe(false);
    expect(isLabelValueLine('Q: 언제 받나요?')).toBe(false);
    expect(isLabelValueLine('A1: 12월 28일부터입니다.')).toBe(false);
    expect(isLabelValueLine('접수는 오전 10:30 부터입니다.')).toBe(false);
    expect(isLabelValueLine('https://example.com/a : b')).toBe(false);
    expect(isLabelValueLine('그런데 여기서 한 가지 더 확인할 것이 있습니다. 바로 기준일 : 12월 3일')).toBe(false);
    expect(isLabelValueLine('[사진 2: 접수 창구 모습]')).toBe(false);
  });
});

describe('tightenLabelValueRuns / mergeLabelValueRuns', () => {
  it('drops blank lines only between consecutive fact lines', () => {
    const text = [LEAD, '', ITEMS[0], '', ITEMS[1], '', '', ITEMS[2], '', TAIL].join('\n');
    expect(tightenLabelValueRuns(text)).toBe([LEAD, '', ITEMS[0], ITEMS[1], ITEMS[2], '', TAIL].join('\n'));
  });

  it('leaves text without a run untouched', () => {
    const text = [LEAD, '', ITEMS[0], '', TAIL, '', ITEMS[1]].join('\n');
    expect(tightenLabelValueRuns(text)).toBe(text);
  });

  it('merges a run of two or more lines and keeps a single line as it is', () => {
    expect(mergeLabelValueRuns([LEAD, ITEMS[0], ITEMS[1], TAIL, ITEMS[2]]))
      .toEqual([LEAD, `${ITEMS[0]}\n${ITEMS[1]}`, TAIL, ITEMS[2]]);
  });
});

describe('rich paste keeps a fact summary together', () => {
  it('blank-separated fact lines become one paragraph with line breaks', () => {
    const text = [LEAD, '', ...ITEMS.flatMap((item) => [item, '']), TAIL].join('\n');
    const { html, plainText, paragraphCount } = buildMobileRichHtml(text);

    // lead + one summary paragraph + tail
    expect(paragraphCount).toBe(3);
    // spacer after lead, after the summary, and the closing reset spacer — none between the fact lines
    expect(spacerCount(html)).toBe(3);
    const summary = html.split('</p>').find((part) => part.includes('지원 금액'))!;
    for (const item of ITEMS) expect(summary).toContain(item.split(' : ')[0]);
    expect(summary.split('<br>').length - 1).toBe(ITEMS.length - 1);
    expect(plainText).toContain(ITEMS.join('\n'));
  });

  it('single-newline fact lines behave the same', () => {
    const text = [LEAD, '', ITEMS.join('\n'), '', TAIL].join('\n');
    const { html, paragraphCount } = buildMobileRichHtml(text);
    expect(paragraphCount).toBe(3);
    expect(spacerCount(html)).toBe(3);
  });

  it('ordinary paragraphs keep their spacers (no regression)', () => {
    const text = [LEAD, '', TAIL, '', '세 번째 문단도 그대로 나뉘어야 합니다.'].join('\n');
    const { html, paragraphCount } = buildMobileRichHtml(text);
    expect(paragraphCount).toBe(3);
    expect(spacerCount(html)).toBe(3);
    expect(html).not.toContain('<br></span>');
  });

  it('a lone fact line stays an ordinary paragraph', () => {
    const text = [LEAD, '', ITEMS[0], '', TAIL].join('\n');
    const { html, paragraphCount } = buildMobileRichHtml(text);
    expect(paragraphCount).toBe(3);
    expect(spacerCount(html)).toBe(3);
  });

  it('the text preview shows the same joined lines', () => {
    const text = [LEAD, '', ...ITEMS.flatMap((item) => [item, '']), TAIL].join('\n');
    expect(buildPastePreviewText(text, { maxChunkChars: 200 })).toContain(`${ITEMS[0]}\n${ITEMS[1]}\n${ITEMS[2]}`);
  });
});
