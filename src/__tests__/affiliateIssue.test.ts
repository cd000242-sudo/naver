import { describe, expect, it, vi } from 'vitest';
import { affiliateIssueUrl, affiliateLinkIn, affiliateSpaceIn } from '../shared/affiliateIssue';
import { AFFILIATE_WAIT_MS, createAffiliateLinkWatch } from '../main/services/affiliateLinkWatch';

/** [2026-12-29 사장님] 「한 번 누르면 나머지 자동」: 링크 발급은 사람이 누르고, 복사된 내 링크를 앱이 알아본다. */
describe('여는 화면', () => {
  it('네이버는 내 번호를 알면 검색 결과를, 모르면 첫 화면을 연다', () => {
    expect(affiliateIssueUrl('brandconnect', '가습기  추천', '12345678')).toBe(`https://brandconnect.naver.com/12345678/affiliate/products/search?query=${encodeURIComponent('가습기 추천')}&tab=product`);
    for (const space of ['', '12/../x', 'abc']) expect(affiliateIssueUrl('brandconnect', '가습기', space)).toBe('https://brandconnect.naver.com/');
  });
  it('쿠팡은 검색어가 주소를 깨지 않게 넣고, 토스는 상품 목록을 연다', () => {
    expect(affiliateIssueUrl('coupang', '물티슈 100% / 10팩?')).toBe(`https://partners.coupang.com/#affiliate/ws/link/0/${encodeURIComponent('물티슈 100 10팩')}`);
    expect(affiliateIssueUrl('toss', '물티슈')).toBe('https://sharelink.toss.im/links/best-ranking');
  });
});

describe('내 링크 알아보기', () => {
  it('그 제휴처에서 만든 링크만 받는다', () => {
    expect(affiliateLinkIn('brandconnect', '이거 보세요 https://naver.me/5NeGzZUG.')).toBe('https://naver.me/5NeGzZUG');
    expect(affiliateLinkIn('coupang', 'https://link.coupang.com/a/abc123')).toBe('https://link.coupang.com/a/abc123');
    expect(affiliateLinkIn('toss', 'https://toss.im/_m/xY_1-z')).toBe('https://toss.im/_m/xY_1-z');
    for (const [lane, text] of [['coupang', 'https://naver.me/abc'], ['coupang', 'https://www.coupang.com/vp/products/1'], ['brandconnect', 'https://naver.me.evil.kr/abc'],
      ['brandconnect', 'http://naver.me/abc'], ['toss', 'https://toss.im/tossfeed/article/1'], ['brandconnect', 'https://a@naver.me/abc'], ['brandconnect', '']] as const) expect(affiliateLinkIn(lane, text)).toBe('');
  });
  it('링크가 둘이면 고르지 않는다', () => {
    expect(affiliateLinkIn('brandconnect', 'https://naver.me/aaa https://naver.me/bbb')).toBe('');
    expect(affiliateLinkIn('brandconnect', 'https://naver.me/aaa https://naver.me/aaa')).toBe('https://naver.me/aaa');
  });
  it('주소창 주소에서 내 번호를 읽는다', () => {
    expect(affiliateSpaceIn('https://brandconnect.naver.com/904012345678/affiliate/products')).toBe('904012345678');
    // A phone number or an account number is copied more often than anything else: only an address counts.
    for (const text of ['https://brandconnect.naver.com/', 'https://evil.kr/904012345678', '1234', '010-1234-5678', '01012345678', '904012345678']) expect(affiliateSpaceIn(text)).toBe('');
  });
});

describe('기다리기', () => {
  const stage = (steps: readonly string[]) => {
    let clock = 0, at = 0;
    const readText = vi.fn(() => steps[Math.min(at, steps.length - 1)]);
    const watch = createAffiliateLinkWatch({ readText, now: () => clock, sleep: async (ms) => { clock += ms; at += 1; } });
    return { watch, readText, clock: () => clock };
  };
  it('기다리기 전에 복사돼 있던 링크는 새 링크가 아니고, 새로 복사한 링크에서 끝난다', async () => {
    const { watch } = stage(['https://naver.me/old', 'https://naver.me/old', '비밀번호1234', 'https://naver.me/new']);
    expect(await watch.wait('brandconnect', '904012345678')).toEqual({ link: 'https://naver.me/new' });
  });
  it('주소를 복사하면 번호를 알려 주되, 이미 아는 번호면 지나치고 다른 계정이면 새로 알려 준다', async () => {
    const page = 'https://brandconnect.naver.com/904012345678/home';
    expect(await stage(['', page]).watch.wait('brandconnect', '')).toEqual({ space: '904012345678' });
    expect(await stage(['', page]).watch.wait('brandconnect', '904012345678')).toEqual({ stopped: 'timeout' });
    expect(await stage(['', page]).watch.wait('brandconnect', '11112222')).toEqual({ space: '904012345678' });
  });
  it('저장된 번호를 읽는 사이에 그만두어도 기다리기가 뒤에 남지 않는다', async () => {
    const { watch, readText } = stage(['', 'https://naver.me/late']);
    let known: (space: string) => void = () => undefined;
    const waiting = watch.wait('brandconnect', new Promise((resolve) => { known = resolve; }));
    watch.stop();
    known('');
    expect(await waiting).toEqual({ stopped: 'cancelled' });
    expect(readText.mock.calls.length).toBeLessThanOrEqual(1);
  });
  it('10분이 지나면 스스로 끝나고, 끝난 뒤에는 복사한 것을 보지 않는다', async () => {
    const { watch, readText, clock } = stage(['']);
    expect(await watch.wait('coupang', '')).toEqual({ stopped: 'timeout' });
    expect(clock()).toBeGreaterThanOrEqual(AFFILIATE_WAIT_MS);
    const looks = readText.mock.calls.length;
    await new Promise((resolve) => { setTimeout(resolve, 5); });
    expect(readText).toHaveBeenCalledTimes(looks);
  });
  it('그만두면 끝나고, 새로 기다리면 앞의 것은 물러난다', async () => {
    let wake: () => void = () => undefined, text = '';
    const watch = createAffiliateLinkWatch({ readText: () => text, now: () => 0, sleep: () => new Promise((resolve) => { const before = wake; wake = () => { before(); resolve(); }; }) });
    const first = watch.wait('coupang', ''), second = watch.wait('coupang', '');
    // Both waits read the saved number first; only then do they sleep.
    const settle = () => new Promise((resolve) => { setTimeout(resolve, 5); });
    await settle();
    text = 'https://link.coupang.com/a/abc';
    wake();
    expect(await Promise.all([first, second])).toEqual([{ stopped: 'cancelled' }, { link: text }]);
    const third = watch.wait('coupang', '');
    watch.stop(); wake();
    expect(await third).toEqual({ stopped: 'cancelled' });
  });
});
