import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { findCustomerNeeds, readCards, readLookup, type NeedsDeps } from '../content/customerNeeds/customerNeeds';
import { buildCardPrompt, buildLookupPrompt, type NeedsShop } from '../content/customerNeeds/needsPrompts';
import { needsRequest, wantsNoPlace } from '../content/customerNeeds/needsRequest';
import { createCustomerNeedsStore } from '../main/services/customerNeedsStore';

const SHOP: NeedsShop = { jobs: '하수구막힘, 변기막힘', name: '온돌설비', region: '부산', careful: false };
const POSTS = [
  { url: 'https://kin/1', title: '변기가 막혔어요', body: '뚫어뻥을 삼십 분째 했는데 물이 안 내려가요. 사람을 부르면 얼마나 나올까요? 제 번호는 010-1234-5678 입니다' },
  { url: 'https://kin/2', title: '싱크대 냄새', body: '설거지만 하면 배수구에서 냄새가 올라와요' },
];
const card = (extra: object = {}) => ({
  kind: 'help', trouble: '변기 물이 안 내려간다', who: '혼자 뚫어 보는 사람', typed: ['변기 막힘 원인', '지어낸 말'], quotes: [{ post: 1, said: '뚫어뻥을 삼십 분째 했는데 물이 안 내려가요' }],
  fear: '값이 얼마일지', tips: ['수건으로 막고 눌러 본다', '뜨거운 물은 붓지 않는다'], shop: '혼자 해 볼 것을 알려 준 뒤', askShop: '밤에도 오시나요?', keyword: '변기 막힘 원인', title: '변기 물이 안 내려갈 때 먼저 볼 것', photo: '변기 앞 수건', ...extra,
});
const WORDS = new Set(['변기 막힘 원인', '하수구 냄새']);

describe('손님이 찾는 글감: 지어낸 말은 보여 주지 않는다', () => {
  it('검색창에 없는 말은 빼고, 남는 말이 하나도 없는 글감은 버린다', () => {
    const made = readCards(JSON.stringify({ cards: [card(), card({ typed: ['아무도 안 치는 말'] }), card({ tips: [] }), null] }), WORDS, POSTS);
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ typed: ['변기 막힘 원인'], keyword: '변기 막힘 원인' });
    expect(readCards(JSON.stringify({ cards: [card({ keyword: '지어낸 말' })] }), WORDS, POSTS)[0]!.keyword).toBe('변기 막힘 원인');
  });

  it('질문 토막은 원문에 그대로 있을 때만, 전화번호가 들면 빼고 보여 준다', () => {
    const quotesOf = (quotes: unknown) => readCards(JSON.stringify({ cards: [card({ quotes })] }), WORDS, POSTS)[0]!.quotes;
    expect(quotesOf([{ post: 1, said: '뚫어뻥을 삼십 분째 했는데 물이 안 내려가요' }])).toEqual([{ said: '뚫어뻥을 삼십 분째 했는데 물이 안 내려가요', url: 'https://kin/1' }]);
    expect(quotesOf([{ post: 2, said: '뚫어뻥을 삼십 분째 했는데' }])).toEqual([]);
    expect(quotesOf([{ post: 9, said: '뚫어뻥을 삼십 분째 했는데' }])).toEqual([]);
    expect(quotesOf([{ post: 1, said: '제 번호는 010-1234-5678 입니다' }])).toEqual([]);
    expect(quotesOf('없음')).toEqual([]);
  });

  it('엔진이 JSON 이 아닌 답을 해도 멈추지 않는다', () => {
    expect(readCards('죄송합니다', WORDS, POSTS)).toEqual([]);
    expect(readLookup('{깨진')).toEqual({ names: [], asks: [] });
    expect(readLookup('답입니다 {"names":["#변기막힘","변기막힘","하수구"],"asks":["변기 물이 안 내려가요"]} 끝')).toEqual({ names: ['변기막힘', '하수구'], asks: ['변기 물이 안 내려가요'] });
  });
});

