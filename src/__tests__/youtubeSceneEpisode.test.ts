import { describe, expect, it, vi } from 'vitest';
import { createYoutubeSceneSource, type SceneSourceDeps } from '../crawler/issueHarness/sources/youtubeSceneSource';
import type { YoutubeSearchVideo } from '../crawler/issueHarness/sources/youtubeSceneSearch';

const clip = (videoId: string, title: string, channelName = 'ENA 이엔에이'): YoutubeSearchVideo =>
  ({ videoId, title, channelName, durationSec: 260, publishedText: '3일 전', verified: true });
const one = clip('intro000001', '35기 영수 영호 영식의 첫 등장 #나는솔로 ep.284');
const two = clip('intro000002', '35기 영수의 변리사 사전 인터뷰 #나는솔로 ep.284', 'SBS Plus 스플스');
const scene = clip('scene000003', '정숙에게 꽃다발을 건넨 영수! 첫인상 선택 #나는솔로 EP.284');
const headings = [
  { heading: '썸네일', query: '영수 35기 남자 첫 등장' },
  { heading: '다시 묻다', query: '영수 35기 정숙 꽃다발', sceneNeed: '영수가 첫인상 선택에서 꽃다발을 건넨 장면' },
];

function fixture(videos: YoutubeSearchVideo[], sections = headings) {
  let frame = 0;
  const deps: SceneSourceDeps = {
    search: vi.fn(async () => videos),
    openBrowser: async () => ({
      capture: async () => ({ status: 'ok', buffer: Buffer.from([++frame]) }),
      close: async () => {},
    }),
    measure: async buffer => ({ width: 1100, height: 700, mean: 100, stdev: 50, dhash: 0xffffn << BigInt(buffer[0] * 16) }),
    save: vi.fn(async (_, id, second) => 'file:///' + id + '-' + second + '.jpg'),
    log: vi.fn(), now: () => 0,
    pickMoments: vi.fn(async () => sections.length === 2 ? [[10, 20], []] : sections.map((_, i) => [i * 30 + 10, i * 30 + 20])),
  };
  const source = createYoutubeSceneSource({ mainSubject: '영수', programName: '나는 SOLO', topicWords: ['나솔', '35기'],
    headings: sections, visionRoute: { vendor: 'agent-codex', free: true } as never, deps });
  return { source, deps };
}

describe('official episode scene coverage', () => {
  it('checks the matching action before two introductions even if the clip only states its episode', async () => {
    const { source, deps } = fixture([one, two, scene]);
    await source.search(headings[1].query, 2);
    expect(vi.mocked(deps.pickMoments).mock.calls[0][0].videoId).toBe(scene.videoId);
    await source.dispose?.();
  });
  it('tries a different official scene after two interviews were rejected for this paragraph', async () => {
    const { source, deps } = fixture([one, two, scene]);
    await source.search(headings[0].query, 2);
    const result = await source.search(headings[1].query, 2);
    expect(result.map(c => c.sceneOrigin?.videoId)).toEqual(['scene000003', 'scene000003']);
    expect(result[0].caption).toContain('35기');
    expect(result[0].caption).toContain('284');
    expect(result[0].sceneOrigin?.videoTitle).toBe(scene.title);
    expect(deps.pickMoments).toHaveBeenCalledTimes(2);
    await source.dispose?.();
  });

  it('rejects a spinoff, conflicting cohort, and old episode even on widened repair searches', async () => {
    const bad = [clip('older000001', '영수 정숙 꽃다발 나는솔로 ep.183'), clip('other000001', '34기 영수 정숙 꽃다발 나는솔로 ep.284'),
      clip('extra000001', '영수 정숙 꽃다발 나솔사계 ep.284'), clip('fanmc000001', '영수 정숙 꽃다발 나는솔로 ep.284', '팬채널')];
    const { source } = fixture([one, two, ...bad]);
    await source.search(headings[0].query, 2);
    expect(await source.search('영수 정숙 34기 꽃다발 공식', 2, { heading: headings[1].heading })).toEqual([]);
    await source.dispose?.();
  });

  it('keeps a fair share of twelve captures for six headings and never spends more', async () => {
    const sections = Array.from({ length: 6 }, (_, i) => ({ heading: '문단' + i, query: '영수 35기 정숙 꽃다발 ' + i }));
    const { source } = fixture([one, two], sections);
    const counts = [];
    for (const section of sections) counts.push((await source.search(section.query, 3)).length);
    expect(counts).toEqual([2, 2, 2, 2, 2, 2]);
    expect(await source.search('영수 35기 수험')).toEqual([]);
    await source.dispose?.();
  });
});
