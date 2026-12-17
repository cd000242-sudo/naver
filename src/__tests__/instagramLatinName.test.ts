/**
 * [2026-12-17] Owner's run: "테일러 스위프트" → "인증 계정을 찾지 못해 건너뜁니다". A foreign star's own account shows a
 * Latin display name ("Taylor Swift"), and a search on the Korean spelling does not bring it up. When the Korean name
 * finds no verified account, the plan's romanized name is searched once more, and only an account whose name or handle
 * holds that romanized name is taken.
 */
import { describe, expect, it, vi } from 'vitest';
import { instagramLatinNames, pickInstagramAccountByLatinName } from '../social/instagram/instagramPick';
import { createInstagramSource, type InstagramSourceDeps } from '../crawler/issueHarness/sources/instagramSource';
import type { InstagramPhotoBrowser } from '../social/instagram/instagramPageReader';

const KOREAN_RESULTS = [{ href: '/taylorswift_kr_fan/', text: 'taylorswift_kr_fan | 테일러 스위프트 팬', verified: false }];
const LATIN_RESULTS = [
  { href: '/taylornation/', text: 'taylornation | Taylor Nation • 팔로워 300만명', verified: true },
  { href: '/taylorswift/', text: 'taylorswift | Taylor Swift • 팔로워 2.8억명', verified: true },
];
const GRID = [{ href: '/taylorswift/p/Pdress001/', alt: 'Photo by Taylor Swift on December 10, 2026. 검은 드레스' }];

describe('pickInstagramAccountByLatinName', () => {
  it('takes the verified account whose display name or handle holds the romanized name', () => {
    expect(pickInstagramAccountByLatinName(LATIN_RESULTS, 'Taylor Swift')).toEqual({ handle: 'taylorswift', displayName: 'Taylor Swift' });
    expect(pickInstagramAccountByLatinName([{ href: '/ts_official/', text: 'ts_official | TAYLOR SWIFT', verified: true }], 'taylor swift'))
      .toEqual({ handle: 'ts_official', displayName: 'TAYLOR SWIFT' });
  });
  it('never takes another verified account or an unverified one', () => {
    expect(pickInstagramAccountByLatinName([LATIN_RESULTS[0]], 'Taylor Swift')).toBeNull();
    expect(pickInstagramAccountByLatinName([{ ...LATIN_RESULTS[1], verified: false }], 'Taylor Swift')).toBeNull();
    expect(pickInstagramAccountByLatinName(LATIN_RESULTS, '')).toBeNull();
    expect(pickInstagramAccountByLatinName(LATIN_RESULTS, 'Ta')).toBeNull();
  });
});

describe('instagramLatinNames', () => {
  it('pairs the romanized names with the Korean ones, or gives none when they cannot be paired', () => {
    expect(instagramLatinNames('Taylor Swift', 1)).toEqual(['Taylor Swift']);
    expect(instagramLatinNames('Kim Jisoo, Jennie Kim', 2)).toEqual(['Kim Jisoo', 'Jennie Kim']);
    expect(instagramLatinNames('Kim Jisoo', 2)).toEqual([]);
    expect(instagramLatinNames('', 1)).toEqual([]);
    expect(instagramLatinNames('테일러 스위프트', 1)).toEqual([]);
  });
});

function fake(latin: boolean) {
  const searched: string[] = [];
  const browser: InstagramPhotoBrowser = {
    checkSession: vi.fn(async () => 'connected' as const),
    cookieLife: vi.fn(async () => ({ saved: true })),
    searchAccounts: vi.fn(async (name: string) => { searched.push(name); return /[가-힣]/.test(name) ? KOREAN_RESULTS : (latin ? LATIN_RESULTS : []); }),
    listPosts: vi.fn(async () => GRID),
    fetchPostPhoto: vi.fn(async () => ({ buffer: Buffer.from('x'), width: 1080, height: 1350 })),
    close: vi.fn(async () => undefined),
  };
  const deps: Partial<InstagramSourceDeps> = {
    readRecord: async () => null, writeRecord: async () => undefined, profileExists: () => true,
    openBrowser: async () => browser, save: async (_b, code) => `file:///C:/tmp/ig-${code}.jpg`, log: vi.fn(), now: () => Date.UTC(2026, 11, 17),
  };
  return { deps, searched };
}

describe('instagram source with a romanized name', () => {
  it('searches the romanized name when the Korean one finds no verified account', async () => {
    const f = fake(true);
    const notify = vi.fn();
    const source = createInstagramSource({ persons: ['테일러 스위프트'], latinNames: ['Taylor Swift'], notify, deps: f.deps });
    const found = await source.search('검은 드레스', 1);
    expect(f.searched).toEqual(['테일러 스위프트', 'Taylor Swift']);
    expect(found).toHaveLength(1);
    expect(found[0].pageUrl).toContain('/taylorswift/p/Pdress001');
    expect(found[0].credit).toBe('사진 : 테일러 스위프트 인스타그램');
  });
  it('searches only the Korean name without a romanized one, as before', async () => {
    const f = fake(true);
    const source = createInstagramSource({ persons: ['테일러 스위프트'], deps: f.deps });
    expect(await source.search('검은 드레스', 1)).toEqual([]);
    expect(f.searched).toEqual(['테일러 스위프트']);
  });
  it('still skips when the romanized search finds no account of that name', async () => {
    const f = fake(false);
    const notify = vi.fn();
    const source = createInstagramSource({ persons: ['테일러 스위프트'], latinNames: ['Taylor Swift'], notify, deps: f.deps });
    expect(await source.search('검은 드레스', 1)).toEqual([]);
    expect(notify).toHaveBeenCalledWith('📷 인스타그램: 본인 인증 계정을 찾지 못해 건너뜁니다');
  });
});
