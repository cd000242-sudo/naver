import { describe, expect, it } from 'vitest';
import {
  applyKeywordBold,
  pickEmphasisPhrase,
  renderModernParagraph,
  splitTrailingQuestions,
  type ModernParagraphTools,
} from '../automation/modernInlineFormat';

const ACCENT = '#9c5270';
const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const tools: ModernParagraphTools = {
  formatPlain: (text) => `<span>${escape(text)}</span>`,
  splitSentences: (text) => (text.match(/[^.!?]+[.!?]?/g) || []).map((s) => s.trim()).filter(Boolean),
  score: (text) => (text.includes('핵심') ? 5 : 1),
  escape,
};

describe('pickEmphasisPhrase', () => {
  it('takes the object phrase between the topic and the predicate (reference: 피부 장벽의 손상)', () => {
    expect(pickEmphasisPhrase('전문가는 피부 장벽의 손상을 짚었어요.')).toEqual({
      before: '전문가는 ',
      phrase: '피부 장벽의 손상',
      after: '을 짚었어요.',
    });
  });

  it('prefers a quoted remark when the sentence carries one', () => {
    const split = pickEmphasisPhrase('아이들은 “엄마 아이돌 같아”라고 말했어요.');
    expect(split?.phrase).toBe('“엄마 아이돌 같아”');
    expect(`${split?.before}${split?.phrase}${split?.after}`).toBe('아이들은 “엄마 아이돌 같아”라고 말했어요.');
  });

  it('keeps long phrases short by starting at a clause boundary (reference: …바꾸기 시작했다는 것)', () => {
    const sentence = '방송에서 확인된 핵심은 슈가 자신의 피부 상태를 확인하고 전문가의 도움을 받으면서 관리 방법과 생활 습관을 바꾸기 시작했다는 것이니까요.';
    const split = pickEmphasisPhrase(sentence);
    expect(split).not.toBeNull();
    expect(split!.phrase).toBe('관리 방법과 생활 습관을 바꾸기 시작했다는');
    expect(split!.phrase.length).toBeLessThanOrEqual(26);
    expect(`${split!.before}${split!.phrase}${split!.after}`).toBe(sentence);
  });

  it('returns null for fragments too short to emphasise', () => {
    expect(pickEmphasisPhrase('네.')).toBeNull();
    expect(pickEmphasisPhrase('')).toBeNull();
  });
});

describe('applyKeywordBold', () => {
  it('bolds outside tags only, up to the limit', () => {
    const result = applyKeywordBold('<span title="수비상">수비상 얘기, 수비상 또</span>', '수비상', 1);
    expect(result.count).toBe(1);
    expect(result.html).toBe('<span title="수비상"><strong style="font-weight:700;color:inherit">수비상</strong> 얘기, 수비상 또</span>');
  });

  it('counts an already bold keyword and adds nothing on top of it', () => {
    const result = applyKeywordBold('<strong>수비상</strong> 그리고 수비상', '수비상', 1);
    expect(result.count).toBe(1);
    expect(result.html).toBe('<strong>수비상</strong> 그리고 수비상');
  });

  it('matches the escaped keyword and does nothing without a keyword or budget', () => {
    expect(applyKeywordBold('A&amp;B 소식', 'A&B', 1).html).toContain('<strong style="font-weight:700;color:inherit">A&amp;B</strong>');
    expect(applyKeywordBold('수비상', '', 1)).toEqual({ html: '수비상', count: 0 });
    expect(applyKeywordBold('수비상', '수비상', 0)).toEqual({ html: '수비상', count: 0 });
  });
});

describe('splitTrailingQuestions', () => {
  it('keeps at most two trailing question sentences', () => {
    expect(splitTrailingQuestions(['정리했어요.', '어떠세요?', '여러분은 어느 쪽인가요?'])).toEqual({
      lead: ['정리했어요.'],
      questions: ['어떠세요?', '여러분은 어느 쪽인가요?'],
    });
    expect(splitTrailingQuestions(['하나?', '둘?', '셋?'])).toEqual({ lead: ['하나?'], questions: ['둘?', '셋?'] });
    expect(splitTrailingQuestions(['질문이 아닙니다.'])).toEqual({ lead: ['질문이 아닙니다.'], questions: [] });
  });
});

describe('renderModernParagraph', () => {
  const format = { accentColor: ACCENT, keyword: '슈', keywordBoldLimit: 1 };

  it('colours one phrase of the best sentence instead of a pastel background', () => {
    const out = renderModernParagraph('도입 문장입니다. 전문가는 핵심 피부 장벽의 손상을 짚었어요.', 'emphasis', format, tools);
    expect(out.emphasized).toBe(true);
    expect(out.html).toContain(`color:${ACCENT}`);
    expect(out.html).toContain('font-weight:700');
    expect(out.html).toContain('핵심 피부 장벽의 손상</span>');
    expect(out.html).not.toContain('background-color:#fff3bf');
  });

  it('colours the trailing reader question in the closing paragraph', () => {
    const out = renderModernParagraph('결국 관리가 중요해요. 여러분은 어느 쪽이 더 중요하다고 생각하시나요?', 'closing', format, tools);
    expect(out.html).toContain(`<span style="color:${ACCENT};font-weight:700;`);
    expect(out.html).toContain('여러분은 어느 쪽이 더 중요하다고 생각하시나요?</span>');
    expect(out.keywordBolds).toBe(0);
  });

  it('falls back to a plain paragraph with keyword bold when there is no question', () => {
    const out = renderModernParagraph('슈의 근황입니다.', 'closing', format, tools);
    expect(out.emphasized).toBe(false);
    expect(out.keywordBolds).toBe(1);
    expect(out.html).toContain('<strong style="font-weight:700;color:inherit">슈</strong>');
  });
});
