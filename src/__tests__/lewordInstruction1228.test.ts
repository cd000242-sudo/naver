/**
 * A LEWORD writing guide pasted into the personal prompt box (2026-12-28).
 * Measured before: "[사진: …]" stayed in the article three to five times, and the given title was replaced by another one.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PHOTO_HINT_LABEL, photoNotesIn, stripPhotoNotes, takePhotoNotes, withPhotoHint } from '../content/photoNotes';
import { instructionTitleOf, withInstructionTitle } from '../content/instructionTitle';
import { finalizeStructuredContent } from '../contentGenerator';
import { enrichImageItemsWithArticleContext } from '../image/contextualImagePrompt';
import { dailyCollectHeadingBodies } from '../main/services/dailyImageCollect';
import { buildFanoutPrompt } from '../crawler/issueHarness/queryFanout';

const GUIDE = (title: string, topic = '원문 제목: "구본혁 있는데 또?" LG 박민·박지훈까지') => `네이버 블로그 홈판에 올릴 글 한 편을 써 주세요.

[제목]
${title}
- 이 제목으로 씁니다. 글 전체가 이 제목 하나에 대한 답입니다.
- 제목이 약속한 답을 본문에서 반드시 줍니다.

[소재]
${topic}
원문 주소: https://blog.naver.com/writedo/224533185298

[이 글의 각도]
- 돈과 값`;
const TITLE = '50억 박동원 보낸 LG, 대신 받은 26세는 1루도 외야도 본다';
const source = (over: Record<string, unknown> = {}) => ({ customPrompt: GUIDE(TITLE), rawText: '자료', metadata: { keywords: ['LG 보상선수'] }, ...over });
const quiet = () => undefined;

describe('본문 속 사진 표시', () => {
  const article = {
    selectedTitle: '제목',
    introduction: '소매 끝만 갈색이에요\n\n[사진: 갈색 퍼 소매, 수지 인스타그램]',
    bodyPlain: '소매 끝만 갈색이에요\n\n[사진: 갈색 퍼 소매, 수지 인스타그램]\n\n가방을 멘 사진\n[사진: 숄더백을 멘 모습]\n단어는 하나였어요',
    headings: [
      { title: '가방을 멘 사진', content: '[사진: 숄더백을 멘 모습, 출처 인스타그램]\n단어는 하나였어요', imagePrompt: '숄더백' },
      { title: '작은 귀걸이', content: '반지도 했어요\n\n[사진: 링 귀걸이]\n\n[사진 2: 소파에 앉은 모습]' },
      { title: '표시 없는 대목', content: '그대로예요' },
    ],
    conclusion: '끝이에요',
  };

  it('본문 · 도입 · 소제목 글에서 모두 빠지고, 말은 한 글자도 바뀌지 않는다', () => {
    const next = takePhotoNotes(article);
    expect(JSON.stringify([next.introduction, next.bodyPlain, next.headings.map((h) => h.content)])).not.toMatch(/\[사진/);
    expect(next.introduction).toBe('소매 끝만 갈색이에요');
    expect(next.headings.map((h) => h.content)).toEqual(['단어는 하나였어요', '반지도 했어요', '그대로예요']);
    expect(next.bodyPlain).toBe('소매 끝만 갈색이에요\n\n가방을 멘 사진\n\n단어는 하나였어요');
    expect(article.headings[0].content).toContain('[사진:');
  });

  it('그 장면은 소제목의 사진 찾는 말이 되고, 도입의 것은 대표 사진 몫이 된다', () => {
    const next = takePhotoNotes(article) as any;
    expect(next.headings.map((h: any) => h.photoHint)).toEqual(['숄더백을 멘 모습, 출처 인스타그램', '링 귀걸이 / 소파에 앉은 모습', undefined]);
    expect(next.coverPhotoHint).toBe('갈색 퍼 소매, 수지 인스타그램');
    expect(next.headings[0].imagePrompt).toBe('숄더백');
    expect(takePhotoNotes(next)).toBe(next);
  });

  it('줄바꿈이 낀 표시와 닫히지 않은 표시도 빠진다', () => {
    expect(photoNotesIn('[사진: 방송 [SBS] 화면\n캡처]')).toEqual(['방송 [SBS] 화면 캡처']);
    expect(stripPhotoNotes('앞줄\n[대표 사진: 앞모습]\n뒷줄')).toBe('앞줄\n\n뒷줄');
    expect(stripPhotoNotes('앞줄\n[사진: 끝이 잘린 표시\n뒷줄')).toBe('앞줄\n\n뒷줄');
  });

  it('사진 이야기를 하는 보통 문장과 다른 괄호는 그대로 둔다', () => {
    for (const text of ['사진: 뉴스1 제공', '(사진=OSEN)', '[단독] 사진을 올렸다', '사진을 본 김광규는 “합성 아니냐”라고 했어요', '[사진] 버튼을 누르세요']) expect(stripPhotoNotes(text)).toBe(text);
    const clean = { introduction: '사진을 올렸어요', headings: [{ title: 'ㄱ', content: 'ㄴ' }] };
    expect(takePhotoNotes(clean)).toBe(clean);
  });

  it('소제목 전체가 표시뿐이면 빈 소제목을 만들지 않는다', () => {
    const next = takePhotoNotes({ headings: [{ title: '[사진: 앞모습]', content: '글' }] });
    expect(next.headings[0].title).toBe('앞모습');
  });
});

describe('사진 찾는 말이 실제 사진 찾기까지 간다', () => {
  const headings = [{ title: '가방을 멘 사진', content: '단어는 하나였어요', photoHint: '숄더백을 멘 모습' }];

  it('예약 발행과 관련 사진 찾기가 문단 앞에서 읽는다', () => {
    expect(dailyCollectHeadingBodies(headings)['가방을 멘 사진']).toBe(`[${PHOTO_HINT_LABEL} 숄더백을 멘 모습]\n단어는 하나였어요`);
    const [item] = enrichImageItemsWithArticleContext([{ heading: '가방을 멘 사진' }], { sections: headings }) as any[];
    expect(item.photoHint).toBe('숄더백을 멘 모습');
    expect(item.sectionContent).toBe('단어는 하나였어요');
    expect(readFileSync('src/main/services/collectPhotosEngine.ts', 'utf8')).toMatch(/withPhotoHint\(item\.sectionContent, item\.photoHint\)/);
  });

  it('이미지 탭 수집도 같은 줄을 붙인다', () => {
    const mode = readFileSync('src/renderer/modules/issueCollectMode.ts', 'utf8');
    expect(mode).toContain(`[${PHOTO_HINT_LABEL} \${h.photoHint}]`);
    expect(readFileSync('src/renderer/modules/issueCollectArticle.ts', 'utf8')).toContain(`[${PHOTO_HINT_LABEL} \${cover}]`);
  });

  it('검색 계획은 그 줄이 있을 때만 그 장면을 먼저 찾으라고 듣는다', () => {
    const withHint = buildFanoutPrompt('제목', [{ title: '가방', body: withPhotoHint('글', '숄더백을 멘 모습') }]);
    expect(withHint).toContain('숄더백을 멘 모습');
    expect(withHint).toMatch(/「\[넣을 사진: …\]」[^\n]*글쓴이가 정해 둔 장면/);
    expect(buildFanoutPrompt('제목', [{ title: '가방', body: '글' }])).not.toContain('넣을 사진');
  });
});

describe('지시문의 제목', () => {
  it('정해진 제목으로 받는다', () => {
    const next = withInstructionTitle(source(), quiet) as any;
    expect(next.manualTitleOverride).toBe(TITLE);
    expect(withInstructionTitle(source({ customPrompt: GUIDE(TITLE).replace(/\n/g, '\r\n') }), quiet)).toHaveProperty('manualTitleOverride', TITLE);
  });

  it('제목 칸에 적은 제목과 키워드 제목이 먼저다', () => {
    const typed = source({ manualTitleOverride: '내가 적은 제목' });
    expect(withInstructionTitle(typed, quiet)).toBe(typed);
    const keyword = source({ useKeywordAsTitle: true, keywordForTitle: 'LG 보상선수' });
    expect(withInstructionTitle(keyword, quiet)).toBe(keyword);
  });

  it('제목을 지어 달라는 지시문과 보통 부탁은 제목으로 읽지 않는다', () => {
    for (const customPrompt of ['[제목]\n직접 지어 주세요. 후보 5개를 만들어 견준 뒤 1개만 씁니다.\n- 앞 12자 안에', '제목은 짧게 써 주세요', '[제목]\n짧게', undefined]) {
      const plain = source({ customPrompt });
      expect(withInstructionTitle(plain, quiet)).toBe(plain);
    }
  });

  it('다른 소재의 지시문이 저장돼 있으면 그 제목을 쓰지 않고 알린다', () => {
    const lines: string[] = [];
    const other = source({ metadata: { keywords: ['제주도 흑돼지 맛집'] } });
    expect(withInstructionTitle(other, (line) => lines.push(line))).toBe(other);
    expect(lines.join()).toMatch(/다른 소재/);
  });

  it('저장된 지시문 뒤에 이번 글 지시문이 붙으면 이번 글 것을 쓴다', () => {
    const both = `${GUIDE('LG가 고른 다른 선수 이야기')}\n\n[이번 글 요청사항]\n${GUIDE(TITLE)}`;
    expect(instructionTitleOf(source({ customPrompt: both })).title).toBe(TITLE);
  });

  it('키워드가 없으면 글 제목이나 자료로 같은 소재인지 본다', () => {
    expect(instructionTitleOf(source({ metadata: {}, title: '박동원 두산행' })).title).toBe(TITLE);
    expect(instructionTitleOf(source({ metadata: {}, rawText: 'LG가 박지훈을 지명했다' })).title).toBe(TITLE);
  });
});

describe('글쓰기와 발행 길에 이어져 있다', () => {
  const generator = readFileSync('src/contentGenerator.ts', 'utf8');
  it('글쓰기 입구에서 제목을, 초안을 읽자마자 사진 표시를 받는다', () => {
    expect(generator).toMatch(/withInstructionTitle\(withSentenceEnding\(source\)\)/);
    expect(generator).toMatch(/parsed = takePhotoNotes\(angled\.article\)/);
  });
  it('발행 직전에도 한 번 더 뺀다', () => {
    expect(readFileSync('src/automation/editorHelpers.ts', 'utf8')).toMatch(/takePhotoNotes\(structured\)/);
  });
  it('정해진 제목은 마무리에서도 그대로 남는다', () => {
    const content = { selectedTitle: '모델이 바꾼 제목', titleAlternatives: [], titleCandidates: [], bodyPlain: '글이에요', bodyHtml: '', headings: [], hashtags: [], images: [], metadata: {}, quality: {} };
    const done = finalizeStructuredContent(content as never, withInstructionTitle(source({ contentMode: 'homefeed' }), quiet) as never) as any;
    expect(done.selectedTitle).toBe(TITLE);
    expect(done.manualTitleLocked).toBe(true);
  });
});
