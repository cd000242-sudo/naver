import { describe, expect, it, vi } from 'vitest';
import { buildStudyPrompt, parseStudyPlan } from '../content/searchStudy/studyPrompt.js';
import { studyBeforeWriting, type StudyDeps } from '../content/searchStudy/searchStudy.js';
import { buildHookBlock, buildStudyBlock, screenTitles } from '../content/searchStudy/studyBlock.js';
import { lookUpForMode } from '../content/searchStudy/studyLookUp.js';
import { studySource } from '../content/searchStudy/studySource.js';
import type { SearchScreen } from '../crawler/searchScreen/screenTypes.js';

const SCREEN: SearchScreen = {
  keyword: '김치냉장고 성에', briefing: ['전원을 끄고 자연 해동하는 것이 가장 안전합니다.'],
  posts: [{ place: 'blog', title: '김치냉장고 성에 제거 5단계', snippet: '김치통을 옮기고 전원을 끕니다', url: 'https://blog.naver.com/a/1' }, { place: 'video', title: '성에 1분 만에 떼기', snippet: '', url: 'https://youtu.be/x' }],
  related: ['김치냉장고 성에 원인'],
};
const PLAN = JSON.stringify({
  reader: '김장 김치를 못 넣고 있는 사람', told: ['전원을 끄고 녹인다'],
  gaps: [
    { question: '한 칸만 끌 수 있나', why: '다른 칸 김치를 안 옮겨도 된다', found: '칸별 전원 끄기 기능이 있으면 그 칸만 끕니다', search: '' },
    { question: '며칠 만에 또 생기면 고장인가', why: '수리를 부를지가 갈린다', found: '', search: '김치냉장고 성에 재발 패킹' },
    { question: '전기요금이 얼마나 더 나오나', why: '지금 할지 봄에 할지가 갈린다', found: '', search: '김치냉장고 성에 전기요금' },
  ], conflict: '',
});
const FOUND = { title: '패킹 점검', body: '문이 닫혔는데도 사흘 안에 성에가 다시 끼면 고무 패킹이 들뜬 것이라 갈아야 한다고 서비스 기사가 설명했습니다. 패킹 값은 모델마다 다르고 대개 그 자리에서 바꿔 줍니다. 물기가 남은 채로 다시 켜도 똑같이 생깁니다.' };
const deps = (over: Partial<StudyDeps> = {}): StudyDeps => ({
  readScreen: async () => SCREEN, ask: async () => PLAN, log: () => undefined,
  search: async (query) => (query.includes('패킹') ? [FOUND] : []), ...over,
});
const INPUT = { keyword: '김치냉장고 성에', mode: 'seo', material: '칸별 전원 끄기 기능이 있으면 그 칸만 끕니다', today: '2026년 12월 27일' };

