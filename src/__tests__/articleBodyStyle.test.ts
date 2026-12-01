import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BODY_STYLE_ENV_KEY,
  MODERN_ACCENT_COLOR,
  bodyStyleEnvValue,
  consumePullQuote,
  consumeRichUsage,
  createArticleFormatState,
  describeArticleFormat,
  modernRichFormatFor,
  normalizeBodyStyleSetting,
  resolveArticleBodyStyle,
  resolvePrimaryKeyword,
  withFormatStage,
} from '../automation/articleBodyStyle';

describe('article body style (recommended by default since 2026-12-01)', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('defaults to recommended; only an explicit modern/classic pins one of the older formats', () => {
    expect(normalizeBodyStyleSetting(undefined)).toBe('recommended');
    expect(normalizeBodyStyleSetting(null)).toBe('recommended');
    expect(normalizeBodyStyleSetting('')).toBe('recommended');
    expect(normalizeBodyStyleSetting('recommended')).toBe('recommended');
    expect(normalizeBodyStyleSetting(' RECOMMENDED ')).toBe('recommended');
    expect(normalizeBodyStyleSetting('modern')).toBe('modern');
    expect(normalizeBodyStyleSetting(' Classic ')).toBe('classic');
  });

  it('reads the retired mix value, an unknown value and a non-string as recommended', () => {
    expect(normalizeBodyStyleSetting('mix')).toBe('recommended');
    expect(normalizeBodyStyleSetting(' MIX ')).toBe('recommended');
    expect(normalizeBodyStyleSetting('anything-else')).toBe('recommended');
    expect(normalizeBodyStyleSetting(1)).toBe('recommended');
    expect(normalizeBodyStyleSetting({})).toBe('recommended');
  });

  it('keeps shopping (affiliate) posts on the old format regardless of the setting', () => {
    for (const setting of [undefined, 'mix', 'recommended', 'modern', 'classic']) {
      expect(resolveArticleBodyStyle({ contentMode: 'affiliate', setting })).toBe('classic');
      expect(resolveArticleBodyStyle({ contentMode: 'seo', affiliateLink: 'https://naver.me/x', setting })).toBe('classic');
    }
  });

  it('a normal post follows the setting', () => {
    expect(resolveArticleBodyStyle({ contentMode: 'homefeed' })).toBe('recommended');
    expect(resolveArticleBodyStyle({ contentMode: 'homefeed', setting: 'mix' })).toBe('recommended');
    expect(resolveArticleBodyStyle({ contentMode: 'homefeed', setting: 'modern' })).toBe('modern');
    expect(resolveArticleBodyStyle({ contentMode: 'homefeed', setting: 'classic' })).toBe('classic');
  });

  it('never rolls a random format any more', () => {
    const roll = vi.spyOn(Math, 'random');
    for (const setting of [undefined, 'mix', 'recommended', 'modern', 'classic']) {
      createArticleFormatState({ contentMode: 'homefeed', setting, structured: {}, title: 't' });
    }
    expect(roll).not.toHaveBeenCalled();
  });

  it('maps the config value onto the env key the automation reads', () => {
    expect(BODY_STYLE_ENV_KEY).toBe('BLN_BODY_STYLE');
    expect(bodyStyleEnvValue({ bodyStyle: 'classic' })).toBe('classic');
    expect(bodyStyleEnvValue({ bodyStyle: 'modern' })).toBe('modern');
    expect(bodyStyleEnvValue({ bodyStyle: 'recommended' })).toBe('recommended');
    expect(bodyStyleEnvValue({ bodyStyle: 'mix' })).toBe('recommended');
    expect(bodyStyleEnvValue({})).toBe('recommended');
    expect(bodyStyleEnvValue(undefined)).toBe('recommended');
    expect(bodyStyleEnvValue({ bodyStyle: 'garbage' })).toBe('recommended');
  });

  it('logs the chosen format; the recommended line shows what the profile switches on and off', () => {
    const RECOMMENDED = '🎨 글 서식: 추천 서식(인용구 소제목 · 강조 없음 · 구분선 없음 · 본문 16)';
    const NEW = '🎨 글 서식: 새 서식(색 소제목 · 따옴표 인용구 · 색 강조)';
    const OLD = '🎨 글 서식: 기존 서식(인용구 소제목 · 형광펜)';
    const state = (contentMode: string, setting?: string) => createArticleFormatState({ contentMode, setting });
    expect(describeArticleFormat(state('homefeed'))).toBe(RECOMMENDED);
    expect(describeArticleFormat(state('homefeed', 'mix'))).toBe(RECOMMENDED);
    expect(describeArticleFormat(state('homefeed', 'modern'))).toBe(NEW);
    expect(describeArticleFormat(state('homefeed', 'classic'))).toBe(OLD);
    expect(describeArticleFormat(state('affiliate'))).toBe(OLD);
  });

  it('reads the primary keyword from the embedded policy context, never a whole title', () => {
    const structured = { contentPolicyContext: { input: { primary_keyword: 'SES 슈 외모 변화' } } };
    expect(resolvePrimaryKeyword(structured, '민낯 공개한 슈')).toBe('SES 슈 외모 변화');
    const tracking = { contentPolicyContext: { trackingKeyword: { value: '김도영 수비', source: 'auto-volume' } } };
    expect(resolvePrimaryKeyword(tracking, '제목')).toBe('김도영 수비');
    const titleOnly = { contentPolicyContext: { input: { primary_keyword: 'MVP보다 만족한 건 수비상' } } };
    expect(resolvePrimaryKeyword(titleOnly, 'MVP보다 만족한 건 수비상')).toBe('');
    expect(resolvePrimaryKeyword({ primaryKeyword: '가'.repeat(30) }, '')).toBe('');
    expect(resolvePrimaryKeyword(null, '')).toBe('');
  });

  it('builds a per-post budget and hands out at most one emphasis/keyword bold per paste (new format)', () => {
    const state = createArticleFormatState({ contentMode: 'homefeed', setting: 'modern', structured: { primaryKeyword: '수비상' }, title: 't' });
    expect(state.style).toBe('modern');
    expect(modernRichFormatFor(state)).toEqual({
      accentColor: MODERN_ACCENT_COLOR,
      keyword: '수비상',
      emphasisLimit: 1,
      keywordBoldLimit: 1,
      closingQuestion: false,
    });
  });

  it('returns no modern format for classic posts and for the recommended format today', () => {
    expect(modernRichFormatFor(createArticleFormatState({ contentMode: 'affiliate', structured: {}, title: 't' }))).toBeNull();
    expect(modernRichFormatFor(createArticleFormatState({ contentMode: 'homefeed', setting: 'classic' }))).toBeNull();
    expect(modernRichFormatFor(createArticleFormatState({ contentMode: 'homefeed' }))).toBeNull();
  });

  it('consumes budgets immutably and stops at zero', () => {
    const start = createArticleFormatState({ contentMode: 'homefeed', setting: 'modern', structured: {}, title: 't' });
    let state = start;
    for (let i = 0; i < 10; i += 1) state = consumeRichUsage(state, { emphasisCount: 1, keywordBoldCount: 1 });
    expect(start.emphasisLeft).toBe(4);
    expect(state.emphasisLeft).toBe(0);
    expect(state.keywordBoldLeft).toBe(0);
    expect(modernRichFormatFor(state)).toMatchObject({ emphasisLimit: 0, keywordBoldLimit: 0 });
    const quoted = consumePullQuote(consumePullQuote(consumePullQuote(start)));
    expect(quoted.pullQuoteLeft).toBe(0);
    expect(start.pullQuoteLeft).toBe(2);
  });

  it('turns the closing question on only in the conclusion stage (new format)', () => {
    const state = createArticleFormatState({ contentMode: 'homefeed', setting: 'modern', structured: {}, title: 't' });
    expect(modernRichFormatFor(withFormatStage(state, 'conclusion'))?.closingQuestion).toBe(true);
    expect(modernRichFormatFor(withFormatStage(state, 'body'))?.closingQuestion).toBe(false);
  });
});
