import { describe, expect, it } from 'vitest';
import {
  LEWORD_REQUEST_MAX_CHARS,
  buildLewordRequestText,
  parseBriefGuide,
  type LewordBriefGuide,
} from '../analytics/lewordBriefRequest.js';
import { parseTopicBriefs } from '../analytics/lewordBoard.js';
import { parseRequestSections } from '../contentRequestSections.js';

/**
 * [2026-11-27] Stage B: picking a LEWORD brief must carry its writing guide, not only the keyword.
 * The guide is rendered in the sectioned format that parseRequestSections already understands,
 * so the app's checklist / adherence check picks it up item for item.
 */

const REAL_BRIEF = {
  title: '진도 지초 시범사업 평가회, 어떤 가공품을 선보였나?',
  timing: 'NOW',
  primaryIntent: '진도 지초 시범사업 평가회에서는 어떤 지초 가공품을 선보였나?',
  coreKeyword: '진도 지초 시범사업',
  keywords: ['진도 지초 시범사업', '진도 지초 시범사업 평가회', '진도 지초 시범사업 가공품'],
  field: '원예·재배',
  writingGuide: {
    version: 1,
    direction: '첫 문단에서 평가회에 전시된 가공품의 이름으로 제목의 질문에 답한다.\n이어 지초가 진도 홍주의 핵심 원료라는 점을 설명한다.',
    mustInclude: [
      '어떤 가공품을 선보였는지 묻고, 지초 분말을 이용한 떡과 보습제가 전시됐다고 설명한다.',
      '지초가 진도 홍주의 핵심 원료라는 점을 설명한다.',
      '평가회에서 재배기술을 발표하고 시범농가의 현장 사례를 공유했다는 점을 설명한다.',
    ],
    avoid: ['기사 발행일을 평가회 개최일로 쓰기', '보습제의 효능을 추정하기'],
    seoTitles: ['x'],
    homeTitles: ['y'],
    relatedTerms: ['z'],
  },
};

const SMALL_GUIDE: LewordBriefGuide = {
  direction: '제목의 질문에 첫 문단에서 답한다.',
  readerQuestion: '무엇이 달라졌나?',
  targets: ['검색어 하나', '검색어 둘'],
  mustInclude: ['항목 A', '항목 B'],
  mustAvoid: ['금지 X'],
};

describe('parseBriefGuide', () => {
  it('reads a real-shaped brief: direction, reader question, targets, must-include, avoid', () => {
    const guide = parseBriefGuide(REAL_BRIEF);
    expect(guide).not.toBeNull();
    // newline inside the direction collapses to one space
    expect(guide!.direction).toBe('첫 문단에서 평가회에 전시된 가공품의 이름으로 제목의 질문에 답한다. 이어 지초가 진도 홍주의 핵심 원료라는 점을 설명한다.');
    expect(guide!.readerQuestion).toBe('진도 지초 시범사업 평가회에서는 어떤 지초 가공품을 선보였나?');
    // Only the core keyword is a strict target (it must appear word for word, and a miss costs a paid engine one more
    // full generation). The long-tail phrases are soft hints: "곡우 누적 유효 재생수" cannot be forced into a sentence.
    expect(guide!.targets).toEqual(['진도 지초 시범사업']);
    expect(guide!.relatedSearches).toEqual(['진도 지초 시범사업 평가회', '진도 지초 시범사업 가공품']);
    expect(guide!.mustInclude).toHaveLength(3);
    expect(guide!.mustAvoid).toEqual(['기사 발행일을 평가회 개최일로 쓰기', '보습제의 효능을 추정하기']);
  });

  it('caps related searches at 3, must-include at 6, avoid at 5, and drops empties', () => {
    const guide = parseBriefGuide({
      coreKeyword: '핵심',
      keywords: ['a', '핵심', 'b', 'c', 'd', 'e'],
      writingGuide: {
        direction: '방향',
        mustInclude: ['1', '2', '', '3', '4', '5', '6', '7', '8'],
        avoid: ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'],
      },
    });
    expect(guide!.targets).toEqual(['핵심']);
    expect(guide!.relatedSearches).toEqual(['a', 'b', 'c']);
    expect(guide!.mustInclude).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(guide!.mustAvoid).toEqual(['a1', 'a2', 'a3', 'a4', 'a5']);
  });

  it('returns null for a guide with nothing to say', () => {
    expect(parseBriefGuide({ coreKeyword: 'k', primaryIntent: '무엇?', writingGuide: { version: 1, direction: '  ', mustInclude: [], avoid: [] } })).toBeNull();
    expect(parseBriefGuide({ coreKeyword: 'k', keywords: ['k'] })).toBeNull();
  });

  it('never throws on garbage input', () => {
    expect(parseBriefGuide(null)).toBeNull();
    expect(parseBriefGuide(undefined)).toBeNull();
    expect(parseBriefGuide(42)).toBeNull();
    expect(parseBriefGuide('x')).toBeNull();
    expect(parseBriefGuide({ writingGuide: 'x' })).toBeNull();
    expect(parseBriefGuide({ writingGuide: { direction: 5, mustInclude: 'no', avoid: [1, null, {}] } })).toBeNull();
  });
});

