/**
 * [2026-12-16 사장님] While the image tab's "AI 자동 수집" runs, the progress window is told what was brought in and
 * from where, one picture at a time: a small thumbnail, one short Korean line and the original address.
 * The existing { percent, message } event only gains an optional `preview` field.
 * Thumbnail maker and site-name lookup are fakes here; the real thumbnail is checked once at the end.
 */
import { describe, expect, it, vi } from 'vitest';
import { createIssueCollectLive, makePreviewThumb, photoSourceLabel, type IssueCollectLiveInfo } from '../main/services/issueCollectLive';

const origin = {
  videoId: 'good0000001', videoUrl: 'https://www.youtube.com/watch?v=good0000001&t=133s', second: 133,
  channelName: 'KBS News', videoTitle: '[날씨] 전국에 겨울비',
};
const sceneUrl = 'file:///C:/tmp/bln-youtube-scenes/yt-good0000001-133-1.jpg';
const scene = { url: sceneUrl, sourceName: 'youtube-scene', query: 'q', pageUrl: origin.videoUrl, credit: '사진 : KBS 뉴스', sceneOrigin: origin };
const news = { url: 'https://img.yna.co.kr/a.jpg', sourceName: 'news-og', query: 'q', pageUrl: 'https://www.yna.co.kr/view/1' };
const fetched = (candidate: Record<string, unknown>) => ({ candidate, buffer: Buffer.from('bytes'), width: 800, height: 450, dhash: 0n }) as never;

function setup(deps: Parameters<typeof createIssueCollectLive>[1] = {}) {
  const sent: IssueCollectLiveInfo[] = [];
  const live = createIssueCollectLive(info => { sent.push(info); }, {
    thumbnail: async () => 'data:image/jpeg;base64,AAAA', siteName: async () => '연합뉴스', ...deps,
  });
  return { sent, live };
}

describe('progress and log lines', () => {
  it('passes progress through untouched and shows log lines at the last percent', () => {
    const { sent, live } = setup();
    live.onProgress({ percent: 37, message: '🔍 [1/3] 수집 중' });
    live.log('🎬 방송 장면 캡처 "김병만 골절": 3장 시도 → 2장 사용');
    live.log('📷 "골절" — 문단 적합도 90점 후보 선택');
    expect(sent).toEqual([
      { percent: 37, message: '🔍 [1/3] 수집 중' },
      { percent: 37, message: '🎬 방송 장면 캡처 "김병만 골절": 3장 시도 → 2장 사용' },
      { percent: 37, message: '📷 "골절" — 문단 적합도 90점 후보 선택' },
    ]);
    expect(live.percent()).toBe(37);
  });

  it('ignores an empty line and survives a closed window', () => {
    const live = createIssueCollectLive(() => { throw new Error('Object has been destroyed'); }, {});
    expect(() => { live.log(''); live.log('줄'); live.onProgress({ percent: 5, message: 'x' }); }).not.toThrow();
  });
});

