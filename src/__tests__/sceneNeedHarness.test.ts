/**
 * [2026-12-16] The collector hands each heading's needed scene (sceneNeed) to the picture check, places scene
 * evidence before a plain portrait, and says so when a portrait had to stand in for a scene nobody found.
 * Network-free: plan, funnel and sources are fakes.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Level = 'direct' | 'context' | 'portrait';
const mocks = vi.hoisted(() => ({
  contexts: [] as Array<{ heading: string; sceneNeed?: string }>,
  clean: {} as Record<string, Array<{ level?: Level; score: number }>>,
}));
const NEED = '김병만이 병원 침대에서 깁스한 다리를 보여 주는 장면';

vi.mock('../crawler/issueHarness/planStage.js', () => ({
  runPlanStage: async () => ({
    mainSubject: '김병만', romanizedSubject: 'Kim', contextSummary: '', programName: '', aiGenerated: true,
    querySets: [['골절', NEED], ['근황', '김병만이 촬영장에서 스태프와 인사하는 장면'], ['복귀', undefined]].map(([heading, sceneNeed]) => ({
      heading, koreanQuery: `김병만 ${heading}`, englishQuery: '', fandomQuery: '', eventQuery: '', broaderQuery: '',
      ...(sceneNeed ? { sceneNeed } : {}),
    })),
  }),
}));
vi.mock('../crawler/issueHarness/funnel.js', async (importActual) => ({
  ...(await importActual<typeof import('../crawler/issueHarness/funnel.js')>()),
  refineHeadingCandidates: async (pool: Array<{ url: string }>, options: { subjectContext: { heading: string; sceneNeed?: string } }) => {
    mocks.contexts.push(options.subjectContext);
    const found = mocks.clean[options.subjectContext.heading] ?? [];
    return {
      clean: found.map((item, i) => ({
        candidate: { ...pool[0], url: `${pool[0].url}#${i}` }, buffer: Buffer.from('bytes'), width: 800, height: 450,
        dhash: 0xFFFFn << BigInt(16 * i), relevanceScore: item.score, qualityScore: 80, ...(item.level ? { evidenceLevel: item.level } : {}),
      })),
      fetched: pool.length, duplicates: 0, visionUsed: true, watermarkRejected: 0, attemptedUrls: pool.map((c) => c.url),
    };
  },
}));
const fakeSource = (name: string) => ({
  name,
  search: async (query: string) => [{ url: `https://img.example.com/${name}-${encodeURIComponent(query)}.jpg`, sourceName: name, query, pageUrl: 'https://news.example.com/1' }],
});
vi.mock('../crawler/issueHarness/sources/naverApiSource.js', () => ({ naverApiSource: fakeSource('naver'), naverApiDateSource: fakeSource('naver-date') }));

const { collectIssueImages } = await import('../crawler/issueHarness/harness.js');
const payload = { title: '제목', headings: [{ title: '골절' }, { title: '근황' }, { title: '복귀' }] };
const scope = { allowedSources: ['naver'] };
const WARNING = (heading: string) => `⚠️ 「${heading}」 장면을 찾지 못해 인물 사진으로 대신했습니다`;

beforeEach(() => {
  mocks.contexts.length = 0;
  mocks.clean = {
    골절: [{ level: 'portrait', score: 88 }],
    근황: [{ level: 'portrait', score: 92 }, { level: 'context', score: 70 }],
    복귀: [{ level: 'portrait', score: 80 }],
  };
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('the collector and the needed scene', () => {
  it('hands each heading\'s scene to the picture check, and nothing when the plan has none', async () => {
    await collectIssueImages(payload, { scope });
    const byHeading = Object.fromEntries(mocks.contexts.map((context) => [context.heading, context.sceneNeed]));
    expect(byHeading).toEqual({ 골절: NEED, 근황: '김병만이 촬영장에서 스태프와 인사하는 장면', 복귀: undefined });
  });

  it('places the photo that shows the scene before a higher-scored portrait', async () => {
    const onPhotosPlaced = vi.fn();
    const result = await collectIssueImages(payload, { scope, onPhotosPlaced });
    expect(result.images['근황']).toHaveLength(1);
    expect(result.images['근황'][0].endsWith('#1')).toBe(true);
    expect(result.candidates['근황'].map((candidate) => candidate.evidenceLevel)).toEqual(['context', 'portrait']);
  });

  it('says so, and marks the photo, when a portrait stands in for the scene', async () => {
    const log = vi.fn();
    const onPhotosPlaced = vi.fn();
    const result = await collectIssueImages(payload, { scope, log, onPhotosPlaced });
    const lines = log.mock.calls.map(([line]) => String(line));
    expect(lines.filter((line) => line.startsWith('⚠️ 「'))).toEqual([WARNING('골절')]);
    const placedBy = Object.fromEntries(onPhotosPlaced.mock.calls.map(([heading, photos]) => [heading, photos]));
    expect(placedBy['골절'][0].candidate.portraitSubstitute).toBe(true);
    expect(placedBy['근황'][0].candidate.portraitSubstitute).toBeUndefined();
    // A heading whose plan carries no scene keeps its portrait without a mark, as before.
    expect(placedBy['복귀'][0].candidate.portraitSubstitute).toBeUndefined();
    expect(result.images['골절']).toHaveLength(1);
    expect(result.images['복귀']).toHaveLength(1);
  });

  it('still places the portrait: an unfound scene never empties the slot', async () => {
    mocks.clean = { 골절: [{ level: 'portrait', score: 60 }], 근황: [{ level: 'portrait', score: 60 }], 복귀: [{ score: 60 }] };
    const result = await collectIssueImages(payload, { scope });
    expect(Object.values(result.images).map((list) => list.length)).toEqual([1, 1, 1]);
  });
});
