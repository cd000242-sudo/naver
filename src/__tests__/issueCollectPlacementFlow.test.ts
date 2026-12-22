import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * v2.11.421 — the whole placement loop of the issue collector, with the owner's 2026-12-02 case: six slots, clean
 * photos found for four, and every one of those four already holding a picture. Before: "0개 배치".
 * v2.11.422 (owner "기존 이미지를 바꾼다는 개념으로"): a slot for which photos were found takes them whatever it
 * held; a slot with no clean photo keeps what it has.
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
    replaceImages: vi.fn((heading: string, images: any[]) => { if (images.length) map.set(heading, [...images]); else map.delete(heading); }),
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

async function run(opts?: { onlyEmptyHeadings?: boolean; isCurrentDraft?: () => boolean }) {
  const { runIssueEndgameCollect } = await import('../renderer/modules/issueCollectMode.js');
  return runIssueEndgameCollect('대학로 백골 28구', (message) => { logs.push(message); }, opts);
}
const summaryOf = () => logs.find((line) => line.includes('수집 완료')) ?? '';

describe('이슈 수집 — 칸에 이미 이미지가 있을 때의 배치', () => {
  it('저장 실패 시 기존·예약 사진과 저점 후보를 건너뛰고 같은 소제목의 검수 사진만 넣는다', async () => {
    const old = {heading:'A', url:photo('old'), filePath:'old.jpg'};
    const manager = fakeImageManager({A:[old]}); install(manager);
    g.getCurrentImageHeadings = () => ['A','B','C'].map(title => ({title}));
    const collect = vi.fn(async () => ({
      success:true, stats:{visionUsed:true}, images:{B:[photo('broken')], C:[photo('future')]},
      candidates:{B:[
        {url:photo('old'),relevanceScore:94}, {url:photo('future'),relevanceScore:93},
        {url:photo('unscored')}, {url:photo('weak'),relevanceScore:55},
        {url:photo('strong'),relevanceScore:87, pageUrl:'https://publisher.example/story',credit:'방송국'},
      ]},
    }));
    g.window.api.collectIssueImages = collect;
    const save = g.window.api.downloadAndSaveImage;
    g.window.api.downloadAndSaveImage = async (url:string) => url === photo('broken') ? {success:false} : save(url);
    expect(await run({onlyEmptyHeadings:true})).toBe(2);
    expect(collect).toHaveBeenCalledOnce();
    expect(manager.getImages('A')).toEqual([old]);
    expect(manager.getImages('B')[0]).toMatchObject({url:photo('strong'),caption:'방송국'});
    expect(manager.getImages('C')[0].url).toBe(photo('future'));
    expect(manager.replaceImages).not.toHaveBeenCalled();
    expect(g.window.generatedImages).toEqual(manager.getAllImages());
  });
  it('수집 취소 후에는 선택된 사진만 보존하고 예비 사진을 추가로 내려받지 않는다', async () => {
    const manager = fakeImageManager({}); install(manager);
    g.getCurrentImageHeadings = () => [{title:'A'}];
    g.window.api.collectIssueImages = async () => ({success:true, cancelled:true, stats:{visionUsed:true},
      images:{A:[photo('selected')]}, candidates:{A:[{url:photo('reserve'),relevanceScore:90}]}});
    const download = vi.fn(g.window.api.downloadAndSaveImage); g.window.api.downloadAndSaveImage = download;
    expect(await run()).toBe(1);
    expect(download).toHaveBeenCalledOnce();
    expect(manager.getImages('A')[0].url).toBe(photo('selected'));
  });
  it('자동 배치 뒤 비어 있는 칸을 진행 창에 표시한다', async () => {
    install(fakeImageManager({}));
    const complete = vi.fn();
    g.window.aiProgressModal = { complete };
    await run({ onlyEmptyHeadings: true });
    expect(complete).toHaveBeenCalledWith(true, expect.objectContaining({
      successTitle: '사진 일부만 배치됨', successLog: expect.stringContaining('빈칸 2개'),
    }));
  });

  it('배치가 전혀 없으면 성공으로 표시하지 않는다', async () => {
    install(fakeImageManager({}));
    const complete = vi.fn();
    g.window.aiProgressModal = { complete };
    g.window.api.collectIssueImages = async () => ({ success: true, images: {}, candidates: {}, stats: {} });
    await run({ onlyEmptyHeadings: true });
    expect(complete).toHaveBeenCalledWith(false, expect.objectContaining({ failureTitle: '원고에 맞는 사진을 찾지 못했습니다' }));
  });
  it.each(['collectIssueImages', 'downloadAndSaveImage'])('%s 대기 중 다른 원고로 바꾸면 남은 저장과 배치를 중단한다', async channel => {
    const manager = fakeImageManager({}); install(manager);
    const initial = g.window.currentStructuredContent;
    const download = vi.fn(g.window.api.downloadAndSaveImage);
    g.window.api.downloadAndSaveImage = download;
    const original = g.window.api[channel];
    let resume!: () => void, started!: () => void;
    const waiting = new Promise<void>(resolve => { started = resolve; });
    const pending = new Promise<void>(resolve => { resume = resolve; });
    g.window.api[channel] = async (...args: any[]) => { started(); await pending; return original(...args); };
    const result = run({ onlyEmptyHeadings: true, isCurrentDraft: () => initial === g.window.currentStructuredContent });
    await waiting;
    g.window.currentStructuredContent = { ...initial };
    resume();
    expect(await result).toBe(0);
    expect(download).toHaveBeenCalledTimes(channel === 'collectIssueImages' ? 0 : 1);
    expect(manager.getAllImages()).toEqual([]);
    expect(logs.join(' ')).toContain('원고가 바뀌어');
  });

  it.each(['collectIssueImages', 'downloadAndSaveImage'])('%s 대기 중 직접 고른 대표 사진을 지키고 빈 소제목은 채운다', async channel => {
    const manager = fakeImageManager({}); install(manager);
    const manual = { filePath: 'manual.png' };
    const original = g.window.api[channel];
    let resume!: () => void, started!: () => void;
    const waiting = new Promise<void>(resolve => { started = resolve; });
    const pending = new Promise<void>(resolve => { resume = resolve; });
    g.window.api[channel] = async (...args: any[]) => { started(); await pending; return original(...args); };
    const result = run({ onlyEmptyHeadings: true, isCurrentDraft: () => true });
    await waiting;
    manager.addImage(HEADINGS[0], manual);
    resume();
    expect(await result).toBe(3);
    expect(manager.getImages(HEADINGS[0])).toEqual([manual]);
    expect(manager.getImages(HEADINGS[1])[0].url).toBe(photo('place'));
    expect(manager.replaceImages).not.toHaveBeenCalled();
  });

  it('빈 소제목만 수집할 때 제목이 일치하지 않는 본문을 앞 순서에서 빌리지 않는다', async () => {
    const manager = fakeImageManager({ '첫 번째': [{ filePath: 'existing.png' }] }); install(manager);
    g.getCurrentImageHeadings = () => ['첫 번째', '수정된 제목', '📝 세 번째', '겹친 제목'].map(title => ({ title }));
    g.window.currentStructuredContent.headings = [
      { title: '첫 번째', content: '절대 가져오면 안 되는 첫 본문' },
      { title: '원래 두 번째', content: '다른 두 번째 본문' },
      { title: '세 번째', content: '올바른 세 번째 본문' },
      { title: '겹친 제목!', content: '중복 1' }, { title: '겹친 제목', content: '중복 2' },
    ];
    const collect = vi.fn(async (_payload: any) => ({ success: true, images: {}, candidates: {} }));
    g.window.api.collectIssueImages = collect;
    await run({ onlyEmptyHeadings: true });
    expect(collect.mock.calls[0][0].headings).toEqual([
      { title: '수정된 제목', body: undefined }, { title: '📝 세 번째', body: '올바른 세 번째 본문' },
      { title: '겹친 제목', body: undefined },
    ]);
  });

  it('선택 사진이 후보 목록에 없어도 직접 저장하고 출처를 보존한다', async () => {
    const manager = fakeImageManager({}); install(manager);
    g.getCurrentImageHeadings = () => [{ title: '선택 칸' }];
    g.window.api.collectIssueImages = async () => ({ success: true, images: { '선택 칸': [photo('picked-only')] }, candidates: {},
      sources: { [photo('picked-only')]: { caption: '사진 제공: 작가', sourceUrl: 'https://publisher.test/story' } } });
    const download = vi.fn(g.window.api.downloadAndSaveImage); g.window.api.downloadAndSaveImage = download;
    expect(await run()).toBe(1);
    expect(download).toHaveBeenCalledWith(photo('picked-only'), '선택 칸', expect.any(String), expect.any(String));
    expect(manager.getImages('선택 칸')[0]).toMatchObject({ filePath: 'C:/saved/picked-only.jpg', caption: '사진 제공: 작가' });
  });

  it('다운로드가 전부 실패하면 기존 사진과 출처를 유지하고 성공 완료로 표시하지 않는다', async () => {
    const old = { heading: HEADINGS[0], filePath: 'old.jpg', caption: '기존 출처', captionTouched: true };
    const manager = fakeImageManager({ [HEADINGS[0]]: [old] }); install(manager);
    g.getCurrentImageHeadings = () => [{ title: HEADINGS[0] }];
    g.window.api.downloadAndSaveImage = async () => ({ success: true, filePath: '   ' });
    const complete = vi.fn(); g.window.aiProgressModal = { complete };
    expect(await run()).toBe(0);
    expect(manager.getImages(HEADINGS[0])).toEqual([old]);
    expect(manager.replaceImages).not.toHaveBeenCalled();
    expect(logs.join('\n')).toContain('저장 실패');
    expect(complete).toHaveBeenCalledWith(false, expect.objectContaining({ failureTitle: expect.any(String) }));
    expect(logs.join('\n')).not.toContain('✅ 이슈 끝판왕 수집 완료');
  });

  it('실패분만 같은 소제목 검수 후보로 대체하고 다른 소제목의 선택 사진을 빌리지 않는다', async () => {
    const manager = fakeImageManager({}); install(manager);
    g.getCurrentImageHeadings = () => [{ title: 'A' }, { title: 'B' }];
    g.window.api.collectIssueImages = async () => ({ success: true,
      images: { A: [photo('good'), photo('broken')], B: [photo('other')] },
      candidates: { A: [{ url: photo('good') }, { url: photo('broken') }, { url: photo('other') },
        { url: photo('replacement'), pageUrl: 'https://publisher.test/story', credit: '사진: 방송국' }], B: [{ url: photo('other') }] },
    });
    const download = g.window.api.downloadAndSaveImage;
    g.window.api.downloadAndSaveImage = async (url: string) => url === photo('broken') ? Promise.reject(new Error('offline')) : download(url);
    expect(await run()).toBe(2);
    expect(manager.getImages('A').map(image => image.url)).toEqual([photo('good'), photo('replacement')]);
    expect(manager.getImages('A')[1]).toMatchObject({ caption: '사진: 방송국', sourceUrl: 'https://publisher.test/story' });
    expect(manager.getImages('B').map(image => image.url)).toEqual([photo('other')]);
    expect(logs.join('\n')).toContain('대체');
  });

  it('대체가 없으면 저장 성공한 사진만 배치하고 실패 장수를 알린다', async () => {
    const manager = fakeImageManager({}); install(manager);
    g.getCurrentImageHeadings = () => [{ title: HEADINGS[4] }];
    const download = g.window.api.downloadAndSaveImage;
    g.window.api.downloadAndSaveImage = async (url: string) => url === photo('rumor2') ? { success: false } : download(url);
    expect(await run()).toBe(1);
    expect(manager.getImages(HEADINGS[4]).map(image => image.url)).toEqual([photo('rumor')]);
    expect(logs.join('\n')).toContain('저장 실패');
  });

  it('파일 저장이 성공해도 필수 자료 미확보 칸은 완료 요약과 모달에 따로 표시한다', async () => {
    const manager = fakeImageManager({}); install(manager);
    const collect = g.window.api.collectIssueImages;
    g.window.api.collectIssueImages = async () => ({ ...(await collect()),
      coverage: { requiredCount: 2, satisfiedCount: 1, missing: [{ heading: HEADINGS[0], roles: ['official-document'] }] },
    });
    const complete = vi.fn(); g.window.aiProgressModal = { complete };
    expect(await run()).toBe(4);
    expect(summaryOf()).toContain('필수 자료 1칸 미확보');
    expect(complete).toHaveBeenCalledWith(true, expect.objectContaining({
      successTitle: '수집 완료 · 자료 일부 미확보', successLog: expect.stringContaining('필수 자료 1칸 미확보'),
    }));
    expect(logs.join('\n')).not.toContain('저장 실패');
  });

  it('원문 자료 저장 실패 후 인물사진으로 대체되면 실제 검수 역할로 필수 자료 미확보를 다시 계산한다', async () => {
    const manager = fakeImageManager({}); install(manager);
    g.getCurrentImageHeadings = () => [{ title: '원문 자료' }];
    g.window.api.collectIssueImages = async () => ({ success: true, images: { '원문 자료': [photo('document')] },
      candidates: { '원문 자료': [
        { url: photo('document'), verifiedRoles: ['primary-material'], evidenceLevel: 'direct' },
        { url: photo('portrait'), verifiedRoles: ['portrait'], evidenceLevel: 'portrait', requiredRoles: ['primary-material'] },
      ] }, coverage: { requiredCount: 1, satisfiedCount: 1, requirements: [{ heading: '원문 자료', roles: ['primary-material'] }], missing: [] },
    });
    const download = g.window.api.downloadAndSaveImage;
    g.window.api.downloadAndSaveImage = async (url: string) => url === photo('document') ? { success: false } : download(url);
    await run();
    expect(manager.getImages('원문 자료')[0]).toMatchObject({ verifiedRoles: ['portrait'], evidenceLevel: 'portrait' });
    expect(manager.getImages('원문 자료')[0]).not.toHaveProperty('requiredRoles');
    expect(summaryOf()).toContain('필수 자료 1칸 미확보');
  });

  it('저장 실패로 기존 직접 검수 자료를 유지했다면 실제 남은 사진으로 요구 충족을 판단한다', async () => {
    const old = { heading: '원문 자료', filePath: 'old.jpg', verifiedRoles: ['primary-material'], evidenceLevel: 'direct' };
    const manager = fakeImageManager({ '원문 자료': [old] }); install(manager);
    g.getCurrentImageHeadings = () => [{ title: '원문 자료' }];
    g.window.api.collectIssueImages = async () => ({ success: true, images: { '원문 자료': [photo('broken')] }, candidates: {},
      coverage: { requiredCount: 1, satisfiedCount: 0, requirements: [{ heading: '원문 자료', roles: ['primary-material'] }], missing: [{ heading: '원문 자료', roles: ['primary-material'] }] },
    });
    g.window.api.downloadAndSaveImage = async () => ({ success: false });
    await run();
    expect(manager.getImages('원문 자료')).toEqual([old]);
    expect(summaryOf()).not.toContain('필수 자료');
    expect(logs.join('\n')).toContain('저장 실패');
  });
  it('사장님 사례: 여섯 칸 모두 그림이 있었다 → 사진을 찾은 네 칸은 새 사진으로 바뀌고, 못 찾은 두 칸은 그대로', async () => {
    // "프롬프트대로 이미지 생성하기" stores no engine name on the picture, so the origin cannot be read from it.
    const drawn = (heading: string) => ({ filePath: `C:/ai/${heading}.png`, heading });
    const manager = fakeImageManager(Object.fromEntries(HEADINGS.map((heading) => [heading, [drawn(heading)]])));
    install(manager);
    const placed = await run();

    expect(placed).toBe(4);
    expect(manager.replaceImages).toHaveBeenCalledTimes(4);
    expect(manager.addImage).not.toHaveBeenCalled();
    for (const heading of [HEADINGS[0], HEADINGS[1], HEADINGS[4], HEADINGS[5]]) {
      expect(manager.getImages(heading).every((image) => image.isCollected === true && image.source === 'issue-endgame')).toBe(true);
    }
    // The slot becomes exactly the photos found: two where two clean photos were found, and the old picture is gone.
    expect(manager.getImages(HEADINGS[4])).toHaveLength(2);
    expect(manager.getImages(HEADINGS[0])).toHaveLength(1);
    // Slots with no clean photo keep the picture they had.
    expect(manager.getImages(HEADINGS[2])[0].filePath).toBe(`C:/ai/${HEADINGS[2]}.png`);
    expect(manager.getImages(HEADINGS[3])[0].filePath).toBe(`C:/ai/${HEADINGS[3]}.png`);
    // The grid is redrawn from every slot, not only from the new photos.
    expect(shown).toHaveLength(7);
    expect(summaryOf()).toContain('4칸 배치');
    expect(summaryOf()).toContain('그중 4칸은 기존 이미지를 바꿈');
    expect(summaryOf()).toContain('맞는 사진을 못 찾은 칸 2');
    expect(logs.join('\n')).not.toContain('UI 배치 생략');
  });

  it('칸에 이미 실제 사진이 있어도, 다시 수집해 찾은 칸은 새 사진으로 바꾼다', async () => {
    const real = (heading: string) => ({ provider: 'collected', isCollected: true, filePath: `C:/real/${heading}.jpg`, heading });
    const manager = fakeImageManager(Object.fromEntries(HEADINGS.map((heading) => [heading, [real(heading)]])));
    install(manager);
    const placed = await run();

    expect(placed).toBe(4);
    expect(manager.replaceImages).toHaveBeenCalledTimes(4);
    expect(manager.getImages(HEADINGS[0])[0].url).toBe(photo('cover'));
    expect(manager.getImages(HEADINGS[2])[0].filePath).toBe(`C:/real/${HEADINGS[2]}.jpg`);
    expect(summaryOf()).toContain('그중 4칸은 기존 이미지를 바꿈');
  });

  it('빈 칸에는 지금처럼 찾은 사진을 전부 넣는다(한 칸에 두 장이면 두 장)', async () => {
    const manager = fakeImageManager({});
    install(manager);
    const placed = await run();

    expect(placed).toBe(4);
    expect(manager.addImage).toHaveBeenCalledTimes(5);
    expect(manager.replaceImages).not.toHaveBeenCalled();
    expect(manager.getImages(HEADINGS[4])).toHaveLength(2);
    expect(shown).toHaveLength(5);
    expect(shown).toEqual(manager.getAllImages());
    expect(shown.filter((image) => image.heading === HEADINGS[4]).map((image) => image.url))
      .toEqual([photo('rumor'), photo('rumor2')]);
    expect(g.window.generatedImages).toEqual(shown);
    expect(g.window.imageManagementGeneratedImages).toEqual(shown);
    expect(summaryOf()).toContain('4칸 배치');
    expect(summaryOf()).not.toContain('바꿈');
  });

  it('새 칸만 채워도 미수집 칸의 기존 사진을 표시하고 저장만 한 후보는 표시하지 않는다', async () => {
    const retained = { heading: HEADINGS[2], filePath: 'C:/mine/existing.jpg', caption: '기존 출처' };
    const manager = fakeImageManager({ [HEADINGS[2]]: [retained] });
    install(manager);
    const collect = g.window.api.collectIssueImages;
    g.window.api.collectIssueImages = async () => {
      const result = await collect();
      return {
        ...result,
        candidates: {
          ...result.candidates,
          [HEADINGS[4]]: [...result.candidates[HEADINGS[4]], { url: photo('reserve-only') }],
        },
      };
    };

    await run();

    expect(manager.replaceImages).not.toHaveBeenCalled();
    expect(shown).toEqual(manager.getAllImages());
    expect(shown).toContainEqual(retained);
    expect(shown.some((image) => image.url === photo('reserve-only'))).toBe(false);
    expect(shown).toHaveLength(6);
  });

  it('섞인 경우: 이미지가 있던 칸은 바꾸고, 빈 칸은 채운다', async () => {
    const manager = fakeImageManager({
      [HEADINGS[0]]: [{ provider: 'flow', filePath: 'C:/ai/cover.png' }],
      [HEADINGS[1]]: [{ provider: 'local', filePath: 'C:/mine/photo.jpg' }],
    });
    install(manager);
    const placed = await run();

    expect(placed).toBe(4);
    expect(manager.replaceImages).toHaveBeenCalledTimes(2);
    expect(manager.getImages(HEADINGS[1])[0].url).toBe(photo('place'));
    expect(logs.join('\n')).toContain('기존 이미지를 찾은 사진으로 바꿨습니다');
    expect(summaryOf()).toContain('그중 2칸은 기존 이미지를 바꿈');
  });
});
