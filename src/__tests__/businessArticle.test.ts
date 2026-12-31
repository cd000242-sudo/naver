import { describe, expect, it } from 'vitest';
import { businessPlaceOf, businessTagsFor, saysJob, settleBusinessTitle } from '../content/businessLocal/businessArticle';
import { takeAngleNotes } from '../content/compactPrompt/compactAngleRules';
import { COMPACT_BUSINESS_RULES } from '../content/compactPrompt/compactBusinessRules';
import { buildCompactOutputContract } from '../content/compactPrompt/compactOutput';
import { buildCompactPromptFromSource } from '../content/compactPrompt/compactSelect';

const source = {
  contentMode: 'business',
  metadata: { keywords: ['부산 하수구막힘', '싱크대 막힘'] },
  businessInfo: { name: '맑은설비', industry: '하수구 설비', phone: '010-1234-5678', region: '부산', serviceArea: 'regional' },
  personalExperience: '부산진구 연지동 아파트 8층. 어제 뚫었는데 오늘 또 찼다고 연락 옴',
};
const KEYWORD = '부산 하수구막힘';

describe('a business post is finished with the place and the job', () => {
  it('reads the place from what the shop typed, not from collected articles', () => {
    expect(businessPlaceOf(source, KEYWORD)).toMatchObject({ city: '부산', gu: '부산진구', dong: '연지동', site: '아파트' });
    expect(businessPlaceOf({ ...source, rawText: '서울 강남구 역삼동 식당 하수구' } as never, KEYWORD)).toMatchObject({ gu: '부산진구' });
  });

  it('tags: the typed job first, then the place, the jobs of the same customer and the shop; no pieces of a sentence', () => {
    const tags = businessTagsFor({ hashtags: ['아랫집 천장 누수가 걱정될 때', '배수구 냄새'], customer: { words: ['하수구막힘', '싱크대막힘', '변기막힘'] } }, source, KEYWORD);
    expect(tags[0]).toBe('#하수구막힘');
    for (const must of ['#부산진구하수구막힘', '#연지동하수구막힘', '#싱크대막힘', '#변기막힘', '#아파트하수구막힘', '#맑은설비']) expect(tags, must).toContain(must);
    expect(tags.every((tag) => /^#[^\s#]+$/u.test(tag))).toBe(true);
    expect(tags.join(' ')).not.toMatch(/걱정될|아랫집/u);
  });

  it('a kind of place inside the name of the job stays there', () => {
    const move = { contentMode: 'business', metadata: { keywords: ['수원 원룸이사', '원룸이사 비용'] }, businessInfo: { name: '두손이사', industry: '원룸이사, 용달이사', region: '수원 영통구', serviceArea: 'regional' } };
    const tags = businessTagsFor({ customer: { words: ['원룸이사', '용달이사', '반포장이사'] } }, move, '수원 원룸이사');
    expect(tags).toEqual(expect.arrayContaining(['#원룸이사', '#영통구원룸이사', '#수원원룸이사', '#용달이사', '#두손이사']));
    expect(tags).not.toContain('#이사');
    expect(tags.join(' ')).not.toContain('원룸원룸');
  });

  it('tags still come out when the writer listed nothing', () => {
    expect(businessTagsFor({}, source, KEYWORD)).toEqual(expect.arrayContaining(['#하수구막힘', '#부산진구하수구막힘', '#맑은설비']));
  });

  it('the keyword is pushed to the front only when the title does not name the job', () => {
    expect(saysJob('부산진구 연지동 아파트 하수구 막힘, 사흘 만에 또 찬 까닭', KEYWORD, source)).toBe(true);
    expect(saysJob('물이 거꾸로 올라오는 싱크대', KEYWORD, source)).toBe(false);
  });

  it('the finished title gets the place back, a title the person fixed does not change', () => {
    const content = { selectedTitle: '부산 하수구막힘, 뚫어도 사흘 만에 또 찬 까닭', other: 1 };
    expect(settleBusinessTitle(content, source, KEYWORD, false)).toEqual({ selectedTitle: '부산진구 연지동 아파트 하수구막힘, 뚫어도 사흘 만에 또 찬 까닭', other: 1 });
    expect(settleBusinessTitle(content, source, KEYWORD, true)).toBe(content);
  });
});

describe('the writer thinks the customer through first', () => {
  it('is asked for the doubts and the words of the customer, and for tags people type', () => {
    const contract = buildCompactOutputContract('business', true);
    expect(contract).toContain('"customer"');
    expect(contract).toContain('검색창에 치는 말만');
    expect(contract).not.toContain('"gaps"');
    expect(buildCompactOutputContract('seo', true)).toContain('"gaps"');
    expect(buildCompactOutputContract('seo', true)).not.toContain('"customer"');
  });

  it('the notes go to the log and never into the article', () => {
    const { article, notes } = takeAngleNotes({ selectedTitle: 't', customer: { now: '싱크대 물이 안 내려간다', wants: '부를지 말지', doubts: [{ doubt: '또 막히면 어쩌지', answer: '한 달 안에는 다시 봐 준다', where: 'x' }], words: ['하수구막힘'] } });
    expect(article).toEqual({ selectedTitle: 't' });
    expect(notes.join('\n')).toContain('또 막히면 어쩌지 → 한 달 안에는 다시 봐 준다');
  });

  it('the shop speaks where it backs an answer, not before and not in every section', () => {
    for (const must of ['doubts', '답한 바로 그 자리에서', '겁주기', '마지막 대목에서 한 번']) expect(COMPACT_BUSINESS_RULES, must).toContain(must);
  });
});

describe('the prompt of a business post', () => {
  it('names the place once and asks for no list of regions', () => {
    const prompt = buildCompactPromptFromSource({ ...source, rawText: '하수구는 기름과 머리카락이 엉겨 막힌다.' } as never, 'business', { keyword: KEYWORD });
    expect(prompt).toContain('[이 글의 곳 — 여기 적힌 이름만 쓴다]\n곳: 부산진구 연지동\n장소: 아파트');
    expect(prompt).not.toMatch(/골고루 분산|지역 이름 하나/u);
    expect(prompt).toContain('손님이 속으로 하는 말');
  });
});
