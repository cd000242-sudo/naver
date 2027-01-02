/** [2027-01-02 owner] The pictures of the clothes a post prices come by themselves, under the paragraph that names them. */
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { addProductPhotos, mentions, productsByHeading, readClean, type ProductPassDeps } from '../main/services/issueProductPass';
import { createOutfitOfferStore, offersOf, type KeptOffer } from '../main/services/outfitOfferStore';

const kept = (name: string, price: number, over: Partial<KeptOffer> = {}): KeptOffer => ({ name, price, from: false, place: '롯데ON', oversea: false, image: `https://img.example/${price}.jpg`, page: 'https://shop.example/1', called: '', same: false, ...over });
const bag = kept('가온 세라 라지 스웨이드 백 1BG650', 2_629_700, { called: '가온 세라 라지 스웨이드 백', same: true });
const tote = kept('다솜 에드나 스웨이드 토트백', 112_980, { place: '네이버 쇼핑 가격 비교', page: '' });
const other = kept('마루 가죽 벨트', 9_900);
const headings = [{ title: '공항에 나타난 날', body: '검은 코트를 걸쳤어요' }, { title: '가방은 262만 원대', body: '가온 세라 라지 스웨이드 백이에요. 비슷한 느낌은 다솜 에드나 스웨이드 토트백이 112,980원이에요' }];
const photo = (candidate: { url: string }, dhash: bigint) => ({ candidate, buffer: Buffer.alloc(0), width: 900, height: 900, dhash }) as never;
const HASHES = [0x0n, 0xffffffffn, 0xffffffff00000000n];
const deps = (over: Partial<ProductPassDeps> = {}): ProductPassDeps => ({ offers: async () => [bag, tote, other], load: async (candidate) => photo(candidate, HASHES[[bag.image, tote.image, other.image].indexOf(candidate.url)]!), clean: async (photos) => photos.map((_, at) => at + 1), ...over });
const result = (images: Record<string, string[]> = {}) => ({ images, candidates: {}, stats: { totalCandidates: 0, afterFilter: 0, perSource: {}, aiPlanUsed: true } }) as never as Parameters<typeof addProductPhotos>[1];
const payload = { title: '글', headings };

describe('상품 사진', () => {
  it('값을 말한 대목에만, 찾은 사진 뒤에 붙고 출처가 적힌다', async () => {
    const done = await addProductPhotos(payload, result({ '가방은 262만 원대': ['star'] }), { hashes: [] }, {}, deps());
    expect(done.images).toEqual({ '가방은 262만 원대': ['star', bag.image, tote.image] });
    expect(done.candidates['가방은 262만 원대']!.map(({ credit }) => credit)).toEqual(['사진 : 롯데ON 상품 사진', '사진 : 네이버 쇼핑 상품 사진']);
    expect(done.candidates['가방은 262만 원대']!.every(({ pageUrl }) => pageUrl?.startsWith('https://'))).toBe(true);
  });
  it('이미 세 장이면 더 넣지 않고, 같은 사진은 두 번 넣지 않는다', async () => {
    expect((await addProductPhotos(payload, result({ '가방은 262만 원대': ['1', '2', '3'] }), { hashes: [] }, {}, deps())).images['가방은 262만 원대']).toHaveLength(3);
    const twins = await addProductPhotos(payload, result(), { hashes: [] }, {}, deps({ load: async (candidate) => photo(candidate, 0x0n) }));
    expect(twins.images['가방은 262만 원대']).toEqual([bag.image]);
  });
  it('광고 글자가 얹힌 사진은 빼고, 어떤 실패도 찾은 사진을 잃지 않는다', async () => {
    expect((await addProductPhotos(payload, result(), { hashes: [] }, {}, deps({ clean: async () => [2] }))).images['가방은 262만 원대']).toEqual([tote.image]);
    const before = result({ '공항에 나타난 날': ['star'] });
    expect(await addProductPhotos(payload, before, { hashes: [] }, {}, deps({ clean: async () => { throw new Error('한도'); } }))).toBe(before);
    expect(await addProductPhotos(payload, before, { hashes: [] }, {}, deps({ offers: async () => [] }))).toBe(before);
    expect(readClean('{"ok": [1, 3, 9, 1]}', 3)).toEqual([1, 3]);
    expect(readClean('몰라요', 3)).toEqual([]);
  });
  it('입은 그 제품이 비슷한 것보다 먼저이고, 두 가게의 같은 제품은 한 장이다', async () => {
    const elsewhere = { ...bag, place: '트렌비', image: 'https://img.example/else.jpg' };
    const said = { title: '글', headings: [{ title: '가방', body: '가방도 가온이에요. 세라 라지 스웨이드 백이라고 455만 원이고, 비슷한 다솜 에드나 스웨이드 토트백은 112,980원이에요.' }] };
    const done = await addProductPhotos(said, result(), { hashes: [] }, {}, deps({
      offers: async () => [tote, bag, elsewhere], load: async (candidate) => photo(candidate, HASHES[[bag.image, tote.image, elsewhere.image].indexOf(candidate.url)]!),
    }));
    expect(done.images['가방']).toEqual([bag.image, tote.image]);
  });
  it('글에 안 나온 상품과 대표 사진 자리는 건드리지 않는다', () => {
    expect(mentions('검은 벨트를 했어요', other)).toBe(0);
    expect(mentions('1,112,980원이에요 토트백', { ...tote, name: '다솜 에드나 체크 토트백' })).toBe(0);
    expect(productsByHeading({ headings: [{ title: '가방', body: '' }] }, [bag])).toEqual([]);
  });
});

describe('찾은 상품 기억', () => {
  const finds = { look: '', readOn: '2027년 1월 2일', pieces: [{ part: '가방', what: '', brand: '가온', spellings: [], name: '세라 백', price: '', place: '', like: '', same: [bag], alike: [tote, { ...tote, image: '' }] }] };
  it('사진 있는 것만 남기고, 프로그램을 껐다 켜도 남는다', async () => {
    const folder = await mkdtemp(path.join(os.tmpdir(), 'outfit-'));
    try {
      await createOutfitOfferStore(async () => folder).remember(finds);
      const again = await createOutfitOfferStore(async () => folder).recall();
      expect(again.map(({ called, same }) => [called, same])).toEqual([['가온 세라 백', true], ['', false]]);
    } finally { await rm(folder, { recursive: true, force: true }); }
  });
  it('폴더가 없어도 이번 실행 안에서는 기억한다', async () => {
    const store = createOutfitOfferStore(async () => null);
    await store.remember(finds);
    await store.remember(finds);
    expect(await store.recall()).toHaveLength(offersOf(finds).length);
  });
});
