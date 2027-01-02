/** [2027-01-02 owner] "A fashion post must not only describe the clothes: find where they are sold and for how much." Network-free. */
import { describe, expect, it, vi } from 'vitest';
import type { ShelfCard } from '../crawler/shelf/shelfCards';
import { parseShelfCards } from '../crawler/shelf/shelfCards';
import { buildCompactPrompt } from '../content/compactPrompt/buildCompactPrompt';
import { buildOutfitBlock, outfitMaterial, OUTFIT_HEAD } from '../content/outfitShopping/outfitBlock';
import { alikeOffers, sameOffers } from '../content/outfitShopping/outfitOffers';
import { latestPrice } from '../content/outfitShopping/outfitPrice';
import { outfitArticles, parseOutfit } from '../content/outfitShopping/outfitPrompt';
import { articleQueries, findOutfit, outfitFor, withOutfit } from '../content/outfitShopping/outfitSource';
import { isOutfitPost } from '../content/outfitShopping/outfitTopic';
import { saysPrice, wonIn } from '../content/outfitShopping/outfitWords';
import type { Offer, OutfitFinds, OutfitPiece, WornPiece } from '../content/outfitShopping/outfitTypes';
import { renderOutfitList, settleOutfitList, shortOffer } from '../content/outfitShopping/settleOutfitList';

const card = (name: string, price: number, over: Partial<ShelfCard> = {}): ShelfCard => ({ id: name, productId: '', name, price, from: false, score: 4.8, reviews: 50, mall: '롯데ON', category: '', family: '', freeDelivery: true,
  image: `https://img.example/${encodeURIComponent(name)}.jpg`, page: 'https://shop.example/1', oversea: false, sellers: 0, brandStore: false, ...over });
const worn: WornPiece = { part: '겉옷', what: '검은 나일론 재킷', brand: '가온', spellings: ['가온', 'GAON'], name: '리나 블루종 재킷', price: '', place: '', like: '여성 블랙 나일론 블루종' };
const offer = (name: string, price: number, place = '롯데ON', over: Partial<Offer> = {}): Offer => ({ name, price, from: false, place, oversea: false, image: 'https://img.example/a.jpg', page: '', ...over });
const piece = (over: Partial<OutfitPiece> = {}): OutfitPiece => ({ ...worn, same: [], alike: [], ...over });
const finds = (pieces: readonly OutfitPiece[], look = '12월 9일 도쿄 출국'): OutfitFinds => ({ look, readOn: '2027년 1월 2일', pieces });

describe('어떤 글이 옷 글인가', () => {
  it.each([['카리나 공항패션', true], ['남자 발마칸 코트 코디', true], ['겨울 롱패딩 추천', true], ['패션위크 일정', false], ['패션 플랫폼 매출', false], ['아이폰 18 가격', false], ['배우 법정 출석 구속 패션', false]])('%s → %s', (keyword, want) => {
    expect(isOutfitPost({ mode: 'homefeed', keyword })).toBe(want);
  });
  it('쇼핑 글과 업체 글은 저마다 상품이 있어 건드리지 않는다', () => {
    expect(['affiliate', 'business', 'custom'].some((mode) => isOutfitPost({ mode, keyword: '겨울 코트 코디' }))).toBe(false);
  });
  it('패션 카테고리여도 화장품 글은 아니다', () => {
    expect(isOutfitPost({ mode: 'seo', keyword: '겨울 립밤 추천', category: '패션·미용' })).toBe(false);
  });
});

