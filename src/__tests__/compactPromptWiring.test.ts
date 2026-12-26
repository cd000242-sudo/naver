import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const loadConfigMock = vi.hoisted(() => vi.fn());
const generateWithAgentMock = vi.hoisted(() => vi.fn());
const acquireLimiterMock = vi.hoisted(() => vi.fn());
vi.mock('../configManager.js', async (importOriginal) => ({ ...(await importOriginal<typeof import('../configManager.js')>()), loadConfig: loadConfigMock }));
vi.mock('../runtime/adaptiveLimiter', () => ({ globalLimiter: { acquire: acquireLimiterMock } }));
vi.mock('../agentCli/index.js', () => ({ generateWithAgent: generateWithAgentMock }));

import { generateStructuredContent, type ContentSource } from '../contentGenerator';

const RAW = [
  '배우 김모씨(70)는 지난 3일 서울의 한 병원에 1억 원을 기부했다고 밝혔다.',
  '김씨는 "그냥 오래 전부터 하려던 일이었다"고 말했다.',
  '병원 관계자는 기부금이 소아 환자 치료비로 쓰인다고 전했다.',
  '기부는 병원 소아병동 환자 가족들의 치료비 부담을 덜기 위한 것이라고 관계자는 덧붙였다.',
  '이번 기부는 올해 병원에 전달된 개인 기부 가운데 가장 큰 금액으로 알려졌다.',
].join('\n');
const SPOKEN = '김씨가 한 말이 참 담백했어요\n"그냥 오래 전부터\n하려던 일이었다"고요\n\n저는 그 한마디가 더 놀라웠네요 ㅎㅎ';
const ARTICLE = {
  selectedTitle: '70세 배우가 1억 원을 병원에 건넨 이유',
  titleCandidates: [{ text: '70세 배우가 1억 원을 병원에 건넨 이유', whyClick: 'w' }],
  introduction: '70세 배우 김모씨가\n서울의 한 병원에 1억 원을 기부했어요',
  headings: [
    { title: '오래 전부터 하려던 일', content: SPOKEN, keywords: ['기부'], imagePrompt: 'p', evidence: [] },
    { title: '돈은 소아 환자에게', content: '기부금은 소아 환자 치료비로 쓰인대요\n가족들 부담을 덜어 주려는 거죠', keywords: ['치료비'], imagePrompt: 'p', evidence: [] },
  ],
  conclusion: '올해 이 병원에 들어온 개인 기부 가운데\n가장 큰 금액이래요\n\n여러분이라면 어디에 쓰이길 바라세요?',
  hashtags: ['기부'], category: '사회',
};

const dir = mkdtempSync(path.join(tmpdir(), 'bln-compact-wire-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('one-page instruction, end to end (mocked agent CLI)', () => {
  beforeEach(() => {
    process.env.GENERATION_RUNS_DIR = dir;
    loadConfigMock.mockReset().mockResolvedValue({});
    acquireLimiterMock.mockReset().mockResolvedValue(vi.fn());
    generateWithAgentMock.mockReset().mockResolvedValue({ text: JSON.stringify(ARTICLE), durationMs: 5 });
  });

  async function write(contentMode: string, config: object = {}, engine = 'agent-claude') {
    loadConfigMock.mockResolvedValue(config);
    const content = await generateStructuredContent(
      { sourceType: 'custom_text', rawText: RAW, contentMode, generator: engine, agentHarmony: true } as ContentSource,
      { provider: engine } as never,
    );
    return { content, prompts: generateWithAgentMock.mock.calls.map((call) => String(call[0]?.prompt ?? '')) };
  }

  it('writes a homefeed article with one instruction and no plan call before it', async () => {
    const { prompts } = await write('homefeed');
    expect(prompts[0]).toContain('[사실 — 다른 모든 규칙보다 위]');
    expect(prompts[0]).toContain(RAW.split('\n')[1]);
    expect(prompts[0].length).toBeLessThan(12_000);
    expect(readdirSync(dir).length).toBeGreaterThan(0);
  });

  it('keeps the line breaks and the laughter the writer chose', async () => {
    const { content } = await write('homefeed');
    expect(content.headings?.[0]?.content).toBe(SPOKEN);
    expect(content.introduction).toContain('김모씨가\n서울의');
  });

  // [2026-12-26] The person's wish: no machine tells whatever engine writes. The Gemini subscription takes the same road.
  it('gives the Gemini subscription the same page, on Gemini itself', async () => {
    const { prompts, content } = await write('homefeed', {}, 'agent-gemini');
    expect(prompts[0]).toContain('[사실 — 다른 모든 규칙보다 위]');
    expect(content.headings?.[0]?.content).toBe(SPOKEN);
    expect(generateWithAgentMock.mock.calls.every((call) => call[0]?.provider === 'gemini')).toBe(true);
  });

  it('goes back to the long instruction when the setting says so', async () => {
    const { prompts } = await write('homefeed', { compactPromptMode: false });
    expect(prompts.some((prompt) => prompt.includes('[조화 절차]'))).toBe(true);
    expect(prompts.some((prompt) => prompt.includes('[사실 — 다른 모든 규칙보다 위]'))).toBe(false);
  });
});
