import { describe, expect, it, vi } from 'vitest';
import { collectWithAutoWiden } from '../main/services/issueCollectWiden';
import { buildRepairPlan, initialQueryHistory } from '../main/services/issueRepairQueries';
import type { IssueHarnessResult, IssueQueryPlan, IssueCandidateImage } from '../crawler/issueHarness/types';

const portrait = (url: string): IssueCandidateImage => ({ url, sourceName: 'naver', query: 'q', evidenceLevel: 'portrait', verifiedRoles: ['portrait'] });
const letter: IssueCandidateImage = { ...portrait('letter'), evidenceLevel: 'direct', verifiedRoles: ['primary-material'] };
const result = (candidate?: IssueCandidateImage): IssueHarnessResult => ({ images: { 편지: candidate ? [candidate.url] : [] }, candidates: { 편지: candidate ? [candidate] : [] }, stats: { totalCandidates: candidate ? 1 : 0, afterFilter: 1, perSource: {}, aiPlanUsed: true } });
const plan: IssueQueryPlan = { mainSubject: '가인', romanizedSubject: '', programName: '', contextSummary: '', aiGenerated: true,
  querySets: [{ heading: '편지', koreanQuery: '가인 근황', englishQuery: '', fandomQuery: '가인 일상', eventQuery: '', broaderQuery: '가인', requiredRoles: ['primary-material'], focusedQuery: '가인 자필편지' }] };
it.each(['🖼️ 썸네일','짧은 재킷 아래로 은빛 스커트가 이어졌어요'])('uses the outfit and event rather than a UI label or sentence for %s',heading=>{
  const set = {...plan.querySets[0],heading,koreanQuery:'장원영 김포공항 은빛 스커트',focusedQuery:undefined,requiredRoles:[]};
  const fashion={...plan,mainSubject:'장원영',querySets:[set]};
  const history=initialQueryHistory(fashion);
  for (const round of [0,1,2]) {
    const result=buildRepairPlan(fashion,new Set([heading]),round,history).querySets[0];
    expect(result.koreanQuery).toContain('장원영 김포공항');
    expect(result.koreanQuery).not.toMatch(/썸네일|🖼|아래로/);
  }
});

const payload = { title: '가인 근황', headings: [{ title: '편지', body: '가인의 자필편지' }] };
const dependencies = (collect: ReturnType<typeof vi.fn>) => ({ collect, plan: vi.fn(async () => plan), newRegistry: () => ({ hashes: [] }) });

it.each(['direct','portrait'] as const)('checks an unrelated fashion portrait again behind empty scenes (%s)',async level=>{
  const cover='🖼️ 썸네일';
  const set={heading:cover,koreanQuery:'장원영 김포공항 퍼 재킷',englishQuery:'',eventQuery:'',fandomQuery:'',broaderQuery:''};
  const fashion={...plan,mainSubject:'장원영',subjectType:'celebrity' as const,querySets:[set,{...set,heading:'스커트',koreanQuery:'장원영 새틴 스커트'}]};
  const input={title:'장원영 공항패션', mainKeyword:'장원영 공항패션',headings: fashion.querySets.map(q=>({title:q.heading,body:'출국'}))};
  const first={...result(),images:{[cover]:['old'],스커트:[]},candidates:{[cover]:[portrait('old')]}};
  const next={...result(),images:{[cover]:['new'],스커트:['skirt']},candidates:{[cover]:[{...portrait('new'),evidenceLevel:level}],스커트:[{...portrait('skirt'),evidenceLevel:'direct'}]}};
  const collect=vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(next);
  const out=await collectWithAutoWiden(input,{}, {...dependencies(collect),plan:async()=>fashion});
  expect(collect.mock.calls[1][1].plan.querySets.map((s:any)=>s.heading)).toEqual(['스커트',cover]);
  expect(out.images[cover]).toEqual([level==='direct'?'new':'old']);
  expect(out.images['스커트']).toEqual(['skirt']);
  expect(collect).toHaveBeenCalledTimes(2);
});

