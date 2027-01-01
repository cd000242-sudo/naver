import { describe, expect, it } from 'vitest';
import { buildCompactPrompt } from '../content/compactPrompt/buildCompactPrompt';
import { belongs, findSearchedWords } from '../content/shoppingTitle/searchedWords';
import { buildSearchedWordsBlock, carriesWords } from '../content/shoppingTitle/shoppingTitleRules';
import { buildTitleMendPrompt, readMendedTitle, settleShoppingTitle } from '../content/shoppingTitle/settleShoppingTitle';
import { searchedWordsFor } from '../content/shoppingTitle/searchedSource';

/** What the search box completed on 2027-01-01, shortened. */
const BOX: Readonly<Record<string, readonly string[]>> = {
  방한화: ['방한화', '남자 방한화', '노스페이스 방한화', '호카 방한화', '방한화 추천', '방한화 여성'],
  겨울: ['겨울왕국', '겨울 코디', '겨울 여행지'],
  방수: ['방수 스프레이', '방수 페인트'],
  '남성 방수 방한화': ['남성 방수 방한화', '남성 방수 방한화 추천', '호카 남성 방수 방한화'],
  '겨울 방한화': ['겨울 방한화 남성', '남성 겨울 방한화', '겨울 방한화 여성'],
  '방수 방한화': ['남자 방수 방한화', '여성 방수 방한화', '완전방수 방한화', '방수 방한화 등산화'],
  와이퍼: ['자동차 와이퍼', '와이퍼 블레이드', '불스원 와이퍼', '와이퍼 추천'],
  비전: ['애플 비전', '컴퓨터 비전', '비전 프로'],
  '벤딕트 와이퍼': ['벤딕트 와이퍼', '벤딕트 와이퍼 리필', '벤딕트 와이퍼 교체 방법'],
  전기압력밥솥: ['쿠쿠 전기압력밥솥', '쿠첸 전기압력밥솥', '6인용 전기압력밥솥'],
  '쿠쿠 전기압력밥솥': ['쿠쿠 전기압력밥솥', '쿠쿠 전기압력밥솥 6인용'],
};
const box = async (word: string): Promise<readonly string[]> => BOX[word] ?? [];
const BOOTS = '핫앤핫 방한화 남성 겨울 방수 기모 털 작업화 방한신발 : GOPHER';
const found = { words: ['남자 방수 방한화', '겨울 방한화'], unknownBrand: '핫앤핫', kind: '방한화' };
const article = { selectedTitle: '양말을 두 겹이나 껴 신고도 발이 시린 사람이 볼 핫앤핫 작업화', introduction: '새벽 6시, 발가락부터 시려요. 한 짝에 260g이에요.', headings: [{ title: '안쪽이 털이에요', content: '발목까지 와요.' }], conclusion: '' };

describe('the words people type for a product', () => {
  it('keeps what fits this product, leaves other makers and the other sex out, and tells a maker nobody types', async () => {
    const answer = await findSearchedWords({ name: BOOTS, keyword: '남성 방수 방한화' }, box);
    expect(answer?.kind).toBe('방한화');
    expect(answer?.words[0]).toBe('남성 방수 방한화');
    expect(answer?.words).toContain('남자 방수 방한화');
    expect(answer?.words.join(' ')).not.toMatch(/호카|노스페이스|여성|완전방수|등산화/);
    expect(answer?.unknownBrand).toBe('핫앤핫');
    // The same words in another order are one search.
    expect(answer?.words.filter((word) => word.split(' ').sort().join() === '겨울,남성,방한화'.split(',').sort().join())).toHaveLength(1);
  });

  it('finds the kind of thing by what it is completed with, not by the last word of the keyword', async () => {
    const answer = await findSearchedWords({ name: '벤딕트 와이퍼 자동차 블레이드 실리콘 더 비전 : 벤딕트', keyword: '벤딕트 와이퍼 더 비전', material: '고무만 갈아 끼우는 리필이 있어요' }, box);
    expect(answer?.kind).toBe('와이퍼');
    expect(answer?.words).toEqual(expect.arrayContaining(['벤딕트 와이퍼', '벤딕트 와이퍼 리필']));
    expect(answer?.unknownBrand).toBe('');
  });

  it('reads the Korean part of a listing word, and gives up quietly when the box knows nothing', async () => {
    expect((await findSearchedWords({ name: '쿠쿠 6인용 IH전기압력밥솥 CRP-LHTR0610FW : 쿠쿠공식몰' }, box))?.words[0]).toBe('쿠쿠 전기압력밥솥');
    expect(await findSearchedWords({ name: '알수없는 물건이름 하나' }, async () => [])).toBeNull();
    expect((await findSearchedWords({ name: BOOTS, keyword: '남성 방한화' }, async () => []))?.words).toEqual(['남성 방한화']);
  });

  it('allows a tail about use only when the material speaks of it', () => {
    expect(belongs('벤딕트 와이퍼 리필', '와이퍼', ['벤딕트'], '리필 고무가 있다')).toBe(true);
    expect(belongs('벤딕트 와이퍼 리필', '와이퍼', ['벤딕트'], '')).toBe(false);
    expect(belongs('벤딕트 와이퍼 후기', '와이퍼', ['벤딕트'], '후기')).toBe(false);
  });
});

