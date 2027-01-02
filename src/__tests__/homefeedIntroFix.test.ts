/**
 * v2.11.414 — 걸린 곳만 고쳐 쓰기 (도입부).
 *
 * Measured 2026-12-01 before this change:
 *   - live homefeed posts of the last 7 days (360, first three sentences): 62% had no "situation" cue word, 82% no "value"
 *     cue word; the app treated both as defects that call for an intro rewrite.
 *   - the app's own 44 saved homefeed drafts: 12 opened with "피드에서 ○○ 소식을 보면 … 헷갈리죠"; live posts: 1 of 360.
 * So: a missing cue word is no longer a defect, the stock opening is one, and a rewrite is used only when it is better.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STOCK_OPENING_ISSUE, findIntroOpeningIssues } from '../content/homefeedIntroOpening';
import { describeIntroFix, describeIntroFixStart, judgeIntroFix } from '../content/homefeedIntroFixVerdict';
import { computeHomefeedIntroCriticalIssues } from '../contentTitleValidators';
import { buildBlueprintPrompt } from '../content/blueprint/buildBlueprintPrompt';

const read = (rel: string): string => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

describe('stock opening — the first sentence says where the reader met the post', () => {
  // First sentences of the app's own saved homefeed drafts.
  const STOCK = [
    '피드에서 김도영의 두 번째 MVP 소식을 보셨다면, 왜 수비상을 더 만족스러워했는지도 궁금하실 거예요.',
    '피드에서 포스트시즌 개막 소식을 봤는데, 이정후를 빼면 누가 실제 MLB 가을야구를 밟는지 헷갈리잖아요.',
    '피드에서 한화의 100억 원 계약과 9위라는 결과를 같이 보면, 대체 어디서 엇갈렸나 싶죠.',
    '김혜성의 PS 후보 기사를 보는데, 5월 이후 빅리그 콜업이 없었다는 흐름 때문에 감독이 왜 이름을 꺼냈는지 헷갈리죠.',
    '심정지 상태로 발견됐다는 소식을 접하고, 공개검증에 나오지 않았다는 이야기와 어떻게 이어지는지 헷갈릴 수 있어요.',
  ];
  it.each(STOCK)('flags: %s', (first) => {
    expect(findIntroOpeningIssues(`${first} 답은 본문에 있습니다.`)).toContain(STOCK_OPENING_ISSUE);
  });

  // First sentences of live homefeed posts with a top record (last 7 days).
  const LIVE = [
    '배우 엄지원의 아버지 엄이웅 씨가 11월 30일 향년 79세로 별세했어요.',
    '두산 팬들에게 김명신은 꽤 마음이 가는 투수였죠.',
    '블랙 재킷에 팬츠를 입었을 뿐인데 왜 이렇게 멋스러울까요?',
    '김병만이 지금의 아내와 처음 만난 건 2006년 무렵의 소개팅이었어요.',
    '한국은행은 2026년 11월 26일 기준금리를 연 3.00%에서 3.25%로 0.25%포인트 인상했습니다.',
    '고졸 신인 최초 억대 몸값으로 입단해 투수 3관왕과 골든글러브까지 차지했던 선수.',
    '로또에 당첨돼 20억을 받았다면 세금으로 몇 억을 내더라도 억울하지는 않다.',
    '타이어를 바꾼 뒤 직진할 때 핸들이 한쪽으로 쏠리면, 얼라인먼트부터 맡겨야 할지 망설여지죠.',
  ];
  it.each(LIVE)('does not flag: %s', (first) => {
    expect(findIntroOpeningIssues(`${first} 이어지는 문장입니다.`)).not.toContain(STOCK_OPENING_ISSUE);
  });

  it('looks at the first sentence only', () => {
    expect(findIntroOpeningIssues('곽빈은 평균자책점 2.24로 1위였다. 피드에서 이 소식을 보면 헷갈리죠.')).not.toContain(STOCK_OPENING_ISSUE);
  });
});

describe('progress notice — any "… 볼게요 / … 보겠습니다" ending, anywhere in the introduction', () => {
  // The third sentence of a real subscription-engine draft (2026-12-01) that the old rule let through.
  const REAL = [
    'MVP를 두 번 받았다는 건 다들 봤을 텐데, 김도영이 올해 가장 만족스러워한 트로피는 MVP가 아니었어요. 2년 전엔 리그 최다 실책이라는 꼬리표가 붙었던 선수라 이유가 꽤 선명합니다.',
    '',
    '그 꼬리표가 어떻게 바뀌었는지부터, 이승엽 기록을 넘은 19일 차이까지 순서대로 적어 볼게요.',
  ].join(String.fromCharCode(10));
  const NOTICE = '도입부에 "알아볼게요"류 진행 안내 예고';
  const flagged = (intro: string) => findIntroOpeningIssues(intro).some((issue) => issue.startsWith(NOTICE));

  it('flags the real draft and the other verbs', () => {
    expect(flagged(REAL)).toBe(true);
    expect(flagged('김도영이 수비상을 받았다. 이유는 따로 있다. 하나씩 정리해볼게요.')).toBe(true);
    expect(flagged('김도영이 수비상을 받았다. 이유는 따로 있다. 과정은 길었다. 순서대로 따라가 보겠습니다.')).toBe(true);
  });

  it('does not flag a scene setup or an ordinary ending', () => {
    expect(flagged('블랙프라이데이에 일본 아마존에서 갤럭시를 검색했다고 가정해 보겠습니다. 가격은 달랐다.')).toBe(false);
    expect(flagged('김도영이 수비상을 받았다. 이 글에서 수상 과정을 순서대로 정리했습니다.')).toBe(false);
    expect(flagged('한 번쯤 다시 볼 만한 장면이에요. 답은 수비상에 있습니다.')).toBe(false);
  });
});

describe('intro defects that call for a rewrite', () => {
  it('a fact-first opening without any cue word is not a defect (live homefeed posts open this way)', () => {
    const intro = '곽빈은 평균자책점 2.24와 탈삼진 197개로 두 부문 1위였다. 그런데 MVP 투표에서는 136표 중 34표에 그쳤다.';
    expect(computeHomefeedIntroCriticalIssues(intro)).toEqual([]);
  });

  it('the stock opening, the news lead and the progress notice are defects', () => {
    expect(computeHomefeedIntroCriticalIssues('피드에서 김도영 소식을 보면 헷갈리죠. 답은 수비상에 있습니다.')).toContain(STOCK_OPENING_ISSUE);
    expect(computeHomefeedIntroCriticalIssues('최근 김도영의 수비상이 화제입니다. 이유는 따로 있습니다.').some((issue) => issue.includes('뉴스 리드'))).toBe(true);
    expect(computeHomefeedIntroCriticalIssues('김도영이 수비상을 받았다. 이유를 함께 짚어볼게요.').some((issue) => issue.includes('진행 안내'))).toBe(true);
  });
});

describe('judgeIntroFix — the rewrite is used only when it is better and adds no fact', () => {
  const before = '피드에서 김도영 소식을 보면 헷갈리죠. 김도영은 136표 중 80표를 받았습니다.';
  const reference = '김도영 80표, 곽빈 34표. 김도영은 "예상하지 못했다"고 말했다. 시상식은 11월 26일 열렸다.';
  const base = { before, issuesBefore: ['a', 'b'], issuesAfter: [] as string[], referenceText: reference };

  it('accepts a different text with fewer defects whose numbers and quotes are known', () => {
    const after = '김도영은 136표 중 80표를 받았어요. "예상하지 못했다"던 수비상이 더 기뻤던 이유가 있습니다.';
    expect(judgeIntroFix({ ...base, after })).toEqual({ accepted: true });
  });

  it('rejects an empty or unchanged answer', () => {
    expect(judgeIntroFix({ ...base, after: '  ' }).rejection).toBe('empty');
    expect(judgeIntroFix({ ...base, after: before.replace(/\s+/g, '  ') }).rejection).toBe('unchanged');
  });

  it('rejects when the defects did not go down', () => {
    expect(judgeIntroFix({ ...base, after: '김도영은 80표를 받았다.', issuesAfter: ['a', 'b'] }).rejection).toBe('not-improved');
    expect(judgeIntroFix({ ...base, after: '김도영은 80표를 받았다.', issuesAfter: ['a', 'b', 'c'] }).rejection).toBe('not-improved');
  });

  it('rejects a number that is in neither the old intro nor the material', () => {
    const verdict = judgeIntroFix({ ...base, after: '김도영은 136표 중 95표를 받았습니다.' });
    expect(verdict).toEqual({ accepted: false, rejection: 'new-number', detail: '95' });
  });

  it('treats 1,000 and 1000 as the same number', () => {
    expect(judgeIntroFix({ ...base, referenceText: '상금은 1,000만 원이다.', after: '김도영은 80표로 상금 1000만 원을 받았습니다.' }).accepted).toBe(true);
  });

  it('rejects a quoted line that is not in the material', () => {
    const verdict = judgeIntroFix({ ...base, after: '김도영은 "수비상이 제일 기쁘다"고 했어요.' });
    expect(verdict.rejection).toBe('new-quote');
    expect(verdict.detail).toBe('수비상이 제일 기쁘다');
  });

  it('rejects a rewrite that flips the register of the draft (the body keeps the old one)', () => {
    const plain = '김도영은 136표 중 80표를 받았다. 수비상이 더 기뻤던 이유는 따로 있다.';
    expect(judgeIntroFix({ ...base, after: plain }).rejection).toBe('register-changed');
    const politeBefore = { ...base, before: '피드에서 김도영 소식을 보면 헷갈린다. 김도영은 136표 중 80표를 받았다.' };
    expect(judgeIntroFix({ ...politeBefore, after: plain }).accepted).toBe(true);
    expect(judgeIntroFix({ ...politeBefore, after: '김도영은 136표 중 80표를 받았어요. 수비상이 더 기뻤던 이유는 따로 있습니다.' }).rejection).toBe('register-changed');
  });

  it('writes one log line with the added time, for both outcomes', () => {
    expect(describeIntroFix({ accepted: true }, { issuesBefore: 2, issuesAfter: 0, elapsedMs: 38_400 }))
      .toBe('[IntroFix] 도입부 고쳐 쓰기 적용 — 지적 2건 → 0건 · 38초');
    expect(describeIntroFix({ accepted: false, rejection: 'new-number', detail: '95' }, { issuesBefore: 2, issuesAfter: 0, elapsedMs: 41_000 }))
      .toBe('[IntroFix] 고친 도입부를 쓰지 않음(원문 유지) — 원문 · 자료에 없는 숫자(95) · 41초');
    expect(describeIntroFixStart(['도입부가 너무 김', `${STOCK_OPENING_ISSUE}`]))
      .toBe('[IntroFix] 도입부만 고쳐 씁니다 — 도입부가 너무 김 / 도입부 첫 문장이 "피드에서 ○○ 소식을 보면 헷갈리죠"류 정해진 꼴');
  });
});

describe('prompts stop producing the stock opening', () => {
  it('the homefeed intro rule bans it next to the news lead', () => {
    // [2026-12-09 R16] The reader-state opening ("헷갈리죠 / 헷갈리기 쉽다 …") is banned by name, and the feed path with it.
    expect(read('prompts/homefeed/base.prompt')).toContain('글을 만난 경로("피드에서 ○○를 보면")');
    expect(read('prompts/homefeed/base.prompt')).toContain('"헷갈리죠 / 헷갈리기 쉽다 / 흐릿할 수 있다 / 갈피가 안 잡히죠 / 궁금하셨죠"는 장면이 아니라 빈 공감이다');
    expect(read('prompts/homefeed/base.prompt')).toContain('"알아보겠습니다/알아볼게요"(~해 볼게요 전부)');
  });

  it('the blueprint keeps the feed framing but tells the model not to write the path into readerSituation', () => {
    const prompt = buildBlueprintPrompt({ keyword: '김도영 수비상', mode: 'homefeed', material: '김도영이 수비상을 받았다.' } as never);
    expect(prompt).toContain('피드에서 이 글을 만난다');
    expect(prompt).toContain('글을 만난 경로도 적지 않는다');
  });

  it('the intro rewrite fixes the listed defects only, adds no fact and no longer forces the cue wording', () => {
    const gen = read('contentGenerator.ts');
    const task = gen.slice(gen.indexOf('홈판 모드 도입부만 다시 작성하세요'), gen.indexOf('현재 도입부(문제 있음)'));
    expect(task).toContain('아래 "고칠 점"만 고치고, 문제없는 문장은 그대로 둡니다');
    expect(task).toContain('거기에 없는 사실·숫자·인용은 더하지 않는다');
    expect(task).toContain('글을 만난 경로나 정해진 공감 문구로도 열지 않는다');
    expect(task).toContain('"~해 볼게요·~해 보겠습니다"로 끝나는 진행 안내를 쓰지 않는다');
    expect(task).toContain('말투(어미)는 현재 도입부와 같게 쓴다');
    expect(task).not.toContain('정확히 3줄');
    expect(task).not.toContain('첫 문장 15~25자');
    expect(task).not.toContain('처음·헷갈·고민');
    expect(task).not.toContain('첫 문장은 이 장면에서 시작한다');
  });

  it('the generator uses the rewrite only through judgeIntroFix, under a harmony session too', () => {
    const gen = read('contentGenerator.ts');
    const call = gen.indexOf('await generateHomefeedIntroOnlyPatch(');
    const window = gen.slice(call - 900, call + 1800);
    expect(window).not.toContain("harmonySkips('intro-patch'");
    expect(window).toContain('describeIntroFixStart(introIssues)');
    expect(window).toMatch(/if \(introFixVerdict\.accepted && patch\?\.introduction\) \{\n\s+parsed\.introduction = patch\.introduction;/);
  });
});
