import { describe, expect, it, vi } from 'vitest';
import { parseGoodsShelf, parseWordShelf } from '../analytics/lewordShelf';

vi.mock('electron', () => ({ app: {}, BrowserWindow: {}, clipboard: {}, ipcMain: {}, shell: {} }));
import { createLewordShelfReader } from '../main/ipc/lewordShelfHandlers';

/** [2026-12-29 사장님] 「제휴랑 네이버 추천 황금키워드도 추가해서 볼 수 있게」. */
const NOW = Date.parse('2026-12-29T09:00:00Z');
const row = (keyword: string, searchVolume = 5000, documentCount = 900) => ({ keyword, searchVolume, documentCount });
const picks = (...rows: unknown[]) => ({ builtAt: '2026-12-29T05:00:00Z', topics: [{ topic: '육아·결혼', rows }, { topic: '비즈니스·경제', rows: [] }] });
const seats = (map: Record<string, unknown>) => ({ schemaVersion: 1, seats: map });
const fresh = '2026-12-29T03:00:00Z';
const words = (shelf: ReturnType<typeof parseWordShelf>) => shelf?.groups.flatMap((group) => group.items) ?? [];

describe('추천 황금키워드', () => {
  it('작은 블로그가 오른 말이 맨 앞, 이번 주 글이 있는 말이 다음이고, 본 것만 적는다', () => {
    const shelf = parseWordShelf(picks(row('안 본 말'), row('이번 주 말'), row('작은 블로그 말', 5000, 90000)), seats({
      '이번 주 말': { at: fresh, seat: 'open', week: 3 }, '작은 블로그 말': { at: fresh, seat: 'open', week: 2, small: { age: 1.4, visitors: 120 } },
    }), NOW);
    expect(words(shelf).map((item) => [item.keyword, item.rank, item.proof])).toEqual([
      ['작은 블로그 말', 0, '하루 120명 오는 블로그가 글을 쓴 지 하루 만에 첫 화면에 올렸습니다.'],
      ['이번 주 말', 1, '이번 주에 쓴 블로그 글 3개가 첫 화면에 있습니다.'],
      ['안 본 말', 2, ''],
    ]);
    expect(shelf?.groups.map((group) => group.name)).toEqual(['육아·결혼']);
  });
  it('지금 써도 못 들어가는 자리, 글이 더 많은 말, 검색이 없는 말은 뺀다', () => {
    const shelf = parseWordShelf(picks(row('막힌 자리'), row('블로그 없는 자리'), row('글이 더 많은 말', 100, 5000), row('검색 없음', 0), row('남는 말')), seats({
      '막힌 자리': { at: fresh, seat: 'shut' }, '블로그 없는 자리': { at: fresh, seat: 'quiet' },
    }), NOW);
    expect(words(shelf).map((item) => item.keyword)).toEqual(['남는 말']);
  });
  it('이틀 지난 첫 화면은 말하지 않고, 이름이 겹치는 낱말에 속지 않는다', () => {
    const shelf = parseWordShelf(picks(row('오래된 말'), row('constructor')), seats({ '오래된 말': { at: '2026-12-26T03:00:00Z', seat: 'shut' } }), NOW);
    expect(words(shelf).map((item) => [item.keyword, item.proof])).toEqual([['오래된 말', ''], ['constructor', '']]);
  });
  it('주소나 줄바꿈이 섞인 말, 깨진 파일은 받지 않는다', () => {
    expect(words(parseWordShelf(picks(row('https://x.kr 광고'), row('가'.repeat(90)), row('두 줄\n말')), null, NOW)).map((item) => item.keyword)).toEqual(['두 줄 말']);
    for (const broken of [null, 'x', {}, { topics: 'x' }, { builtAt: 'x', topics: [] }]) expect(parseWordShelf(broken, broken, NOW)).toBeNull();
  });
});

