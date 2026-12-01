import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  RECOMMENDED_FORMAT_PROFILE,
  type RecommendedFormatProfile,
} from '../automation/recommendedFormatProfile';
import {
  bodyFontSizeFor,
  createArticleFormatState,
  dividerEnabledFor,
  planFromProfile,
  subheadingQuotationStyleFor,
} from '../automation/articleBodyStyle';

const withProfile = (changes: Partial<RecommendedFormatProfile>): RecommendedFormatProfile => ({
  ...RECOMMENDED_FORMAT_PROFILE,
  ...changes,
});

describe('recommended format profile (2026-12-01 home-feed measurement)', () => {
  it('holds the values most home-feed posts use today, in one frozen constant', () => {
    expect(RECOMMENDED_FORMAT_PROFILE).toMatchObject({
      subheading: 'quotation-line',
      emphasis: 'none',
      divider: false,
      closingQuestionColor: false,
      pullQuote: false,
    });
    expect(Object.isFrozen(RECOMMENDED_FORMAT_PROFILE)).toBe(true);
  });

  it('records the measurement date and sample sizes next to the values', () => {
    expect(RECOMMENDED_FORMAT_PROFILE.measuredOn).toBe('2026-12-01');
    expect(RECOMMENDED_FORMAT_PROFILE.sampleSize.last3Days).toBeGreaterThan(0);
    expect(RECOMMENDED_FORMAT_PROFILE.sampleSize.last7Days).toBeGreaterThanOrEqual(RECOMMENDED_FORMAT_PROFILE.sampleSize.last3Days);
  });

  it('records alignment only; the body font size is applied (2026-12-01 사장님 "텍스트 크기도 16으로")', () => {
    expect(RECOMMENDED_FORMAT_PROFILE.alignment).toBe('left');
    expect(RECOMMENDED_FORMAT_PROFILE.bodyFontSize).toBe(16);
    const plan = createArticleFormatState({ contentMode: 'homefeed' }).plan;
    expect(plan).not.toHaveProperty('alignment');
    expect(plan.bodyFontSize).toBe(16);
    expect(bodyFontSizeFor(createArticleFormatState({ contentMode: 'homefeed' }))).toBe(16);
  });

  it('keeps 19 for the classic and new formats, shopping posts and a missing state', () => {
    expect(bodyFontSizeFor(createArticleFormatState({ contentMode: 'homefeed', setting: 'classic' }))).toBe(19);
    expect(bodyFontSizeFor(createArticleFormatState({ contentMode: 'homefeed', setting: 'modern' }))).toBe(19);
    expect(bodyFontSizeFor(createArticleFormatState({ contentMode: 'affiliate' }))).toBe(19);
    expect(bodyFontSizeFor(null)).toBe(19);
  });

  it('falls back to 19 when the profile names a size the NAVER editor does not have', () => {
    expect(planFromProfile(withProfile({ bodyFontSize: 17 })).bodyFontSize).toBe(19);
    expect(planFromProfile(withProfile({ bodyFontSize: 15 })).bodyFontSize).toBe(15);
  });

  it('every body paste of the editor takes its size from the format, not a fixed 19', () => {
    const source = readFileSync(path.resolve(__dirname, '../automation/editorHelpers.ts'), 'utf8');
    expect(source.match(/bodyFontSizeFor\(self\.__articleFormat\)/g)?.length).toBe(5);
    expect(source).not.toMatch(/typeBodyWithRetry\([^;]*?,\s*19,?\s*\)/);
  });

  it('only names input routes the editor already has', () => {
    expect(['quotation-line', 'quotation-default', 'styled-text']).toContain(RECOMMENDED_FORMAT_PROFILE.subheading);
    expect(['none', 'bold', 'highlight']).toContain(RECOMMENDED_FORMAT_PROFILE.emphasis);
  });
});

describe('the format plan a post is typed with', () => {
  it('recommended reads every switch from the profile', () => {
    expect(createArticleFormatState({ contentMode: 'homefeed' }).plan).toEqual({
      subheading: 'quotation-line',
      emphasis: 'none',
      divider: false,
      closingQuestionColor: false,
      pullQuote: false,
      bodyFontSize: 16,
      bodyTextColor: 'default',
    });
  });

  it('a swapped profile changes the plan and nothing else needs to change', () => {
    const profile = withProfile({
      subheading: 'quotation-default',
      emphasis: 'bold',
      divider: true,
      closingQuestionColor: true,
      pullQuote: true,
    });
    expect(createArticleFormatState({ contentMode: 'homefeed', profile }).plan).toEqual({
      subheading: 'quotation-default',
      emphasis: 'bold',
      divider: true,
      closingQuestionColor: true,
      pullQuote: true,
      bodyFontSize: 16,
      bodyTextColor: 'default',
    });
  });

  it('classic and new formats keep their own switches whatever the profile says', () => {
    const profile = withProfile({ subheading: 'styled-text', emphasis: 'bold', divider: false });
    expect(createArticleFormatState({ contentMode: 'homefeed', setting: 'classic', profile }).plan).toEqual({
      subheading: 'quotation-line',
      emphasis: 'highlight',
      divider: true,
      closingQuestionColor: false,
      pullQuote: false,
      bodyFontSize: 19,
      bodyTextColor: 'legacy',
    });
    expect(createArticleFormatState({ contentMode: 'homefeed', setting: 'modern', profile }).plan).toEqual({
      subheading: 'styled-text',
      emphasis: 'accent',
      divider: true,
      closingQuestionColor: true,
      pullQuote: true,
      bodyFontSize: 19,
      bodyTextColor: 'legacy',
    });
  });

  it('shopping posts get the classic plan even when the profile differs', () => {
    const profile = withProfile({ divider: false, emphasis: 'bold' });
    const plan = createArticleFormatState({ contentMode: 'affiliate', profile }).plan;
    expect(plan.emphasis).toBe('highlight');
    expect(plan.divider).toBe(true);
  });

  it('the coloured closing question is dropped when the profile keeps pastel highlights', () => {
    expect(planFromProfile(withProfile({ emphasis: 'highlight', closingQuestionColor: true })).closingQuestionColor).toBe(false);
    expect(planFromProfile(withProfile({ emphasis: 'bold', closingQuestionColor: true })).closingQuestionColor).toBe(true);
    expect(planFromProfile(withProfile({ emphasis: 'none', closingQuestionColor: true })).closingQuestionColor).toBe(true);
  });

  it('maps each subheading choice to an editor route', () => {
    const route = (setting: string | undefined, profile?: RecommendedFormatProfile) =>
      subheadingQuotationStyleFor(createArticleFormatState({ contentMode: 'homefeed', setting, profile }));
    expect(route(undefined)).toBe('line');
    expect(route('classic')).toBe('line');
    expect(route('modern')).toBe('modern');
    expect(route(undefined, withProfile({ subheading: 'quotation-default' }))).toBe('bracket');
    expect(route(undefined, withProfile({ subheading: 'styled-text' }))).toBe('modern');
    expect(subheadingQuotationStyleFor(null)).toBe('line');
  });

  it('keeps the divider when there is no format state at all (old behaviour)', () => {
    expect(dividerEnabledFor(null)).toBe(true);
    expect(dividerEnabledFor(undefined)).toBe(true);
    expect(dividerEnabledFor(createArticleFormatState({ contentMode: 'homefeed' }))).toBe(false);
    expect(dividerEnabledFor(createArticleFormatState({ contentMode: 'homefeed', setting: 'classic' }))).toBe(true);
  });
});
