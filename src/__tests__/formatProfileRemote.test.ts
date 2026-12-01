import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  HOMEFEED_FORMAT_URL, activeRecommendedFormatProfile, describeRemoteFormatProfile, mergeFormatProfile,
  parseRemoteFormatProfile, setRemoteFormatProfile,
} from '../automation/formatProfileRemote.js';
import { RECOMMENDED_FORMAT_PROFILE } from '../automation/recommendedFormatProfile.js';
import { createArticleFormatState } from '../automation/articleBodyStyle.js';
import { createFormatProfileSource } from '../main/services/formatProfileSource.js';

/**
 * v2.11.416 — the "추천 서식" follows the daily measurement (owner 2026-12-01 "최근 기준이어야지, 네이버는 매일 바뀐다").
 * The published file is external input: only the three switches the editor can already type are read, everything
 * else stays the app's own value, and a file that fails any check changes nothing.
 */
const published = (over: Record<string, unknown> = {}) => ({
  version: 1, measuredOn: '2026-12-05', window: { days: 7, posts: 300 },
  profile: { subheading: 'quotation-default', emphasis: 'bold', divider: true }, changed: ['subheading'], ...over,
});

afterEach(() => setRemoteFormatProfile(null));

describe('받은 파일 읽기 — 맞는 값만 받는다', () => {
  it('세 스위치와 측정일 · 편수만 읽는다', () => {
    expect(parseRemoteFormatProfile(published())).toEqual({ subheading: 'quotation-default', emphasis: 'bold', divider: true, measuredOn: '2026-12-05', posts: 300 });
  });

  it.each([
    ['버전이 다름', published({ version: 2 })],
    ['모르는 소제목 값', published({ profile: { subheading: 'quotation_underline', emphasis: 'none', divider: false } })],
    ['모르는 강조 값', published({ profile: { subheading: 'quotation-line', emphasis: 'color', divider: false } })],
    ['구분선이 문자열', published({ profile: { subheading: 'quotation-line', emphasis: 'none', divider: 'false' } })],
    ['날짜 모양이 아님', published({ measuredOn: '12/05' })],
    ['없는 날짜', published({ measuredOn: '2026-13-40' })],
    ['편수가 너무 적음', published({ window: { days: 7, posts: 149 } })],
    ['편수가 숫자가 아님', published({ window: { days: 7, posts: '300' } })],
    ['profile 없음', published({ profile: undefined })],
    ['배열', [published()]],
    ['문자열', JSON.stringify(published())],
    ['null', null],
  ])('%s → 받지 않는다', (_name, input) => { expect(parseRemoteFormatProfile(input)).toBeNull(); });

  it('글자 크기 · 글자 색 · 그 밖의 값이 들어 있어도 읽지 않는다', () => {
    const parsed = parseRemoteFormatProfile(published({ profile: { subheading: 'styled-text', emphasis: 'none', divider: false, bodyFontSize: 30, bodyTextColor: '#ff0000', pullQuote: true } }));
    expect(parsed).toEqual({ subheading: 'styled-text', emphasis: 'none', divider: false, measuredOn: '2026-12-05', posts: 300 });
  });
});

describe('앱 값과 합치기', () => {
  it('세 스위치만 바뀌고 글자 크기 · 색 · 나머지는 앱 값 그대로', () => {
    const merged = mergeFormatProfile(RECOMMENDED_FORMAT_PROFILE, parseRemoteFormatProfile(published()));
    expect(merged).toMatchObject({ subheading: 'quotation-default', emphasis: 'bold', divider: true, measuredOn: '2026-12-05' });
    expect(merged.bodyFontSize).toBe(RECOMMENDED_FORMAT_PROFILE.bodyFontSize);
    expect(merged.bodyTextColor).toBe(RECOMMENDED_FORMAT_PROFILE.bodyTextColor);
    expect(merged.pullQuote).toBe(RECOMMENDED_FORMAT_PROFILE.pullQuote);
    expect(merged.closingQuestionColor).toBe(RECOMMENDED_FORMAT_PROFILE.closingQuestionColor);
    expect(merged.sampleSize.last7Days).toBe(300);
    expect(Object.isFrozen(merged)).toBe(true);
  });

  it('받은 것이 없으면 앱 값 그대로(같은 객체)', () => {
    expect(mergeFormatProfile(RECOMMENDED_FORMAT_PROFILE, null)).toBe(RECOMMENDED_FORMAT_PROFILE);
  });
});

