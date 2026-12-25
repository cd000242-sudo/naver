// What the first review of 2.11.450 found, end to end with a mocked engine (2026-12-26).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const loadConfigMock = vi.hoisted(() => vi.fn());
const generateWithAgentMock = vi.hoisted(() => vi.fn());
vi.mock('../configManager.js', async (importOriginal) => ({ ...(await importOriginal<typeof import('../configManager.js')>()), loadConfig: loadConfigMock }));
vi.mock('../runtime/adaptiveLimiter', () => ({ globalLimiter: { acquire: vi.fn().mockResolvedValue(vi.fn()) } }));
vi.mock('../agentCli/index.js', () => ({ generateWithAgent: generateWithAgentMock }));

import { generateStructuredContent, type ContentSource } from '../contentGenerator';
import { supplementLinkSource } from '../crawler/textResearch/linkSupplement';
import { PRODUCT_SECTION_TITLE } from '../crawler/textResearch/productResearch';
import { withoutSupplement } from '../crawler/textResearch/supplementMark';

const RAW = [
  '배우 김모씨(70)는 지난 3일 서울의 한 병원에 1억 원을 기부했다고 밝혔다.', '김씨는 "그냥 오래 전부터 하려던 일이었다"고 말했다.',
  '병원 관계자는 기부금이 소아 환자 치료비로 쓰인다고 전했다.', '이번 기부는 올해 병원에 전달된 개인 기부 가운데 가장 큰 금액으로 알려졌다.',
  '김씨는 1975년 데뷔해 드라마 40여 편에 출연했고 최근에는 연극 무대에 서고 있다.', '병원은 기부금 사용 내역을 해마다 공개하겠다고 밝혔다.',
].join('\n');
const MORE = Array.from({ length: 5 }, (_, k) => `[자료 ${k + 1} — 관련 기사]\n${`김모씨 기부 관련 매체가 병원과 배우 이야기를 배경으로 길게 설명합니다 ${k}.\n`.repeat(40)}`).join('\n\n');
const OTHER = '배우 김모씨가 병원에 1억 원을 기부한 사실이 알려지자 후배 배우들이 축하 인사를 남겼다. 병원 측은 배우 김모씨의 기부 소식에 감사하다고 전했다. 소아 환자 가족들도 배우에게 편지를 보냈다고 한다.';
const heading = (title: string, content: string) => ({ title, content, keywords: ['기부'], imagePrompt: 'p', evidence: [] });
const ARTICLE = {
  selectedTitle: '70세 배우 김모씨가 서울 병원에 1억 원을 기부했어요', titleCandidates: [{ text: '70세 배우 김모씨가 서울 병원에 1억 원을 기부했어요', whyClick: 'w' }],
  introduction: '70세 배우 김모씨가\n서울의 한 병원에 1억 원을 기부했어요',
  headings: [
    heading('오래 전부터 하려던 일이래요', '김씨가 한 말이 참 담백했어요\n"그냥 오래 전부터 하려던 일이었다"고요\n\n저는 그 한마디가 더 놀라웠네요 ㅎㅎ'),
    heading('1975년에 데뷔한 배우예요', '드라마만 40여 편에 나온 분이죠\n요즘은 연극 무대에 서고 있대요\n\n일흔이 넘어서도 무대에 선다는 게 대단했어요\n그 와중에 병원까지 챙긴 거고요'),
    heading('돈은 소아 환자에게 간대요', '기부금은 소아 환자 치료비로 쓰인대요\n가족들 부담을 덜어 주려는 거죠\n\n병원은 해마다 쓴 내역을 공개하기로 했어요'),
  ],
  conclusion: '올해 이 병원에 들어온 개인 기부 가운데\n가장 큰 금액이래요', hashtags: ['기부'], category: '사회',
};
const isBody = (prompt: string): boolean => prompt.includes('[사실 — 다른 모든 규칙보다 위]') && !prompt.includes('<<<');
const isDesk = (prompt: string): boolean => prompt.includes('편집장이다') && prompt.includes('<<<');
type Call = { prompt: string; signal?: AbortSignal };