describe('buildLewordRequestText', () => {
  it('puts related searches in the direction part as a soft hint, not under the strict target header', () => {
    const text = buildLewordRequestText({ ...SMALL_GUIDE, targets: ['곡우'], relatedSearches: ['곡우 CCTV 8채널 시청률', '곡우 누적 유효 재생수'] });
    expect(text).toContain('\n같이 찾는 말(자연스러운 자리에만): 곡우 CCTV 8채널 시청률 · 곡우 누적 유효 재생수\n노릴 검색어: 곡우\n');
    const sections = parseRequestSections(text)!;
    expect(sections.targets).toEqual(['곡우']);
    expect(sections.direction.some((line) => line.startsWith('같이 찾는 말'))).toBe(true);
  });

  it('renders the exact sectioned format', () => {
    expect(buildLewordRequestText(SMALL_GUIDE)).toBe([
      '이렇게 쓰세요: 제목의 질문에 첫 문단에서 답한다.',
      '독자가 궁금한 것: 무엇이 달라졌나?',
      '노릴 검색어: 검색어 하나 · 검색어 둘',
      '반드시 들어갈 내용:',
      '- 항목 A',
      '- 항목 B',
      '넣지 않을 내용:',
      '- 금지 X',
    ].join('\n'));
  });

  it('omits lines whose content is empty', () => {
    const text = buildLewordRequestText({ direction: '방향', readerQuestion: '', targets: [], mustInclude: ['A'], mustAvoid: [] });
    expect(text).toBe(['이렇게 쓰세요: 방향', '반드시 들어갈 내용:', '- A'].join('\n'));
  });

  it('keeps the direction header when only the reader question exists', () => {
    const text = buildLewordRequestText({ direction: '', readerQuestion: '무엇이 달라졌나?', targets: ['k'], mustInclude: ['A', 'B'], mustAvoid: [] });
    expect(text.split('\n')[0]).toBe('이렇게 쓰세요: 독자가 궁금한 것 — 무엇이 달라졌나?');
    expect(text).not.toContain('독자가 궁금한 것: ');
  });

  it('round-trips through parseRequestSections item for item', () => {
    const guide = parseBriefGuide(REAL_BRIEF)!;
    const sections = parseRequestSections(buildLewordRequestText(guide));
    expect(sections).not.toBeNull();
    expect(sections!.targets).toEqual(guide.targets);
    expect(sections!.mustInclude).toEqual(guide.mustInclude);
    expect(sections!.mustAvoid).toEqual(guide.mustAvoid);
    expect(sections!.direction).toContain(guide.direction);
    expect(sections!.direction).toContain(`독자가 궁금한 것: ${guide.readerQuestion}`);
  });

  it('round-trips the direction-only fallback too', () => {
    const text = buildLewordRequestText({ direction: '', readerQuestion: '무엇이 달라졌나?', targets: ['k'], mustInclude: ['A', 'B'], mustAvoid: ['C'] });
    const sections = parseRequestSections(text)!;
    expect(sections.direction).toEqual(['독자가 궁금한 것 — 무엇이 달라졌나?']);
    expect(sections.mustInclude).toEqual(['A', 'B']);
    expect(sections.mustAvoid).toEqual(['C']);
  });

  it('stays within the cap by dropping the tail of must-include first, keeping at least two', () => {
    const long = (n: number) => `${n}`.repeat(1) + '가'.repeat(399);
    const guide: LewordBriefGuide = {
      direction: '방향 문장입니다.',
      readerQuestion: '독자 질문?',
      targets: ['검색어'],
      mustInclude: [1, 2, 3, 4, 5, 6].map(long),
      mustAvoid: ['금지 하나'],
    };
    const text = buildLewordRequestText(guide);
    expect(LEWORD_REQUEST_MAX_CHARS).toBe(1800);
    expect(text.length).toBeLessThanOrEqual(LEWORD_REQUEST_MAX_CHARS);
    const sections = parseRequestSections(text)!;
    expect(sections.mustInclude.length).toBeGreaterThanOrEqual(2);
    expect(sections.mustInclude.length).toBeLessThan(6);
    // the head of the list survives, the tail is what got dropped
    expect(sections.mustInclude[0]).toBe(long(1));
    expect(sections.mustAvoid).toEqual(['금지 하나']);
    expect(sections.targets).toEqual(['검색어']);
    for (const header of ['이렇게 쓰세요:', '노릴 검색어:', '반드시 들어갈 내용:', '넣지 않을 내용:']) {
      expect(text).toContain(header);
    }
  });

  it('then trims avoid (keeping one), then cuts the direction with an ellipsis', () => {
    const guide: LewordBriefGuide = {
      direction: '길다'.repeat(800),
      readerQuestion: '질문?',
      targets: ['검색어'],
      mustInclude: ['항목 하나', '항목 둘'],
      mustAvoid: ['금지 A'.repeat(100), '금지 B'.repeat(100), '금지 C'.repeat(100)],
    };
    const text = buildLewordRequestText(guide);
    expect(text.length).toBeLessThanOrEqual(LEWORD_REQUEST_MAX_CHARS);
    const sections = parseRequestSections(text)!;
    expect(sections.mustInclude).toEqual(['항목 하나', '항목 둘']);
    expect(sections.mustAvoid.length).toBeGreaterThanOrEqual(1);
    expect(sections.direction[0].endsWith('…')).toBe(true);
    expect(text.split('\n')[0].startsWith('이렇게 쓰세요: ')).toBe(true);
  });

  it('always honours the cap even when the kept items alone are huge', () => {
    const huge = '가'.repeat(1500);
    const text = buildLewordRequestText({ direction: '방향', readerQuestion: '', targets: ['k'], mustInclude: [huge, huge], mustAvoid: [huge] });
    expect(text.length).toBeLessThanOrEqual(LEWORD_REQUEST_MAX_CHARS);
    expect(parseRequestSections(text)!.mustInclude.length).toBe(2);
  });
});

describe('parseTopicBriefs — requestText', () => {
  it('attaches requestText to a brief that has a writing guide and keeps field as lane', () => {
    const board = parseTopicBriefs({ briefs: [REAL_BRIEF] });
    expect(board.picks).toHaveLength(1);
    const pick = board.picks[0];
    expect(pick.lane).toBe('원예·재배');
    expect(pick.requestText).toBe(buildLewordRequestText(parseBriefGuide(REAL_BRIEF)!));
  });

  it('omits the key entirely for a brief without a usable guide', () => {
    const board = parseTopicBriefs({ briefs: [{ title: 't', timing: 'NOW', coreKeyword: '가이드 없음', keywords: ['가이드 없음'], field: '방송' }] });
    expect(board.picks).toHaveLength(1);
    expect('requestText' in board.picks[0]).toBe(false);
  });
});
