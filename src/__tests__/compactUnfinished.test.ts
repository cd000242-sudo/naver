import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const loadConfigMock = vi.hoisted(() => vi.fn());
const generateWithAgentMock = vi.hoisted(() => vi.fn());
vi.mock('../configManager.js', async (importOriginal) => ({ ...(await importOriginal<typeof import('../configManager.js')>()), loadConfig: loadConfigMock }));
vi.mock('../runtime/adaptiveLimiter', () => ({ globalLimiter: { acquire: vi.fn().mockResolvedValue(vi.fn()) } }));
vi.mock('../agentCli/index.js', () => ({ generateWithAgent: generateWithAgentMock }));

import { finishDraftOnce, missingArticleParts } from '../content/compactPrompt/compactUnfinished';
import { generateStructuredContent, type ContentSource } from '../contentGenerator';

const section = (title: string) => ({ title, content: `${title} 이야기를\n짧게 적었어요`, keywords: ['차'], imagePrompt: 'p', evidence: [] });
const WHOLE = {
  selectedTitle: '방전된 아침에 꺼낼 점프스타터',
  titleCandidates: [{ text: '방전된 아침에 꺼낼 점프스타터', whyClick: 'w' }],
  introduction: '틱틱 소리만 나던 아침이요',
  headings: [section('옆 차 없이 거는 시동'), section('보조배터리로 쓰는 날'), section('어떤 차에 맞을까')],
  conclusion: '트렁크를 먼저 열면 됩니다',
  hashtags: ['점프스타터'], category: '자동차',
};
/** What the engine really sent on 2026-12-25: one section, then the object was closed. */
const STUB = { ...WHOLE, headings: [section('옆 차 없이 거는 시동')], conclusion: undefined };

describe('missingArticleParts', () => {
  it('is empty for a whole article, even a short one with two sections', () => {
    expect(missingArticleParts(WHOLE)).toEqual([]);
    expect(missingArticleParts({ ...WHOLE, headings: WHOLE.headings.slice(0, 2) })).toEqual([]);
  });

  it('three sections and the keys after the ending mean it ends inside its last section', () => {
    const three = { ...WHOLE, headings: [section('하나'), section('둘'), section('셋')], conclusion: '' };
    expect(missingArticleParts(three)).toEqual([]);
    expect(missingArticleParts({ ...three, hashtags: undefined })).toEqual(['맺음말']);
    expect(missingArticleParts({ ...three, headings: three.headings.slice(0, 2) })).toEqual(['맺음말']);
  });

  it('names what an article cut short does not have', () => {
    expect(missingArticleParts(STUB)).toEqual(['소제목', '맺음말']);
    expect(missingArticleParts({ ...WHOLE, introduction: ' ' })).toEqual(['도입']);
    expect(missingArticleParts(null)).toEqual(['도입', '소제목', '맺음말']);
  });
});

describe('finishDraftOnce', () => {
  it('does not ask again for a whole article', async () => {
    const ask = vi.fn();
    expect(await finishDraftOnce(() => WHOLE, ask)).toBe(WHOLE);
    expect(ask).not.toHaveBeenCalled();
  });

  it('asks once and takes the whole article', async () => {
    const ask = vi.fn().mockResolvedValue(WHOLE);
    expect(await finishDraftOnce(() => STUB, ask)).toBe(WHOLE);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('asks once when the answer cannot be read at all', async () => {
    const broken = () => { throw new Error('JSON 파싱 실패'); };
    const ask = vi.fn().mockResolvedValue(WHOLE);
    expect(await finishDraftOnce(broken, ask)).toBe(WHOLE);
    expect(ask).toHaveBeenCalledTimes(1);
    await expect(finishDraftOnce(broken, async () => { throw new Error('한도'); })).rejects.toThrow('한도');
  });

  it('keeps the first draft when the second is no better or fails', async () => {
    expect(await finishDraftOnce(() => STUB, async () => ({ ...STUB, introduction: '' }))).toBe(STUB);
    expect(await finishDraftOnce(() => STUB, async () => { throw new Error('한도'); })).toBe(STUB);
  });

  it('passes a stop by the user on', async () => {
    const stopped = new AbortController();
    stopped.abort();
    await expect(finishDraftOnce(() => STUB, async () => { throw new Error('중지'); }, stopped.signal)).rejects.toThrow('중지');
  });
});

describe('article cut short, end to end (mocked agent CLI)', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'bln-unfinished-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  beforeEach(() => {
    process.env.GENERATION_RUNS_DIR = dir;
    loadConfigMock.mockReset().mockResolvedValue({});
  });

  it('gets the whole article from the same engine before anything else runs', async () => {
    generateWithAgentMock.mockReset()
      .mockResolvedValueOnce({ text: JSON.stringify(STUB), durationMs: 5 })
      .mockResolvedValue({ text: JSON.stringify(WHOLE), durationMs: 5 });
    const content = await generateStructuredContent(
      { sourceType: 'custom_text', rawText: '방전된 차에 옆 차 없이 시동을 거는 점프스타터입니다. 12V 차량 전용입니다.\n'.repeat(8), contentMode: 'affiliate', generator: 'agent-claude', agentHarmony: true } as ContentSource,
      { provider: 'agent-claude' } as never,
    );
    expect(content.headings).toHaveLength(3);
    expect(content.conclusion).toContain('트렁크');
    const [first, second] = generateWithAgentMock.mock.calls.map((call) => call[0]);
    expect(second.prompt).toBe(first.prompt);
    expect(second.provider).toBe(first.provider);
  });
});
