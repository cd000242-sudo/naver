import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs script without type declarations
import { MIN_POSTS, SWITCH_MARGIN, decideFormatProfile, pickWithMargin, readEvidence } from '../../scripts/homefeed-format/lib/decide.mjs';
// @ts-expect-error plain .mjs script without type declarations
import { buildFormatProfileDocument, kstDate } from '../../scripts/homefeed-format/publish-profile.mjs';

/**
 * Daily "추천 서식" decision (owner decision 2026-12-02: follow the 7-day leader, and change only when the leader
 * really changed). The group shape is result.json groups.recent of scripts/homefeed-format/measure.mjs; the first
 * fixture below is the 2026-12-01 measurement (300 posts).
 */
const share = (pct: number) => ({ n: Math.round(pct * 3), pct });
const group = (over: Record<string, unknown> = {}) => ({
  n: 300,
  headingMethod: { quote: share(41), none: share(22.7), styled: share(21.3), sectionTitle: share(8), single: share(7) },
  headingQuoteShape: { quotation_line: share(38.2), default: share(30.9), quotation_underline: share(23.6), quotation_bubble: share(6.5) },
  emphasis: { none: share(56.3), bold: share(20), 'bold+color': share(8.3), 'bold+highlight': share(6), 'bold+color+highlight': share(4), highlight: share(3.7), color: share(1.3), 'color+highlight': share(0.3) },
  extras: { dividerPostPct: 37 },
  ...over,
});
const RECOMMENDED = { subheading: 'quotation-line', emphasis: 'none', divider: false };

describe('측정값 읽기', () => {
  it('강조는 없음 · 굵게 계열 · 형광펜 계열로 묶는다(형광펜이 든 조합은 형광펜 계열)', () => {
    const evidence = readEvidence(group());
    expect(evidence.posts).toBe(300);
    expect(evidence.emphasis).toEqual({ none: 56.3, bold: 29.6, highlight: 14 });
    expect(evidence.headingMethod).toEqual({ quote: 41, styled: 21.3 });
    expect(evidence.quoteShape).toEqual({ line: 38.2, default: 30.9 });
    expect(evidence.dividerPostPct).toBe(37);
  });

  it('빠진 값은 0으로 읽고 던지지 않는다', () => {
    expect(readEvidence({}).posts).toBe(0);
    expect(readEvidence(null).emphasis).toEqual({ none: 0, bold: 0, highlight: 0 });
  });
});

describe('1위 고르기 — 근소한 차이로는 바꾸지 않는다', () => {
  it('쓰던 값이 없으면 1위', () => { expect(pickWithMargin({ a: 30, b: 31 }, undefined)).toBe('b'); });
  it(`1위가 쓰던 값보다 ${SWITCH_MARGIN}점 이상 앞서야 바꾼다`, () => {
    expect(pickWithMargin({ a: 30, b: 32.9 }, 'a')).toBe('a');
    expect(pickWithMargin({ a: 30, b: 33 }, 'a')).toBe('b');
  });
  it('쓰던 값이 1위면 그대로', () => { expect(pickWithMargin({ a: 40, b: 10 }, 'a')).toBe('a'); });
  it('쓰던 값이 선택지에 없으면 1위', () => { expect(pickWithMargin({ a: 10, b: 40 }, 'gone')).toBe('b'); });
});