describe('지금 쓰는 추천 서식', () => {
  it('받기 전에는 앱에 들어 있는 값', () => {
    expect(activeRecommendedFormatProfile()).toBe(RECOMMENDED_FORMAT_PROFILE);
  });

  it('받은 뒤에는 그 값으로 글 서식 계획이 바뀐다', () => {
    const before = createArticleFormatState({ contentMode: 'homefeed' }).plan;
    setRemoteFormatProfile(parseRemoteFormatProfile(published()));
    const after = createArticleFormatState({ contentMode: 'homefeed' }).plan;
    expect(activeRecommendedFormatProfile().subheading).toBe('quotation-default');
    expect(after).not.toEqual(before);
    setRemoteFormatProfile(null);
    expect(createArticleFormatState({ contentMode: 'homefeed' }).plan).toEqual(before);
  });

  it('기록 한 줄: 무엇이 앱 값과 다른지 한글로', () => {
    const line = describeRemoteFormatProfile(RECOMMENDED_FORMAT_PROFILE, parseRemoteFormatProfile(published())!);
    expect(line).toContain('[FormatProfile]');
    expect(line).toContain('2026-12-05');
    expect(line).toContain('300편');
    expect(line).toContain('소제목');
    expect(describeRemoteFormatProfile(RECOMMENDED_FORMAT_PROFILE, parseRemoteFormatProfile(published({ profile: { subheading: 'quotation-line', emphasis: 'none', divider: false } }))!)).toContain('앱 기본값과 같음');
  });
});

describe('받아 오기 — 실패해도 글쓰기를 막지 않는다', () => {
  const deps = (over: Partial<Parameters<typeof createFormatProfileSource>[0]> = {}) => {
    let cache: string | null = null;
    return {
      fetchJson: vi.fn(async (_url: string): Promise<unknown> => published()),
      readCache: vi.fn(async () => cache),
      writeCache: vi.fn(async (text: string) => { cache = text; }),
      log: vi.fn(),
      ...over,
    };
  };

  it('받으면 적용하고 저장해 둔다', async () => {
    const d = deps();
    const result = await createFormatProfileSource(d).refresh();
    expect(result.source).toBe('network');
    expect(d.fetchJson).toHaveBeenCalledWith(HOMEFEED_FORMAT_URL);
    expect(activeRecommendedFormatProfile().emphasis).toBe('bold');
    expect(d.writeCache).toHaveBeenCalledTimes(1);
    expect(d.log.mock.calls.flat().join('\n')).toContain('[FormatProfile]');
  });

  it('사이트가 안 열리면 지난번에 받아 둔 값을 쓴다', async () => {
    const d = deps();
    await createFormatProfileSource(d).refresh();
    setRemoteFormatProfile(null);
    const offline = { ...d, fetchJson: vi.fn(async () => { throw new Error('offline'); }) };
    const result = await createFormatProfileSource(offline).refresh();
    expect(result.source).toBe('cache');
    expect(activeRecommendedFormatProfile().subheading).toBe('quotation-default');
  });

  it('받은 파일이 깨져 있으면 적용하지 않고 저장하지도 않는다', async () => {
    const d = deps({ fetchJson: vi.fn(async () => published({ profile: { subheading: 'x', emphasis: 'none', divider: false } })) });
    const result = await createFormatProfileSource(d).refresh();
    expect(result.source).toBe('none');
    expect(activeRecommendedFormatProfile()).toBe(RECOMMENDED_FORMAT_PROFILE);
    expect(d.writeCache).not.toHaveBeenCalled();
  });

  it('사이트도 저장본도 없으면 앱 값 그대로, 던지지 않는다', async () => {
    const d = deps({ fetchJson: vi.fn(async () => { throw new Error('offline'); }), readCache: vi.fn(async () => { throw new Error('no file'); }) });
    await expect(createFormatProfileSource(d).refresh()).resolves.toMatchObject({ source: 'none' });
    expect(activeRecommendedFormatProfile()).toBe(RECOMMENDED_FORMAT_PROFILE);
  });

  it('같은 값을 다시 받으면 기록을 또 남기지 않는다', async () => {
    const d = deps();
    const source = createFormatProfileSource(d);
    await source.refresh();
    await source.refresh();
    expect(d.log).toHaveBeenCalledTimes(1);
  });
});
