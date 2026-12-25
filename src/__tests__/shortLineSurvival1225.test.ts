import { describe, expect, it, vi } from 'vitest';
import { removeDuplicateHeadings } from '../contentDuplicateCleanup.js';
import { applySectionEdits, buildArticleModel } from '../quality/critique/sectionModel.js';
import { buildMobileRichHtml, pickRichArticleThemes } from '../automation/richTextPaste.js';
import { extractSemiAutoHeadingsFromBody } from '../renderer/utils/semiAutoHeadingExtractor.js';
import { formatParagraph, normalizeReadableBodyText } from '../renderer/utils/textFormatUtils.js';
import { normalizeTitleWhitespace } from '../contentTextHelpers';
import { enforceSentenceParagraphs } from '../content/sentenceParagraphs.js';
import type { StructuredContent } from '../contentGenerator';

vi.spyOn(console, 'warn').mockImplementation(() => {});

/**
 * [2026-12-25 live, shopping post 2026-12-15] The table and three paragraphs of the last section were published twice.
 *  1) removeDuplicateHeadings dropped every paragraph of 20 characters or less, so the 17-18 character heading lines vanished.
 *  2) The body then had no marker for section 5, section 4 absorbed it, and the review step wrote the merged text back.
 */
const headings = [
  { title: '어깨가 커 보여서 색을 바꿨어요', content: '공용이라 어깨가 넉넉하게 나와서 밝은 색으로 바꾸니 한결 나아 보였어요.' },
  { title: '씬라이트 3가지 중 이 공용이 가장 단순해요', content: '여성용 두 제품은 라글란 절개인데 이 제품은 어깨가 정핏으로 들어가 있어요.' },
  { title: '소재와 색상 코드, 한 번에 보기', content: '겉감은 나일론이고 충전재는 폴리에스터라 가볍게 겹쳐 입기에 부담이 없어요.' },
];
const bodyOf = (items: typeof headings): string => items.map((h) => `${h.title}\n\n${h.content}`).join('\n\n\n');

import { stripReviewTitlePrefixFromHeading } from '../contentTitlePrefixHelpers';

describe('short lines survive the duplicate cleanup', () => {
  it('keeps heading lines of 20 characters or less', () => {
    const result = removeDuplicateHeadings(bodyOf(headings), headings);
    for (const h of headings) expect(result).toContain(h.title);
  });

  it('keeps the short lines a person writes, laughter included, in their own place', () => {
    const lines = [
      '단톡방 프로필이 전부 아기돼지 사진으로 바뀌어 있었다는 이야기예요',
      'ㅋㅋㅋㅋㅋㅋ',
      '이게 진짜예요?',
      '무당이 던진 질문 하나에 스튜디오가 조용해졌다고 합니다',
      '저는 여기서 멈췄어요',
      'ㅋㅋㅋㅋㅋㅋ',
      '결혼식까지 한 달이 남은 상황이라 다들 놀랄 수밖에 없었던 거죠',
    ];
    expect(removeDuplicateHeadings(lines.join('\n\n'), [{ title: '소제목' }]).split('\n\n')).toEqual(lines);
  });

  it('still drops leftovers that carry no letters', () => {
    expect(removeDuplicateHeadings('충분히 길어서 그대로 남는 본문 문단 하나입니다\n\n---\n\n***', [{ title: '소제목' }]))
      .toBe('충분히 길어서 그대로 남는 본문 문단 하나입니다');
  });

  it('removes only the repeated sentence and keeps line breaks and question marks around it', () => {
    const body = [
      '두 사람이 서로를 의심하게 되는 계기가 이 장면에서 나옵니다',
      '그런데 이걸 누가 알았을까요?\n두 사람이 서로를 의심하게 되는 계기가 바로 이 장면에서 나옵니다.\n저는 다시 돌려 봤어요!',
    ].join('\n\n');
    const result = removeDuplicateHeadings(body, [{ title: '소제목' }]);
    expect(result).not.toContain('바로 이 장면');
    expect(result).toContain('그런데 이걸 누가 알았을까요?\n저는 다시 돌려 봤어요!');
  });
});

describe('a section never absorbs the next one when a heading line is missing from the body', () => {
  const draft = {
    selectedTitle: '제목', introduction: '도입부 문장입니다.', conclusion: '마무리 문장입니다.',
    headings, bodyPlain: bodyOf(headings).replace(`${headings[2].title}\n\n`, ''),
  } as unknown as StructuredContent;

  it('reads each section from its own text', () => {
    const texts = buildArticleModel(draft).sections.filter((s) => s.kind === 'section').map((s) => s.text);
    expect(texts).toEqual(headings.map((h) => h.content));
  });

  it('writes an edit back to its own section only', () => {
    const model = buildArticleModel(draft);
    const next = applySectionEdits(draft, model, { s2: '여성용 두 제품은 라글란 절개이고 이 제품은 어깨선이 정핏이에요.' });
    expect(next.headings?.[1]?.content).not.toContain('나일론');
    expect(next.headings?.[2]?.content).toBe(headings[2].content);
    expect(String(next.bodyPlain).match(/나일론/g)).toHaveLength(1);
  });
});

