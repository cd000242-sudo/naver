/**
 * [2026-12-16 사장님] "인물은 맞지만 글 내용과 안 맞는 사진이 들어온다. 사람이 하듯 글 · 소제목의 핵심을 파악하고
 * 그 장면을 찾아야 한다." The plan now states, per heading, the one scene the paragraph needs (sceneNeed); the
 * progress window shows it, the ranking uses scene evidence before plain portraits, and a portrait that stands in
 * for a scene nobody found is labelled. Network-free: the plan caller is a fake and no model is asked.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildFanoutPrompt, buildIssueQueryPlan } from '../crawler/issueHarness/queryFanout.js';
import { runPlanStage } from '../crawler/issueHarness/planStage.js';
import { rankCleanCandidates, rankDistinctCandidates } from '../crawler/issueHarness/funnel.js';
import { buildMomentPickPrompt } from '../crawler/issueHarness/sources/youtubeSceneMomentPick.js';
import { sceneSourcePlan } from '../crawler/issueHarness/sources/youtubeScenePlan.js';
import { createIssueCollectLive, type IssueCollectLiveInfo } from '../main/services/issueCollectLive.js';

const sceneNeedModule = () => import('../crawler/issueHarness/sceneNeed.js');

const TITLE = '한다감 임신 소식에 남편이 보인 반응';
const NEED = '한다감 남편이 미운 우리 새끼 스튜디오에서 눈물을 닦는 장면';
const headings = [
  { title: '눈물의 스튜디오', body: '한다감 남편이 미운 우리 새끼 스튜디오에서 눈물을 닦았다.' },
  { title: '3년의 기다림', body: '한다감은 3년 동안 시험관 시술을 받았다고 말했다.' },
];
const set = (index: number, extra: Record<string, unknown> = {}) => ({
  index, koreanQuery: '한다감 눈물', englishQuery: '', fandomQuery: '한다감 일상', eventQuery: '', imageCount: 1,
  preferredRoles: ['portrait'], requiredRoles: [], focusedQuery: '한다감 방송', ...extra,
});
const answer = (sets: unknown[]) => JSON.stringify({
  mainSubject: '한다감', romanizedSubject: 'Han Da-gam', programName: '미운 우리 새끼',
  contextSummary: '한다감이 임신 소식을 전했다', subjectType: 'celebrity', sets,
});
const withoutSceneNeed = (value: object) => Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'sceneNeed'));

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('plan: the scene each heading needs', () => {
  it('keeps the sentence the model wrote, in the one plan call', async () => {
    const caller = vi.fn(async () => answer([set(1, { sceneNeed: `  한다감 남편이 미운 우리 새끼 스튜디오에서\n눈물을 닦는 장면 ` }), set(2)]));
    const plan = await buildIssueQueryPlan(TITLE, headings, caller);
    expect(plan.aiGenerated).toBe(true);
    expect(plan.querySets[0].sceneNeed).toBe(NEED);
    expect(caller).toHaveBeenCalledTimes(1);
  });

  it('asks for it in the same answer format', () => {
    expect(buildFanoutPrompt(TITLE, headings)).toContain('"sceneNeed"');
  });

  it('stays empty when the model gave none, and nothing else in the plan changes', async () => {
    const given = await buildIssueQueryPlan(TITLE, headings, async () => answer([set(1, { sceneNeed: NEED }), set(2, { sceneNeed: NEED })]));
    const missing = await buildIssueQueryPlan(TITLE, headings, async () => answer([set(1), set(2, { sceneNeed: '' })]));
    expect(missing.querySets.map((item) => item.sceneNeed)).toEqual([undefined, undefined]);
    expect(given.querySets.map(withoutSceneNeed)).toEqual(missing.querySets.map(withoutSceneNeed));
    expect(withoutSceneNeed(given)).toMatchObject({ mainSubject: missing.mainSubject, contextSummary: missing.contextSummary });
  });

  it('does not make one up from a placeholder or a non-text value', async () => {
    const plan = await buildIssueQueryPlan(TITLE, headings, async () => answer([set(1, { sceneNeed: '...' }), set(2, { sceneNeed: 12 })]));
    expect(plan.querySets.map((item) => item.sceneNeed)).toEqual([undefined, undefined]);
  });

  it('cuts a sentence longer than 60 characters', async () => {
    const long = `${NEED} 그리고 ${NEED} 그리고 ${NEED}`;
    const plan = await buildIssueQueryPlan(TITLE, headings, async () => answer([set(1, { sceneNeed: long }), set(2)]));
    expect(plan.querySets[0].sceneNeed).toBe(long.slice(0, 60).trim());
  });

  it('leaves an image-slot heading (썸네일) without a scene', async () => {
    const slots = [{ title: '🖼️ 썸네일' }, headings[0]];
    const plan = await buildIssueQueryPlan(TITLE, slots, async () => answer([set(1, { sceneNeed: NEED }), set(2, { sceneNeed: NEED })]));
    expect(plan.querySets.map((item) => item.sceneNeed)).toEqual([undefined, NEED]);
  });

  it('the heading-text fallback never carries a scene', async () => {
    const noEngine = await buildIssueQueryPlan(TITLE, headings);
    const failed = await buildIssueQueryPlan(TITLE, headings, async () => { throw new Error('rate_limited'); });
    for (const plan of [noEngine, failed]) {
      expect(plan.aiGenerated).toBe(false);
      expect(plan.querySets.every((item) => item.sceneNeed === undefined)).toBe(true);
    }
  });
});

describe('progress window: the scene being looked for', () => {
  const run = async (caller?: () => Promise<string>) => {
    const lines: string[] = [];
    const plan = await runPlanStage({ title: TITLE, headings }, { planCaller: caller }, (_percent, message) => { lines.push(message); });
    return { plan, scenes: lines.filter((line) => line.startsWith('🔎')), lines };
  };

  it('shows one line per heading that has a scene', async () => {
    const { scenes } = await run(async () => answer([set(1, { sceneNeed: NEED }), set(2)]));
    expect(scenes).toEqual([`🔎 「눈물의 스튜디오」 → 찾는 장면: ${NEED}`]);
  });

  it('shows none when the plan fell back to heading text', async () => {
    const { scenes, lines, plan } = await run();
    expect(plan.aiGenerated).toBe(false);
    expect(scenes).toEqual([]);
    expect(lines.some((line) => line.includes('본문 분석 실패'))).toBe(true);
  });
});

const photo = (id: number, relevanceScore?: number, evidenceLevel?: 'direct' | 'context' | 'portrait') => ({
  candidate: { url: `https://img.example.com/${id}.jpg`, sourceName: 'naver', query: 'q', pageUrl: 'https://news.example.com/1' },
  buffer: Buffer.from('bytes'), width: 800, height: 600, dhash: 0xFFFFn << BigInt(16 * id),
  ...(relevanceScore !== undefined ? { relevanceScore, qualityScore: 80 } : {}), ...(evidenceLevel ? { evidenceLevel } : {}),
});
const urls = (items: Array<{ candidate: { url: string } }>) => items.map((item) => item.candidate.url.replace(/^.*\/(\d+)\.jpg$/, '$1'));

describe('choosing: scene evidence before a plain portrait', () => {
  it('places a context or direct photo ahead of a higher-scored portrait', () => {
    const pool = [photo(1, 92, 'portrait'), photo(2, 70, 'context'), photo(3, 75, 'direct')];
    expect(urls(rankCleanCandidates(pool as never))).toEqual(['3', '2', '1']);
    expect(urls(rankDistinctCandidates(pool as never))).toEqual(['3', '2', '1']);
  });

  it('keeps portraits available when nothing else was found', () => {
    expect(urls(rankDistinctCandidates([photo(1, 60, 'portrait'), photo(2, 85, 'portrait')] as never))).toEqual(['2', '1']);
  });

  it('orders by fit exactly as before when no photo carries an evidence level', () => {
    expect(urls(rankCleanCandidates([photo(1, 60), photo(2, 90), photo(3, 75)] as never))).toEqual(['2', '3', '1']);
  });
});

describe('a portrait standing in for a scene nobody found', () => {
  const qs = { heading: '눈물의 스튜디오', sceneNeed: NEED };

  it('is marked and reported once', async () => {
    const { markPortraitSubstitutes } = await sceneNeedModule();
    const log = vi.fn();
    const pool = [photo(1, 80, 'portrait'), photo(2, 60, 'portrait')];
    const placed = markPortraitSubstitutes(qs, pool.slice(0, 1) as never, pool as never, log);
    expect(placed[0].candidate.portraitSubstitute).toBe(true);
    expect(placed[0].candidate.url).toBe(pool[0].candidate.url);
    expect(pool[0].candidate).not.toHaveProperty('portraitSubstitute');
    expect(log.mock.calls).toEqual([['⚠️ 「눈물의 스튜디오」 장면을 찾지 못해 인물 사진으로 대신했습니다']]);
  });

  it('is not marked when the placed photo shows the scene', async () => {
    const { markPortraitSubstitutes } = await sceneNeedModule();
    const log = vi.fn();
    const pool = [photo(1, 80, 'context'), photo(2, 90, 'portrait')];
    const placed = markPortraitSubstitutes(qs, pool as never, pool as never, log);
    expect(placed).toEqual(pool);
    expect(log).not.toHaveBeenCalled();
  });

  it('changes nothing for a heading without a scene, or for photos nobody judged', async () => {
    const { markPortraitSubstitutes } = await sceneNeedModule();
    const log = vi.fn();
    const portraits = [photo(1, 80, 'portrait')];
    const unjudged = [photo(2)];
    expect(markPortraitSubstitutes({ heading: '근황' }, portraits as never, portraits as never, log)).toEqual(portraits);
    expect(markPortraitSubstitutes(qs, unjudged as never, unjudged as never, log)).toEqual(unjudged);
    expect(log).not.toHaveBeenCalled();
  });

  it('a failing log does not break the placement', async () => {
    const { markPortraitSubstitutes } = await sceneNeedModule();
    const pool = [photo(1, 80, 'portrait')];
    const placed = markPortraitSubstitutes(qs, pool as never, pool as never, () => { throw new Error('window gone'); });
    expect(placed[0].candidate.portraitSubstitute).toBe(true);
  });

  it('shows the tail on the progress window label', async () => {
    const sent: IssueCollectLiveInfo[] = [];
    const live = createIssueCollectLive((info) => { sent.push(info); }, { thumbnail: async () => 'data:image/jpeg;base64,AA', siteName: async () => '연합뉴스' });
    const plain = photo(1, 80, 'portrait');
    const stand = { ...photo(2, 80, 'portrait'), candidate: { ...photo(2).candidate, portraitSubstitute: true } };
    const scene = { ...photo(3, 80, 'portrait'), candidate: { ...photo(3).candidate, portraitSubstitute: true,
      sceneOrigin: { videoId: 'v', videoUrl: 'https://www.youtube.com/watch?v=v&t=133s', second: 133, channelName: 'SBS', videoTitle: '미운 우리 새끼' } } };
    live.onPhotosPlaced('눈물의 스튜디오', [plain, stand, scene] as never);
    await live.settle();
    const labels = sent.map((info) => info.preview?.label || '');
    expect(labels[0]).toBe('사진 · 연합뉴스');
    expect(labels[1]).toBe('사진 · 연합뉴스 (장면 대신 인물 사진)');
    expect(labels[2].startsWith('방송 장면')).toBe(true);
    expect(labels[2].endsWith('(장면 대신 인물 사진)')).toBe(true);
    expect(sent[1].message.endsWith('(장면 대신 인물 사진)')).toBe(true);
  });
});

describe('scene clips: the storyboard pick is told the scene', () => {
  const video = { videoId: 'v', title: '미운 우리 새끼 1화', channelName: 'SBS', durationSec: 600 };
  const base = { heading: '눈물의 스튜디오', query: '한다감 눈물', body: headings[0].body };

  it('adds the scene to that heading only', () => {
    const prompt = buildMomentPickPrompt({ video: video as never, headings: [{ ...base, sceneNeed: NEED }, { heading: '근황', query: '한다감 근황' }] } as never);
    expect(prompt).toContain(`찾는 장면: ${NEED}`);
    expect(prompt.split('찾는 장면:')).toHaveLength(2);
  });

  it('builds the same prompt as before for headings without one', () => {
    const plain = buildMomentPickPrompt({ video: video as never, headings: [base] });
    const empty = buildMomentPickPrompt({ video: video as never, headings: [{ ...base, sceneNeed: undefined }] } as never);
    expect(empty).toBe(plain);
    expect(plain).not.toContain('찾는 장면');
    expect(plain).toContain(`1. 눈물의 스튜디오 — ${headings[0].body}`);
  });

  it('carries the plan\'s scene to the scene source', async () => {
    const plan = await buildIssueQueryPlan(TITLE, headings, async () => answer([set(1, { sceneNeed: NEED }), set(2)]));
    const handed = sceneSourcePlan(plan, headings).headings as Array<{ heading: string; sceneNeed?: string }>;
    expect(handed.map((item) => item.sceneNeed)).toEqual([NEED, undefined]);
  });
});
