import { describe, it, expect } from 'vitest';
import {
  resolveHeadingCountRange,
  judgeHeadingCount,
  describeHeadingCount,
} from '../content/headingCountPolicy';

describe('소제목 개수 단일 출처 (2026-08-26 하네스 충돌 정리)', () => {
  it('SEO 3개는 두 검증기 모두 통과 — 예전의 정반대 판정이 사라진다', () => {
    const range = resolveHeadingCountRange('seo');
    expect(judgeHeadingCount(3, range)).toBe('ok');
    expect(describeHeadingCount(3, range)).toContain('✅');
  });

  it('모드마다 프롬프트가 요구하는 범위를 그대로 쓴다', () => {
    expect(resolveHeadingCountRange('mate')).toMatchObject({ min: 5, max: 7 });
    expect(resolveHeadingCountRange('affiliate')).toMatchObject({ min: 4, max: 7 });
    // [2026-12-09] R16: 홈판 소제목은 3~5개 (그 전에는 4~6)
    expect(resolveHeadingCountRange('homefeed')).toMatchObject({ min: 3, max: 5 });
  });

  it('홈판 이슈 서사도 3~5개다 (issue-story.prompt, 2026-12-09 R16 — 그 전에는 4~6, 예전 0~3)', () => {
    const range = resolveHeadingCountRange('homefeed', { issueStory: true });
    expect(range).toMatchObject({ min: 3, max: 5 });
    expect(judgeHeadingCount(2, range)).toBe('too-few');
    expect(judgeHeadingCount(4, range)).toBe('ok');
    expect(judgeHeadingCount(6, range)).toBe('too-many');
  });

  it('홈판 패션·뷰티는 3~4개이고, 다른 모드에는 영향이 없다 (fashion.prompt)', () => {
    const range = resolveHeadingCountRange('homefeed', { fashion: true });
    expect(range).toMatchObject({ min: 3, max: 4 });
    expect(judgeHeadingCount(3, range)).toBe('ok');
    expect(judgeHeadingCount(5, range)).toBe('too-many');
    expect(resolveHeadingCountRange('seo', { fashion: true })).toEqual(resolveHeadingCountRange('seo'));
  });

  it('모르는 모드는 SEO 기준으로 폴백한다', () => {
    expect(resolveHeadingCountRange('unknown-mode')).toEqual(resolveHeadingCountRange('seo'));
  });
});

describe('홈판 이슈 서사 소제목 경고 (2026-08-26)', () => {
  it('검증기가 headingCountPolicy를 쓰고 자체 기준을 갖지 않는다', async () => {
    const { readFileSync } = await import('fs');
    const { join } = await import('path');
    const src = readFileSync(
      join(__dirname, '..', 'contentHomefeedValidator.ts'),
      'utf-8',
    );
    // 지시를 따른 이슈 서사 글이 "심각 부족"으로 찍히던 문제(당시 이슈형은 0~3개였다).
    expect(src).not.toMatch(/최소 3개 필요/);
    expect(src).not.toMatch(/소제목 심각 부족/);
    expect(src).toMatch(/resolveHeadingCountRange/);
    expect(src).toMatch(/issueStory: isIssueStory/);
    expect(src).toMatch(/fashion: hintCategory === 'fashion'/);
  });
});
