import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * v2.11.421 — the whole placement loop of the issue collector, with the owner's 2026-12-02 case: six slots, clean
 * photos found for four, and every one of those four already holding a picture. Before: "0개 배치". Now the
 * engine-drawn pictures give way to the real photos and a slot that already holds a real photo is left alone.
 */
vi.mock('../renderer/modules/issueCollectConsent.js', () => ({
  ensureIssueCopyrightConsent: async () => true,
  ensureIssueVisionChoice: async () => ({ paid: false }),
}));
vi.mock('../renderer/modules/photoCheckChoice.js', () => ({
  photoCheckRetryLoop: async (result: unknown) => result,
}));
vi.mock('../renderer/modules/issueCollectArticle.js', () => ({
  ISSUE_COLLECT_TITLE_ONLY_HINT: 'hint',
  issueCollectReadArticleBody: () => '본문',
  issueCollectReadIntro: () => '서론',
}));

const HEADINGS = ['🖼️ 썸네일', '유해가 발견된 곳', '14구에서 28구로', '해부 실습 근거', '여러 설', '남은 의문'];
const photo = (name: string) => `https://news.example.com/${name}.jpg`;

function fakeImageManager(initial: Record<string, any[]>) {
  const map = new Map<string, any[]>(Object.entries(initial).map(([key, list]) => [key, [...list]]));
  return {
    map,
    getImages: (heading: string) => map.get(heading) || [],
    addImage: vi.fn((heading: string, image: any) => { map.set(heading, [...(map.get(heading) || []), image]); }),
    setImage: vi.fn((heading: string, image: any) => { const list = [...(map.get(heading) || [])]; list[0] = image; map.set(heading, list); }),
    getAllImages: () => [...map.values()].flat(),
  };
}

let logs: string[] = [];
let shown: any[] = [];
const g = globalThis as any;

beforeEach(() => {
  logs = []; shown = [];
  g.getCurrentImageHeadings = () => HEADINGS.map((title) => ({ title }));
  g.displayGeneratedImages = (images: any[]) => { shown = images; };
  g.updatePromptItemsWithImages = () => undefined;
  g.updateReserveImagesThumbnails = () => undefined;
  g.CustomEvent = g.CustomEvent || class { constructor(public type: string, public init?: unknown) {} };
});
afterEach(() => { delete g.window; });

function install(manager: ReturnType<typeof fakeImageManager>) {
  const found: Record<string, string[]> = {
    [HEADINGS[0]]: [photo('cover')], [HEADINGS[1]]: [photo('place')], [HEADINGS[2]]: [], [HEADINGS[3]]: [],
    [HEADINGS[4]]: [photo('rumor'), photo('rumor2')], [HEADINGS[5]]: [photo('rest')],
  };
  g.window = {
    ImageManager: manager,
    currentStructuredContent: { selectedTitle: '대학로 백골 28구' },
    dispatchEvent: () => true,
    api: {
      collectIssueImages: async () => ({
        success: true, images: found,
        candidates: Object.fromEntries(Object.entries(found).map(([heading, urls]) => [heading, urls.map((url) => ({ url }))])),
        stats: { totalCandidates: 254, afterFilter: 254, cleanTotal: 5, aiPlanUsed: true, visionUsed: true },
      }),
      downloadAndSaveImage: async (url: string) => ({ success: true, filePath: `C:/saved/${url.split('/').pop()}`, previewDataUrl: 'data:image/jpeg;base64,x' }),
    },
  };
}

async function run() {
  const { runIssueEndgameCollect } = await import('../renderer/modules/issueCollectMode.js');
  return runIssueEndgameCollect('대학로 백골 28구', (message) => { logs.push(message); });
}

