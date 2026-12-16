/**
 * [2026-12-16 사장님] "백그라운드가 아니라 창을 열고 어느 부분을 캡처하고 이미지를 들고 오는지 보여줘야 신뢰가 간다."
 * Pure parts of the visible capture window: where the small window sits, how a moment reads ("2분 13초"),
 * and the one hook that tells the progress window about every kept scene.
 * 2026-12-16 실측: --force-device-scale-factor keeps the 1600x1000 page layout (720p stream, 1104x621 capture)
 * while the window itself is drawn at that fraction of the size.
 */
import { describe, expect, it, vi } from 'vitest';
import {
  announceScene, formatSceneTime, sceneOriginLabel, sceneSourceDetail, sceneWindowLayout,
} from '../crawler/issueHarness/sceneCaptureView';
import { buildIssueCollectSources } from '../main/services/issueCollectSources';

const origin = {
  videoId: 'good0000001', videoUrl: 'https://www.youtube.com/watch?v=good0000001&t=133s', second: 133,
  channelName: 'KBS News', videoTitle: '[날씨] 전국에 겨울비…강원 산지 15cm 대설 / KBS 2026.12.16.',
};

/** Physical rectangle of the window the arguments ask for. */
function windowRect(args: readonly string[]) {
  const scale = Number(args.find(arg => arg.startsWith('--force-device-scale-factor='))?.split('=')[1]);
  const position = args.find(arg => arg.startsWith('--window-position='))?.split('=')[1].split(',').map(Number);
  return { scale, left: position ? position[0] * scale : undefined, top: position ? position[1] * scale : undefined, width: 1616 * scale, height: 1088 * scale };
}

describe('formatSceneTime', () => {
  it('reads a moment the way a person says it', () => {
    expect(formatSceneTime(0)).toBe('0초');
    expect(formatSceneTime(40)).toBe('40초');
    expect(formatSceneTime(120)).toBe('2분 0초');
    expect(formatSceneTime(133)).toBe('2분 13초');
    expect(formatSceneTime(3723)).toBe('1시간 2분 3초');
  });
  it('never prints a broken number', () => {
    expect(formatSceneTime(-5)).toBe('0초');
    expect(formatSceneTime(Number.NaN)).toBe('0초');
    expect(formatSceneTime(59.6)).toBe('1분 0초');
  });
});

describe('sceneWindowLayout', () => {
  it('docks a small window at the right edge of a full HD screen without covering the middle', () => {
    const layout = sceneWindowLayout({ x: 0, y: 0, width: 1920, height: 1032 });
    const rect = windowRect(layout.args);
    expect(rect.scale).toBe(layout.scale);
    expect(layout.scale).toBeGreaterThanOrEqual(0.3);
    expect(layout.scale).toBeLessThanOrEqual(0.5);
    expect(rect.width).toBeLessThanOrEqual(1920 * 0.4);
    expect(rect.left!).toBeGreaterThanOrEqual(1920 / 2);
    expect(rect.left! + rect.width).toBeLessThanOrEqual(1920);
    expect(rect.top!).toBeGreaterThanOrEqual(0);
    expect(rect.top! + rect.height).toBeLessThanOrEqual(1032);
  });

  it('shrinks on a small laptop screen and stops growing on a large one', () => {
    const laptop = sceneWindowLayout({ x: 0, y: 0, width: 1366, height: 728 });
    const wide = sceneWindowLayout({ x: 0, y: 0, width: 3840, height: 2100 });
    expect(laptop.scale).toBe(0.3);
    expect(wide.scale).toBe(0.5);
    const rect = windowRect(laptop.args);
    expect(rect.left! + rect.width).toBeLessThanOrEqual(1366);
    expect(rect.top! + rect.height).toBeLessThanOrEqual(728);
  });

  it('works in real pixels when the display is scaled, and follows a screen that does not start at 0', () => {
    // 1536x824 at 125% is the same glass as 1920x1030.
    const scaled = sceneWindowLayout({ x: 0, y: 0, width: 1536, height: 824, scaleFactor: 1.25 });
    expect(scaled.scale).toBe(sceneWindowLayout({ x: 0, y: 0, width: 1920, height: 1030 }).scale);
    const second = windowRect(sceneWindowLayout({ x: 1920, y: 0, width: 1920, height: 1032 }).args);
    expect(second.left!).toBeGreaterThanOrEqual(1920 + 960);
    expect(second.left! + second.width).toBeLessThanOrEqual(3840);
  });

  it('leaves the place to the system when the screen is unknown', () => {
    const layout = sceneWindowLayout();
    expect(layout.args.some(arg => arg.startsWith('--force-device-scale-factor='))).toBe(true);
    expect(layout.args.some(arg => arg.startsWith('--window-position='))).toBe(false);
  });
});

