import { describe, expect, it, vi } from 'vitest';
import { buildFanoutPrompt, buildIssueQueryPlan } from '../crawler/issueHarness/queryFanout';

const sections = [
  { title: '🖼️ 썸네일', body: '가인의 근황과 앞으로의 활동을 소개한다.' },
  { title: '네 사람이 다시 모였다', body: '브라운아이드걸스 네 멤버가 함께 등장한 프로모션 사진.' },
  { title: '편지에 담은 마음', body: '가인이 직접 쓴 자필편지와 인물 사진이 함께 실렸다.' },
  { title: '캠핑에서 찾은 여유', body: '캠핑과 휴식을 이야기한다. 차분한 본인 사진도 문단의 호흡을 돕는다.' },
  { title: '음악으로 이어지는 시간', body: '녹음실 사진과 과거 음악 활동을 돌아본다.' },
  { title: '다음 무대는 아직', body: '새 앨범이나 공연 일정은 확정되지 않았다. 과거 무대를 회고한다.' },
];
const queries = ['가인 셀카', '브라운아이드걸스 완전체', '가인 자필편지', '가인 일상', '가인 녹음실', '가인 과거 무대'];
const modelResponse = (subjectType = 'celebrity') => JSON.stringify({
  mainSubject: '가인', subjectType, programName: '', contextSummary: '가인의 근황과 음악 활동',
  sets: queries.map((query, index) => ({ index: index + 1, koreanQuery: query, fandomQuery: query, eventQuery: '', imageCount: 1 })),
});

describe('editorial roles in image query planning', () => {
  it('uses the article’s explicit public performer attribution for airport fashion, never the name alone',async()=>{
    const model=async()=>JSON.stringify({mainSubject:'장원영',subjectType:'private',sets:[{index:1,koreanQuery:'장원영 공항패션'}]});
    const title='장원영 공항패션, 아이보리 퍼를 고른 이유';
    const plan=(intro:string)=>buildIssueQueryPlan(title,[{title:'🖼️ 썸네일',body:intro}],model,intro);
    expect((await plan('가수 장원영이 김포공항에서 일본으로 출국했다.')).subjectType).toBe('celebrity');
    expect((await plan('공항에서 만난 일반인 장원영의 코디')).subjectType).toBe('private');
    expect((await plan('가수 장원영과 동명이인인 승객의 사연')).subjectType).toBe('private');
    expect(buildFanoutPrompt(title,sections)).toContain('공항패션');
  });
  it('sends all six section contexts and editorial guidance to the chosen planner', async () => {
    const caller = vi.fn(async (_prompt: string) => modelResponse());
    await buildIssueQueryPlan('가인의 근황', sections, caller, '근황을 살펴봅니다.');
    const prompt = String(caller.mock.calls[0][0]);
    for (const section of sections) expect(prompt).toContain(section.body);
    for (const role of ['대표 인물', '단체 프로모션', '원문 자료', '일상·감정', '활동·녹음', '회고 사진']) expect(prompt).toContain(role);
    expect(prompt).toContain('같은 인물 직찍 검색어를 모든 문단에 복제하지');
    expect(prompt).toContain('촬영 날짜·최신 여부·새 일정·공식 출처를 추정하지');
  });

  it('preserves distinct model queries, including a meaningful cover query, with subject anchors', async () => {
    const plan = await buildIssueQueryPlan('가인의 근황', sections, async () => modelResponse());
    expect(plan.querySets.map(set => set.koreanQuery)).toEqual(['가인 셀카', '가인 브라운아이드걸스 완전체', ...queries.slice(2)]);
    expect(plan.querySets.every(set => set.eventQuery === '')).toBe(true);
    expect(new Set(plan.querySets.map(set => set.koreanQuery)).size).toBe(6);
  });

  it('keeps private-subject fandom blocking, the five-word limit and meta-word removal', async () => {
    const response = JSON.parse(modelResponse('private'));
    response.sets[0].koreanQuery = '🖼️ 썸네일 셀카 인물 사진 차분한 표정 정면 얼굴';
    const plan = await buildIssueQueryPlan('가인의 근황', sections, async () => JSON.stringify(response));
    expect(plan.querySets.every(set => set.fandomQuery === '')).toBe(true);
    expect(plan.querySets[0].koreanQuery).toContain('가인');
    expect(plan.querySets[0].koreanQuery).not.toContain('썸네일');
    expect(plan.querySets[0].koreanQuery.split(/\s+/).length).toBeLessThanOrEqual(5);
  });

  it('keeps the existing response schema and asks for evidence-based video/event queries', () => {
    const prompt = buildFanoutPrompt('가인의 근황', sections);
    expect(prompt).toContain('실제 영상·행사');
    expect(prompt).toContain('본문에 근거가 없으면 빈 문자열');
    expect(prompt).not.toContain('"visualRole"');
  });
});