describe('the title', () => {
  it('is read for the words, whatever the spacing and wherever they stand', () => {
    expect(carriesWords('남자방수방한화, 새벽에 나가는 사람만 아는 차이', found.words)).toBe(true);
    expect(carriesWords('옷은 껴입었는데 발만 시린 날, 발끝까지 털인 남자 방수 방한화', found.words)).toBe(true);
    expect(carriesWords(article.selectedTitle, found.words)).toBe(false);
  });

  it('is asked for in the writing instruction: the words, the unknown maker and the titles it will stand among', () => {
    const prompt = buildCompactPrompt({ mode: 'affiliate', rawText: '상품 자료 '.repeat(60), keyword: '남성 방수 방한화', searched: { ...found, titles: ['제목 하나', '제목 둘', '제목 셋'] } });
    expect(prompt).toContain('[검색창에서 사람들이 치는 말 — 오늘');
    expect(prompt).toContain('- 남자 방수 방한화');
    expect(prompt).toContain('"핫앤핫"은(는) 검색창에서');
    expect(prompt).toContain('- 제목 둘');
    // Forcing them to the front lost the blind comparison.
    expect(prompt).toContain('맨 앞이 아니어도 된다');
    expect(prompt).not.toMatch(/앞 \d+자 안/u);
    expect(buildSearchedWordsBlock({ ...found, titles: ['하나뿐'] })).not.toContain('하나뿐');
    expect(buildSearchedWordsBlock(null)).toBe('');
    // A title the person fixed needs no advice, and a homefeed post is not a search post.
    expect(buildCompactPrompt({ mode: 'affiliate', rawText: '자료', confirmedTitle: '정한 제목', searched: found })).not.toContain('- 남자 방수 방한화');
    expect(buildCompactPrompt({ mode: 'homefeed', rawText: '자료', searched: found })).not.toContain('- 남자 방수 방한화');
  });

  it('is reworded once when the words are missing, and nothing else is let in', async () => {
    const good = '남자 방수 방한화, 양말 두 겹 껴 신던 사람이 벗은 까닭';
    const run = (reply: string, more = {}) => settleShoppingTitle(article, { found, locked: false, timeoutMs: 1000, log: () => undefined, resolveCall: async () => async () => reply, ...more });
    expect((await run(`제목: "${good}"`)).selectedTitle).toBe(good);
    expect((await run(good, { locked: true })).selectedTitle).toBe(article.selectedTitle);
    expect((await run(good, { timeoutMs: null })).selectedTitle).toBe(article.selectedTitle);
    expect((await run('', { resolveCall: async () => { throw new Error('끊김'); } })).selectedTitle).toBe(article.selectedTitle);
    expect(readMendedTitle('남자 방수 방한화 써보니 양말이 필요 없었어요', article, found)).toBe('');
    expect(readMendedTitle('남자 방수 방한화, 한 짝 480g인데 발이 안 시려요', article, found)).toBe('');
    expect(readMendedTitle('남자 방수 방한화, 한 짝 260g인데 발이 안 시려요', article, found)).not.toBe('');
    expect(buildTitleMendPrompt(article, found)).toContain('안쪽이 털이에요');
  });
});

describe('asking before a post is written', () => {
  const deps = { suggest: box, titles: async () => ['뜬 제목 하나', '뜬 제목 둘', '뜬 제목 셋'], log: () => undefined };
  it('asks for shopping posts only and never stops an article', async () => {
    const source = { contentMode: 'affiliate', title: '제목 칸', rawText: `상품명: ${BOOTS}\n가격: 51,900원` };
    expect((await searchedWordsFor(source, '남성 방수 방한화', deps))?.titles).toHaveLength(3);
    expect(await searchedWordsFor({ ...source, contentMode: 'seo' }, '남성 방수 방한화', deps)).toBeNull();
    expect(await searchedWordsFor(source, '방한화', { ...deps, suggest: async () => { throw new Error('막힘'); } })).toBeNull();
  });
});
