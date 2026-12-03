import { describe, expect, it, vi } from 'vitest';
vi.mock('../automation/richTextPaste.js', async (original) => ({
  ...await original<typeof import('../automation/richTextPaste.js')>(),
  pasteRichHtmlAtCursor: vi.fn(),
}));
import { BODY_EMPHASIS_ENV_KEY, bodyEmphasisEnvValue, consumeRichUsage, createArticleFormatState, describeArticleFormat, normalizeBodyEmphasis, richPasteOptionsFor } from '../automation/articleBodyStyle.js';
import { RECOMMENDED_FORMAT_PROFILE } from '../automation/recommendedFormatProfile.js';
import { buildMobileRichHtml, pasteRichHtmlAtCursor, pickSoftHighlightTheme } from '../automation/richTextPaste.js';
import { typeBodyWithRetry } from '../automation/editorHelpers.js';

const body = '전문가는 관리가 중요하다고 강조했습니다. 올해 지원금은 30만원으로 정해졌습니다.\n\n신청 전 반드시 대상 조건과 접수 기간을 확인해야 합니다.';
const theme = pickSoftHighlightTheme(() => 0);
const stateFor = (emphasisSetting: unknown, setting = 'recommended') => createArticleFormatState({
  setting, emphasisSetting, profile: RECOMMENDED_FORMAT_PROFILE, structured: { primaryKeyword: '지원금' },
});
const render = (state: ReturnType<typeof stateFor>, text = body) => buildMobileRichHtml(text, { ...richPasteOptionsFor(state), highlightTheme: theme });

describe('independent body emphasis preference', () => {
  it('defaults configuration to important and rejects unsupported values safely', () => {
    expect(BODY_EMPHASIS_ENV_KEY).toBe('BLN_BODY_EMPHASIS');
    for (const value of [undefined, null, '', 'invalid', {}, false]) expect(normalizeBodyEmphasis(value)).toBe('important');
    expect(normalizeBodyEmphasis(' PROFILE ')).toBe('profile');
    expect(bodyEmphasisEnvValue({ bodyEmphasis: 'none' })).toBe('none');
    expect(bodyEmphasisEnvValue({})).toBe('important');
  });
  it('important overrides a none recommendation without changing profile or typography', () => {
    const state = stateFor('important');
    expect(state.plan).toMatchObject({ emphasis: 'highlight', bodyFontSize: 16, bodyTextColor: 'default', divider: false, subheading: 'quotation-line' });
    expect(RECOMMENDED_FORMAT_PROFILE.emphasis).toBe('none');
    expect(render(state).html).toContain(theme.background);
    expect(render(state).html).toContain('font-weight:700');
    expect(render(state).highlightCount).toBe(1);
  });
  it('spreads automatic highlighting over four successful pastes without changing text', () => {
    let state = stateFor('important');
    const original = state;
    for (let index = 0; index < 4; index++) {
      const rich = render(state);
      expect(rich.highlightCount).toBe(1);
      expect(rich.plainText).toBe(render(stateFor('none')).plainText);
      state = consumeRichUsage(state, { emphasisCount: rich.highlightCount });
    }
    expect(original.emphasisLeft).toBe(4);
    expect(render(state).highlightCount).toBe(0);
  });
  it.each(['classic', 'modern', 'recommended'])('none disables automatic emphasis in %s but preserves author bold', (setting) => {
    const rich = render(stateFor('none', setting), `${body}\n\n**직접 강조한 문구**는 유지합니다.`);
    expect(rich.highlightCount).toBe(0);
    expect(rich.html).not.toContain(theme.background);
    expect(rich.html).toContain('<strong>직접 강조한 문구</strong>');
    expect(rich.keywordBoldCount ?? 0).toBe(0);
  });
  it.each(['classic', 'modern', 'recommended'])('profile preserves existing %s formatting', (setting) => {
    expect(richPasteOptionsFor(stateFor('profile', setting))).toEqual(richPasteOptionsFor(createArticleFormatState({ setting, structured: { primaryKeyword: '지원금' } })));
  });
  it.each(['classic', 'modern', 'recommended'])('logs the actual override before the %s style label', (setting) => {
    expect(describeArticleFormat(stateFor('important', setting))).toBe('🎨 글 서식: 중요 문장 강조(굵게·형광펜, 글당 최대 4곳)');
    expect(describeArticleFormat(stateFor('none', setting))).toBe('🎨 글 서식: 자동 강조 없음(직접 지정한 굵게는 유지)');
    expect(describeArticleFormat(stateFor('profile', setting))).toBe(describeArticleFormat(createArticleFormatState({ setting })));
  });
});

function harness(emphasis = 'important', setting = 'recommended') {
  const self = {
    __articleFormat: stateFor(emphasis, setting), log: vi.fn(), retry: async (fn: () => Promise<unknown>) => fn(),
    delay: async () => undefined, DELAYS: { SHORT: 0, MEDIUM: 0 },
    setFontSize: async () => undefined, setBold: async () => undefined, verifyContentInDOM: async () => true,
  };
  const frame = { evaluate: async () => '' };
  const page = { keyboard: { press: async () => undefined } };
  return { self, frame, page };
}
describe('body writer commits emphasis usage only after a successful paste', () => {
  it.each([['important', 'recommended'], ['profile', 'modern']])('does not consume %s / %s budget for failed paste', async (mode, setting) => {
    const { self, frame, page } = harness(mode, setting);
    vi.mocked(pasteRichHtmlAtCursor).mockResolvedValue({ ok: false, safeToFallback: false, reason: 'unverified' } as never);
    await expect(typeBodyWithRetry(self, frame as never, page as never, body)).rejects.toThrow('EDITOR_PARTIAL_INSERT_UNRECOVERED');
    expect(self.__articleFormat.emphasisLeft).toBe(4);
  });
  it('uses the real HTML builder and decrements important emphasis after success', async () => {
    const { self, frame, page } = harness();
    vi.mocked(pasteRichHtmlAtCursor).mockImplementation(async (_page, _frame, html) => {
      expect(self.__articleFormat.emphasisLeft).toBe(4);
      expect(html).toContain('font-weight:700');
      return { ok: true, beforeTables: 0, afterTables: 0 } as never;
    });
    await typeBodyWithRetry(self, frame as never, page as never, body);
    expect(self.__articleFormat.emphasisLeft).toBe(3);
  });
});
