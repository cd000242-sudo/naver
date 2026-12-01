/**
 * The collector runs the instagram source right after the broadcast scenes, only with the owner's switch on, from one
 * source object per post that knows the article's people, and never for a private person or outside its scope.
 * Network-free: plan, funnel and sources are fakes.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  calls: [] as string[],
  created: [] as Array<Record<string, unknown>>,
  subjectType: 'celebrity' as string,
}));

vi.mock('../crawler/issueHarness/planStage.js', () => ({
  runPlanStage: async () => ({
    mainSubject: '곽시양', subjectType: mocks.subjectType, romanizedSubject: 'Kwak', contextSummary: '', programName: '', aiGenerated: true,
    querySets: ['결혼식', '근황'].map((heading) => ({
      heading, koreanQuery: `곽시양 ${heading}`, englishQuery: '', fandomQuery: '', eventQuery: '', broaderQuery: '',
    })),
  }),
}));
vi.mock('../crawler/issueHarness/funnel.js', async (importActual) => ({
  ...(await importActual<typeof import('../crawler/issueHarness/funnel.js')>()),
  refineHeadingCandidates: async (pool: Array<{ url: string }>) => ({
    clean: pool.slice(0, 1).map((candidate) => ({ candidate, buffer: Buffer.alloc(0), width: 800, height: 450, dhash: 0n })),
    fetched: pool.length, duplicates: 0, visionUsed: false, watermarkRejected: 0, attemptedUrls: pool.map((c) => c.url),
  }),
}));
const fakeSource = (name: string) => ({
  name,
  search: async (query: string, max: number) => {
    mocks.calls.push(`${name}:${query}:${max}`);
    return [{ url: `https://img.example.com/${name}-${encodeURIComponent(query)}.jpg`, sourceName: name, query }];
  },
});
vi.mock('../crawler/issueHarness/sources/youtubeSceneSource.js', () => ({ createYoutubeSceneSource: () => fakeSource('youtube-scene') }));
vi.mock('../crawler/issueHarness/sources/instagramSource.js', () => ({
  createInstagramSource: (options: Record<string, unknown>) => { mocks.created.push(options); return fakeSource('instagram'); },
}));
vi.mock('../crawler/issueHarness/sources/naverApiSource.js', () => ({ naverApiSource: fakeSource('naver'), naverApiDateSource: fakeSource('naver-date') }));

const { collectIssueImages } = await import('../crawler/issueHarness/harness.js');
const payload = { title: '제목', headings: [{ title: '결혼식' }, { title: '근황' }], mainKeyword: '곽시양 결혼' };
const scope = { allowedSources: ['youtube-scene', 'instagram', 'naver'] };

beforeEach(() => {
  mocks.calls.length = 0;
  mocks.created.length = 0;
  mocks.subjectType = 'celebrity';
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('instagram in the collector', () => {
  it('runs after the broadcast scenes with the heading text, one photo, from one source object', async () => {
    const abort = new AbortController();
    const notify = vi.fn();
    await collectIssueImages(payload, { youtubeSceneCapture: true, instagramPhotoCapture: true, scope, signal: abort.signal, log: notify });
    expect(mocks.created).toHaveLength(1);
    expect(mocks.created[0]).toMatchObject({ persons: ['곽시양'], signal: abort.signal, notify });
    expect(mocks.calls.slice(0, 3)).toEqual(['youtube-scene:곽시양 결혼식:3', 'instagram:결혼식:1', 'naver:곽시양 결혼식:30']);
  });

  it('stays off when the switch is off or not passed, and is left out by a scope that does not name it', async () => {
    await collectIssueImages(payload, { instagramPhotoCapture: false, scope });
    await collectIssueImages(payload, { scope });
    await collectIssueImages(payload, { instagramPhotoCapture: true, scope: { allowedSources: ['naver'] } });
    expect(mocks.calls.every((call) => !call.startsWith('instagram'))).toBe(true);
  });

  it('gets no person for a private subject', async () => {
    mocks.subjectType = 'private';
    await collectIssueImages(payload, { instagramPhotoCapture: true, scope });
    expect(mocks.created[0]).toMatchObject({ persons: [] });
  });
});
