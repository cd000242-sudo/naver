import { describe, expect, it } from 'vitest';
import { buildIssueQueryPlan, buildFanoutPrompt } from '../crawler/issueHarness/queryFanout.js';
import { parseVerdicts } from '../crawler/issueHarness/visionGate.js';

const verdict = (extra: Record<string, unknown> = {}) => ({ index: 1, relevant: true, sectionRelevant: true, clean: true, isPhoto: true, relevanceScore: 90, qualityScore: 80, ...extra });
const parse = (extra: Record<string, unknown>) => parseVerdicts(JSON.stringify([verdict(extra)]), 1, { requireSectionMatch: true, requireScores: true })[0];

describe('editorial role evidence contracts', () => {
  it('preserves only roles and evidence explicitly supplied by the image judge', () => {
    expect(parse({ verifiedRoles: ['group', 'group', 'performance'], evidenceLevel: 'direct' })).toMatchObject({ verifiedRoles: ['group', 'performance'], evidenceLevel: 'direct' });
    expect(parse({})).not.toHaveProperty('verifiedRoles');
    expect(parse({})).not.toHaveProperty('evidenceLevel');
  });
  it.each([['invented'], 'group', ['group', 9], null])('does not certify malformed role input %j', (verifiedRoles) => {
    const result = parse({ verifiedRoles, evidenceLevel: 'direct' });
    expect(result).not.toHaveProperty('verifiedRoles');
    expect(result).not.toHaveProperty('evidenceLevel');
  });
  it('does not promote malformed evidence to direct', () => {
    expect(parse({ verifiedRoles: ['portrait'], evidenceLevel: { direct: true } })).not.toHaveProperty('evidenceLevel');
  });
  it('keeps required roles only for explicit primary material or group passages and anchors repair queries', async () => {
    const headings = [{ title: '편지', body: '가인이 공개한 자필편지 원문을 소개합니다.' }, { title: '완전체', body: '브라운아이드걸스 완전체 단체 사진이 공개됐습니다.' }, { title: '마음', body: '가인은 외로움과 음악 활동에 관한 마음을 전했습니다.' }];
    const result = await buildIssueQueryPlan('가인 소식', headings, async () => JSON.stringify({ mainSubject: '가인', sets: headings.map((_h, i) => ({ index: i + 1, koreanQuery: '가인', preferredRoles: ['portrait', 'recording'], requiredRoles: ['primary-material', 'group', 'recording'], focusedQuery: '원문 내용 활동 재개 공개 관련 자료 자세한 사진' })) }));
    expect(result.querySets.map(set => set.requiredRoles)).toEqual([['primary-material'], ['group'], []]);
    expect(result.querySets[0].preferredRoles).toEqual(['portrait', 'recording']);
    expect(result.querySets[0].focusedQuery?.split(/\s+/)).toHaveLength(5);
    expect(result.querySets[0].focusedQuery).toMatch(/^가인 /);
    const prompt = buildFanoutPrompt('가인', headings);
    expect(prompt).toContain('requiredRoles'); expect(prompt).toContain('focusedQuery');
  });
  it('preserves old plan responses and drops malformed new fields', async () => {
    const result = await buildIssueQueryPlan('가인 소식', [{ title: '활동', body: '음악 활동' }], async () => JSON.stringify({ mainSubject: '가인', sets: [{ index: 1, koreanQuery: '가인 활동', preferredRoles: ['bad'], requiredRoles: 'group', focusedQuery: { bad: true } }] }));
    expect(result.querySets[0].preferredRoles).toBeUndefined();
    expect(result.querySets[0].requiredRoles).toBeUndefined();
    expect(result.querySets[0].focusedQuery).toBeUndefined();
  });
});
