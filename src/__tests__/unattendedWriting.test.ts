// Daily and multi-account posts are written like the ones made with the button (2026-12-26).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compactToneLine } from '../content/compactPrompt/compactVoiceRules';
import { writesLikeTheButton } from '../content/compactPrompt/unattendedWriting';

const source = (contentMode: string) => ({ contentMode, rawText: '자료 문장이 이어집니다. '.repeat(30) });

describe('writesLikeTheButton', () => {
  it('is on for every text mode of the engines it was measured on only', () => {
    expect(writesLikeTheButton(source('homefeed'), 'agent-claude', {}, {})).toBe(true);
    expect(writesLikeTheButton(source('affiliate'), 'claude', {}, {})).toBe(true);
    for (const mode of ['seo', 'mate', 'business', 'custom']) {
      expect(writesLikeTheButton(source(mode), 'agent-claude', {}, {})).toBe(true);
      expect(writesLikeTheButton({ ...source(mode), rawText: '' }, 'agent-codex', {}, {})).toBe(true);
      expect(writesLikeTheButton(source(mode), 'openai', {}, {})).toBe(false);
    }
    expect(writesLikeTheButton(source('homefeed'), 'agent-gemini', {}, {})).toBe(true);
    expect(writesLikeTheButton(source('homefeed'), 'agent-codex', {}, {})).toBe(true);
    expect(writesLikeTheButton(source('homefeed'), 'openai', {}, {})).toBe(true);
    expect(writesLikeTheButton(source('affiliate'), 'agent-codex', {}, {})).toBe(false);
    expect(writesLikeTheButton(source('affiliate'), 'openai', {}, {})).toBe(false);
    expect(writesLikeTheButton(source('homefeed'), 'gemini', {}, {})).toBe(false);
  });
  it('follows the settings of the person', () => {
    expect(writesLikeTheButton(source('homefeed'), 'agent-claude', { compactPromptMode: false }, {})).toBe(false);
    expect(writesLikeTheButton(source('homefeed'), 'agent-claude', { agentHarmonyMode: false }, {})).toBe(false);
  });
  it('is wired into the unattended path before the article is written', () => {
    const main = readFileSync('src/main.ts', 'utf8');
    const at = main.indexOf('if (writesLikeTheButton(source,');
    expect(at).toBeGreaterThan(0);
    expect(main.slice(at, at + 400)).toContain('const generate = async (generationSource: any)');
  });
});

describe('tones on the screen', () => {
  it('all say something to the writer, except the friendly default', () => {
    const page = readFileSync('public/index.html', 'utf8');
    const select = page.slice(page.indexOf('id="unified-tone-style"'));
    const tones = [...select.slice(0, select.indexOf('</select>')).matchAll(/<option value="([a-z_]+)"/g)].map((m) => String(m[1]));
    expect(tones.length).toBeGreaterThan(8);
    expect(tones.filter((tone) => tone !== 'friendly' && !compactToneLine(tone))).toEqual([]);
  });
});