describe('찾는 차례', () => {
  const deps = (extra: Partial<NeedsDeps> = {}): NeedsDeps => ({
    ask: vi.fn(async (prompt: string) => (prompt.includes('"names"') ? '{"names":["변기막힘"],"asks":["변기 물이 안 내려가요","변기 안 내려감"]}' : JSON.stringify({ cards: [card()] }))),
    typedFor: async () => ['변기 막힘 원인', '하수구 냄새'], readPosts: async () => POSTS, log: () => undefined, ...extra,
  });

  it('네 단계를 알리고, 두 번 올라온 질문은 한 번만 센다', async () => {
    const steps: string[] = [];
    const found = await findCustomerNeeds(SHOP, deps({ onStep: (step, note) => { steps.push(`${step}${note && ` ${note}`}`); } }));
    expect(found).toMatchObject({ words: 2, questions: 2 });
    expect(found.cards).toHaveLength(1);
    expect(steps).toEqual(['0', '1', '2 검색창에 치는 말 2개를 모았습니다', '3 지식인 질문 2개를 읽었습니다']);
  });

  it('검색량은 사장님 키가 있을 때만 붙고, 못 읽으면 숫자 없이 나간다', async () => {
    expect((await findCustomerNeeds(SHOP, deps())).cards[0]).not.toHaveProperty('monthly');
    expect((await findCustomerNeeds(SHOP, deps({ monthlyOf: async () => 1320 }))).cards[0]!.monthly).toBe(1320);
    expect((await findCustomerNeeds(SHOP, deps({ monthlyOf: async () => { throw new Error('막힘'); } }))).cards[0]).not.toHaveProperty('monthly');
  });

  it('지식인이 막혀도 검색창 말로 글감을 내고, 검색창이 막히면 까닭을 말한다', async () => {
    const found = await findCustomerNeeds(SHOP, deps({ readPosts: async () => { throw new Error('막힘'); } }));
    expect(found.questions).toBe(0);
    expect(found.cards[0]!.quotes).toEqual([]);
    await expect(findCustomerNeeds(SHOP, deps({ typedFor: async () => { throw new Error('막힘'); } }))).rejects.toThrow('검색창 말을 읽지 못했습니다');
  });

  it('멈추기를 누르면 엔진을 한 번 더 부르지 않는다', async () => {
    const stop = new AbortController();
    const own = deps({ signal: stop.signal, readPosts: async () => { stop.abort(new Error('멈춤')); return POSTS; } });
    await expect(findCustomerNeeds({ ...SHOP }, { ...own, ask: own.ask, readPosts: own.readPosts })).rejects.toThrow('멈춤');
    expect(own.ask).toHaveBeenCalledTimes(1);
  });
});

describe('엔진에 보내는 말', () => {
  it('적지 않은 지역은 지어내지 않게 하고, 병원 · 법률은 혼자 하는 법을 막는다', () => {
    expect(buildLookupPrompt({ ...SHOP, region: '' })).toContain('정하지 않음');
    const typed = [{ name: '변기막힘', list: ['변기 막힘 원인'] }];
    expect(buildCardPrompt({ ...SHOP, region: '' }, typed, POSTS)).toContain('지역 이름은 어느 글에도 넣지 않는다');
    expect(buildCardPrompt(SHOP, typed, POSTS)).not.toContain('혼자 치료');
    expect(buildCardPrompt({ ...SHOP, careful: true }, typed, POSTS)).toContain('혼자 치료하거나 혼자 처리하는 법을 적지 않는다');
    expect(buildCardPrompt(SHOP, typed, POSTS, ['싱크대 냄새'])).toContain('같은 곤란은 고르지 않는다: 싱크대 냄새');
  });
});

describe('추가 요청사항에 들어가는 글', () => {
  it('도움 글만 제목에서 지역을 뺀다', () => {
    const topic = { ...card(), kind: 'help' as const };
    expect(needsRequest(topic)).toContain('제목 방향: 지역 이름 없이, "변기 물이 안 내려갈 때 먼저 볼 것"처럼');
    expect(wantsNoPlace(needsRequest(topic))).toBe(true);
    expect(wantsNoPlace(needsRequest({ ...topic, kind: 'hire' }))).toBe(false);
    expect(needsRequest(topic)).toContain('반드시 들어갈 내용:\n- 수건으로 막고 눌러 본다\n- 뜨거운 물은 붓지 않는다');
  });

  it.each([['제목에 지역은 빼 줘', true], ['제목은 지역명 없이', true], ['제목에 부산을 넣어 줘', false], ['지역 없이 써 줘', false], ['', false], [undefined, false]])('사람이 직접 적은 말도 알아듣는다: %s', (text, want) => {
    expect(wantsNoPlace(text)).toBe(want);
  });
});

describe('찾은 글감은 앱을 껐다 켜도 남는다', () => {
  const kept = (jobs: string, trouble: string) => ({ jobs, region: '부산', foundAt: '2027-01-01T00:00:00.000Z', words: 2, questions: 2, cards: readCards(JSON.stringify({ cards: [card({ trouble })] }), WORDS, POSTS) });
  const folder = (): string => mkdtempSync(path.join(os.tmpdir(), 'bln-needs-'));

  it('지난번에 보여 준 곤란을 이어 적고, 하는 일이 바뀌면 새로 시작한다', async () => {
    const dir = folder();
    await createCustomerNeedsStore(() => dir).save(kept('배관', '첫 곤란'));
    expect((await createCustomerNeedsStore(() => dir).save(kept('배관', '둘째 곤란'))).shown).toEqual(['둘째 곤란', '첫 곤란']);
    expect((await createCustomerNeedsStore(() => dir).load())!.cards[0]!.trouble).toBe('둘째 곤란');
    expect((await createCustomerNeedsStore(() => dir).save(kept('도배', '셋째 곤란'))).shown).toEqual(['셋째 곤란']);
    expect(readdirSync(dir)).toEqual(['customer-needs-v1.json']);
  });

  it('없거나 깨진 파일은 없는 것으로 본다', async () => {
    const dir = folder();
    expect(await createCustomerNeedsStore(() => dir).load()).toBeNull();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    writeFileSync(path.join(dir, 'customer-needs-v1.json'), '{"jobs":');
    expect(await createCustomerNeedsStore(() => dir).load()).toBeNull();
    warn.mockRestore();
    writeFileSync(path.join(dir, 'customer-needs-v1.json'), '{"jobs":"배관","cards":[{"title":"제목만"}]}');
    expect(await createCustomerNeedsStore(() => dir).load()).toBeNull();
  });
});
