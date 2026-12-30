import { describe, expect, it, vi } from 'vitest';
import { buildCompactPromptFromSource } from '../content/compactPrompt/compactSelect';
import { livedStoriesFor, storyTopic, withLivedStories } from '../content/livedStories/livedSource';
import { findLivedStories, readStories, readTroubleWords, type LivedStory } from '../content/livedStories/livedStories';
import { buildStoryBlock, storyMaterial, STORY_HEAD } from '../content/livedStories/storyBlock';
import { buildRepairPrompt } from '../content/readerGate/gateRepair';
import { questionLinks, questionOf, readAskedPosts } from '../crawler/livedStories/askedPosts';
import { photoStudyBlock } from '../imageNarrative/narrativeBuilder/photoStudy';

const BODY = '줄눈이 안 지워져요. 락스를 4일 연속으로 해도 안 지워지고 휴지에 적셔서 오래 불려도 보았고, 솔로 박박 닦아보기도 했습니다. 도저히 지워지지가 않는데 얘 정체가 뭘까요. 점점 퍼지는 것 같아 걱정입니다.';
const POST = { title: '화장실 줄눈', body: BODY, url: 'https://kin.naver.com/qna/detail.naver?docId=1' };
const TOLD = { post: 1, tried: ['휴지에 적셔서 오래 불려도 보았고', '솔로 박박 닦아보기도 했습니다'], stuck: '락스를 4일 연속으로 해도 안 지워지고', felt: '점점 퍼지는 것 같아 걱정입니다', said: '도저히 지워지지가 않는데 얘 정체가 뭘까요' };
const reply = (...stories: object[]): string => `네. ${JSON.stringify({ stories })}`;
const STORY: LivedStory = { tried: TOLD.tried, stuck: TOLD.stuck, felt: TOLD.felt, said: TOLD.said };

describe('겪은 사람들의 사연: 있는 말만 옮긴다', () => {
  it('원문에 없는 말, 전화나 주소가 든 말은 버리고, 막힌 일이 없는 글은 사연이 아니다', () => {
    expect(readStories(reply(TOLD), [POST])).toEqual([STORY]);
    expect(readStories(reply({ ...TOLD, tried: ['식초를 부어 봤어요', TOLD.tried[1]], felt: '밤새 울었습니다' }), [POST])).toEqual([{ ...STORY, tried: [TOLD.tried[1]], felt: '' }]);
    expect(readStories(reply({ ...TOLD, post: 7 }), [POST])).toEqual([]);
    expect(readStories(reply({ post: 1, tried: [], stuck: '', felt: TOLD.felt, said: TOLD.said }), [POST])).toEqual([]);
    const ad = { ...POST, body: `${BODY} 010-1234-5678 로 전화 주세요.` };
    expect(readStories(reply({ ...TOLD, stuck: '010-1234-5678 로 전화 주세요' }), [ad])[0]?.stuck).toBe('');
    expect(readStories('모르겠습니다', [POST])).toEqual([]);
  });

  it('물건 이름만 있으면 겪는 일로 바꿔 찾고, 산 사람의 긴 후기도 같이 읽는다', async () => {
    expect(readTroubleWords('{"words": ["줄눈 곰팡이 안 지워져요?", "", 3]}')).toEqual(['줄눈 곰팡이 안 지워져요']);
    const ask = vi.fn(async (prompt: string) => (prompt.includes('지식인에 물어볼 때') ? '{"words":["줄눈 곰팡이 안 지워져요"]}' : reply({ ...TOLD, post: 2, tried: [], stuck: '예전 것은 하루만 지나도 다시 까매져서', felt: '', said: '' })));
    const readPosts = vi.fn(async () => [POST]);
    const review = `예전 것은 하루만 지나도 다시 까매져서 결국 욕실에 들어가기가 싫어졌거든요. 그래서 이걸로 바꿨는데 냄새도 덜하고 손도 덜 가요. ${'좋아요 '.repeat(10)}`;
    const stories = await findLivedStories({ topic: '줄눈 청소제', reviews: [review, '좋아요'] }, { ask, readPosts, log: () => undefined });
    expect(readPosts).toHaveBeenCalledWith('줄눈 곰팡이 안 지워져요');
    expect(ask.mock.calls[1]![0]).toContain('[글 2] 산 사람이 남긴 말');
    expect(stories).toEqual([{ tried: [], stuck: '예전 것은 하루만 지나도 다시 까매져서', felt: '', said: '' }]);
  });

  it('올라온 글이 없거나 엔진이 답하지 못해도 글은 멈추지 않는다', async () => {
    const quiet = { log: () => undefined };
    const answers = async (prompt: string): Promise<string> => (prompt.includes('지식인에 물어볼 때') ? '{"words":["줄눈 곰팡이 안 지워져요"]}' : reply(TOLD));
    expect(await findLivedStories({ topic: 'x' }, { ...quiet, ask: answers, readPosts: async () => [] })).toEqual([]);
    expect(await findLivedStories({ topic: 'x' }, { ...quiet, ask: async () => { throw new Error('한도'); }, readPosts: async () => [POST] })).toEqual([]);
    expect(await findLivedStories({ topic: 'x' }, { ...quiet, ask: answers, readPosts: async () => { throw new Error('끊김'); } })).toEqual([]);
  });
});

