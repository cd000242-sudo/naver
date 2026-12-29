import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { resolveLewordGenerationKeyword } from '../contentRequestSections.js';

const keyword = '나솔사계 18기 영식 소방관도 떴다';
const brief = (subject: string) => `LEWORD 글쓰기 자료 · 제목과 본문\n\n핵심 주제 — ${subject}\n\n우선 검토할 제목 — 영수의 사전 인터뷰`;
const request = brief('나솔 35기 직업');
const dialogs = (yes = true) => ({ confirm: vi.fn(() => yes), alert: vi.fn() });

describe('manual keyword research and LEWORD brief', () => {
  it('offers to research the actual brief before generating from conflicting cohorts', () => {
    const ui = dialogs();
    expect(resolveLewordGenerationKeyword(keyword, request, false, ui)).toBe('나솔 35기 직업');
    expect(ui.confirm).toHaveBeenCalledWith(expect.stringContaining(keyword));
    expect(ui.confirm).toHaveBeenCalledWith(expect.stringContaining('나솔 35기 직업'));
    expect(ui.alert).not.toHaveBeenCalled();
  });

  it('does not proceed on cancel or silently replace a title or title prefix', () => {
    const ui = dialogs(false);
    expect(resolveLewordGenerationKeyword(keyword, request, false, ui)).toBeNull();
    expect(resolveLewordGenerationKeyword(keyword, request, true, ui)).toBeNull();
    expect(ui.confirm).toHaveBeenCalledTimes(1);
    expect(ui.alert).toHaveBeenCalledWith(expect.stringContaining('제목'));
  });

  it.each([
    [keyword, undefined],
    [keyword, '핵심 주제 — 나솔 35기 직업'],
    [keyword, brief('나솔 18기 직업')],
    [keyword, brief('나솔 35기 18기 비교')],
    ['나솔 18기와 35기 비교', request],
    ['나솔 18기 / 35기 비교', request],
    ['나솔 18기, 35기', request],
    ['나솔 18기준', request],
    [keyword, brief('나솔 35기, 다른 주제')],
    [keyword, brief('나솔 35기 <img>')],
    [keyword, request + '\n' + brief('나솔 36기')],
    [keyword, '[DAILY HOMEFEED EDITORIAL]\n' + request],
  ])('does not interfere with ordinary or ambiguous requests %s %s', (raw, prompt) => {
    const ui = dialogs();
    expect(resolveLewordGenerationKeyword(raw, prompt, false, ui)).toBe(raw);
    expect(ui.confirm).not.toHaveBeenCalled();
    expect(ui.alert).not.toHaveBeenCalled();
  });

  it('checks only interactive generation before clearing existing drafts and keeps the captured request during research', () => {
    const source = readFileSync(new URL('../renderer/modules/contentGeneration.ts', import.meta.url), 'utf8');
    const body = source.slice(source.indexOf('export async function generateContentFromKeywords'));
    const preflight = body.slice(0, body.indexOf('clearSemiAutoFieldsBeforeGeneration();'));
    expect(preflight).toMatch(/if \(!suppressModal\) \{[\s\S]+resolveLewordGenerationKeyword/);
    expect(preflight).toContain('customPrompt: readCustomPromptFromUi()');
    expect(preflight).toContain('const manualTitleOverride = readManualTitleOverrideForContent(contentMode)');
    expect(preflight).toContain('!!manualTitleOverride');
    expect(preflight).toContain('if (resolvedKeyword === null)');
    expect(body).toContain('...promptSnapshot,');
    // [2026-12-29] A finished title from 「오늘의 홈판」 in the keyword box is researched by the word behind it; anything else goes as typed.
    expect(body).toContain('normalizeKeywordsForGeneration(title, todayHomeSearchWord(keywords) || keywords)');
  });
});