describe('제휴 황금키워드', () => {
  const now = { schemaVersion: 1, builtAt: '2026-12-29T01:00:00Z', rows: [
    { keyword: '가습기 추천', volume: 9000, docs: 100, week: 4, category: 50000003, product: { name: '한일 가습기 3L', price: 49000, reviews: 210, image: 'https://shopping-phinf.pstatic.net/a.jpg' } },
    { keyword: '두쫀쿠', volume: 800, docs: 10, week: 1, category: 50000006, small: { age: 0.2, visitors: 30 }, product: { name: '두바이 쿠키', image: 'http://evil.example/a.jpg' } },
  ] };
  const coupang = { products: [{ keyword: '양배추즙', name: '더반한 양배추즙 100ml', price: 19900, image: 'https://t2.coupangcdn.com/a.jpg', searchVolume: 40, documentCount: 0 }] };
  it('분야로 묶고 쿠팡은 맨 뒤에 두며, 사진은 네이버와 쿠팡 것만 받는다', () => {
    const shelf = parseGoodsShelf({ now, golden: { schemaVersion: 1, categories: { 가전디지털: { keywords: [{ keyword: '가습기추천', volume: 100, docs: 1 }, { keyword: '전기포트', volume: 100, docs: 1 }] } } }, coupang });
    expect(shelf?.groups.map((group) => [group.name, group.items.map((item) => item.keyword)])).toEqual([
      ['가전디지털', ['가습기 추천', '전기포트']], ['식품', ['두쫀쿠']], ['쿠팡 인기 상품', ['양배추즙']]]);
    const [humidifier, cookie, juice] = ['가전디지털', '식품', '쿠팡 인기 상품'].map((name) => shelf!.groups.find((group) => group.name === name)!.items[0].product);
    expect(humidifier).toEqual({ name: '한일 가습기 3L', price: 49000, reviews: 210, image: 'https://shopping-phinf.pstatic.net/a.jpg', shop: '' });
    expect([cookie?.image, juice?.shop, juice?.image]).toEqual(['', 'coupang', 'https://t2.coupangcdn.com/a.jpg']);
  });
  it('자료 하나가 없어도 나머지로 보여 주고, 다 없으면 없다고 한다', () => {
    expect(parseGoodsShelf({ now: null, golden: null, coupang: { ...coupang, collectedAt: fresh } })?.groups).toHaveLength(1);
    expect(parseGoodsShelf({})).toBeNull();
  });
});

describe('받아 오기', () => {
  const file = (url: string) => (url.includes('today-picks') ? picks(row('하나')) : url.includes('seat-now') ? seats({}) : null);
  const reader = (over = {}) => {
    const source = { fetchJson: vi.fn(async (url: string): Promise<unknown> => file(url)), readSaved: vi.fn(async (): Promise<unknown> => null), writeSaved: vi.fn(async () => undefined), now: vi.fn(() => NOW), ...over };
    return { source, read: createLewordShelfReader(source) };
  };
  it('30분 동안은 다시 받지 않고, 다시 불러오기를 누르면 받는다', async () => {
    const { source, read } = reader();
    await read('words'); await read('words');
    expect(source.fetchJson).toHaveBeenCalledTimes(2);
    await read('words', true);
    expect(source.fetchJson).toHaveBeenCalledTimes(4);
    source.now.mockReturnValue(NOW + 31 * 60_000);
    await read('words');
    expect(source.fetchJson).toHaveBeenCalledTimes(6);
  });
  it('첫 화면 자료만 못 받으면 키워드는 그대로 나온다', async () => {
    const { read } = reader({ fetchJson: async (url: string) => { if (url.includes('seat')) throw new Error('끊김'); return file(url); } });
    expect((await read('words')).shelf?.groups[0].items[0].keyword).toBe('하나');
  });
  it('인터넷이 안 되면 전에 받은 것을 전에 받은 것이라고 밝히고, 그것도 없으면 까닭을 말한다', async () => {
    const down = async () => { throw new Error('끊김'); };
    const saved = parseWordShelf(picks(row('전에 받은 말')), null, NOW);
    expect(await reader({ fetchJson: down, readSaved: async () => saved }).read('words')).toEqual({ success: true, shelf: saved, saved: true });
    expect(await reader({ fetchJson: down, readSaved: async () => ({ groups: 1 }) }).read('words')).toMatchObject({ success: false, message: expect.stringContaining('끊김') });
    expect((await reader({ fetchJson: down }).read('goods')).success).toBe(false);
  });
});