describe('같은 제품 가려내기', () => {
  it('모조품, 중고, 아동용, 다른 종류, 이름을 가르는 말이 없는 것은 뺀다', () => {
    const cards = [card('가온 리나 블루종 재킷 여성', 1_600_000), card('가온st 리나 블루종 재킷 스타일', 58_000), card('가온 리나 블루종 재킷 중고 A급', 700_000), card('가온 리나 아동 재킷', 300_000), card('가온 리나 백팩', 900_000), card('가온 울 재킷', 1_500_000)];
    expect(sameOffers(cards, worn).map(({ name }) => name)).toEqual(['가온 리나 블루종 재킷 여성']);
  });
  it('소재와 길이뿐인 이름으로는 같은 제품이라고 하지 않는다', () => {
    const boots: WornPiece = { ...worn, what: '검정 부츠', name: '미드 카프 가죽 부츠' };
    expect(sameOffers([card('가온 카프레더 미드 부츠 1U187O', 2_361_300)], boots)).toEqual([]);
    const coat: WornPiece = { ...worn, what: '검정 코트', name: '마론 벨티드 로브 코트' };
    expect(sameOffers([card('가온 벨티드 로브 코트 세나', 498_000), card('가온 마론 벨티드 로브 코트', 598_000)], coat).map(({ price }) => price)).toEqual([598_000]);
  });
  it('가운데 값의 절반도 안 되는 것은 믿지 않는다', () => {
    const cards = [card('가온 리나 재킷 A', 1_600_000), card('GAON 리나 재킷 B', 1_500_000), card('가온 리나 재킷 C', 49_000)];
    expect(sameOffers(cards, worn).map(({ price }) => price)).toEqual([1_500_000, 1_600_000]);
  });
  it('브랜드나 이름을 모르면 같은 제품이라고 하지 않는다', () => {
    expect(sameOffers([card('가온 리나 재킷', 100_000)], { ...worn, brand: '', spellings: [] })).toEqual([]);
    expect(sameOffers([card('가온 블랙 재킷', 100_000)], { ...worn, name: '블랙 재킷' })).toEqual([]);
  });
});

describe('비슷한 옷', () => {
  const shelf = [card('다솜 여성 나일론 블루종 블랙', 59_000), card('마루 남성 나일론 블루종 블랙', 49_000), card('누리 여성 나일론 블루종 블랙', 1_900_000), card('해외 여성 나일론 블루종 블랙', 45_000, { oversea: true }), card('가온 여성 나일론 블루종', 52_000), card('보람 여성 나일론 블루종', 89_000)];
  it('같은 종류와 성별, 국내에서 파는 것만, 터무니없이 비싼 것은 뺀다', () => {
    expect(alikeOffers(shelf, worn).map(({ name }) => name)).toEqual(['다솜 여성 나일론 블루종 블랙', '보람 여성 나일론 블루종']);
  });
  it('원래 옷보다 확실히 싼 것만 권한다', () => {
    expect(alikeOffers(shelf, worn, 90_000).map(({ price }) => price)).toEqual([59_000]);
  });
  it('빅사이즈 모자, 장화, 남자 옷은 이름만 비슷한 것이라 뺀다', () => {
    const hat: WornPiece = { ...worn, what: '네이비 볼캡', like: '여성 네이비 볼캡' };
    const boots: WornPiece = { ...worn, what: '검정 가죽 부츠', like: '여성 블랙 미드 부츠' };
    expect(alikeOffers([card('왕대두 빅사이즈 네이비 볼캡', 19_900), card('나루 네이비 볼캡', 39_000)], hat).map(({ name }) => name)).toEqual(['나루 네이비 볼캡']);
    expect(alikeOffers([card('[헌터] [MEN] 미드 부츠 블랙', 169_000), card('헌터 미드 레인부츠 블랙', 159_000), card('다온 블랙 미드 부츠', 89_000)], boots).map(({ name }) => name)).toEqual(['다온 블랙 미드 부츠']);
    expect(alikeOffers([card('나루 블랙 레인부츠', 59_000)], { ...boots, like: '여성 블랙 레인부츠' })).toHaveLength(1);
  });
  it('롱코트 자리에 하프코트를 권하지 않는다', () => {
    const coats = [card('다솜 여성 울 하프코트', 80_000), card('마루 여성 울 롱 코트', 120_000)];
    expect(alikeOffers(coats, { ...worn, like: '여성 울 롱코트' }).map(({ name }) => name)).toEqual(['마루 여성 울 롱 코트']);
  });
  it.each([['598,000원', [598_000]], ['€55 (약 88,800원)', [88_800]], ['455만 원', [4_550_000]], ['3만 9,000원', [39_000]], ['59만8천 원과 5천 원', [598_000, 5_000]], ['€55', []]])('값 읽기 %s', (text, want) => expect(wonIn(text)).toEqual(want));
  it('긴 숫자의 끝자락을 같은 값으로 보지 않는다', () => {
    expect(saysPrice('1,112,980원', 112_980)).toBe(false);
    expect(saysPrice('11만 원대', 112_980)).toBe(true);
    expect(saysPrice('5천 원대', 5_600)).toBe(true);
  });
});