describe('spoken line rhythm', () => {
  const spoken = '허경환 씨 결혼 소식 보셨나요\n혼전임신까지 같이 터졌더라고요 ㅋㅋ\n\n처음엔 그냥 축하할 일이구나\n했는데 자료를 읽다 멈췄어요..';

  it('keeps the line breaks of short lines that carry no period', () => {
    expect(enforceSentenceParagraphs(spoken, 2)).toBe(spoken);
  });

  it('keeps longer spoken lines too, as long as they carry no period', () => {
    const block = '먼저 산 분 중에 개봉하자마자 냄새가 올라와서 바로 입기 어려웠다는 분이 계세요\n그래서 입기 전에 한 번 세탁하시면 됩니다';
    expect(enforceSentenceParagraphs(block, 3)).toBe(block);
  });

  it('is not glued together by one long quotation in the block', () => {
    const block = '당내에서도 한 번에 정리된 건 아니에요\n정책 신뢰성을 훼손해선 안 되니 이번엔 과세하자는 입장과, 인프라 준비가 덜 됐으니 한 번 더 미루자는 의견이 맞섰다고 해요\n결국 유예 방침으로 결정됐고요';
    expect(enforceSentenceParagraphs(block, 3)).toBe(block);
    const wrapped = '정책 신뢰성을 훼손해선 안 되니 이번에는 과세해야 한다는 입장과 인프라 준비가 덜 됐으니 한 번 더 미루자는 의견이\n서로 맞섰다고 해요';
    expect(enforceSentenceParagraphs(wrapped, 3)).toBe(wrapped.replace('\n', ' '));
  });

  it('keeps the space after a comma between two amounts in a heading', () => {
    expect(normalizeTitleWhitespace('1,000만원 벌면 165만원, 250만원까지는 0원')).toBe('1,000만원 벌면 165만원, 250만원까지는 0원');
    expect(normalizeTitleWhitespace('가격은 1, 000원')).toBe('가격은 1,000원');
  });

  it('joins prose that was hard-wrapped in the middle of a sentence', () => {
    expect(enforceSentenceParagraphs('어깨가 넉넉하게 나왔어요. 밝은 색이\n한결 나았어요. 그래서 바꿨어요.', 3)).toBe('어깨가 넉넉하게 나왔어요. 밝은 색이 한결 나았어요. 그래서 바꿨어요.');
  });

  it('survives the editor normalizer and shows its line breaks in the preview', () => {
    expect(normalizeReadableBodyText(spoken)).toBe(spoken);
    // A marked heading right on top of the lines used to push a blank line between every one of them.
    expect(normalizeReadableBodyText('## 첫 소제목\n결혼 소식 보셨나요\n저는 좀 놀랐어요 ㅎㅎ')).toBe('## 첫 소제목\n\n결혼 소식 보셨나요\n저는 좀 놀랐어요 ㅎㅎ');
    expect(formatParagraph('첫 줄이에요\n둘째 줄이에요')).toContain('첫 줄이에요<br>둘째 줄이에요');
  });

  it('still joins prose sentences that end with periods into one paragraph', () => {
    expect(enforceSentenceParagraphs('어깨가 넉넉하게 나왔어요.\n밝은 색이 한결 나았어요.', 3)).toBe('어깨가 넉넉하게 나왔어요. 밝은 색이 한결 나았어요.');
  });
});

describe('published page keeps the spoken blocks', () => {
  const themes = pickRichArticleThemes(() => 0.1);
  const paragraphs = (html: string): string[] => (html.match(/<p\b[^>]*>[\s\S]*?<\/p>/g) || [])
    .map((p) => p.replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '').trim());

  it('types two short lines as one paragraph and leaves one blank line between blocks', () => {
    const { html } = buildMobileRichHtml('허경환 씨 결혼 소식 보셨나요\n혼전임신까지 같이 터졌더라고요\n\n처음엔 축하할 일이구나 했는데\n자료를 읽다 멈췄어요 ㅋㅋ', { ...themes });
    expect(paragraphs(html)).toEqual([
      '허경환 씨 결혼 소식 보셨나요\n혼전임신까지 같이 터졌더라고요', '',
      '처음엔 축하할 일이구나 했는데\n자료를 읽다 멈췄어요 ㅋㅋ', '',
    ]);
  });

  it('breaks a long run of spoken lines into small blocks', () => {
    const run = Array.from({ length: 9 }, (_, i) => `여기까지 읽고 ${i + 1}번이나 웃었어요 ㅋㅋ`).join('\n');
    const blocks = paragraphs(buildMobileRichHtml(run, { ...themes }).html).filter(Boolean);
    expect(blocks.map((b) => b.split('\n').length)).toEqual([3, 3, 3]);
  });

  it('keeps question and answer lines on their own path', () => {
    const { html } = buildMobileRichHtml('Q. 세탁기에 돌려도 되나요\nA. 울 코스로 돌리면 됩니다', { ...themes });
    expect(paragraphs(html).filter(Boolean)).toHaveLength(2);
  });
});