describe('announceScene', () => {
  const candidate = { url: 'file:///tmp/yt-good0000001-133-1.jpg', sourceName: 'youtube-scene', query: 'q', sceneOrigin: origin };
  it('hands every kept scene with its bytes to the view and returns the candidate unchanged', () => {
    const onScene = vi.fn();
    const buffer = Buffer.from('jpeg');
    expect(announceScene({ onScene }, buffer, candidate)).toBe(candidate);
    expect(onScene).toHaveBeenCalledWith(candidate, buffer);
  });
  it('is display only: a broken view never loses the scene', () => {
    expect(announceScene({ onScene: () => { throw new Error('window gone'); } }, Buffer.alloc(0), candidate)).toBe(candidate);
    expect(announceScene(undefined, Buffer.alloc(0), candidate)).toBe(candidate);
  });
});

describe('scene lines', () => {
  it('says which channel, which clip and which moment', () => {
    const label = sceneOriginLabel(origin);
    expect(label.startsWith('방송 장면 · KBS News')).toBe(true);
    expect(label.endsWith('2분 13초')).toBe(true);
    expect(label).toContain('「[날씨] 전국에 겨울비');
    // A long clip title is cut: the line must stay one short line.
    expect(label.length).toBeLessThanOrEqual(70);
  });

  it('adds the moment after the existing source line without touching it', () => {
    expect(sceneSourceDetail('사진 : JTBC 아는 형님', { ...origin, second: 120 })).toMatch(/^사진 : JTBC 아는 형님 · .*2분 0초$/);
    expect(sceneSourceDetail(undefined, origin)).toBe(sceneOriginLabel(origin));
  });
});

describe('source lines of the finished collection', () => {
  const url = 'file:///C:/tmp/bln-youtube-scenes/yt-good0000001-133-1.jpg';
  const scene = { url, sourceName: 'youtube-scene', query: 'q', pageUrl: origin.videoUrl, credit: '사진 : KBS 뉴스', sceneOrigin: origin };

  it('keeps the published caption and adds the moment as a screen-only detail', async () => {
    const sources = await buildIssueCollectSources({ 날씨: [url] }, { 날씨: [scene] }, async () => undefined);
    expect(sources[url].caption).toBe('사진 : KBS 뉴스');
    expect(sources[url].sourceUrl).toBe(origin.videoUrl);
    expect(sources[url].detail).toBe(sceneSourceDetail('사진 : KBS 뉴스', origin));
    expect(sources[url].detail).toContain('2분 13초');
  });

  it('adds no detail to a photo that is not a captured scene', async () => {
    const photo = { url: 'https://img.example.com/a.jpg', pageUrl: 'https://www.yna.co.kr/view/1' };
    const sources = await buildIssueCollectSources({ 가: [photo.url] }, { 가: [photo] }, async () => '연합뉴스');
    expect(sources[photo.url]).toEqual({ sourceUrl: photo.pageUrl, caption: '출처: 연합뉴스' });
  });
});