describe('지식인 읽기', () => {
  const list = '<dl><dt><a href="https://kin.naver.com/qna/detail.naver?dirId=1&docId=11">가</a></dt></dl><dl><dt><a href="/qna/detail.naver?dirId=1&docId=12">나</a></dt></dl><dl><dt><a href="/qna/detail.naver?dirId=1&docId=12&answerNo=2">나</a></dt></dl><dl><dt><a href="https://other.example/qna/detail?docId=13">남</a></dt></dl>';
  const page = (text: string): string => `<title>줄눈 : 지식iN</title><div class="questionDetail">${text}<script>x()</script></div><div class="answer">답변입니다</div>`;

  it('같은 물음은 한 번만, 답변과 짧은 물음은 빼고 물음 글만 읽는다', async () => {
    expect(await questionLinks(list)).toHaveLength(2);
    expect(await questionOf(page(`${BODY}<br>둘째 줄`), 'u')).toEqual({ title: '줄눈', body: `${BODY} 둘째 줄`, url: 'u' });
    expect(await questionOf(page('추천해 주세요'), 'u')).toBeNull();
    const read = vi.fn(async (url: string) => { if (url.includes('list.naver')) return list; if (url.includes('docId=11')) throw new Error('끊김'); return page(BODY); });
    expect((await readAskedPosts('줄눈 곰팡이', read)).map(({ body }) => body)).toEqual([BODY]);
    expect(await readAskedPosts('줄눈', async () => { throw new Error('끊김'); })).toEqual([]);
  });
});