describe('자료에서 뽑은 이름만 믿는다', () => {
  const material = '12월 9일 그는 가온 리나 블루종 재킷을 걸쳤다. 재킷은 598,000원이다.';
  const reply = (over: Record<string, unknown>): string => `여기요 ${JSON.stringify({ look: '12월 9일 도쿄 출국', pieces: [{ ...worn, ...over }] })}`;
  it('자료에 있는 브랜드와 값은 남기고, 없는 것은 비운다', () => {
    expect(parseOutfit(reply({ price: '598,000원', place: '가온 공식몰' }), material)?.pieces[0]).toMatchObject({ brand: '가온', name: '리나 블루종 재킷', price: '598,000원', place: '' });
    expect(parseOutfit(reply({ brand: '다른집', spellings: ['OTHER'], name: '세라 재킷' }), material)?.pieces[0]).toMatchObject({ brand: '', name: '', spellings: [] });
  });
  it('브랜드는 자료에 한글로도 있으면 한글로 부른다', () => {
    expect(parseOutfit(reply({ brand: 'GAON' }), material)?.pieces[0]?.brand).toBe('가온');
    expect(parseOutfit(reply({ brand: 'GAON' }), 'GAON 리나 블루종 재킷')?.pieces[0]?.brand).toBe('GAON');
  });
  it('값은 적힌 모양이 달라도 같은 값이면 믿고, 외국 돈도 읽는다', () => {
    const other = '가온 리나 블루종 재킷은 59만8천 원, 모자는 55유로다.';
    expect(parseOutfit(reply({ price: '598,000원' }), other)?.pieces[0]?.price).toBe('598,000원');
    expect(parseOutfit(reply({ price: '€55' }), other)?.pieces[0]?.price).toBe('55유로');
    expect(parseOutfit(reply({ price: '600,000원' }), other)?.pieces[0]?.price).toBe('');
  });
  it('긴 기사에서도 옷을 말한 문장과 바로 앞 문장을 읽는다', () => {
    const long = `[자료 1] 출국\n첫 줄이다.\n${'상관없는 이야기다.\n'.repeat(900)}그날 아무개였다.\n가온 코트를 입었다.`;
    const read = outfitArticles(long, '아무개 공항패션');
    expect(read).toContain('그날 아무개였다.\n가온 코트를 입었다.');
    expect(read.length).toBeLessThan(200);
  });
  it('리서치가 번호를 새로 매긴 자료(S05)도 글마다 따로 읽는다', () => {
    const filler = '가온 코트와 가방을 둘러본 이야기다. '.repeat(150);
    const read = outfitArticles(`[리서치 요약]\n숫자\n[자료 S05]\n${filler}\n[자료 S14]\n아무개 공항패션\n가온 부츠는 300,000원이다.`, '아무개 공항패션');
    expect(read).toContain('가온 부츠는 300,000원이다.');
  });
  it('공식몰은 그 브랜드의 공식몰이라고 적혀 있을 때만 쓴다', () => {
    const told = '가온 공식몰에서 4,550,000원인 세라 백. 나루의 마론 코트는 598,000원이다.';
    const reply = JSON.stringify({ look: '', pieces: [{ part: '가방', what: '갈색 백', brand: '가온', name: '세라 백', place: '공식몰', like: '백' }, { part: '겉옷', what: '검정 코트', brand: '나루', name: '마론 코트', place: '공식몰', like: '코트' }] });
    expect(parseOutfit(reply, told)?.pieces.map(({ place }) => place)).toEqual(['공식몰', '']);
  });
  it('값이 자료마다 다르면 가장 최근에 쓴 글의 값이다', () => {
    const two = '[자료 S05]\n[2026-12-31 작성 · 1개월 전]\n가온 리나 가죽\n\n부츠\n블랙 / 3,000,000원\n가방이랑 합쳐도 755만원\n[자료 S14]\n[2026-12-22 작성 · 1개월 전]\nGAON 리나 가죽 부츠 (1U2) 블랙 2,850,000원';
    expect(latestPrice(two, '리나 가죽 부츠', 2_850_000)).toBe(3_000_000);
    expect(latestPrice(two, '리나 가죽 부츠', 3_000_000)).toBe(3_000_000);
    // A sum far off is not this thing's price; an unnamed thing and an undated text change nothing.
    expect(latestPrice('[2026-12-31 작성]\n리나 가죽 부츠에 90,000원 양말', '리나 가죽 부츠', 2_850_000)).toBe(2_850_000);
    expect(latestPrice(two, '', 2_850_000)).toBe(2_850_000);
    expect(latestPrice('리나 가죽 부츠 3,000,000원', '리나 가죽 부츠', 2_850_000)).toBe(2_850_000);
  });
  it('값이 자료마다 다를 때 견주도록 글 쓴 날이 남는다', () => {
    const dated = outfitArticles('[자료 S05]\n제목이다.\nhttps://blog.example/1\n인사말이다.\n[2026-12-31 작성 · 1개월 전]\n딴소리다.\n가온 부츠는 300,000원이다.', '공항패션');
    expect(dated).toContain('[2026-12-31 작성 · 1개월 전]');
  });
  it('한 문장을 여러 줄로 끊어 쓴 블로그 글은 이어서 읽는다', () => {
    const broken = '[자료 1]\n제목\n\n이 코트는 국내 브랜드\n\n가온의\n\n리나 로브 코트로\n\n알려졌어요.\n\n#코트 #가온\n\n1. 가방';
    const read = outfitArticles(broken, '공항패션');
    expect(read).toContain('이 코트는 국내 브랜드 가온의 리나 로브 코트로 알려졌어요.\n#코트 #가온\n');
  });
  it('답이 깨졌거나 옷이 없으면 아무것도 없는 것이다', () => {
    expect(parseOutfit('모르겠어요', material)).toBeNull();
    expect(parseOutfit('{"look":"","pieces":[]}', material)).toBeNull();
  });
});