describe('a pasted spoken article without ## marks', () => {
  const pasted = [
    '허경환 씨 결혼 소식 보셨나요\n혼전임신까지 같이 터졌더라고요', '처음엔 그냥 축하할 일이구나\n했는데 자료를 읽다 멈췄어요',
    '새신랑 기운을 느낀 무당 설화', '설화가 이런 말을 먼저 꺼냅니다\n“오늘 제가 여기 와서 자꾸', '제작진 중에 3개월차 새신랑이\n실제로 현장에 있었다고 하더라고요',
    '7월 핑계고, 장가는 다음 주에', '그 영상은 조회수가 약 800만 회를\n넘길 만큼 큰 화제가 됐습니다', '무당의 예언, 우연일까요 소름일까요?',
  ].join('\n\n');

  it('takes only the lines that stand alone as headings', () => {
    expect(extractSemiAutoHeadingsFromBody(pasted).map((h) => h.title)).toEqual(['새신랑 기운을 느낀 무당 설화', '7월 핑계고, 장가는 다음 주에']);
  });

  // [2026-12-26 review] The rule above alone took every heading away from a manuscript pasted as "heading / line / line".
  it('keeps headings that sit right on top of their short lines', () => {
    const sections = ['허경환 결혼 발표', '혼전임신까지 알렸다', '팬들이 놀란 까닭'].map((title) => `${title}\n식은 내년 봄이래요\n장소는 아직 안 정했고요`);
    expect(extractSemiAutoHeadingsFromBody(sections.join('\n\n')).map((h) => h.title)).toEqual(['허경환 결혼 발표', '혼전임신까지 알렸다', '팬들이 놀란 까닭']);
  });

  it('keeps them when a heading carries more than one block', () => {
    const body = '결혼 소식 보셨나요\n저도 놀랐어요\n\n허경환 결혼 발표\n식은 내년 봄이래요\n\n장소는 아직이고요\n하객도 안 정했대요\n\n팬들이 놀란 까닭\n티를 전혀 안 냈거든요';
    expect(extractSemiAutoHeadingsFromBody(body).map((h) => h.title)).toEqual(['허경환 결혼 발표', '팬들이 놀란 까닭']);
  });

  it('finds none in a spoken article that has none', () => {
    const body = '결혼 소식 보셨나요\n저도 놀랐어요\n\n처음엔 그냥 축하할 일이구나\n했는데 멈췄어요\n\n제작진 중에 새신랑이\n실제로 있었대요\n\n그 영상은 조회수가 800만 회를\n넘겼다고 하더라고요';
    expect(extractSemiAutoHeadingsFromBody(body)).toEqual([]);
  });
});

describe('a heading that opens like the title keeps its numbers', () => {
  it('does not cut inside a thousands number', () => {
    const heading = '보조금 받으면 4,300만원이라는 말은 계산할 수 없는 숫자예요';
    const title = '보조금 받으면 4,300만원이라던 EV7, 아직 실구매가를 못 구하는 이유';
    expect(stripReviewTitlePrefixFromHeading(heading, title, '')).toBe(heading);
  });

  it('does not cut between a number and its unit', () => {
    const heading = 'EV5가 5,323만 원이라 EV7은 그보다 높게 전망됩니다';
    expect(stripReviewTitlePrefixFromHeading(heading, 'EV5가 5,323만 원인데 EV7은 더 비싸다는 전망', '')).toBe(heading);
    expect(stripReviewTitlePrefixFromHeading(heading, '기아 EV5가 5,323만 원인데 더 비싸다는 전망', '')).toBe(heading);
  });

  it('still drops a title phrase that is not part of a number', () => {
    expect(stripReviewTitlePrefixFromHeading('김도영 MVP 수상, 수비상이 먼저였다', '김도영 MVP 수상, 달라진 수비', '')).toBe('수비상이 먼저였다');
  });
});