describe('사연을 글에 넣는 길', () => {
  it('뉴스와 병원 · 법률 글에서는 찾지 않는다', () => {
    expect(storyTopic({ categoryHint: '생활' }, 'seo', '욕실 줄눈 곰팡이')).toEqual({ topic: expect.stringContaining('줄눈') });
    expect(storyTopic({}, 'seo', '욕실 줄눈 곰팡이')).not.toBeNull();
    for (const category of ['사회', '경제', '연예']) expect(storyTopic({ categoryHint: category }, 'seo', '금리 인상')).toBeNull();
    expect(storyTopic({}, 'homefeed', '드라마 결말')).toBeNull();
    expect(storyTopic({ businessInfo: { industry: '치과' } }, 'business', '임플란트 통증')).toBeNull();
    expect(storyTopic({ businessInfo: { industry: '욕실 타일' } }, 'business', '욕실 방수공사')).toEqual({ topic: expect.any(String) });
    expect(storyTopic({ productInfo: { name: '줄눈 청소제' }, productReviews: ['좋아요'] }, 'affiliate', '줄눈')).toEqual({ topic: '줄눈 청소제', reviews: ['좋아요'] });
    expect(storyTopic({}, null, '줄눈')).toBeNull();
  });

  it('고른 엔진이 없으면 찾지 않고, 이미 찾은 것은 다시 찾지 않는다', async () => {
    const wiring = { keyword: '욕실 줄눈 곰팡이', mode: 'seo' as const, resolveRoute: async () => null, credentials: {}, log: () => undefined };
    expect(await livedStoriesFor({}, wiring)).toEqual([]);
    const callModel = vi.fn(async (prompt: string) => (prompt.includes('지식인에 물어볼 때') ? '{"words":["줄눈 곰팡이 안 지워져요"]}' : reply(TOLD)));
    expect(await livedStoriesFor({}, { ...wiring, resolveRoute: async () => ({ callModel }) }, async () => [POST])).toEqual(process.env.BLN_LIVED_STORIES === '0' ? [] : [STORY]);
    expect(await livedStoriesFor({ livedStories: [STORY] }, wiring)).toEqual([STORY]);
  });

  it('사연은 자료에 한 번 들어가고, 글쓴이가 겪었다고 하지 말라는 말이 같이 간다', () => {
    const source = withLivedStories({ rawText: `자료입니다. ${'가나다 '.repeat(80)}`, title: '줄눈 곰팡이' }, [STORY]);
    const prompt = buildCompactPromptFromSource(source, 'seo', { keyword: '줄눈 곰팡이' });
    expect(prompt.split(TOLD.said)).toHaveLength(2);
    expect(prompt).toContain('그 일을 글쓴이가 겪었다고 하지 않는다');
    expect(prompt).not.toContain('나만 그런 게 아니더라');
    expect(buildCompactPromptFromSource({ ...source, personalExperience: '저도 락스를 부어 봤어요' }, 'seo', { keyword: '줄눈 곰팡이' })).toContain('나만 그런 게 아니더라');
    expect(withLivedStories(source, [STORY])).toBe(source);
    const none = { rawText: '자료' };
    expect(withLivedStories(none, [])).toBe(none);
  });

  it('검색해서 온 글에서는 답 다음에 짧게 서고, 독자 심사 뒤에도 통째로 빠지지 않는다', () => {
    const source = withLivedStories({ rawText: `자료입니다. ${'가나다 '.repeat(80)}`, title: '줄눈 곰팡이' }, [STORY]);
    const searched = buildCompactPromptFromSource(source, 'seo', { keyword: '줄눈 곰팡이' });
    expect(searched).toContain(`자료 맨 끝의 ${STORY_HEAD}을 쓰는 법`);
    expect(searched).toContain('답부터 한다');
    expect(searched).not.toContain('네 문장에서 여섯 문장');
    expect(buildCompactPromptFromSource(source, 'homefeed', { keyword: '줄눈 곰팡이' })).toContain('네 문장에서 여섯 문장');
    const mend = (material: string): string => buildRepairPrompt({ mode: 'mate', article: '글', material, notes: [['나감: 남의 이야기']], today: '2026-12-30' });
    expect(mend(source.rawText)).toContain('통째로 빼거나 방법만 적은 줄로 바꾸지 않는다');
    expect(mend('자료')).not.toContain(STORY_HEAD);
  });

  it('시공 사진 글에는 손님의 물음 옆에 선다', () => {
    const block = photoStudyBlock({ word: '욕실 줄눈 시공', reader: '', questions: [], related: [], material: '', stories: [STORY] });
    expect(block).toContain('해 본 것: 휴지에 적셔서');
    expect(block).toContain('우리 손님이 그랬다고는 하지 않는다');
    expect(photoStudyBlock({ word: '욕실 줄눈 시공', reader: '', questions: [], related: [], material: '' })).not.toContain('겪은 사람들');
    expect(buildStoryBlock([], 'shop')).toBe('');
    expect(storyMaterial(null)).toBe('');
  });
});
