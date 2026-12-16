/**
 * [2026-12-16 사장님] The image tab's "AI 자동 수집" as the renderer runs it:
 *   - a progress event that carries a picture goes to the "가져온 사진" row,
 *   - a cancelled collection still places what was found and ends as "취소됨", not as a failure,
 *   - a captured broadcast scene's moment ("2분 13초") is shown on screen while the published caption stays as it was.
 * The window, the image store and the main process are fakes.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const gallery = vi.hoisted(() => ({ show: vi.fn(), reset: vi.fn() }));
vi.mock('../renderer/modules/issueCollectGallery.js', () => ({ issueCollectGalleryShow: gallery.show, issueCollectGalleryReset: gallery.reset }));
vi.mock('../renderer/modules/issueCollectConsent.js', () => ({
  ensureIssueCopyrightConsent: async () => true,
  ensureIssueVisionChoice: async () => ({ paid: false }),
}));
vi.mock('../renderer/modules/photoCheckChoice.js', () => ({ photoCheckRetryLoop: async (result: unknown) => result }));
vi.mock('../renderer/modules/issueCollectArticle.js', () => ({
  ISSUE_COLLECT_TITLE_ONLY_HINT: 'hint', issueCollectReadArticleBody: () => '본문', issueCollectReadIntro: () => '서론',
}));

const HEADINGS = ['골절 경위', '근황'];
const sceneUrl = 'file:///C:/tmp/bln-youtube-scenes/yt-good0000001-133-1.jpg';
const watchUrl = 'https://www.youtube.com/watch?v=good0000001&t=133s';
const detail = '사진 : JTBC 아는 형님 · 「김병만 골절」 2분 13초';
const preview = { id: sceneUrl, kind: 'scene', thumb: 'data:image/jpeg;base64,AAAA', label: '방송 장면 · JTBC 「김병만 골절」 2분 13초', sourceUrl: watchUrl };

let logs: string[] = [];
let stored: Map<string, any[]>;
let modal: { show: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn>; addLog: ReturnType<typeof vi.fn>; complete: ReturnType<typeof vi.fn> };
const g = globalThis as any;

function install(reply: Record<string, unknown>) {
  let progress: ((info: unknown) => void) | undefined;
  stored = new Map();
  modal = { show: vi.fn(), update: vi.fn(), addLog: vi.fn(), complete: vi.fn() };
  g.window = {
    aiProgressModal: modal,
    ImageManager: {
      getImages: (heading: string) => stored.get(heading) || [],
      addImage: (heading: string, image: any) => { stored.set(heading, [...(stored.get(heading) || []), image]); },
      replaceImages: (heading: string, images: any[]) => { stored.set(heading, [...images]); },
      getAllImages: () => [...stored.values()].flat(),
    },
    currentStructuredContent: { selectedTitle: '김병만 골절' },
    dispatchEvent: () => true,
    api: {
      onIssueCollectProgress: (callback: (info: unknown) => void) => { progress = callback; return () => { progress = undefined; }; },
      collectIssueImages: async () => {
        progress?.({ percent: 30, message: '🎬 장면 캡처 · JTBC 「김병만 골절」 2분 13초', preview });
        progress?.({ percent: 31, message: '🔍 수집 중' });
        return reply;
      },
      downloadAndSaveImage: async (url: string) => ({ success: true, filePath: `C:/saved/${url.split('/').pop()}`, previewDataUrl: 'data:image/jpeg;base64,x' }),
    },
  };
}
const found = (extra: Record<string, unknown> = {}) => ({
  success: true, images: { [HEADINGS[0]]: [sceneUrl], [HEADINGS[1]]: [] },
  candidates: { [HEADINGS[0]]: [{ url: sceneUrl, pageUrl: watchUrl, credit: '사진 : JTBC 아는 형님' }], [HEADINGS[1]]: [] },
  sources: { [sceneUrl]: { sourceUrl: watchUrl, caption: '사진 : JTBC 아는 형님', detail } },
  stats: { totalCandidates: 9, afterFilter: 9, cleanTotal: 1, aiPlanUsed: true, visionUsed: true }, ...extra,
});
async function run() {
  const { runIssueEndgameCollect } = await import('../renderer/modules/issueCollectMode.js');
  return runIssueEndgameCollect('김병만 골절', (message) => { logs.push(message); });
}

beforeEach(() => {
  logs = [];
  gallery.show.mockReset(); gallery.reset.mockReset();
  g.getCurrentImageHeadings = () => HEADINGS.map((title) => ({ title }));
  g.displayGeneratedImages = () => undefined;
  g.updatePromptItemsWithImages = () => undefined;
  g.updateReserveImagesThumbnails = () => undefined;
  g.CustomEvent = g.CustomEvent || class { constructor(public type: string, public init?: unknown) {} };
});
afterEach(() => { delete g.window; });

describe('진행 창의 가져온 사진', () => {
  it('starts each collection with an empty row and shows every picture the main process sends', async () => {
    install(found());
    await run();
    expect(gallery.reset).toHaveBeenCalledTimes(1);
    expect(gallery.reset.mock.invocationCallOrder[0]).toBeLessThan(gallery.show.mock.invocationCallOrder[0]);
    expect(gallery.show).toHaveBeenCalledTimes(1);
    expect(gallery.show).toHaveBeenCalledWith(preview);
    // The message of a picture event is still a normal progress line.
    expect(modal.addLog).toHaveBeenCalledWith('🎬 장면 캡처 · JTBC 「김병만 골절」 2분 13초');
    expect(modal.update).toHaveBeenCalledWith(31, '🔍 수집 중');
  });
});

describe('방송 장면의 몇 분 몇 초', () => {
  it('shows the moment on screen and leaves the published caption unchanged', async () => {
    install(found());
    expect(await run()).toBe(1);
    const line = logs.find(entry => entry.includes('2분 13초'));
    expect(line).toBeDefined();
    expect(line).toContain(HEADINGS[0]);
    expect(line).toContain('사진 : JTBC 아는 형님');
    const placed = stored.get(HEADINGS[0])![0];
    expect(placed.caption).toBe('사진 : JTBC 아는 형님');
    expect(placed.sourceUrl).toBe(watchUrl);
    expect(placed.sourceDetail).toBe(detail);
  });
});

describe('취소된 수집', () => {
  it('places what was found and ends as cancelled, not as a failure', async () => {
    install(found({ cancelled: true }));
    expect(await run()).toBe(1);
    expect(stored.get(HEADINGS[0])).toHaveLength(1);
    expect(logs.some(entry => entry.includes('취소'))).toBe(true);
    expect(logs.some(entry => entry.includes('수집 실패'))).toBe(false);
    const [success, options] = modal.complete.mock.calls.at(-1)!;
    expect(success).toBe(true);
    expect(options.successTitle).toBe('수집 취소됨');
  });

  it('keeps the usual closing title when nothing was cancelled', async () => {
    install(found());
    await run();
    expect(modal.complete.mock.calls.at(-1)![1].successTitle).not.toBe('수집 취소됨');
    expect(logs.some(entry => entry.includes('취소'))).toBe(false);
  });
});
