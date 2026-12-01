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

describe('article body style (2026-11-29 reference-post format)', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('defaults to mix (2026-12-01); only an explicit modern/classic pins one format', () => {
    expect(normalizeBodyStyleSetting(undefined)).toBe('mix');
    expect(normalizeBodyStyleSetting(null)).toBe('mix');
    expect(normalizeBodyStyleSetting('')).toBe('mix');
    expect(normalizeBodyStyleSetting('mix')).toBe('mix');
    expect(normalizeBodyStyleSetting(' MIX ')).toBe('mix');
    expect(normalizeBodyStyleSetting('modern')).toBe('modern');
    expect(normalizeBodyStyleSetting(' Classic ')).toBe('classic');
    expect(normalizeBodyStyleSetting('anything-else')).toBe('mix');
    expect(normalizeBodyStyleSetting(1)).toBe('mix');
  });

  it('keeps shopping (affiliate) posts on the old format regardless of the setting, without rolling', () => {
    const random = vi.fn(() => 0.1);
    for (const setting of [undefined, 'mix', 'modern', 'classic']) {
      expect(resolveArticleBodyStyle({ contentMode: 'affiliate', setting, random })).toBe('classic');
      expect(resolveArticleBodyStyle({ contentMode: 'seo', affiliateLink: 'https://naver.me/x', setting, random })).toBe('classic');
    }
    expect(random).not.toHaveBeenCalled();
  });

  it('a pinned setting wins and never rolls', () => {
    const random = vi.fn(() => 0.9);
    expect(resolveArticleBodyStyle({ contentMode: 'homefeed', setting: 'modern', random })).toBe('modern');
    expect(resolveArticleBodyStyle({ contentMode: 'homefeed', setting: 'classic', random })).toBe('classic');
    expect(random).not.toHaveBeenCalled();
  });

  it('mix picks one of the two formats from the roll (below 0.5 new, 0.5 and above old); a broken roll falls back to new', () => {
    const pick = (roll: number, setting: unknown = 'mix') =>
      resolveArticleBodyStyle({ contentMode: 'homefeed', setting, random: () => roll });
    expect(pick(0)).toBe('modern');
    expect(pick(0.4999)).toBe('modern');
    expect(pick(0.5)).toBe('classic');
    expect(pick(0.9999)).toBe('classic');
    expect(pick(Number.NaN)).toBe('modern');
    expect(pick(0.9, undefined)).toBe('classic');
    expect(pick(0.1, 'garbage')).toBe('modern');
  });

  it('mix is half and half over an even spread of rolls', () => {
    let modern = 0;
    for (let i = 0; i < 1000; i += 1) {
      if (resolveArticleBodyStyle({ contentMode: 'homefeed', setting: 'mix', random: () => i / 1000 }) === 'modern') modern += 1;
    }
    expect(modern).toBe(500);
  });

  it('rolls once per post with Math.random by default and keeps that pick to the end of the post', () => {
    const roll = vi.spyOn(Math, 'random').mockReturnValue(0.75);
    let state = createArticleFormatState({ contentMode: 'homefeed', setting: 'mix', structured: { primaryKeyword: '수비상' }, title: 't' });
    expect(roll).toHaveBeenCalledTimes(1);
    expect(state.style).toBe('classic');
    expect(state.pickedFromMix).toBe(true);
    roll.mockReturnValue(0.1);
    state = consumeRichUsage(state, { emphasisCount: 1, keywordBoldCount: 1 });
    state = consumePullQuote(state);
    state = withFormatStage(withFormatStage(state, 'conclusion'), 'body');
    expect(state.style).toBe('classic');
    expect(state.pickedFromMix).toBe(true);
    expect(roll).toHaveBeenCalledTimes(1);
  });

  it('a pinned or shopping post is not marked as picked from mix', () => {
    const random = () => 0.1;
    expect(createArticleFormatState({ contentMode: 'homefeed', setting: 'modern', random }).pickedFromMix).toBe(false);
    expect(createArticleFormatState({ contentMode: 'affiliate', setting: 'mix', random }).pickedFromMix).toBe(false);
    expect(createArticleFormatState({ contentMode: 'homefeed', setting: 'mix', random }).pickedFromMix).toBe(true);
  });

  it('maps the config value onto the env key the automation reads', () => {
    expect(BODY_STYLE_ENV_KEY).toBe('BLN_BODY_STYLE');
    expect(bodyStyleEnvValue({ bodyStyle: 'classic' })).toBe('classic');
    expect(bodyStyleEnvValue({ bodyStyle: 'modern' })).toBe('modern');
    expect(bodyStyleEnvValue({ bodyStyle: 'mix' })).toBe('mix');
    expect(bodyStyleEnvValue({})).toBe('mix');
    expect(bodyStyleEnvValue(undefined)).toBe('mix');
    expect(bodyStyleEnvValue({ bodyStyle: 'garbage' })).toBe('mix');
  });

  it('logs the chosen format and says when mix picked it', () => {
    const NEW = '🎨 글 서식: 새 서식(색 소제목 · 따옴표 인용구 · 색 강조)';
    const OLD = '🎨 글 서식: 기존 서식(인용구 소제목 · 형광펜)';
    const state = (contentMode: string, setting: string, roll = 0.1) =>
      createArticleFormatState({ contentMode, setting, random: () => roll });
    expect(describeArticleFormat(state('homefeed', 'modern'))).toBe(NEW);
    expect(describeArticleFormat(state('homefeed', 'classic'))).toBe(OLD);
    expect(describeArticleFormat(state('homefeed', 'mix', 0.1))).toBe(`${NEW} — 섞기에서 고름`);
    expect(describeArticleFormat(state('homefeed', 'mix', 0.9))).toBe(`${OLD} — 섞기에서 고름`);
    expect(describeArticleFormat(state('affiliate', 'mix', 0.1))).toBe(OLD);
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

  it('builds a per-post budget and hands out at most one emphasis/keyword bold per paste', () => {
    const state = createArticleFormatState({ contentMode: 'homefeed', setting: 'modern', structured: { primaryKeyword: '수비상' }, title: 't' });
    expect(state.style).toBe('modern');
    const format = modernRichFormatFor(state);
    expect(format).toEqual({
      accentColor: MODERN_ACCENT_COLOR,
      keyword: '수비상',
      emphasisLimit: 1,
      keywordBoldLimit: 1,
      closingQuestion: false,
    });
  });

  it('returns no modern format for classic posts', () => {
    const state = createArticleFormatState({ contentMode: 'affiliate', structured: {}, title: 't' });
    expect(modernRichFormatFor(state)).toBeNull();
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

  it('turns the closing question on only in the conclusion stage', () => {
    const state = createArticleFormatState({ contentMode: 'homefeed', setting: 'modern', structured: {}, title: 't' });
    expect(modernRichFormatFor(withFormatStage(state, 'conclusion'))?.closingQuestion).toBe(true);
    expect(modernRichFormatFor(withFormatStage(state, 'body'))?.closingQuestion).toBe(false);
  });
});
