/**
 * Captured broadcast scenes travel through the existing collector: their file address passes the URL policy and the
 * downloader, the free logo/caption pixel check and the picture check do not reject them for subtitles or the
 * broadcaster logo (other sources keep both checks), the daily order puts them first and the "사진 : …" line reaches
 * the caption under the photo.
 */
import { promises as fsp } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ judge: vi.fn(), watermark: vi.fn() }));
vi.mock('../crawler/issueHarness/visionJudges.js', () => ({ judgeImagesWithRoute: mocks.judge }));
vi.mock('../crawler/issueHarness/watermarkCheck.js', () => ({ detectWatermark: mocks.watermark }));

const files = await import('../crawler/issueHarness/sceneCaptureFiles');
const { isIssueBlockedUrl } = await import('../crawler/issueHarness/urlPolicy');
const { fetchAndValidateCandidate } = await import('../crawler/issueHarness/candidateFetcher');
const { refineHeadingCandidates, createPhashRegistry } = await import('../crawler/issueHarness/funnel');
const { createVisionBudget } = await import('../crawler/issueHarness/visionGate');
const { dailyCandidateRank } = await import('../main/services/dailyImageSourcePolicy');
const { collectDailyImages } = await import('../main/services/dailyImageCollect');
const { buildIssueCollectSources } = await import('../main/services/issueCollectSources');
const { missingDailyImageItems } = await import('../main/services/dailyImageRefill');
const { default: sharp } = await import('sharp');

