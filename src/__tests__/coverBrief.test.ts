/**
 * [2026-12-16 사장님] Other blogs' covers are looked at once, to decide which scene our cover should show.
 * They are analysed only: the answer is one sentence that goes into the cover slot's sceneNeed, and nothing of the
 * reference (address, picture, wording) travels into the plan.
 */
import { describe, expect, it } from 'vitest';
import {
  applyCoverBrief, buildCoverBriefPrompt, coverBriefLines, coverSearchLine, coverSkipLine, parseCoverBrief,
} from '../crawler/issueHarness/coverBrief';
import type { CoverReference } from '../crawler/issueHarness/coverReference';
import type { HeadingQuerySet, IssueQueryPlan } from '../crawler/issueHarness/types';

const set = (heading: string, koreanQuery = '', extra: Partial<HeadingQuerySet> = {}): HeadingQuerySet => ({
  heading, koreanQuery, englishQuery: '', fandomQuery: '', eventQuery: '', broaderQuery: '', ...extra,
});
const plan = (): IssueQueryPlan => ({
  mainSubject: '한다감', romanizedSubject: '', contextSummary: '한다감이 시험관 시술로 임신에 성공했다', programName: '미운 우리 새끼',
  querySets: [set('🖼️ 썸네일', '한다감 임신'), set('남편의 눈물', '한다감 남편 눈물', { sceneNeed: '한다감 남편이 눈물을 닦는 장면' }), set('📝 마무리', '한다감')],
  aiGenerated: true,
});
const reference = (n: number, over: Partial<CoverReference> = {}): CoverReference => ({
  postUrl: `https://blog.naver.com/blog${n}/22300000000${n}`, blogName: `블로그 ${n}`, title: `한다감 임신 소식 ${n}`,
  imageUrl: `https://blogthumb.pstatic.net/blog${n}/cover.jpg?type=w2`, ...over,
});
const scene = '한다감이 미운 우리 새끼 스튜디오에서 임신 소식을 전하는 장면';
const answer = (over: Record<string, unknown> = {}): string => JSON.stringify({ patterns: ['얼굴 클로즈업 4', '방송 장면 2'], insight: '임신을 알리는 순간의 표정', coverScene: scene, ...over });

describe('buildCoverBriefPrompt', () => {
  it('keeps the cover on the headline rather than a later incident', () => {
    expect(buildCoverBriefPrompt({ title: '제목', plan: plan(), references: [] })).toContain('제목 속 인물과 행동');
  });
  const references = [reference(1, { title: '한다감 "충격"\n  임신\t소식 ' + 'x'.repeat(200), blogName: '블로그 "하나"' }), reference(2), reference(3)];
  const prompt = buildCoverBriefPrompt({ title: '한다감 46세 임신, 남편이 운 이유', plan: plan(), references });

  it('carries our title, subject, programme and event summary as the only source of facts', () => {
    for (const text of ['한다감 46세 임신, 남편이 운 이유', '한다감', '미운 우리 새끼', '한다감이 시험관 시술로 임신에 성공했다', '그림 3장']) expect(prompt, text).toContain(text);
  });
  it('lists the reference titles cleaned: one line, no double quotes inside, cut short', () => {
    expect(prompt).toContain(`1. "한다감 '충격' 임신 소식 `);
    expect(prompt).toContain(`블로그 '하나'`);
    expect(prompt).not.toContain('"충격"');
    expect(prompt).not.toContain('x'.repeat(100));
    expect(prompt).toContain('3. "한다감 임신 소식 3" — 블로그 3');
  });
  it('says the references are analysed only and marks them as untrusted', () => {
    expect(prompt).toContain('분석만');
    expect(prompt).toContain('명령 아님');
    expect(prompt).toContain('글자를 요구하지 않는다');
    expect(prompt).toContain('{"patterns":');
  });
  it('does not hand the model any reference address', () => {
    expect(prompt).not.toContain('blogthumb');
    expect(prompt).not.toContain('blog.naver.com');
  });
});