describe('bounded independent repair strategies', () => {
  it('continues past a fresh contextual result and finds direct material with a different query', async () => {
    const collect = vi.fn().mockResolvedValueOnce(result(portrait('first'))).mockResolvedValueOnce(result(portrait('next'))).mockResolvedValueOnce(result(letter));
    const out = await collectWithAutoWiden(payload, {}, dependencies(collect));
    expect(collect).toHaveBeenCalledTimes(3);
    expect(out.images['편지']).toEqual(['letter']);
    const options = collect.mock.calls.map(call => call[1]);
    const queries = options.map(item => item.plan.querySets[0].koreanQuery);
    expect(new Set(queries).size).toBe(3);
    expect(queries[2]).toContain('공식');
    expect(options.map(item => item.visionInspectionLimit)).toEqual([60, 25, 20]);
    expect(options.every(item => item.visionBudget === options[0].visionBudget)).toBe(true);
  });

  it('tries the next strategy after no result and after a transient failure', async () => {
    for (const failure of [false, true]) {
      const collect = vi.fn().mockResolvedValueOnce(result(portrait('first')));
      if (failure) collect.mockRejectedValueOnce(new Error('temporary network timeout'));
      else collect.mockResolvedValueOnce(result());
      collect.mockResolvedValueOnce(result(letter));
      const out = await collectWithAutoWiden(payload, {}, dependencies(collect));
      expect(collect).toHaveBeenCalledTimes(3);
      expect(out.coverage?.missing).toEqual([]);
    }
  });

  it('bounds successful-but-unhelpful new evidence to three repair rounds', async () => {
    let attempt = 0;
    const collect = vi.fn(async (_payload, _options) => result(portrait(`candidate-${attempt++}`)));
    const out = await collectWithAutoWiden(payload, {}, dependencies(collect));
    expect(collect).toHaveBeenCalledTimes(4);
    expect(out.images['편지']).toEqual(['candidate-0']);
    expect(out.coverage?.missing).toHaveLength(1);
    const repairQueries = collect.mock.calls.map(call => call[1].plan.querySets[0].koreanQuery);
    expect(new Set(repairQueries).size).toBe(4);
    expect(repairQueries[3]).toContain('인스타그램');
  });

  it('stops after two strategies produce no new attempts or candidates', async () => {
    const collect = vi.fn().mockResolvedValueOnce(result(portrait('first'))).mockResolvedValue(result());
    await collectWithAutoWiden(payload, {}, dependencies(collect));
    expect(collect).toHaveBeenCalledTimes(3);
  });

  it('retains scene clues and reserves source words within the five-word query limit', () => {
    const long: IssueQueryPlan = { ...plan, mainSubject: '브라운 아이드 걸스', querySets: [{ ...plan.querySets[0], focusedQuery: '브라운 아이드 걸스 자필편지 긴 문장 추가 설명' }] };
    const history = initialQueryHistory(long);
    const titles = new Set(['편지']);
    const official = buildRepairPlan(long, titles, 1, history).querySets[0];
    const sns = buildRepairPlan(long, titles, 2, history).querySets[0];
    expect(official.koreanQuery).toBe('브라운 아이드 걸스 자필편지 공식');
    expect(sns.koreanQuery).toBe('브라운 아이드 걸스 자필편지 인스타그램');
    expect(official.koreanQuery.split(' ')).toHaveLength(5);
    expect(buildRepairPlan(long, titles, 2, history).querySets).toEqual([]);
  });

  it('skips an exhausted focused strategy but still runs a fresh official-source search', async () => {
    const repeated: IssueQueryPlan = { ...plan, querySets: [{ ...plan.querySets[0], koreanQuery: '가인 자필편지', fandomQuery: '가인 자필편지 자료', focusedQuery: '가인 자필편지' }] };
    const collect = vi.fn().mockResolvedValueOnce(result(portrait('first'))).mockResolvedValueOnce(result(letter));
    const deps = { ...dependencies(collect), plan: vi.fn(async () => repeated) };
    const out = await collectWithAutoWiden(payload, {}, deps);
    expect(collect).toHaveBeenCalledTimes(2);
    expect(collect.mock.calls[1][1].plan.querySets[0].koreanQuery).toBe('가인 자필편지 공식');
    expect(out.coverage?.missing).toEqual([]);
  });

  it('does not repeat queries or enable fandom searches for private subjects', () => {
    const privatePlan: IssueQueryPlan = { ...plan, subjectType: 'private' };
    const history = initialQueryHistory(privatePlan);
    const all = [0, 1, 2].flatMap(round => buildRepairPlan(privatePlan, new Set(['편지']), round, history).querySets);
    expect(all.every(set => set.fandomQuery === '' && set.eventQuery === '' && set.broaderQuery === '')).toBe(true);
    expect(new Set(all.map(set => set.koreanQuery)).size).toBe(all.length);
    expect(buildRepairPlan(privatePlan, new Set(['missing']), 1, history).querySets).toEqual([]);
  });

  it('keeps a caller-owned capture session alive and respects capture opt-out in every phase', async () => {
    const session = { get: vi.fn(), dispose: vi.fn(async () => {}) };
    const collect = vi.fn().mockResolvedValueOnce(result(portrait('first'))).mockResolvedValue(result());
    await collectWithAutoWiden(payload, { youtubeSceneSession: session, youtubeSceneCapture: false }, dependencies(collect));
    expect(collect.mock.calls.every(call => call[1].youtubeSceneSession === session && call[1].youtubeSceneCapture === false)).toBe(true);
    expect(session.dispose).not.toHaveBeenCalled();
  });

  it('reserves visible progress for later search strategies without moving backwards', async () => {
    const progress: number[] = [];
    let count = 0;
    const collect = vi.fn(async (_payload, options) => {
      options.onProgress?.({ percent: 0, message: 'start' });
      options.onProgress?.({ percent: 100, message: 'end' });
      return result(count++ === 2 ? letter : portrait(`next-${count}`));
    });
    await collectWithAutoWiden(payload, { onProgress: info => progress.push(info.percent) }, dependencies(collect));
    expect(progress).toEqual([...progress].sort((a, b) => a - b));
    expect(progress).toContain(65);
    expect(progress.at(-1)).toBe(95);
  });
});
