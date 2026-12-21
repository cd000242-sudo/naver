/**
 * [2026-12-16 사장님] Two things the collector did not do:
 *   - a cancelled run kept searching every remaining heading (the stop signal reached only the scene captures);
 *     now it stops before the next heading and hands back what it already placed,
 *   - nobody was told which photo went under which heading while the run was still going.
 * Network-free: plan, funnel and sources are fakes.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ calls: [] as string[], onSearch: undefined as undefined | ((call: string) => void) }));

vi.mock('../crawler/issueHarness/planStage.js', () => ({
  runPlanStage: async () => ({
    mainSubject: '김병만', romanizedSubject: 'Kim', contextSummary: '', programName: '', aiGenerated: true,
    querySets: ['골절', '근황', '복귀'].map((heading) => ({
      heading, koreanQuery: `김병만 ${heading}`, englishQuery: '', fandomQuery: '', eventQuery: '', broaderQuery: '',
    })),
  }),
}));
vi.mock('../crawler/issueHarness/funnel.js', async (importActual) => ({
  ...(await importActual<typeof import('../crawler/issueHarness/funnel.js')>()),
  refineHeadingCandidates: async (pool: Array<{ url: string }>) => ({
    clean: pool.slice(0, 1).map((candidate) => ({ candidate, buffer: Buffer.from('bytes'), width: 800, height: 450, dhash: 0n })),
    fetched: pool.length, duplicates: 0, visionUsed: false, watermarkRejected: 0, attemptedUrls: pool.map((c) => c.url),
  }),
}));
const fakeSource = (name: string) => ({
  name,
  search: async (query: string) => {
    const call = `${name}:${query}`;
    mocks.calls.push(call);
    mocks.onSearch?.(call);
    return [{ url: `https://img.example.com/${name}-${encodeURIComponent(query)}.jpg`, sourceName: name, query, pageUrl: 'https://news.example.com/1' }];
  },
});
vi.mock('../crawler/issueHarness/sources/naverApiSource.js', () => ({ naverApiSource: fakeSource('naver'), naverApiDateSource: fakeSource('naver-date') }));

const { collectIssueImages } = await import('../crawler/issueHarness/harness.js');
const payload = { title: '제목', headings: [{ title: '골절' }, { title: '근황' }, { title: '복귀' }] };
const scope = { allowedSources: ['naver'] };

beforeEach(() => {
  mocks.calls.length = 0;
  mocks.onSearch = undefined;
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('a cancelled collection', () => {
  it('overlaps only an already connected Instagram feed with the active photo check', async () => {
    const events:string[]=[];
    const adapter = {name:'instagram',canPrepareNext:()=>true,search:async (_:string,_max:number,ctx:{heading:string})=>{
      events.push(ctx.heading);
      return [];
    }};
    await collectIssueImages(payload,{
      visionRoute:{vendor:'agent-codex',free:true,label:'Codex'} as never,
      instagramPhotoCapture:true,instagramSourceSession:{get:()=>adapter} as never,
      scope:{allowedSources:['instagram','naver']},
      onPhotosPlaced:h=>events.push('placed '+h),
    });
    expect(events).toEqual(['골절','근황','placed 골절','복귀','placed 근황','placed 복귀']);
  });

  it('does not start a later login or unprepared scene before the current heading is placed', async () => {
    const events: string[] = [];
    const adapter = (name: string) => ({ name, search: async (_:string, _max:number, ctx:{heading:string}) => {
      events.push(name + ':' + ctx.heading);
      return [];
    } });
    const abort = new AbortController();
    await collectIssueImages(payload, {
      signal: abort.signal, visionRoute: {vendor:'agent-codex', free:true, label:'Codex'} as never,
      instagramPhotoCapture:true, youtubeSceneCapture:true,
      instagramSourceSession:{get:()=>adapter('instagram')} as never,
      youtubeSceneSession:{get:()=>adapter('youtube-scene')} as never,
      scope:{allowedSources:['instagram','youtube-scene','naver']},
      onPhotosPlaced: () => { abort.abort(); },
    });
    expect(events).toEqual(['youtube-scene:골절','instagram:골절']);
  });
  it('stops before the next heading and returns the photos already placed', async () => {
    const abort = new AbortController();
    mocks.onSearch = (call) => { if (call === 'naver:김병만 근황') abort.abort(); };
    const result = await collectIssueImages(payload, { scope, signal: abort.signal });
    expect(result.images['골절']).toHaveLength(1);
    expect(result.images['복귀']).toBeUndefined();
    expect(mocks.calls).toEqual(['naver:김병만 골절', 'naver:김병만 근황']);
  });

  it('searches nothing when it was cancelled before it began', async () => {
    const abort = new AbortController();
    abort.abort();
    const result = await collectIssueImages(payload, { scope, signal: abort.signal, youtubeSceneCapture: true });
    expect(mocks.calls).toEqual([]);
    expect(result.images).toEqual({});
  });

  it('runs every heading when nobody cancels', async () => {
    const result = await collectIssueImages(payload, { scope, signal: new AbortController().signal });
    expect(Object.keys(result.images)).toEqual(['골절', '근황', '복귀']);
  });
});

describe('photos placed under a heading', () => {
  it('reports each heading\'s placed photos with their bytes as soon as they are chosen', async () => {
    const onPhotosPlaced = vi.fn();
    const result = await collectIssueImages(payload, { scope, onPhotosPlaced });
    expect(onPhotosPlaced.mock.calls.map(([heading]) => heading)).toEqual(['골절', '근황', '복귀']);
    const [, photos] = onPhotosPlaced.mock.calls[0];
    expect(photos).toHaveLength(1);
    expect(photos[0].candidate.url).toBe(result.images['골절'][0]);
    expect(Buffer.isBuffer(photos[0].buffer)).toBe(true);
  });

  it('is display only: a failing listener does not break the collection', async () => {
    const result = await collectIssueImages(payload, { scope, onPhotosPlaced: () => { throw new Error('window gone'); } });
    expect(Object.keys(result.images)).toEqual(['골절', '근황', '복귀']);
  });
});
