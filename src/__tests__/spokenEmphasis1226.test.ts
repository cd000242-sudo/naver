// A person marks a sentence, never half of one: articles broken into short lines had "그러면서 AI 등을 이용한" in yellow (2026-12-26).
import { describe, expect, it } from 'vitest';
import { buildMobileRichHtml, SOFT_HIGHLIGHT_THEMES } from '../automation/richTextPaste';
import { completeSpokenSentences } from '../content/sentenceParagraphs';

const theme = SOFT_HIGHLIGHT_THEMES[0];
const marked = (text: string, max = 1): string[] => [...buildMobileRichHtml(text, { highlight: true, maxHighlights: max, highlightTheme: theme }).html
  .matchAll(new RegExp(`<span style="background-color:${theme.background}[^>]*>([^<]*)</span>`, 'g'))].map((m) => m[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'"));
const accent = { accentColor: '#9c5270', keyword: '', emphasisLimit: 1, keywordBoldLimit: 0, closingQuestion: false };
const coloured = (text: string): string[] => [...buildMobileRichHtml(text, { highlight: true, maxHighlights: 1, modern: accent }).html
  .matchAll(/<span style="color:#9c5270[^>]*>([^<]*)<\/span>/g)].map((m) => m[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'"));

describe('completeSpokenSentences', () => {
  it('joins the lines of one sentence and leaves out what does not end', () => {
    expect(completeSpokenSentences(['빗길 닦임과 발수 효과는', '아직 못 겪었다고 솔직히 남겼더라고요', '그래서 덤으로 두고'])).toEqual([
      { from: 0, to: 1, text: '빗길 닦임과 발수 효과는 아직 못 겪었다고 솔직히 남겼더라고요' },
    ]);
  });
  it('does not take 필요 · 그보다 · 날마다 · 다음 · 쓰니까 for the end of a sentence', () => {
    for (const line of ['확인이 필요', '생각했던 그보다', '하루에 날마다', '그리고 바로 다음', '자주 쓰니까']) expect(completeSpokenSentences([line])).toEqual([]);
  });
  it('ends at laughter, dots and quotations too', () => {
    expect(completeSpokenSentences(['진짜 웃겼어요 ㅎㅎ', '"있어, 왜?"', '그게 다였죠..']).map((s) => s.from)).toEqual([0, 1, 2]);
  });
  it('leaves out a sentence over more than two lines: marking it would paint the paragraph', () => {
    expect(completeSpokenSentences(['블랙을 입은 분도', '페일블루를 입은 분도', '바람을 막아 주는 효과를 좋아했거든요'])).toEqual([]);
  });
});

describe('what is marked in an article of short lines', () => {
  it('is never a piece of a sentence', () => {
    expect(marked("듀엣곡 '우리 사랑하게 됐어요'를\n열두 해 만에 무대에서\n다시 부르기로 했거든요")).toEqual([]);
    expect(marked('빗길 닦임과 발수 효과는\n아직 못 겪었다고 솔직히 남겼더라고요')).toEqual(['빗길 닦임과 발수 효과는', '아직 못 겪었다고 솔직히 남겼더라고요']);
  });
  it('is the quoted remark when the paragraph has one', () => {
    expect(marked('물어보니 딱 한마디였어요\n"있어, 왜?"\n다들 웃고 넘어갔죠')).toEqual(['"있어, 왜?"']);
  });
  it('is taken from another paragraph when the best one has only pieces', () => {
    expect(marked("유튜브 채널 '하하 PD'에\n친한 개그맨들이 모인\n그날 저녁 자리에서\n\n두 차의 가격 차이는\n510만 원입니다")).toEqual(['두 차의 가격 차이는', '510만 원입니다']);
  });
  it('is not a piece either when a phrase is coloured instead', () => {
    expect(coloured("그러면서 AI 등을 이용한\n'부정행위' 신고가 들어온\n두 번째 시험이었는데")).toEqual([]);
    expect(coloured('결혼식 축의금은\n"축의금 더블"이었습니다')).toEqual(['"축의금 더블"']);
    expect(coloured('날짜만 옮기는 게 문제 해결은 아니잖아요 ㅎㅎ\n그쵸?')).toEqual(['날짜만 옮기는 게 문제 해결은 아니잖아요']);
  });
});
