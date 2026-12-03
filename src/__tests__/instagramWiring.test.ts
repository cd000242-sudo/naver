/**
 * Instagram photos travel through the existing collector like the broadcast scenes: their file address passes the URL
 * policy and the downloader (no other local file does), the daily order puts them after the scenes and before official
 * sites, "관련 사진 찾기" accepts them although instagram.com is a personal-SNS host, and "사진 : 이름 인스타그램"
 * reaches the caption under the photo and the image tab.
 */
import { promises as fsp } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const files = await import('../crawler/issueHarness/instagramPhotoFiles');
const { isIssueBlockedUrl } = await import('../crawler/issueHarness/urlPolicy');
const { fetchAndValidateCandidate } = await import('../crawler/issueHarness/candidateFetcher');
const { dailyCandidateRank } = await import('../main/services/dailyImageSourcePolicy');
const { isCollectablePhoto, COLLECT_PHOTOS_SOURCES } = await import('../main/services/collectPhotosEngine');
const { collectDailyImages } = await import('../main/services/dailyImageCollect');
const { buildIssueCollectSources } = await import('../main/services/issueCollectSources');
const { missingDailyImageItems } = await import('../main/services/dailyImageRefill');
const { default: sharp } = await import('sharp');

let photoUrl = '';
const created: string[] = [];
beforeAll(async () => {
  const jpeg = await sharp({ create: { width: 1440, height: 960, channels: 3, background: { r: 90, g: 120, b: 150 } } }).jpeg().toBuffer();
  photoUrl = await files.saveInstagramPhoto(jpeg, 'DgHCj6wo7XC');
  created.push(fileURLToPath(photoUrl));
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
// The test's own file only.
afterAll(async () => {
  vi.restoreAllMocks();
  await Promise.all(created.map((file) => fsp.unlink(file).catch(() => undefined)));
});

const insta = (url: string) => ({
  url, sourceName: 'instagram', query: '결혼식', caption: '곽시양 인스타그램 · Photo by 곽시양 on November 23, 2026.',
  pageUrl: 'https://www.instagram.com/siyang87k/p/DgHCj6wo7XC/', credit: '사진 : 곽시양 인스타그램',
});

describe('instagram photo files', () => {
  it('pass the URL policy and the downloader; files outside the folder or with another name do not', async () => {
    expect(isIssueBlockedUrl(photoUrl)).toBe(false);
    expect(isIssueBlockedUrl(photoUrl.replace('ig-', 'xx-'))).toBe(true);
    expect(isIssueBlockedUrl('file:///C:/Windows/win.ini')).toBe(true);
    expect(await fetchAndValidateCandidate(insta(photoUrl))).toMatchObject({ width: 1440, height: 960 });
    expect(await fetchAndValidateCandidate(insta('file:///C:/Windows/win.ini'))).toBeNull();
  });
  it('refuse an unsafe post code', async () => {
    await expect(files.saveInstagramPhoto(Buffer.from('x'), '../../evil')).rejects.toThrow();
  });
});

describe('order and acceptance', () => {
  it('ranks the own account after broadcast scenes and before official sites', () => {
    expect(dailyCandidateRank({ sourceName: 'youtube-scene' })).toBe(0);
    expect(dailyCandidateRank(insta(photoUrl))).toBe(0.5);
    expect(dailyCandidateRank({ url: 'x', pageUrl: 'https://program.kbs.co.kr/a' })).toBe(1);
    // Other people's Instagram pages stay with the personal SNS pages.
    expect(dailyCandidateRank({ url: 'x', sourceName: 'naver', pageUrl: 'https://www.instagram.com/fan/p/a/' })).toBe(4);
  });
  it('is accepted by "관련 사진 찾기" although the host is a personal SNS', () => {
    expect(COLLECT_PHOTOS_SOURCES).toContain('instagram');
    expect(isCollectablePhoto(insta(photoUrl))).toBe(true);
    expect(isCollectablePhoto({ ...insta(photoUrl), sourceName: 'naver' })).toBe(false);
  });
});

describe('source line', () => {
  it('preserves the reviewed own-account photo and its caption even when the pool lists news first', async () => {
    const news = { url: 'https://imgnews.naver.net/a.jpg', pageUrl: 'https://www.yna.co.kr/view/1', sourceName: 'naver', query: 'q' };
    const deps = {
      collect: vi.fn(async () => ({ images: { 결혼식: [photoUrl] }, candidates: { 결혼식: [news, insta(photoUrl)] } })),
      fetch: vi.fn(async (c: { url: string }) => ({ buffer: Buffer.from(c.url), dhash: 0n })),
      save: vi.fn(async () => 'C:/collected/1.jpg'),
    };
    const slots = missingDailyImageItems({ title: '제목', headings: ['결혼식'], images: [] }).filter((s) => !s.isThumbnail);
    const filled = await collectDailyImages({ title: '제목', headings: ['결혼식'], slots }, deps);
    expect(filled[0]).toMatchObject({ caption: '사진 : 곽시양 인스타그램', sourceUrl: 'https://www.instagram.com/siyang87k/p/DgHCj6wo7XC/' });
  });
  it('gives the image tab the same line', async () => {
    const resolve = vi.fn(async () => 'unused');
    const sources = await buildIssueCollectSources({ 결혼식: [photoUrl] }, { 결혼식: [insta(photoUrl)] }, resolve);
    expect(sources[photoUrl]).toEqual({ sourceUrl: 'https://www.instagram.com/siyang87k/p/DgHCj6wo7XC/', caption: '사진 : 곽시양 인스타그램' });
    expect(resolve).not.toHaveBeenCalled();
  });
});