const dir = mkdtempSync(path.join(tmpdir(), 'bln-flow1226-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
beforeEach(() => {
  process.env.GENERATION_RUNS_DIR = dir;
  loadConfigMock.mockReset().mockResolvedValue({});
  generateWithAgentMock.mockReset();
});

async function write(source: object, reply: (call: Call) => unknown = () => ARTICLE, options: object = {}) {
  const calls: Call[] = [];
  generateWithAgentMock.mockImplementation(async (call: Call) => {
    calls.push(call);
    const answer = isDesk(call.prompt) ? '고칠 곳 없음' : undefined;
    const given = reply(call) ?? answer ?? ARTICLE;
    return { text: isDesk(call.prompt) && given === ARTICLE ? '고칠 곳 없음' : typeof given === 'string' ? given : JSON.stringify(given), durationMs: 5 };
  });
  const base = { sourceType: 'custom_text', rawText: RAW, contentMode: 'homefeed', generator: 'agent-claude', agentHarmony: true };
  const settled = await generateStructuredContent({ ...base, ...source } as unknown as ContentSource, { provider: 'agent-claude', ...options } as never).then(
    (content) => ({ content, error: null }), (error: Error) => ({ content: null, error }));
  return { ...settled, calls, bodies: calls.filter((call) => isBody(call.prompt)) };
}

describe('a link with related articles behind it', () => {
  const link = { url: 'https://news.example.com/1', sourceType: 'naver_news', rawText: `${RAW}\n\n--- 참고 자료 (관련 글 5건) ---\n\n${MORE}` };
  it('is written once', async () => {
    const { bodies, content } = await write(link);
    expect(bodies).toHaveLength(1);
    expect((content?.quality?.warnings ?? []).join(' ')).not.toContain('Fidelity');
  });
  it('is told apart from what the app added', async () => {
    const added = await supplementLinkSource({
      title: '70세 배우 김모씨 병원에 1억 원 기부', body: RAW, urls: ['https://news.example.com/1'], keywords: ['김모씨 기부'],
      collectArticles: async () => ({ text: `[자료 1 — 배우 김모씨 1억 기부]\n${OTHER}`, count: 1, urls: [], documents: [{ id: 'S01', title: '배우 김모씨 1억 기부 병원', url: 'https://a.example/1', body: OTHER, sourceType: 'news' }] }) as never,
      collectTranscripts: async () => [],
    } as never);
    expect(added.count).toBe(1);
    expect(withoutSupplement(`${RAW}\n\n${added.text}`)).toBe(RAW);
    expect(withoutSupplement(`${RAW}\n${PRODUCT_SECTION_TITLE}\n다른 글`)).toBe(RAW);
    expect(withoutSupplement(added.text)).toBe(added.text);
    expect(withoutSupplement(RAW)).toBe(RAW);
  });
});

describe('what the person chose on the screen', () => {
  it('reaches the writer: opening lines, model post, titles of this batch', async () => {
    const { bodies, calls } = await write({
      hookHint: '첫 줄은 이걸로 열어요\n둘째 줄은 이거예요', previousTitles: ['앞 글에서 쓴 제목입니다'],
      structureGuideBlock: '📐 [노출된 글의 구조 — 형태만 참고]\n- 본문: 1,800자 안팎\n- 소제목: 4개',
    });
    const [{ prompt }] = bodies;
    expect(prompt).toContain('1) 첫 줄은 이걸로 열어요\n2) 둘째 줄은 이거예요');
    expect(prompt).toContain('앞 글에서 쓴 제목입니다');
    expect(prompt).toContain('- 본문: 1,800자 안팎');
    expect(calls.find((call) => isDesk(call.prompt))?.prompt).toContain('첫 줄은 이걸로 열어요');
  });
  const product = { contentMode: 'affiliate', articleType: 'shopping_review', title: '무선 가습기 A1', productSpec: '용량 4L, 소음 30dB', rawText: '상품명: 무선 가습기 A1\n용량 4L 소음 30dB 무게 1.8kg\n'.repeat(8) };
  it('does not speak of buyers when no review was collected', async () => {
    expect((await write({ ...product, productReviews: [] })).bodies[0].prompt).toContain('[후기를 모으지 못한 상품]');
    expect((await write({ ...product, productReviews: ['조용해서 밤에 틀어 놓고 자기 좋아요 물도 넉넉해요'] })).bodies[0].prompt).not.toContain('[후기를 모으지 못한 상품]');
  });
});

describe('a daily post whose title review picked another title', () => {
  it('is written again under that very title, with the editorial angle in front of the writer', async () => {
    const { generateReviewedDailyHomefeedArticle } = await import('../main/services/dailyEditorialPipeline');
    const chosen = '올해 가장 큰 개인 기부, 70세 배우 김모씨가 한 말은 짧았다';
    const prompts: string[] = [];
    const article = await generateReviewedDailyHomefeedArticle({
      source: { rawText: RAW },
      editorial: { scene: '김씨는 "그냥 오래 전부터 하려던 일이었다"고 말했다.', expectationGap: '이번 기부는 올해 병원에 전달된 개인 기부 가운데 가장 큰 금액으로', visualHook: '최근에는 연극 무대에 서고 있다.', bodyPayoff: '병원은 기부금 사용 내역을 해마다 공개하겠다고 밝혔다.' } as never,
    }, {
      generate: async (source) => {
        const { bodies, content, error } = await write(source, (call) => (isBody(call.prompt) && source.manualTitleOverride ? { ...ARTICLE, selectedTitle: chosen } : undefined));
        if (!content) throw error;
        prompts.push(bodies[0].prompt);
        return content as never;
      },
      review: async () => ({ title: chosen }),
      validate: async () => ({}),
    });
    expect((article as { selectedTitle: string }).selectedTitle).toBe(chosen);
    expect(prompts).toHaveLength(2);
    expect(prompts[0]).toContain('expectationGap');
    expect(prompts[1]).toContain(chosen);
  });
});

describe('asking the engine again', () => {
  it('asks at most twice for an article that cannot be read', async () => {
    const { bodies, error } = await write({}, (call) => (isBody(call.prompt) ? '죄송합니다. {"selectedTitle": "제목' : undefined));
    expect(error).toBeTruthy();
    expect(bodies).toHaveLength(2);
  });
  it('does not take sections written under "body" for missing ones', async () => {
    const renamed = { ...ARTICLE, headings: ARTICLE.headings.map(({ content, ...rest }) => ({ ...rest, body: content })) };
    expect((await write({}, (call) => (isBody(call.prompt) ? renamed : undefined))).bodies).toHaveLength(1);
  });
});

describe('a stop by the person', () => {
  it('ends the work during the desk edit: no further call, no article', async () => {
    const stop = new AbortController();
    const { calls, error } = await write({}, (call) => { if (isDesk(call.prompt)) stop.abort(); return undefined; }, { signal: stop.signal });
    expect(error).toBeTruthy();
    expect(isDesk(calls[calls.length - 1].prompt)).toBe(true);
  });
});