describe('추천 서식 정하기', () => {
  it('12/01 측정: 인용구(세로줄) · 강조 없음 · 구분선 없음 — 앱에 들어 있는 값과 같다', () => {
    const decision = decideFormatProfile(group(), null);
    expect(decision.decided).toBe(true);
    expect(decision.profile).toEqual(RECOMMENDED);
    expect(decision.changed).toEqual([]);
  });

  it('1위가 그대로면 바뀐 항목이 없다', () => {
    expect(decideFormatProfile(group(), RECOMMENDED).changed).toEqual([]);
  });

  it('소제목: 굵은 글씨 방식이 인용구를 3점 이상 앞서면 바꾼다', () => {
    const decision = decideFormatProfile(group({ headingMethod: { quote: share(30), styled: share(34) } }), RECOMMENDED);
    expect(decision.profile.subheading).toBe('styled-text');
    expect(decision.changed).toEqual(['subheading']);
  });

  it('소제목: 근소하게 앞선 날은 그대로 둔다(하루 흔들림)', () => {
    const decision = decideFormatProfile(group({ headingMethod: { quote: share(30), styled: share(31.5) } }), RECOMMENDED);
    expect(decision.profile.subheading).toBe('quotation-line');
    expect(decision.changed).toEqual([]);
  });

  it('소제목: 인용구 안에서 따옴표형이 세로줄을 3점 이상 앞서면 따옴표형', () => {
    const decision = decideFormatProfile(group({ headingQuoteShape: { quotation_line: share(30), default: share(36) } }), RECOMMENDED);
    expect(decision.profile.subheading).toBe('quotation-default');
  });

  it('소제목: 앱이 칠 수 없는 모양(밑줄 · 말풍선)이 1위여도 고르지 않는다', () => {
    const decision = decideFormatProfile(group({ headingQuoteShape: { quotation_line: share(20), default: share(18), quotation_underline: share(50) } }), null);
    expect(['quotation-line', 'quotation-default']).toContain(decision.profile.subheading);
  });

  it('강조: 굵게 계열이 없음을 3점 이상 앞서면 굵게', () => {
    const decision = decideFormatProfile(group({ emphasis: { none: share(40), bold: share(30), 'bold+color': share(14) } }), RECOMMENDED);
    expect(decision.profile.emphasis).toBe('bold');
    expect(decision.changed).toEqual(['emphasis']);
  });

  it('구분선: 53% 이상이어야 켜고, 켠 뒤에는 47% 아래로 내려가야 끈다', () => {
    expect(decideFormatProfile(group({ extras: { dividerPostPct: 52 } }), RECOMMENDED).profile.divider).toBe(false);
    expect(decideFormatProfile(group({ extras: { dividerPostPct: 53 } }), RECOMMENDED).profile.divider).toBe(true);
    const on = { ...RECOMMENDED, divider: true };
    expect(decideFormatProfile(group({ extras: { dividerPostPct: 48 } }), on).profile.divider).toBe(true);
    expect(decideFormatProfile(group({ extras: { dividerPostPct: 47 } }), on).profile.divider).toBe(false);
  });

  it(`측정한 글이 ${MIN_POSTS}편 미만이면 정하지 않고 쓰던 값을 돌려준다`, () => {
    const decision = decideFormatProfile(group({ n: MIN_POSTS - 1, headingMethod: { quote: share(1), styled: share(90) } }), RECOMMENDED);
    expect(decision.decided).toBe(false);
    expect(decision.reason).toBe('sample-too-small');
    expect(decision.profile).toEqual(RECOMMENDED);
  });

  it('올려 둔 값이 깨져 있으면 없는 것으로 보고 1위로 정한다', () => {
    const decision = decideFormatProfile(group(), { subheading: 'nonsense', emphasis: 'none', divider: false });
    expect(decision.profile).toEqual(RECOMMENDED);
    expect(decision.changed).toEqual([]);
  });
});

describe('올릴 문서 만들기', () => {
  const result = (over: Record<string, unknown> = {}) => ({
    meta: { runAt: '2026-12-02T16:30:00.000Z', days: 7, ranges: { recent: { from: '2026-11-25T00:00:00.000Z', to: '2026-12-02T15:00:00.000Z' } } },
    groups: { recent: group(over) },
  });

  it('한국 날짜로 측정일을 적는다(UTC 16:30 = 다음 날 01:30)', () => {
    expect(kstDate('2026-12-02T16:30:00.000Z')).toBe('2026-12-03');
    expect(kstDate('2026-12-02T14:59:00.000Z')).toBe('2026-12-02');
  });

  it('처음 올릴 때: 값과 근거, 바뀐 날 = 측정일', () => {
    const document = buildFormatProfileDocument(result(), null);
    expect(document).toMatchObject({ version: 1, measuredOn: '2026-12-03', profile: RECOMMENDED, changed: [], changedOn: '2026-12-03',
      window: { days: 7, posts: 300, from: '2026-11-25T00:00:00.000Z' } });
    expect(document.evidence.emphasis.none).toBe(56.3);
  });

  it('값이 그대로면 바뀐 날은 예전 날짜를 유지하고 측정일만 새로 적는다', () => {
    const previous = { version: 1, measuredOn: '2026-12-01', changedOn: '2026-12-01', profile: RECOMMENDED };
    const document = buildFormatProfileDocument(result(), previous);
    expect(document.measuredOn).toBe('2026-12-03');
    expect(document.changedOn).toBe('2026-12-01');
  });

  it('값이 바뀌면 바뀐 항목과 바뀐 날을 적는다', () => {
    const previous = { version: 1, measuredOn: '2026-12-01', changedOn: '2026-12-01', profile: RECOMMENDED };
    const document = buildFormatProfileDocument(result({ extras: { dividerPostPct: 60 } }), previous);
    expect(document.changed).toEqual(['divider']);
    expect(document.changedOn).toBe('2026-12-03');
  });

  it('글이 모자란 측정 · 깨진 측정은 올리지 않는다(null)', () => {
    expect(buildFormatProfileDocument(result({ n: 20 }), null)).toBeNull();
    expect(buildFormatProfileDocument({ meta: {}, groups: {} }, null)).toBeNull();
    expect(buildFormatProfileDocument(null, null)).toBeNull();
  });
});