describe('이슈 수집 — 칸에 이미 이미지가 있을 때의 배치', () => {
  it('사장님 사례: 네 칸에 AI 그림이 있었다 → 네 칸 모두 실제 사진으로 바뀌고, 못 찾은 두 칸의 그림은 그대로', async () => {
    const ai = (heading: string) => ({ provider: 'nano-banana-2', filePath: `C:/ai/${heading}.png`, heading });
    const manager = fakeImageManager(Object.fromEntries(HEADINGS.map((heading) => [heading, [ai(heading)]])));
    install(manager);
    const placed = await run();

    expect(placed).toBe(4);
    expect(manager.setImage).toHaveBeenCalledTimes(4);
    expect(manager.addImage).not.toHaveBeenCalled();
    for (const heading of [HEADINGS[0], HEADINGS[1], HEADINGS[4], HEADINGS[5]]) {
      expect(manager.getImages(heading)).toHaveLength(1);
      expect(manager.getImages(heading)[0]).toMatchObject({ isCollected: true, source: 'issue-endgame' });
    }
    // Slots with no clean photo keep their AI picture.
    expect(manager.getImages(HEADINGS[2])[0].provider).toBe('nano-banana-2');
    expect(manager.getImages(HEADINGS[3])[0].provider).toBe('nano-banana-2');
    // The grid is redrawn from all six slots, not only the four new photos.
    expect(shown).toHaveLength(6);
    const summary = logs.find((line) => line.includes('수집 완료')) ?? '';
    expect(summary).toContain('4칸 배치');
    expect(summary).toContain('AI 이미지 4칸을 실제 사진으로 바꿈');
    expect(summary).toContain('맞는 사진을 못 찾은 칸 2');
    expect(logs.join('\n')).not.toContain('UI 배치 생략');
  });

  it('칸에 이미 실제 사진이 있으면 건드리지 않고, 그 이유를 적는다', async () => {
    const real = (heading: string) => ({ provider: 'collected', isCollected: true, filePath: `C:/real/${heading}.jpg`, heading });
    const manager = fakeImageManager(Object.fromEntries(HEADINGS.map((heading) => [heading, [real(heading)]])));
    install(manager);
    const placed = await run();

    expect(placed).toBe(0);
    expect(manager.setImage).not.toHaveBeenCalled();
    expect(manager.addImage).not.toHaveBeenCalled();
    const summary = logs.find((line) => line.includes('수집 완료')) ?? '';
    expect(summary).toContain('0칸 배치');
    expect(summary).toContain('이미 실제 사진이 있어 그대로 둔 칸 4');
  });

  it('빈 칸에는 지금처럼 찾은 사진을 전부 넣는다(한 칸에 두 장이면 두 장)', async () => {
    const manager = fakeImageManager({});
    install(manager);
    const placed = await run();

    expect(placed).toBe(5);
    expect(manager.addImage).toHaveBeenCalledTimes(5);
    expect(manager.setImage).not.toHaveBeenCalled();
    expect(manager.getImages(HEADINGS[4])).toHaveLength(2);
    expect(shown).toHaveLength(4); // one tile per filled slot, as before
  });

  it('섞인 경우: AI 그림 칸은 바꾸고, 직접 넣은 사진 칸은 두고, 빈 칸은 채운다', async () => {
    const manager = fakeImageManager({
      [HEADINGS[0]]: [{ provider: 'flow', filePath: 'C:/ai/cover.png' }],
      [HEADINGS[1]]: [{ provider: 'local', filePath: 'C:/mine/photo.jpg' }],
    });
    install(manager);
    const placed = await run();

    expect(placed).toBe(4); // cover replaced + two empty slots filled with three photos
    expect(manager.setImage).toHaveBeenCalledTimes(1);
    expect(manager.getImages(HEADINGS[1])[0].provider).toBe('local');
    expect(logs.join('\n')).toContain('AI 이미지를 실제 사진으로 바꿨습니다');
    expect(logs.join('\n')).toContain('이미 실제 사진(또는 직접 넣은 사진)이 있어 그대로 둡니다');
  });
});
