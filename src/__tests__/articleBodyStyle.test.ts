import { describe, expect, it } from 'vitest';
import {
  BODY_STYLE_ENV_KEY,
  MODERN_ACCENT_COLOR,
  bodyStyleEnvValue,
  consumePullQuote,
  consumeRichUsage,
  createArticleFormatState,
  modernRichFormatFor,
  normalizeBodyStyleSetting,
  resolveArticleBodyStyle,
  resolvePrimaryKeyword,
  withFormatStage,
} from '../automation/articleBodyStyle';

describe('article body style (2026-11-29 reference-post format)', () => {
  it('defaults to the previous format until the new one is confirmed in the real editor; only an explicit "modern" turns it on', () => {
    expect(normalizeBodyStyleSetting(undefined)).toBe('classic');
    expect(normalizeBodyStyleSetting('')).toBe('classic');
    expect(normalizeBodyStyleSetting(' Modern ')).toBe('modern');
    expect(normalizeBodyStyleSetting('classic')).toBe('classic');
    expect(normalizeBodyStyleSetting('anything-else')).toBe('classic');
  });

  it('keeps shopping (affiliate) posts on the old format regardless of the setting', () => {
    expect(resolveArticleBodyStyle({ contentMode: 'affiliate' })).toBe('classic');
    expect(resolveArticleBodyStyle({ contentMode: 'seo', affiliateLink: 'https://naver.me/x' })).toBe('classic');
    expect(resolveArticleBodyStyle({ contentMode: 'homefeed' })).toBe('classic');
    expect(resolveArticleBodyStyle({ contentMode: 'homefeed', setting: 'modern' })).toBe('modern');
  });

  it('maps the config value onto the env key the automation reads', () => {
    expect(BODY_STYLE_ENV_KEY).toBe('BLN_BODY_STYLE');
    expect(bodyStyleEnvValue({ bodyStyle: 'classic' })).toBe('classic');
    expect(bodyStyleEnvValue({})).toBe('classic');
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