describe('찾는 차례', () => {
  const page = (...cards: Array<Record<string, unknown>>): string => `{"cards":[${cards.map((one) => JSON.stringify({ cardType: 'ORGANIC_CARD', shoppingExtraInfo: {}, images: [{ imageUrl: 'https://img.example/1.jpg' }], ...one })).join(',')}]}`;
  const answer = JSON.stringify({ look: '12월 9일 도쿄 출국', pieces: [worn] });
  it('기사를 더 찾고, 엔진에 한 번 묻고, 쇼핑 화면에서 값과 파는 곳을 읽는다', async () => {
    const ask = vi.fn(async () => answer);
    const read: string[] = [];
    const found = await findOutfit({ keyword: '아무개 공항패션', material: '' }, { ask, gapMs: 0, log: () => undefined, now: new Date(2027, 0, 2),
      search: async () => [{ title: '아무개 출국', body: '가온 리나 블루종 재킷을 입었다', url: '' }],
      readPage: async (query) => { read.push(query); return query.startsWith('가온') ? page({ nvMid: 1, productName: '가온 리나 블루종 재킷', salePrice: 1_600_000, mallName: '롯데ON', isOverseaProduct: true }) : page({ nvMid: 2, productName: '다솜 여성 나일론 블루종', salePrice: 59_000, mallName: '무신사' }); } });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(read).toEqual(['가온 리나 블루종 재킷', '여성 블랙 나일론 블루종']);
    expect(found).toMatchObject({ look: '12월 9일 도쿄 출국', readOn: '2027년 1월 2일', pieces: [{ same: [{ price: 1_600_000, place: '롯데ON', oversea: true }], alike: [{ price: 59_000, place: '무신사' }] }] });
  });
  it('사람이 입은 옷이면 제품 이름까지, 아니면 값만 더 찾는다', () => {
    expect(articleQueries('아무개 공항패션')).toHaveLength(2);
    expect(articleQueries('남자 발마칸 코트 코디')).toEqual(['남자 발마칸 코트 코디 브랜드 가격']);
  });
  it('실패해도, 옷 글이 아니어도 글은 그대로 간다', async () => {
    const wiring = { keyword: '아무개 공항패션', mode: 'homefeed' as const, resolveRoute: async () => { throw new Error('한도'); }, credentials: {}, log: () => undefined };
    expect(await outfitFor({ contentMode: 'homefeed' }, wiring)).toBeNull();
    const resolveRoute = vi.fn(async () => null);
    expect(await outfitFor({ contentMode: 'homefeed' }, { ...wiring, keyword: '아이폰 18 가격', resolveRoute })).toBeNull();
    expect(resolveRoute).not.toHaveBeenCalled();
    const source = { rawText: '자료' };
    expect(withOutfit(source, null)).toBe(source);
  });
  it('해외 상품은 달라고 할 때만 읽는다', () => {
    const html = page({ nvMid: 1, productName: '가온 재킷', salePrice: 1_000_000, mallName: '트렌비', isOverseaProduct: true });
    expect(parseShelfCards(html)).toEqual([]);
    expect(parseShelfCards(html, { oversea: true })).toHaveLength(1);
  });
});