let sceneUrl = '';
let otherUrl = '';
const created: string[] = [];
beforeAll(async () => {
  const jpeg = await sharp({ create: { width: 800, height: 450, channels: 3, background: { r: 90, g: 120, b: 150 } } }).jpeg().toBuffer();
  sceneUrl = await files.saveSceneCapture(jpeg, 'good0000001', 120);
  created.push(fileURLToPath(sceneUrl));
  const outside = path.join(os.tmpdir(), `bln-scene-test-${Date.now()}.jpg`);
  await fsp.writeFile(outside, jpeg);
  created.push(outside);
  otherUrl = new URL(`file:///${outside.replace(/\\/g, '/')}`).href;
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
// The test's own files only (temp-folder leftovers once filled the C: drive).
afterAll(async () => {
  vi.restoreAllMocks();
  await Promise.all(created.map((file) => fsp.unlink(file).catch(() => undefined)));
});

const scene = (url: string) => ({
  url, sourceName: 'youtube-scene', query: 'q', caption: '김병만 골절 | 아는 형님 553회 | JTBC 261128 방송',
  pageUrl: 'https://www.youtube.com/watch?v=good0000001&t=120s', credit: '사진 : JTBC 아는 형님',
});

describe('scene file addresses', () => {
  it('passes the URL policy only for our capture files', () => {
    expect(isIssueBlockedUrl(sceneUrl)).toBe(false);
    expect(isIssueBlockedUrl(otherUrl)).toBe(true);
    expect(isIssueBlockedUrl('file:///C:/Windows/win.ini')).toBe(true);
  });
  it('is read by the downloader; any other local file is not', async () => {
    const fetched = await fetchAndValidateCandidate(scene(sceneUrl));
    expect(fetched).toMatchObject({ width: 800, height: 450 });
    expect(await fetchAndValidateCandidate({ ...scene(otherUrl) })).toBeNull();
  });
});

describe('checks keep subtitles and broadcaster logos of scenes', () => {
  it('skips the logo pixel check for scenes and judges them with the broadcast-scene rule', async () => {
    mocks.watermark.mockResolvedValue({ suspected: true, region: 'top-right', score: 0.5 });
    const prompts: string[] = [];
    mocks.judge.mockImplementation(async (images: unknown[], prompt: string) => {
      prompts.push(prompt);
      return JSON.stringify(images.map((_, i) => ({ index: i + 1, relevant: true, sectionRelevant: true, relevanceScore: 90, qualityScore: 85, isPhoto: true, clean: true, soloSubject: false, watermark: true, textOverlay: true })));
    });
    const result = await refineHeadingCandidates([scene(sceneUrl), { url: sceneUrl.replace('youtube', 'x'), sourceName: 'naver', query: 'q' }], {
      visionRoute: { label: 'test', free: true, vendor: 'agent-claude' } as never,
      visionBudget: createVisionBudget(10),
      phashRegistry: createPhashRegistry(),
      subjectContext: { mainSubject: '김병만', heading: '골절' },
      cleanTarget: 2,
    });
    expect(result.clean.map((item) => item.candidate.sourceName)).toEqual(['youtube-scene']);
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain('방송 장면');
    expect(prompts[0]).toContain('clean = relevant와 sectionRelevant가 true이고');
    expect(prompts[0]).toContain('lowQuality가 아니오일 때만 true');
  });

  it('keeps the subtitle and watermark rule for other sources', async () => {
    mocks.watermark.mockResolvedValue({ suspected: false, region: null, score: 0 });
    const prompts: string[] = [];
    mocks.judge.mockImplementation(async (_images: unknown[], prompt: string) => { prompts.push(prompt); return '[]'; });
    await refineHeadingCandidates([{ ...scene(sceneUrl), sourceName: 'naver' }], {
      visionRoute: { label: 'test', free: true, vendor: 'agent-claude' } as never,
      visionBudget: createVisionBudget(10),
      phashRegistry: createPhashRegistry(),
      subjectContext: { mainSubject: '김병만', heading: '골절' },
    });
    expect(prompts[0]).not.toContain('방송 장면');
    expect(prompts[0]).toContain('watermark·textOverlay·lowQuality가 모두 아니오일 때만 true');
  });
});

describe('daily order and source line', () => {
  it('ranks an official broadcast scene before official sites, news and search results', () => {
    expect(dailyCandidateRank(scene(sceneUrl))).toBe(0);
    expect(dailyCandidateRank({ url: 'x', pageUrl: 'https://program.kbs.co.kr/a' })).toBe(1);
    expect(dailyCandidateRank({ url: 'https://imgnews.naver.net/a.jpg' })).toBe(2);
    expect(dailyCandidateRank({ url: 'https://blog.naver.com/a' })).toBe(4);
  });

  it('preserves the reviewed scene and its caption even when the pool lists news first', async () => {
    const news = { url: 'https://imgnews.naver.net/a.jpg', pageUrl: 'https://www.yna.co.kr/view/1', sourceName: 'naver', query: 'q' };
    const deps = {
      collect: vi.fn(async () => ({ images: { 골절: [sceneUrl] }, candidates: { 골절: [news, scene(sceneUrl)] } })),
      fetch: vi.fn(async (c: { url: string }) => ({ buffer: Buffer.from(c.url), dhash: 0n })),
      save: vi.fn(async () => 'C:/collected/1.jpg'),
    };
    const filled = await collectDailyImages({ title: '제목', headings: ['골절'], slots: missingDailyImageItems({ title: '제목', headings: ['골절'], images: [] }).filter(s => !s.isThumbnail) }, deps);
    expect(filled[0]).toMatchObject({ caption: '사진 : JTBC 아는 형님', sourceUrl: 'https://www.youtube.com/watch?v=good0000001&t=120s' });
  });

  it('gives the image tab the same line without looking up a site name', async () => {
    const resolve = vi.fn(async () => 'should not be used');
    const sources = await buildIssueCollectSources({ 골절: [sceneUrl] }, { 골절: [scene(sceneUrl)] }, resolve);
    expect(sources[sceneUrl]).toEqual({ sourceUrl: 'https://www.youtube.com/watch?v=good0000001&t=120s', caption: '사진 : JTBC 아는 형님' });
    expect(resolve).not.toHaveBeenCalled();
  });
});
