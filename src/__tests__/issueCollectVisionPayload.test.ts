/**
 * [2026-12-05] What the image tab "AI 자동 수집" actually sends: the pick from the start window travels in the payload,
 * a re-run after a stopped check never carries the paid consent along, and a free pick is logged as the owner's choice.
 * The real runIssueEndgameCollect runs; only the windows and the IPC are stand-ins.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  choice: { paid: false, mode: 'caption', line: '🆓 사진 검사: 무료 판정' } as { paid: boolean; mode: string; line: string },
  rerun: null as null | ((mode: string) => Promise<unknown>),
}));

vi.mock('../renderer/modules/issueCollectConsent.js', () => ({
  ensureIssueCopyrightConsent: async () => true,
  ensureIssueVisionChoice: async () => state.choice,
}));
vi.mock('../renderer/modules/photoCheckChoice.js', () => ({
  photoCheckRetryLoop: async (result: unknown, rerun: (mode: string) => Promise<unknown>) => { state.rerun = rerun; return result; },
}));
vi.mock('../renderer/modules/issueCollectArticle.js', () => ({
  ISSUE_COLLECT_TITLE_ONLY_HINT: 'hint',
  issueCollectReadArticleBody: () => '본문',
  issueCollectReadIntro: () => '서론',
}));

const g = globalThis as any;
let payloads: any[] = [];
let logs: string[] = [];

beforeEach(() => {
  payloads = []; logs = []; state.rerun = null;
  g.getCurrentImageHeadings = () => [{ title: '첫 소제목' }];
  g.displayGeneratedImages = () => undefined;
  g.updatePromptItemsWithImages = () => undefined;
  g.updateReserveImagesThumbnails = () => undefined;
  g.CustomEvent = g.CustomEvent || class { constructor(public type: string, public init?: unknown) {} };
  g.window = {
    ImageManager: { getImages: () => [], addImage: () => undefined, getAllImages: () => [] },
    currentStructuredContent: { selectedTitle: '글 제목' },
    dispatchEvent: () => true,
    api: {
      collectIssueImages: async (payload: unknown) => {
        payloads.push(payload);
        return { success: true, images: { '첫 소제목': [] }, candidates: {}, stats: { visionUsed: false } };
      },
    },
  };
});
afterEach(() => { delete g.window; });

async function run(): Promise<void> {
  const { runIssueEndgameCollect } = await import('../renderer/modules/issueCollectMode.js');
  await runIssueEndgameCollect('글 제목', (message) => { logs.push(message); });
}

describe('AI 자동 수집 — 시작 창에서 고른 검사 방식이 실제로 전달된다', () => {
  it('홈판 자동 수집은 완성된 제목과 원래의 검색어를 분리하고 기존 사진을 보존한다', async () => {
    g.getCurrentImageHeadings = () => [{ title: '기존 사진' }, { title: '첫 소제목' }];
    g.window.ImageManager.getImages = (h: string) => h === '기존 사진' ? [{}] : [];
    g.window.currentStructuredContent.headings = [{ title: '첫 소제목', content: '선택 장면' }];
    const { runIssueEndgameCollect } = await import('../renderer/modules/issueCollectMode.js');
    await runIssueEndgameCollect('글 제목', () => {}, { mainKeyword: ' 나솔 35기 영수 ', onlyEmptyHeadings: true });
    expect(payloads[0]).toMatchObject({
      title: '글 제목', mainKeyword: '나솔 35기 영수', headings: [{ title: '첫 소제목', body: '선택 장면' }],
    });
  });

  it('수동 이미지 검색에서는 입력한 검색어를 바꾸지 않는다', async () => {
    await run();
    expect(payloads[0]).toMatchObject({ title: '글 제목', mainKeyword: '글 제목' });
  });

  it('유료 AI 를 고르면 그 값과 유료 동의가 같이 간다', async () => {
    state.choice = { paid: true, mode: 'api-openai', line: '💳 사진 검사: GPT (유료)' };
    await run();
    expect(payloads[0]).toMatchObject({ photoCheckMode: 'api-openai', paidVisionCheck: true });
    expect(logs).toContain('💳 사진 검사: GPT (유료)');
  });

  it('구독을 고르면 유료 동의 없이 그 구독 값이 간다', async () => {
    state.choice = { paid: false, mode: 'agent-codex', line: '🤝 사진 검사: Codex 구독' };
    await run();
    expect(payloads[0]).toMatchObject({ photoCheckMode: 'agent-codex', paidVisionCheck: false });
  });

  it('이번 Claude API 재시도만 유료로 검사하고 뒤의 무료 선택은 유료 동의를 지운다', async () => {
    state.choice = { paid: false, mode: 'agent-claude', line: 'Claude 구독' };
    await run();
    await state.rerun!('api-claude');
    expect(payloads[1]).toMatchObject({ photoCheckMode: 'api-claude', paidVisionCheck: true, paidClaudePhotoRetry: true });
    await state.rerun!('caption');
    expect(payloads[2]).toMatchObject({ photoCheckMode: 'caption', paidVisionCheck: false });
    expect(payloads[2].paidClaudePhotoRetry).not.toBe(true);
  });

  it('검사가 멈춰 다른 방식으로 다시 돌릴 때는 처음의 유료 동의가 따라가지 않는다', async () => {
    state.choice = { paid: true, mode: 'api-openai', line: '💳 사진 검사: GPT (유료)' };
    await run();
    await state.rerun!('agent-codex');
    expect(payloads[1]).toMatchObject({ photoCheckMode: 'agent-codex', paidVisionCheck: false });
  });

  it('무료 판정을 직접 골랐으면 "엔진으로 검사를 할 수 없어" 경고가 아니라 고른 대로 진행했다고 적는다', async () => {
    state.choice = { paid: false, mode: 'caption', line: '🆓 사진 검사: 무료 판정' };
    await run();
    const text = logs.join('\n');
    expect(text).not.toContain('고른 AI 엔진으로 이미지 검사를 할 수 없어');
    expect(text).toContain('무료 판정으로 진행했습니다');
  });

  it('검사 방식을 골랐는데 검사가 안 돌았으면 경고는 그대로 남는다', async () => {
    state.choice = { paid: false, mode: 'agent-codex', line: '🤝 사진 검사: Codex 구독' };
    await run();
    expect(logs.join('\n')).toContain('고른 AI 엔진으로 이미지 검사를 할 수 없어');
  });
});