describe('글쓴이에게 주는 것', () => {
  const told = finds([piece({ same: [offer('가온 리나 블루종 재킷', 1_600_000)], alike: [offer('다솜 나일론 블루종', 59_000, '무신사')] })]);
  it('값과 파는 곳이 자료에 그대로 있고, 비슷한 옷은 입은 옷이 아니라고 적힌다', () => {
    const material = outfitMaterial(told);
    expect(material).toContain('가온 리나 블루종 재킷 / 1,600,000원 / 롯데ON');
    expect(material).toContain('다솜 나일론 블루종 / 59,000원 / 무신사');
    expect(material).toContain('그 사람이 입은 옷이 아니다');
  });
  it('짧은 지시문에 옷을 말하는 법이 들어가고, 옷 글이 아니면 없다', () => {
    const base = { mode: 'homefeed' as const, rawText: withOutfit({ rawText: '자료' }, told).rawText!, keyword: '아무개 공항패션' };
    expect(buildCompactPrompt({ ...base, outfit: told })).toContain('[옷을 말하는 법');
    expect(buildCompactPrompt({ ...base, outfit: told })).toContain(OUTFIT_HEAD);
    expect(buildCompactPrompt(base)).not.toContain('[옷을 말하는 법');
    expect(buildOutfitBlock(null)).toBe('');
  });
});