describe('one picture at a time', () => {
  it('sends a captured scene with a small thumbnail, the moment and the clip address', async () => {
    const { sent, live } = setup();
    live.onProgress({ percent: 20, message: '수집' });
    live.onScene(scene, Buffer.from('jpeg'));
    await live.settle();
    const event = sent.at(-1)!;
    expect(event.percent).toBe(20);
    expect(event.message.startsWith('🎬 ')).toBe(true);
    expect(event.preview).toEqual({
      id: sceneUrl, kind: 'scene', thumb: 'data:image/jpeg;base64,AAAA',
      label: '방송 장면 · KBS News 「[날씨] 전국에 겨울비」 2분 13초', sourceUrl: origin.videoUrl,
    });
  });

  it('sends each photo placed under a heading with where it came from', async () => {
    const { sent, live } = setup();
    live.onPhotosPlaced('골절 경위', [fetched(scene), fetched(news)]);
    await live.settle();
    const previews = sent.map(info => info.preview!);
    expect(previews).toHaveLength(2);
    expect(previews[0]).toMatchObject({ id: sceneUrl, kind: 'scene', placed: true, heading: '골절 경위', sourceUrl: origin.videoUrl });
    expect(previews[0].label).toContain('2분 13초');
    expect(previews[1]).toEqual({
      id: news.url, kind: 'photo', placed: true, heading: '골절 경위', thumb: 'data:image/jpeg;base64,AAAA',
      label: '기사 사진 · 연합뉴스', sourceUrl: news.pageUrl,
    });
    expect(sent[1].message).toBe('📌 "골절 경위" ← 기사 사진 · 연합뉴스');
  });

  it('keeps the order pictures arrived in, even when a thumbnail is slow', async () => {
    let release: (() => void) | undefined;
    const slow = new Promise<void>((resolve) => { release = resolve; });
    let first = true;
    const { sent, live } = setup({ thumbnail: async () => { if (first) { first = false; await slow; } return 'data:image/jpeg;base64,AAAA'; } });
    live.onScene(scene, Buffer.from('a'));
    live.onScene({ ...scene, url: `${sceneUrl}?2` }, Buffer.from('b'));
    release!();
    await live.settle();
    expect(sent.map(info => info.preview!.id)).toEqual([sceneUrl, `${sceneUrl}?2`]);
  });

  it('still names the picture when the thumbnail cannot be made', async () => {
    const { sent, live } = setup({ thumbnail: async () => { throw new Error('bad image'); } });
    live.onScene(scene, Buffer.alloc(0));
    await live.settle();
    expect(sent[0].preview).toMatchObject({ id: sceneUrl, label: '방송 장면 · KBS News 「[날씨] 전국에 겨울비」 2분 13초' });
    expect(sent[0].preview!.thumb).toBeUndefined();
  });
});

describe('photoSourceLabel', () => {
  it('names the kind of source in a few words', () => {
    expect(photoSourceLabel(news, '연합뉴스')).toBe('기사 사진 · 연합뉴스');
    expect(photoSourceLabel(news)).toBe('기사 사진 · yna.co.kr');
    expect(photoSourceLabel({ url: 'file:///x.jpg', sourceName: 'instagram', query: 'q', pageUrl: 'https://www.instagram.com/p/abc/' })).toBe('인스타그램 사진');
    expect(photoSourceLabel({ url: 'https://i.ytimg.com/vi/x/hq.jpg', sourceName: 'youtube', query: 'q' })).toBe('유튜브 썸네일');
    expect(photoSourceLabel({ url: 'https://search.pstatic.net/a.jpg', sourceName: 'naver', query: 'q', pageUrl: 'https://sports.example.com/1' })).toBe('사진 · sports.example.com');
    expect(photoSourceLabel(scene)).toBe('방송 장면 · KBS News 「[날씨] 전국에 겨울비」 2분 13초');
  });
});

describe('makePreviewThumb', () => {
  it('makes a JPEG no wider than 320 px, small enough for one event', async () => {
    const { default: sharp } = await import('sharp');
    const big = await sharp({ create: { width: 1104, height: 621, channels: 3, background: { r: 90, g: 120, b: 150 } } }).jpeg().toBuffer();
    const thumb = await makePreviewThumb(big);
    expect(thumb).toMatch(/^data:image\/jpeg;base64,/);
    const meta = await sharp(Buffer.from(thumb!.split(',')[1], 'base64')).metadata();
    expect(meta.width).toBe(320);
    expect(meta.height).toBe(180);
    expect(thumb!.length).toBeLessThan(60_000);
  });
  it('answers nothing for bytes that are not a picture', async () => {
    expect(await makePreviewThumb(Buffer.from('not an image'))).toBeUndefined();
  });
});

describe('thumbnails never hold the collection back', () => {
  it('returns from onScene at once', () => {
    const thumbnail = vi.fn(() => new Promise<string>(() => undefined));
    const { live } = setup({ thumbnail });
    expect(live.onScene(scene, Buffer.from('a'))).toBeUndefined();
  });
});
