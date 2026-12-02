/**
 * v2.11.424 — owner 2026-12-02: "수집을 제대로 못하는데? 사람보다 더 잘 찾아 줘야 된다니까."
 * Measured that day (C:/vc/fix_rate/source_probe.cjs, Daum image search, search stage only): the five heading queries
 * of the owner's morning run found 1 · 0 · 0 · 0 · 1 pictures; the same five cut to "subject + one or two keywords"
 * found 10 · 4 · 10 · 0 · 6. The long ones came from the plan: the model wrote seven keywords, the subject string was
 * not among them, so the whole subject was put in front — "대학로 백골 28구 대학로 유골 화장 산골 처리 구청 인계".
 * A person types "대학로 백골 28구 화장".
 */
import { describe, expect, it } from 'vitest';
import { ISSUE_QUERY_MAX_WORDS, shortenIssueQuery } from '../crawler/issueHarness/queryLength';
import { buildFanoutPrompt, buildIssueQueryPlan } from '../crawler/issueHarness/queryFanout';

const SUBJECT = '대학로 백골 28구';
const wordCount = (text: string): number => text.split(/\s+/).filter(Boolean).length;

describe('검색어는 사람이 치는 길이로 — 주체 + 핵심어 한두 개', () => {
  it('사장님 사례: 주체를 앞에 두고, 겹치는 낱말은 한 번만, 다섯 낱말에서 끊는다', () => {
    expect(shortenIssueQuery('대학로 유골 화장 산골 처리 구청 인계', SUBJECT)).toBe('대학로 백골 28구 유골 화장');
    expect(shortenIssueQuery('대학로 유골 14구 28구 발견 현장 방공호', SUBJECT)).toBe('대학로 백골 28구 유골 14구');
    expect(shortenIssueQuery('연건동 옛 한국국제협력단 본관 철거 현장 유해', SUBJECT)).toBe('대학로 백골 28구 연건동 한국국제협력단');
  });

  it('이미 짧은 검색어는 그대로 둔다', () => {
    expect(shortenIssueQuery('한다감 미운 우리 새끼 임신', '한다감')).toBe('한다감 미운 우리 새끼 임신');
    expect(shortenIssueQuery('미운 우리 새끼 한다감', '한다감')).toBe('미운 우리 새끼 한다감');
    expect(shortenIssueQuery('김도영 MVP 시상식', '김도영')).toBe('김도영 MVP 시상식');
  });

  it('주체가 없는 검색어에는 주체를 붙인다(지금까지와 같다)', () => {
    expect(shortenIssueQuery('골든글러브 시상식', '김도영')).toBe('김도영 골든글러브 시상식');
  });

  it('주체가 검색어 가운데 있어도 주체 낱말은 버리지 않는다', () => {
    const shortened = shortenIssueQuery('2026 KBO 한국시리즈 7차전 끝내기 홈런 김도영 세리머니 장면', '김도영');
    expect(wordCount(shortened)).toBe(ISSUE_QUERY_MAX_WORDS);
    expect(shortened).toContain('김도영');
  });

  it('주체가 길어도 핵심어 하나는 남긴다', () => {
    const shortened = shortenIssueQuery('출연진 근황', '당신이 혹하는 사이 시즌 4 특집');
    expect(shortened).toContain('출연진');
  });

  it('빈 검색어 · 빈 주체', () => {
    expect(shortenIssueQuery('', SUBJECT)).toBe('');
    expect(shortenIssueQuery('방공호 내부 사진', '')).toBe('방공호 내부 사진');
  });
});

describe('검색 계획에 반영된다', () => {
  const headings = [{ title: '🖼️ 썸네일' }, { title: '유해 처리와 남은 의문', body: '화장 후 산골 처리됐다.' }];
  const planCaller = async (): Promise<string> => JSON.stringify({
    mainSubject: SUBJECT, romanizedSubject: '', programName: '당신이 혹하는 사이', contextSummary: '', subjectType: 'private',
    sets: [
      { index: 1, koreanQuery: '대학로 백골 28구 당신이 혹하는 사이', englishQuery: '', fandomQuery: '', eventQuery: '', imageCount: 1 },
      { index: 2, koreanQuery: '대학로 유골 화장 산골 처리 구청 인계', englishQuery: '', fandomQuery: '', eventQuery: '대학로 유골 화장 산골 처리 구청 인계 현장', imageCount: 1 },
    ],
  });

  it('소제목 검색어 · 현장 검색어가 다섯 낱말을 넘지 않는다', async () => {
    const plan = await buildIssueQueryPlan('대학로 백골 28구, 해부 실습 유해 가능성', headings, planCaller);
    const set = plan.querySets[1];
    expect(set.koreanQuery).toBe('대학로 백골 28구 유골 화장');
    expect(wordCount(set.eventQuery)).toBeLessThanOrEqual(ISSUE_QUERY_MAX_WORDS);
    expect(set.eventQuery.startsWith(SUBJECT)).toBe(true);
  });

  it('대표 사진 자리의 "주체 + 프로그램" 검색어는 줄이지 않는다', async () => {
    const plan = await buildIssueQueryPlan('대학로 백골 28구, 해부 실습 유해 가능성', headings, planCaller);
    expect(plan.querySets[0].koreanQuery).toBe('대학로 백골 28구 당신이 혹하는 사이');
  });

  it('검색 계획 지시문이 길이를 알려 준다', () => {
    expect(buildFanoutPrompt('제목', headings)).toMatch(/다섯 낱말 이내/);
  });
});