describe('글 끝의 정리', () => {
  const told = finds([
    piece({ price: '598,000원', place: '공식몰', same: [offer('가온 리나 블루종 재킷', 510_000)], alike: [offer('[다솜] 나일론 블루종 블랙 AB1234', 59_000, '무신사')] }),
    piece({ part: '신발', brand: '', name: '', spellings: [], what: '검은 부츠', alike: [offer('마루 가죽 롱부츠', 89_000, '네이버 쇼핑 가격 비교', { from: true })] }),
  ]);
  it('홈판은 표 없이 붙은 줄로, 검색 글은 네 칸 표로', () => {
    const lines = renderOutfitList(told, false).split('\n');
    expect(lines).toEqual(['입은 옷과 비슷한 옷, 값과 파는 곳 (1월 2일 기준)', '겉옷 : 가온 리나 블루종 재킷 · 598,000원 · 가온 공식몰', '겉옷 : 가온 리나 블루종 재킷 · 510,000원 · 롯데ON',
      '비슷한 겉옷 : 다솜 나일론 블루종 · 59,000원 · 무신사', '비슷한 신발 : 마루 가죽 롱부츠 · 89,000원부터 · 네이버 쇼핑']);
    expect(renderOutfitList(told, true)).toContain('| 겉옷 | 가온 리나 블루종 재킷 | 598,000원 | 가온 공식몰 |');
  });
  it('파는 곳을 모르는 값보다 살 수 있는 곳이 먼저다', () => {
    const lines = renderOutfitList(finds([piece({ price: '598,000원', same: [offer('가온 리나 블루종 재킷', 510_000)] })]), false);
    expect(lines).toContain('510,000원 · 롯데ON');
    expect(lines).not.toContain('598,000원');
    expect(renderOutfitList(finds([piece({ price: '598,000원' })]), false)).toContain('598,000원 (기사 기준)');
  });
  it('줄이 넘쳐도 옷마다 한 줄은 남는다', () => {
    const many = finds(['겉옷', '가방', '모자', '신발', '상의'].map((part) => piece({ part, price: '598,000원', same: [offer(`가온 ${part}`, 510_000)], alike: [offer(`다솜 ${part}`, 59_000)] })));
    const list = renderOutfitList(many, false).split('\n').slice(1);
    expect(list).toHaveLength(8);
    for (const part of ['겉옷', '가방', '모자', '신발', '상의']) expect(list.some((line) => line.startsWith(`${part} :`))).toBe(true);
  });
  it('옷 전반의 글은 찾는 옷을 여러 값으로, 받쳐 입는 것은 하나씩', () => {
    const general = finds([piece({ like: '남성 울 발마칸 코트', alike: [offer('가 코트', 300_000), offer('나 코트', 100_000), offer('다 코트', 200_000)] }), piece({ part: '하의', like: '남성 블랙 슬랙스', alike: [offer('라 슬랙스', 30_000), offer('마 슬랙스', 20_000)] })], '');
    expect(renderOutfitList(general, false, '남자 발마칸 코트 코디').split('\n').slice(1).map((line) => line.split(' · ')[1])).toEqual(['100,000원', '200,000원', '300,000원', '30,000원']);
  });
  it('글이 말한 상품이 표에서도 먼저다', () => {
    const general = finds([piece({ part: '상의', like: '남성 울 니트', alike: [offer('가 니트', 143_540), offer('나 니트', 62_300)] })], '');
    expect(renderOutfitList(general, false, '남자 코트 코디', '나 니트가 62,300원이에요')).toContain('나 니트 · 62,300원');
    expect(renderOutfitList(general, false, '남자 코트 코디', '나 니트가 62,300원이에요')).not.toContain('가 니트');
    expect(renderOutfitList(general, false, '남자 코트 코디')).toContain('가 니트 · 143,540원');
  });
  it('끝말 뒤에 한 번만 붙는다', () => {
    const post = { headings: [{ title: '하나', content: '앞' }], conclusion: '다음에 또 볼게요', bodyPlain: '하나\n\n앞' };
    const once = settleOutfitList(post, told, 'homefeed');
    expect(once.conclusion.startsWith('다음에 또 볼게요\n\n입은 옷과 비슷한 옷, 값과 파는 곳 (1월 2일 기준)\n겉옷 :')).toBe(true);
    expect(once.headings).toBe(post.headings);
    expect(settleOutfitList(once, told, 'homefeed')).toBe(once);
  });
  it('끝말이 없으면 마지막 대목과 통글 두 곳에 똑같이 붙는다', () => {
    const post = { headings: [{ title: '하나', content: '앞' }, { title: '둘', content: '뒤' }], bodyPlain: '하나\n\n앞\n\n\n둘\n\n뒤' };
    const once = settleOutfitList(post, told, 'homefeed');
    expect(once.headings[0]!.content).toBe('앞');
    expect(once.headings[1]!.content).toContain('598,000원');
    expect(once.bodyPlain.endsWith(once.headings[1]!.content)).toBe(true);
    expect(settleOutfitList(once, told, 'homefeed')).toEqual(once);
    expect(settleOutfitList(post, null, 'homefeed')).toBe(post);
  });
  it('종류 이름뿐인 상품은 더 길게 적는다', () => expect(shortOffer('남자코트 롱코트 맥코트 오버핏 무릎')).toBe('남자코트 롱코트 맥코트 오버핏 무릎'));
  it.each([['[보브] 구스 다운 벨티드 롱 코트_블랙 7116417Y04', '보브 구스 다운 벨티드 롱 코트'], ['[현대백화점][캉골] 스웨이드 토트백 4039 다크브라운', '캉골 스웨이드 토트백'], ['[헤지스 남성] [스테디셀러] 로고자수 울 반집업니트 HZ12', '헤지스 로고자수 울 반집업니트'], ['싱클레어 네이비 깊은 볼캡 얼굴 작아보이는 대두', '싱클레어 네이비 깊은 볼캡']])('상품 이름 줄이기 %s', (name, want) => expect(shortOffer(name)).toBe(want));
});