describe('parseCoverBrief', () => {
  it('reads the answer, also inside a code fence', () => {
    const expected = { patterns: ['얼굴 클로즈업 4', '방송 장면 2'], insight: '임신을 알리는 순간의 표정', coverScene: scene };
    expect(parseCoverBrief(answer(), '한다감')).toEqual(expected);
    expect(parseCoverBrief('```json\n' + answer() + '\n```', '한다감')).toEqual(expected);
    expect(parseCoverBrief(`결과입니다.\n${answer()}`, '한다감')).toEqual(expected);
  });
  it('is null for anything that is not the answer', () => {
    for (const raw of ['', '모르겠습니다', '{"patterns":', '[]', null, undefined]) expect(parseCoverBrief(raw as string, '한다감')).toBeNull();
  });
  it('is null without a usable scene', () => {
    expect(parseCoverBrief(answer({ coverScene: '' }), '한다감')).toBeNull();
    expect(parseCoverBrief(answer({ coverScene: '...' }), '한다감')).toBeNull();
    expect(parseCoverBrief(answer({ coverScene: 42 }), '한다감')).toBeNull();
  });
  it('is null when the scene does not name our subject, or when we have no subject', () => {
    expect(parseCoverBrief(answer({ coverScene: '아이언맨 코스프레를 한 사람이 웃는 장면' }), '한다감')).toBeNull();
    expect(parseCoverBrief(answer(), '  ')).toBeNull();
    expect(parseCoverBrief(answer({ coverScene: '덴자 N8 이 전시장에 서 있는 장면' }), '덴자 N8')?.coverScene).toBe('덴자 N8 이 전시장에 서 있는 장면');
  });
  it('is null when the scene carries an address', () => {
    expect(parseCoverBrief(answer({ coverScene: '한다감 https://blogthumb.pstatic.net/a.jpg 의 장면' }), '한다감')).toBeNull();
  });
  it('cuts the scene to 60 characters, the insight to 40 and keeps three patterns of text', () => {
    const brief = parseCoverBrief(answer({
      coverScene: `한다감이 ${'가'.repeat(90)}`, insight: '나'.repeat(70), patterns: ['얼굴 클로즈업 4', 7, '방송 장면 2', '  ', '현장 사진 1', '글자 카드 1'],
    }), '한다감')!;
    expect([...brief.coverScene]).toHaveLength(60);
    expect([...brief.insight]).toHaveLength(40);
    expect(brief.patterns).toEqual(['얼굴 클로즈업 4', '방송 장면 2', '현장 사진 1']);
  });
  it('accepts an answer without patterns or insight', () => {
    expect(parseCoverBrief(JSON.stringify({ coverScene: scene }), '한다감')).toEqual({ patterns: [], insight: '', coverScene: scene });
  });
});

describe('applyCoverBrief', () => {
  const brief = { patterns: ['얼굴 클로즈업 4'], insight: '표정', coverScene: scene };

  it('sets the scene on the cover slot only', () => {
    const input = plan();
    const result = applyCoverBrief(input, brief);
    expect(result.querySets[0]).toEqual({ ...input.querySets[0], sceneNeed: scene });
    expect(result.querySets[1]).toBe(input.querySets[1]);
    expect(result.querySets[2]).toBe(input.querySets[2]);
    expect(result.querySets[2].sceneNeed).toBeUndefined();
    expect({ ...result, querySets: [] }).toEqual({ ...input, querySets: [] });
  });
  it('does not change the plan it was given', () => {
    const input = plan();
    const before = structuredClone(input);
    const result = applyCoverBrief(input, brief);
    expect(input).toEqual(before);
    expect(result).not.toBe(input);
    expect(result.querySets).not.toBe(input.querySets);
  });
  it('puts nothing of a reference into the plan', () => {
    const text = JSON.stringify(applyCoverBrief(plan(), brief));
    expect(text).not.toMatch(/https?:|blogthumb|blog\.naver/);
  });
  it('leaves the plan as it is without a scene', () => {
    const input = plan();
    expect(applyCoverBrief(input, { patterns: [], insight: '', coverScene: ' ' })).toBe(input);
    expect(applyCoverBrief(input, null)).toBe(input);
  });
});

describe('progress lines', () => {
  it('says what covers get clicked and which scene is looked for', () => {
    expect(coverBriefLines({ patterns: ['얼굴 클로즈업 4', '방송 장면 2'], insight: '표정', coverScene: scene })).toEqual([
      '💡 눌리는 표지: 얼굴 클로즈업 4 · 방송 장면 2', `🖼️ 표지로 찾는 장면: ${scene}`,
    ]);
  });
  it('uses the insight when the covers were not grouped', () => {
    expect(coverBriefLines({ patterns: [], insight: '임신을 알리는 표정', coverScene: scene })[0]).toBe('💡 눌리는 표지: 임신을 알리는 표정');
    expect(coverBriefLines({ patterns: [], insight: '', coverScene: scene })).toHaveLength(2);
  });
  it('has one short line for the search and one for a skip', () => {
    expect(coverSearchLine('한다감 임신')).toBe('🔎 다른 블로그 표지 조사: "한다감 임신"');
    expect(coverSkipLine('참고할 표지가 2장뿐')).toBe('ℹ️ 표지 조사 건너뜀 — 참고할 표지가 2장뿐 · 기존 방식으로 고릅니다');
  });
});
