/** [2026-12-28 사장님] "오늘의 홈판에 그리드로 이미지도 같이 보여 주면 안 되나" — 글감에 맞는 뉴스 사진을 찾아 카드에 붙인다. 인터넷 없이 돈다. */
import { mkdtemp, readdir, rm, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { newsSearchUrl, parseNewsHits, pickNewsForStory } from '../analytics/homefeedPictures';
import type { HomefeedTodayStory } from '../analytics/homefeedToday';
import { createHomefeedPictureFinder, createPictureStore, type HomefeedPictureSource } from '../main/services/homefeedPictureFinder';

const NOW = Date.parse('2026-12-28T03:00:00Z');
const li = (n: number, title: string, when = '3시간 전', picture = true) => `<li data-docid="d${n}"> <strong class="tit_item" title="한빛일보"></strong> <span class="txt_docinfo">${when}</span>
  <div class="wrap_news">${picture ? `<div class="wrap_thumb" id="newsCollImg${n}"><a href="x"><img src="data:," data-original-src="https://t.example/${n}"></a></div>` : ''}
  <a data-action-type="ks" class="tit_main fn_tit_u" href="https://news.example/${n}?a=1&amp;b=2" onclick="x" target="_blank"> ${title} </a><a class="desc" href="y"> 김하나가 <b>시상식</b>에 나왔다 </a></div></li>`;
const story = (over: Partial<HomefeedTodayStory> = {}): HomefeedTodayStory => ({
  id: 's1', group: '연예·방송', field: '방송', tier: 0, publishedAt: '2026-12-28T00:00:00Z', signs: [], words: ['흰 드레스'], seen: '김하나가 시상식에서 흰 드레스를 다시 입었다',
  angles: [{ kind: '옷', why: '', titles: ['제목'], keyword: '김하나 시상식 드레스', photo: '', guide: 'g' }, { kind: '돈', why: '', titles: ['제목'], keyword: '김하나 협찬', photo: '', guide: 'g' }], ...over,
});

describe('뉴스 검색 화면 읽기', () => {
  it('사진이 있는 기사만, 제목 · 언론사 · 지난 날수까지 읽는다', () => {
    const hits = parseNewsHits(`<ul>${li(0, '<b>김하나</b>, 시상식 &#34;흰 드레스&quot;')}${li(1, '사진 없는 기사', '1일 전', false)}${li(2, '지난 기사', '2026.12.18')}</ul>`, NOW);
    expect(hits).toHaveLength(2);
    expect(hits[0]).toMatchObject({ page: 'https://news.example/0?a=1&b=2', title: '김하나, 시상식 "흰 드레스"', text: '김하나가 시상식에 나왔다', press: '한빛일보' });
    expect(hits[0].ageDays).toBeCloseTo(0.125);
    expect(hits[1].ageDays).toBeGreaterThan(9);
    expect(parseNewsHits('<html>막힘</html>')).toEqual([]);
    expect(newsSearchUrl('김하나 드레스')).toContain(encodeURIComponent('김하나 드레스'));
  });
});

describe('글감에 맞는 기사 고르기', () => {
  const pick = (...titles: string[]) => pickNewsForStory(story(), '김하나 시상식 드레스', titles.map((title, n) => parseNewsHits(li(n, title), NOW)[0])).map((hit) => hit.title);
  it('가장 가까운 기사가 앞에 오고, 조사가 붙은 이름도 알아본다', () => {
    expect(pick('김하나, 새 영화 첫 시사회 드레스', '김하나는 왜 시상식에 흰 드레스를 또 입었나')[0]).toBe('김하나는 왜 시상식에 흰 드레스를 또 입었나');
  });
  it('흔한 낱말 하나만 같은 기사, 오래된 기사는 쓰지 않는다 (틀린 사진보다 빈자리가 낫다)', () => {
    expect(pick('국민 배우 아내, 파격 드레스 차림')).toEqual([]);
    expect(pickNewsForStory(story(), '김하나 시상식 드레스', parseNewsHits(li(0, '김하나 시상식 흰 드레스', '2026.11.01'), NOW))).toEqual([]);
  });
});

describe('사진 찾기', () => {
  const source = (over: Partial<HomefeedPictureSource> = {}) => ({
    fetchText: vi.fn(async (_url: string) => li(0, '김하나 시상식 흰 드레스') + li(1, '김하나 시상식 드레스 한 벌 더')),
    articlePhoto: vi.fn(async (page: string): Promise<string | undefined> => `${page}#photo`),
    fetchImage: vi.fn(async (_url: string) => Buffer.from('x')), shrink: vi.fn(async (_buffer: Buffer): Promise<string | undefined> => 'data:image/jpeg;base64,AA'),
    read: vi.fn(async (_id: string) => undefined), write: vi.fn(async () => {}), ...over,
  });
  it('기사의 대표 사진을 언론사 이름과 함께 돌려주고, 같은 글감은 한 번만 찾는다', async () => {
    const from = source(), find = createHomefeedPictureFinder(from);
    const [first, second] = await Promise.all([find(story()), find(story())]);
    expect(first).toEqual({ image: 'data:image/jpeg;base64,AA', source: '한빛일보' });
    expect(second).toBe(first);
    expect(from.fetchText).toHaveBeenCalledTimes(1);
    expect(from.write).toHaveBeenCalledWith('s1', first);
  });
  it('첫 기사에 쓸 사진이 없으면 다음 기사로 가고, 맞는 기사가 없으면 다음 검색어로 묻는다', async () => {
    const next = source({ articlePhoto: vi.fn(async (page: string) => { if (page.includes('/0')) throw new Error('403'); return page; }) });
    expect((await createHomefeedPictureFinder(next)(story()))?.source).toBe('한빛일보');
    expect(next.fetchImage).toHaveBeenCalledTimes(1);
    const none = source({ fetchText: vi.fn(async (_url: string) => li(0, '전혀 다른 소식')) });
    expect(await createHomefeedPictureFinder(none)(story())).toBeNull();
    expect(none.fetchText).toHaveBeenCalledTimes(2);
    expect(none.write).toHaveBeenCalledWith('s1', null);
  });
  it('인터넷이 끊긴 것은 「사진 없음」으로 적지 않고 다음에 다시 찾는다', async () => {
    const fetchText = vi.fn(async (_url: string) => li(0, '김하나 시상식 흰 드레스')).mockRejectedValueOnce(new Error('timeout'));
    const from = source({ fetchText }), find = createHomefeedPictureFinder(from);
    expect(await find(story())).toBeNull();
    expect(from.write).not.toHaveBeenCalled();
    expect(await find(story())).not.toBeNull();
  });
  it('한꺼번에 넷까지만 찾는다', async () => {
    let now = 0, most = 0;
    const from = source({ fetchText: vi.fn(async (_url: string) => { now += 1; most = Math.max(most, now); await new Promise((done) => setTimeout(done, 5)); now -= 1; return ''; }) });
    const find = createHomefeedPictureFinder(from);
    await Promise.all(Array.from({ length: 12 }, (_, n) => find(story({ id: `s${n}` }))));
    expect(most).toBe(4);
    expect(from.fetchText).toHaveBeenCalledTimes(24);
  });
});

describe('받아 둔 사진', () => {
  it('다시 켜도 찾지 않고, 사흘 지난 것은 지우고, 「없음」은 세 시간 뒤 다시 찾는다', async () => {
    const folder = await mkdtemp(path.join(tmpdir(), 'bln-homefeed-picture-'));
    try {
      let now = Date.now();
      const picture = { image: 'data:image/jpeg;base64,AA', source: '한빛일보' };
      const store = createPictureStore(() => folder, () => now);
      await store.write('a', picture); await store.write('b', null);
      expect(await store.read('a')).toEqual(picture);
      expect(await store.read('b')).toBeNull();
      expect(await store.read('c')).toBeUndefined();
      now += 4 * 60 * 60 * 1000;
      expect(await store.read('b')).toBeUndefined();
      expect(await store.read('a')).toEqual(picture);
      const old = new Date(now - 5 * 24 * 60 * 60 * 1000);
      for (const name of await readdir(folder)) await utimes(path.join(folder, name), old, old);
      await createPictureStore(() => folder, () => now).read('zzz');
      await vi.waitFor(async () => expect(await readdir(folder)).toEqual([]));
    } finally { await rm(folder, { recursive: true, force: true }); }
  });
});
