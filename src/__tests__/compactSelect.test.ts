import { describe, expect, it } from 'vitest';

import { buildCompactPromptFromSource, compactPromptEnabled, resolveCompactMode } from '../content/compactPrompt/compactSelect';

const source = { rawText: '허경환이 방송에서 결혼 이야기를 했습니다. '.repeat(12), title: '허경환 결혼' };
const on = { COMPACT_PROMPT: '1' } as NodeJS.ProcessEnv;
const off = { COMPACT_PROMPT: '0' } as NodeJS.ProcessEnv;
const pick = (over: object) => resolveCompactMode({ harmony: {}, provider: 'agent-claude', mode: 'homefeed', source, env: on, ...over });

describe('compactPromptEnabled', () => {
  it('lets the environment win over the setting and the setting over the default', () => {
    expect(compactPromptEnabled('homefeed', 'agent-claude', { compactPromptMode: true }, off)).toBe(false);
    expect(compactPromptEnabled('homefeed', 'agent-claude', { compactPromptMode: false }, on)).toBe(true);
    expect(compactPromptEnabled('affiliate', 'agent-claude', { compactPromptMode: true }, {})).toBe(true);
    expect(compactPromptEnabled('affiliate', 'agent-claude', { compactPromptMode: false }, {})).toBe(false);
  });
});

describe('resolveCompactMode', () => {
  it('is used for homefeed and shopping reviews of a harmony session', () => {
    expect(pick({})).toBe('homefeed');
    expect(pick({ mode: 'affiliate' })).toBe('affiliate');
    expect(pick({ mode: 'affiliate', source: { ...source, articleType: 'shopping_expert_review' } })).toBeNull();
  });

  // [2026-12-27 owner] "Every mode the same way": posts people search for, business posts and the custom mode as well.
  it('is used for every text mode, but not for photo posts', () => {
    for (const mode of ['seo', 'mate', 'business', 'custom']) {
      expect(pick({ mode })).toBe(mode);
      expect(pick({ mode, env: {} })).toBe(mode);
      expect(pick({ mode, env: {}, provider: 'agent-codex' })).toBe(mode);
      for (const notRun of ['gemini', 'openai', 'agent-gemini']) expect(pick({ mode, env: {}, provider: notRun })).toBeNull();
      expect(pick({ mode, env: {}, config: { compactPromptMode: false } })).toBeNull();
    }
    expect(pick({ mode: 'image-narrative' })).toBeNull();
    expect(pick({ mode: 'traffic-hunter' })).toBeNull();
  });

  // [2026-12-25] The owner was promised that nothing switches before it was compared side by side. The OpenAI API: homefeed only (2026-12-26). Codex: shopping as well (2026-12-31).
  it('switches over only the engines it was measured on, unless the person or the environment turns it on', () => {
    expect(pick({ env: {} })).toBe('homefeed');
    expect(pick({ env: {}, provider: 'claude' })).toBe('homefeed');
    expect(pick({ env: {}, provider: 'agent-gemini' })).toBe('homefeed');
    expect(pick({ env: {}, provider: 'gemini' })).toBeNull();
    for (const gpt of ['agent-codex', 'openai']) {
      expect(pick({ env: {}, provider: gpt })).toBe('homefeed');
      expect(pick({ env: {}, provider: gpt, mode: 'affiliate', config: { compactPromptMode: true } })).toBe('affiliate');
    }
    expect(pick({ env: {}, provider: 'agent-codex', mode: 'affiliate' })).toBe('affiliate');
    expect(pick({ env: {}, provider: 'openai', mode: 'affiliate' })).toBeNull();
    expect(pick({ provider: 'agent-codex' })).toBe('homefeed');
    expect(pick({ env: {}, config: { compactPromptMode: false } })).toBeNull();
  });

  it('keeps the long instruction without a harmony session or material', () => {
    expect(pick({ harmony: null })).toBeNull();
    expect(pick({ source: { ...source, rawText: '짧다' } })).toBeNull();
    expect(pick({ env: off })).toBeNull();
  });

  // [2026-12-27] main.ts attaches the brief to every article made from an address, so the owner's posts never got the new way.
  it('is asked before the search with thin material as well: that is what the search is for', () => {
    const args = { harmony: { mode: 'seo' }, provider: 'agent-claude', mode: 'seo', source: { rawText: '짧다' }, config: null, env: {} } as const;
    expect(resolveCompactMode(args)).toBeNull();
    expect(resolveCompactMode({ ...args, beforeStudy: true })).toBe('seo');
  });

  it('is used for an article made from an address too (the source analysis is attached to all of them)', () => {
    const fromUrl = { ...source, paraphraseUpgradeBrief: '원본 노출 분석 ...' };
    expect(pick({ env: {}, source: fromUrl })).toBe('homefeed');
    expect(pick({ env: {}, mode: 'affiliate', source: fromUrl })).toBe('affiliate');
  });
});

describe('buildCompactPromptFromSource', () => {
  it('hands the product, its price and reviews to the shopping instruction', () => {
    const prompt = buildCompactPromptFromSource(
      { ...source, title: '도씨 커플 잠옷', productSpec: '실크핏 원단', productReviews: ['바지가 길었어요'] },
      'affiliate', { keyword: '커플 겨울 잠옷', price: '23,900원' },
    );
    for (const part of ['도씨 커플 잠옷', '23,900원', '실크핏 원단', '바지가 길었어요', '커플 겨울 잠옷']) expect(prompt).toContain(part);
  });

  it('does not repeat a title that is only the keyword, and passes on what went wrong last time', () => {
    const prompt = buildCompactPromptFromSource(source, 'homefeed', { keyword: '허경환 결혼', retryInstruction: '소제목이 비었다' });
    expect(prompt).toContain('소제목이 비었다');
    expect(prompt).not.toContain('원래 제목');
  });

  // [2026-12-26 review] The one-page instruction had dropped these three choices of the person.
  it('passes on the rest of the keyword box and the picked category', () => {
    const prompt = buildCompactPromptFromSource({ ...source, categoryHint: '연예', metadata: { keywords: ['허경환 결혼', '허경환 나이', ' ', '허경환 결혼'] } }, 'homefeed', { keyword: '허경환 결혼' });
    expect(prompt).toContain('[같이 찾는 말] 허경환 나이\n');
    expect(prompt).toContain('[블로그 카테고리] 연예');
    expect(buildCompactPromptFromSource(source, 'homefeed', { keyword: '허경환 결혼' })).not.toMatch(/같이 찾는 말|블로그 카테고리/);
  });

  it('asks for the fact table in shopping posts unless the person turned it off', () => {
    expect(buildCompactPromptFromSource(source, 'affiliate', {})).toContain('"summaryTable"');
    expect(buildCompactPromptFromSource({ ...source, includeSummaryTable: false }, 'affiliate', {})).not.toContain('summaryTable');
    expect(buildCompactPromptFromSource(source, 'homefeed', {})).not.toContain('summaryTable');
  });
});
