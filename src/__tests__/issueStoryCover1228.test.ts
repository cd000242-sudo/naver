/**
 * [2026-12-28] Live run: a camping photo stood in for the cover scene, and the first heading then found that very scene.
 * A cover that ended as a plain portrait is compared once more with the photos the headings found.
 */
import { describe, expect, it, vi } from 'vitest';
import { storyCover } from '../main/services/issueStoryCover.js';

const COVER = '🖼️ 썸네일';
const photo = (url: string, evidenceLevel: string, relevanceScore: number): any => ({ url, sourceName: 'x', query: '', evidenceLevel, relevanceScore });
const item = (one: any): any => ({ candidate: { url: one.url, sourceName: 'x', query: '' }, buffer: Buffer.from('b'), width: 1200, height: 676, dhash: 1n, evidenceLevel: one.evidenceLevel, relevanceScore: one.relevanceScore });
const camp = photo('camp', 'portrait', 55);
const bet = photo('bet', 'direct', 82);
const stage = photo('stage', 'context', 78);
const PLAN: any = { mainSubject: '백지영', contextSummary: '연말 결산에서 행사 횟수를 맞혔다', querySets: [
  { heading: COVER, sceneNeed: '부부가 행사 횟수로 내기하는 장면' }, { heading: '숫자' }, { heading: '10월' }] };
const PAYLOAD: any = { title: '제목', headings: [{ title: COVER, body: '서론' }, { title: '숫자' }, { title: '10월' }] };

function run(over: { cover?: any; number?: any[]; pool?: any[]; judge?: any; plan?: any; options?: any } = {}) {
  const cover = over.cover ?? camp;
  const number = over.number ?? [bet];
  const result: any = {
    images: { [COVER]: [cover.url], 숫자: number.map((one) => one.url), '10월': ['stage'] },
    candidates: { [COVER]: [cover], 숫자: [...number, ...(over.pool ?? [])], '10월': [stage] }, stats: { visionInspected: 40 },
  };
  const seen = new Map([cover, ...number, stage].map((one) => [one.url, item(one)] as const));
  const budget = { maxImages: 120, inspected: 40 };
  const judge = vi.fn(over.judge ?? (async (items: any[]) => { budget.inspected += items.length; return items.filter((one) => one.candidate.url === 'bet').map((one) => ({ ...one, relevanceScore: 90 })); }));
  const log = vi.fn(); const onPhotosPlaced = vi.fn();
  const options: any = { visionRoute: { vendor: 'agent-claude', free: true }, visionBudget: budget, log, onPhotosPlaced, ...over.options };
  return { result, judge, log, onPhotosPlaced, done: storyCover(result, seen, PAYLOAD, over.plan ?? PLAN, options, judge as any) };
}

describe('a cover that is only a portrait', () => {
  it('takes the scene a heading found, and that heading takes the photo the cover had', async () => {
    const { done, judge, log, onPhotosPlaced, result } = run();
    const after = await done;
    expect(after.images).toEqual({ [COVER]: ['bet'], 숫자: ['camp'], '10월': ['stage'] });
    expect(after.candidates[COVER][0]).toMatchObject({ url: 'bet', relevanceScore: 90 });
    expect(after.candidates['숫자'].map((one: any) => one.url)).toEqual(['camp']);
    expect(after.stats.visionInspected).toBe(42);
    // By the cover's own yardstick, best first.
    expect(judge.mock.calls[0][0].map((one: any) => one.candidate.url)).toEqual(['bet', 'stage']);
    expect(judge.mock.calls[0][3]).toMatchObject({ heading: COVER, headingBody: '서론', sceneNeed: PLAN.querySets[0].sceneNeed });
    expect(log.mock.calls[0][0]).toContain('"숫자"에서 찾은 사진');
    expect(onPhotosPlaced).toHaveBeenCalledWith(COVER, [expect.objectContaining({ relevanceScore: 90 })]);
    expect(result.images[COVER]).toEqual(['camp']);
  });

  it('leaves the heading its own second photo or its own next candidate first', async () => {
    expect((await run({ number: [bet, photo('bet2', 'direct', 75)] }).done).images).toMatchObject({ [COVER]: ['bet'], 숫자: ['bet2'] });
    const spare = await run({ pool: [stage, photo('bet3', 'direct', 74)] }).done;
    expect(spare.images).toMatchObject({ [COVER]: ['bet'], 숫자: ['bet3'] });
    expect(spare.candidates[COVER].map((one: any) => one.url)).toEqual(['bet', 'camp']);
  });

  it('changes nothing when no photo passes by the cover\'s yardstick, or only as well as the one there', async () => {
    for (const judge of [async () => [], async (items: any[]) => items.map((one) => ({ ...one, relevanceScore: 55 })), async (items: any[]) => items.map((one) => ({ ...one, evidenceLevel: 'portrait', relevanceScore: 99 }))]) {
      const { done, result } = run({ judge });
      expect((await done).images).toEqual(result.images);
    }
  });

  it('asks nothing when the cover shows the scene, has no scene to look for, or nobody can look', async () => {
    const plain = { ...PLAN, querySets: [{ heading: COVER }, { heading: '숫자' }] };
    for (const over of [{ cover: photo('good', 'direct', 60) }, { plan: plain }, { options: { visionRoute: undefined } }, { options: { signal: AbortSignal.abort() } }, { number: [photo('face', 'portrait', 80)], judge: async () => { throw new Error('stage only'); } }]) {
      const { done, judge, result } = run(over);
      const after = await done;
      expect(after.images).toEqual(result.images);
      if (!('number' in over)) expect(judge).not.toHaveBeenCalled();
    }
  });

  it('keeps every photo when the check fails', async () => {
    const { done, result, log } = run({ judge: async () => { throw new Error('limit'); } });
    expect(await done).toBe(result);
    expect(log.mock.calls[0][0]).toContain('그대로');
  });
});
