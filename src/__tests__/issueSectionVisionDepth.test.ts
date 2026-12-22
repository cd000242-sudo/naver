import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createVisionBudget, runVisionGate } from '../crawler/issueHarness/visionGate.js';
import type { FetchedCandidate } from '../crawler/issueHarness/candidateFetcher.js';

const judge = vi.hoisted(() => vi.fn());
vi.mock('../crawler/issueHarness/visionJudges.js', () => ({ judgeImagesWithRoute: judge }));
vi.mock('../crawler/issueHarness/candidateFetcher.js', () => ({ toVisionJpegBase64: async () => 'AA' }));
const ctx = {
  mainSubject: '아이유', subjectType: 'celebrity' as const,
  heading: '한 차례 미뤘던 앨범이 발매일을 잡았어요', headingBody: '정규 6집의 발매일이 공지됐다.',
  sceneNeed: '아이유의 공연과 정규 6집 일정 조정을 알린 공지',
};
const photos: FetchedCandidate[] = Array.from({length:16}, (_, i) => ({
  candidate: {url: 'https://photos.example/' + i, sourceName:'naver', query:'앨범 발매일'},
  width:900, height:600, buffer:Buffer.alloc(0), dhash:BigInt(i),
}));
const route = { vendor: 'agent-claude', free: true, label: 'Claude' } as never;
const answer = (relevanceScore: number, evidenceLevel: string, extra: object = {}) =>
  JSON.stringify([{ index: 1, relevant:true, clean:true, sectionRelevant:true, isPhoto:true,
    qualityScore:80, evidenceLevel, relevanceScore, ...extra }]);

beforeEach(() => { judge.mockReset(); });
describe('section scene verification within the existing shortlist', () => {
  it.each([[50,'context'], [95,'portrait']] as const)('looks beyond a %i-point %s to find the source announcement', async (score, role) => {
    judge.mockResolvedValueOnce(answer(score, role))
      .mockResolvedValueOnce(answer(95, 'direct', {isPhoto:false,isPrimaryMaterial:true}));
    const result = await runVisionGate(photos, route, createVisionBudget(40), ctx, 1);
    expect(judge.mock.calls.map(call => call[0].length)).toEqual([8,4]);
    expect(result.map(item => item.evidenceLevel)).toEqual([role,'direct']);
  });
  it('keeps the usable photo if the remaining candidates fail and respects the shared inspection ceiling', async () => {
    judge.mockResolvedValueOnce(answer(50,'portrait')).mockResolvedValueOnce('[]');
    const budget = {maxImages:30, inspected:5};
    const result = await runVisionGate(photos, route, budget, ctx, 1, 15);
    expect(budget.inspected).toBe(15);
    expect(result.map(item => item.evidenceLevel)).toEqual(['portrait']);
  });
  it('asks for visible original material in the first batch and stops on a strong scene', async () => {
    judge.mockResolvedValueOnce(answer(80,'context'));
    await runVisionGate(photos, route, createVisionBudget(), ctx, 1);
    expect(judge).toHaveBeenCalledOnce();
    expect(judge.mock.calls[0][1]).toContain('발매일');
    expect(judge.mock.calls[0][1]).toContain('공식 일정 공지');
  });
  it('does not retry a cover just because the subject appears alone', async () => {
    judge.mockResolvedValueOnce(answer(88,'portrait'));
    await runVisionGate(photos, route, createVisionBudget(), {...ctx,heading:'대표 이미지'}, 1);
    expect(judge).toHaveBeenCalledOnce();
  });
});

it('does not treat a missing scene label as a reason to stop looking', async()=>{
  judge.mockResolvedValueOnce(answer(93,'unknown')).mockResolvedValueOnce(answer(96,'direct'));
  const result=await runVisionGate(photos,route,createVisionBudget(),ctx,1);
  expect(result.some(item=>item.evidenceLevel==='direct')).toBe(true);
  expect(judge).toHaveBeenCalledTimes(2);
});

it('checks the remaining shortlist for a low score even without an explicit scene hint',async()=>{
  judge.mockResolvedValueOnce(answer(50,'context')).mockResolvedValueOnce(answer(86,'direct'));
  const results=await runVisionGate(photos,route,createVisionBudget(),{...ctx,sceneNeed:undefined},1);
  expect(judge.mock.calls.map(call=>call[0].length)).toEqual([8,4]);
  expect(results.some(p=>p.relevanceScore===86)).toBe(true);
});