describe('the study before an article', () => {
  it('shows the engine the result page and the material, and asks homefeed posts for what makes a thumb stop', () => {
    const info = buildStudyPrompt({ ...INPUT, screen: SCREEN });
    expect(info).toContain('김치냉장고 성에 제거 5단계 — 김치통을 옮기고');
    expect(info).toContain('자연 해동하는 것이 가장 안전합니다');
    expect(info).toContain('하는 일이 달라지는가');
    const home = buildStudyPrompt({ ...INPUT, mode: 'homefeed', screen: SCREEN });
    expect(home).toContain('손가락을 멈추게');
    expect(home).not.toContain('하는 일이 달라지는가');
  });

  it('looks up only the questions the material does not answer and hands over what it found', async () => {
    const search = vi.fn(deps().search);
    const { study, extraMaterial } = await studyBeforeWriting(INPUT, deps({ search }));
    expect(search.mock.calls.map(([query]) => query)).toEqual(['김치냉장고 성에 재발 패킹', '김치냉장고 성에 전기요금']);
    expect(study?.gaps.map((gap) => gap.answer)).toEqual(['material', 'searched', 'open']);
    expect(extraMaterial).toContain('[더 찾아본 자료 — "며칠 만에 또 생기면 고장인가"]\n제목: 패킹 점검');
  });

  it('does not add an article that is already in the material', async () => {
    const { extraMaterial, study } = await studyBeforeWriting({ ...INPUT, material: `앞 글\n${FOUND.body}` }, deps());
    expect(extraMaterial).toBe('');
    expect(study?.gaps[1].answer).toBe('open');
  });

  it('tells the writer the answered gaps only', async () => {
    const { study } = await studyBeforeWriting(INPUT, deps());
    const block = buildStudyBlock(study, INPUT.today);
    expect(block).toContain('1. 한 칸만 끌 수 있나');
    expect(block).toContain('2. 며칠 만에 또 생기면 고장인가');
    expect(block).not.toContain('전기요금');
    expect(buildHookBlock(study)).toContain('[보다가 궁금해질 것');
    expect(screenTitles(study)).toEqual(['김치냉장고 성에 제거 5단계']);
  });

  it('still hands over the result page when the engine fails, and nothing when both do', async () => {
    const failing = deps({ ask: async () => { throw new Error('limit'); } });
    const { study, extraMaterial } = await studyBeforeWriting(INPUT, failing);
    expect(study).toMatchObject({ screen: SCREEN, gaps: [] });
    expect(extraMaterial).toBe('');
    expect((await studyBeforeWriting(INPUT, { ...failing, readScreen: async () => null })).study).toBeNull();
  });

  it('reads the answer out of chatter and refuses an empty one', () => {
    expect(parseStudyPlan(`물론입니다.\n${PLAN}\n끝`)?.gaps).toHaveLength(3);
    expect(parseStudyPlan('{"reader":"x","gaps":[]}')).toBeNull();
    expect(parseStudyPlan('no json')).toBeNull();
  });

  it('leaves shopping posts, switched-off runs and posts without a keyword as they are', async () => {
    const resolveRoute = vi.fn(async () => null);
    const source = { rawText: '자료' };
    const wiring = { keyword: '무선 청소기', resolveRoute, credentials: {} };
    expect(await studySource(source, { ...wiring, mode: 'affiliate' })).toBe(source);
    expect(await studySource(source, { ...wiring, mode: null })).toBe(source);
    expect(await studySource(source, { ...wiring, mode: 'seo' })).toBe(source); // BLN_SEARCH_STUDY=0 in vitest.config.ts
    expect(resolveRoute).not.toHaveBeenCalled();
  });
});

describe('looking a question up for a business post', () => {
  const doc = (title: string, body: string) => ({ title, body });
  const soon = () => ({ max: 2, deadlineAt: Date.now() + 5_000 });

  it('takes the news when there is any', async () => {
    const asked: boolean[] = [];
    const found = await lookUpForMode('배관 청소', 'business', soon(), async (_query, { newsOnly }) => { asked.push(newsOnly); return [doc('기사', '난방 배관은')]; });
    expect(asked).toEqual([true]);
    expect(found).toHaveLength(1);
  });

  it('asks the blogs when the news has nothing, and leaves out the advertisements of other firms', async () => {
    const posts = [doc('배관청소 전문', '상담 010-1234-5678 으로'), doc('우리 집 한 방만 차가웠던 까닭', '분배기 밸브가 닫혀 있었다. 2026년 12월'), doc('무료 견적', '대표전화 1588-1234'), doc('지역난방', '관리사무소 02) 345-6789')];
    const found = await lookUpForMode('방 하나만 차가움', 'business', soon(), async (_query, { newsOnly }) => (newsOnly ? [] : posts));
    expect(found.map((post) => post.title)).toEqual(['우리 집 한 방만 차가웠던 까닭']);
  });

  it('reads everything at once in the other modes', async () => {
    const asked: boolean[] = [];
    await lookUpForMode('월세', 'seo', soon(), async (_query, { newsOnly }) => { asked.push(newsOnly); return []; });
    expect(asked).toEqual([false]);
  });
});