it('continues when the only group shot is below the section threshold',async()=>{
  const weakGroup=JSON.parse(answer(58,'direct',{verifiedRoles:['group']}))[0];
  const context={...JSON.parse(answer(80,'context'))[0], index:2};
  judge.mockResolvedValueOnce(JSON.stringify([weakGroup,context])).mockResolvedValueOnce(answer(93,'direct',{verifiedRoles:['group']}));
  const result=await runVisionGate(photos,route,createVisionBudget(),{...ctx,requiredRoles:['group']},1);
  expect(result.some(item=>item.relevanceScore===93 && item.verifiedRoles?.includes('group'))).toBe(true);
});

it('uses one bounded Codex comparison for a full subscription shortlist and keeps the strongest last photo',async()=>{
  const budget=createVisionBudget(80);
  judge.mockImplementation(async (images:unknown[])=>JSON.stringify(images.map((_,i)=>({
    ...JSON.parse(answer(i===11?96:55,'context'))[0], index:i+1,
  }))));
  const result=await runVisionGate(photos.slice(0,12),{vendor:'agent-codex',free:true} as never,budget,{...ctx,compareShortlist:true},1);
  expect(judge.mock.calls.map(c=>c[0].length)).toEqual([12]);
  expect(result.at(-1)?.relevanceScore).toBe(96);
  expect(budget.inspected).toBe(12);
});
it('keeps the ceiling and avoids increasing paid batches or mixing cover decisions',async()=>{
  for (const [vendor,free,heading,cap,expected] of [
    ['agent-codex',true,ctx.heading,7,7],['agent-codex',true,'🖼️ 썸네일',12,8],['openai',false,ctx.heading,12,8]
  ] as const) {
    judge.mockReset().mockResolvedValue(answer(88,'direct'));
    await runVisionGate(photos.slice(0,12),{vendor,free} as never,createVisionBudget(35),{...ctx,heading,compareShortlist:true},1,cap);
    expect(judge.mock.calls.map(c=>c[0].length)).toEqual([expected]);
  }
});

it('does not start another subscription request for a short final group',async()=>{
  judge.mockResolvedValue(answer(55,'context'));
  const budget=createVisionBudget();
  await runVisionGate(photos.slice(0,10),{...route,free:true,vendor:'agent-codex'},budget,{...ctx,compareShortlist:true},1);
  expect(judge.mock.calls.map(call=>call[0].length)).toEqual([10]);
  expect(budget.inspected).toBe(10);
});

describe('actual music visuals', () => {
  const credits = { ...ctx, heading: '새 앨범의 12곡은 모두 직접 썼어요', headingBody: '12곡의 노랫말을 쓴 가수와 앨범 소식' };
  const director = { ...ctx, heading: '태국 감독과의 협업은 누구 제안일까', headingBody: '뮤직비디오 티저 제작진의 이야기' };
  async function check(subject: typeof ctx, musicVisual: string, level = 'direct') {
    judge.mockReset().mockResolvedValueOnce(answer(98,level,{musicVisual}));
    return runVisionGate(photos.slice(0,1),route,createVisionBudget(),subject,1);
  }
  it('rejects a merchandise sheet even with a high score or a watermark exception', async()=>{
    expect(await check(credits,'merchandise')).toHaveLength(0);
    expect(judge.mock.calls[0][1]).toContain('포토카드');
    expect(await check(director,'merchandise','context')).toHaveLength(0);
    expect(await check(director,'')).toHaveLength(0);
    expect(await check(credits,'artwork')).toHaveLength(0);
    const overlay = vi.fn();
    judge.mockResolvedValueOnce(answer(99,'direct',{musicVisual:'merchandise',watermark:true}));
    await runVisionGate(photos.slice(0,1), route, createVisionBudget(),credits,1,undefined,overlay);
    expect(overlay).not.toHaveBeenCalled();
  });
  it('does not treat production companies or movie trailers as song credits', async () => {
    expect(await check({...director,heading:'드라마 제작사의 공식 입장',headingBody:'제작사의 답변이다.'},'')).toHaveLength(1);
    expect(await check({...director,heading:'감독과의 인터뷰',headingBody:'영화 티저로 본 이야기'},'')).toHaveLength(1);
  });
  it('distinguishes visible credits, behind-the-scenes evidence and illustration',async()=>{
    expect(await check(credits,'credits')).toHaveLength(1);
    expect(await check(credits,'artwork','context')).toHaveLength(1);
    expect(await check(director,'production')).toHaveLength(1);
    expect(await check(director,'scene','context')).toHaveLength(1);
    expect(await check(director,'credits')).toHaveLength(0);
    expect(await check({...director,heading:'포토카드 구성품',headingBody:'실물 앨범의 굿즈와 예약 특전'},'')).toHaveLength(1);
  });
});
