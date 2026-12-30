import { describe, expect, it, vi } from 'vitest';
import { addMissingSentences, findMissing, tellsWhatToAsk } from '../imageNarrative/narrativeBuilder/photoAdd';

const LINES = [
  { key: 'intro', text: '아랫집에서 연락이 왔어요.' },
  { key: '1-1', text: '배수구 둘레부터 뜯었는데 옆 타일까지 들떠 있었어요.' },
  { key: '2-1', text: '방수를 두 번 칠하고 하루를 말렸어요.' },
  { key: 'end', text: '한결타일 051-000-1234' },
];
const SHOP = { name: '한결타일', industry: '타일 시공' };
const LESS = '방마다 다 미지근하면 순환펌프부터 볼 일';

describe('빠진 말 덧붙이기', () => {
  it('덜 해도 되는 경우 · 든 돈 · 견적에서 물어볼 것 · 손님 말이 빠지면 저마다 한 문장을 청하고, 손님 말은 맨 뒤에 온다', () => {
    const context = { customerSaid: '거실 바닥이 축축해요', customerAfter: '이제 발 뻗고 자겠다', lessNeeded: LESS, paid: '180만 원' };
    const missing = findMissing(LINES, { mode: 'work', context, businessInfo: SHOP });
    expect(missing.map(({ want }) => want.slice(0, 9))).toEqual(['이만큼 안 해도 ', '이 집에서 든 돈', '견적을 받을 때 ', '손님이 처음 한 ', '끝나고 손님이 한']);
    expect(missing.find(({ before }) => before)?.key).toBe('intro');
    expect(missing[missing.length - 1]?.key).toBe('2-1');
  });

  it('견적 이야기는 견적을 내고 하는 일에만, 아직 없을 때만 청한다', () => {
    const wants = (info: object, lines = LINES, mode: 'work' | 'promo' = 'work'): number => findMissing(lines, { mode, businessInfo: info }).length;
    expect(wants(SHOP)).toBe(1);
    expect(wants({ name: '소담헤어', industry: '미용실' })).toBe(0);
    expect(wants({ name: '바른치과', industry: '치과' })).toBe(0);
    expect(wants(SHOP, LINES, 'promo')).toBe(0);
    const asked = '견적을 받을 땐 어디까지 뜯는 값인지 물어보세요.';
    expect(tellsWhatToAsk(asked)).toBe(true);
    expect(tellsWhatToAsk('비용은 타일 등급에 따라 달라져요.')).toBe(false);
    expect(wants(SHOP, [...LINES.slice(0, 3), { key: '2-2', text: asked }, LINES[3]!])).toBe(0);
  });

  it('쓴 문장만 살펴 줄 끝에 붙이고, 있던 글은 그대로 둔다', async () => {
    const missing = findMissing(LINES, { mode: 'work', context: { lessNeeded: LESS, paid: '180만 원' }, businessInfo: SHOP });
    const ask = vi.fn(async () => JSON.stringify({ add: [{ n: 1, text: '방마다 다 미지근하면 순환펌프부터 보면 돼요.' }, { n: 2, text: '이 집은 250만 원이 들었어요.' }, { n: 3, text: '견적은 어디까지 하는 값인지 물어보세요.' }] }));
    const added = await addMissingSentences({ lines: LINES, missing, facts: '든 돈 180만 원', ending: '해요체', ask, refuse: ({ text }) => text.startsWith('견적') });
    expect([...added.values()]).toHaveLength(1);
    expect([...added.values()][0]).toMatch(/요\. 방마다 다 미지근하면 순환펌프부터 보면 돼요\.$/u);
    expect(String(ask.mock.calls[0])).toContain('빠진 말을 한 문장씩');
  });

  it('끝나고 손님이 한 말로 닫은 줄에서는 그 말이 맨 끝에 남는다', async () => {
    const lines = [LINES[0]!, { key: '1-1', text: '모두 3일 걸렸어요. 손님은 “볼 낯이 생겼다”라고 하셨어요.' }, LINES[3]!];
    const added = await addMissingSentences({ lines, missing: findMissing(lines, { mode: 'work', businessInfo: SHOP }), facts: '', ending: '해요체', ask: async () => '{"add":[{"n":1,"text":"견적은 어디까지 하는 값인지 물어보세요."}]}', refuse: () => false });
    expect(added.get('1-1')).toBe('모두 3일 걸렸어요. 견적은 어디까지 하는 값인지 물어보세요. 손님은 “볼 낯이 생겼다”라고 하셨어요.');
  });

  it('손님이 처음 한 말은 도입 앞에 붙고, 빠진 것이 없으면 엔진을 부르지 않는다', async () => {
    const missing = findMissing(LINES, { mode: 'promo', context: { customerSaid: '거실 바닥이 축축해요' } });
    const added = await addMissingSentences({ lines: LINES, missing, facts: '', ending: '해요체', ask: async () => '{"add":[{"n":1,"text":"\\"거실 바닥이 축축해요\\""}]}', refuse: () => false });
    expect(added.get('intro')).toBe('"거실 바닥이 축축해요"\n아랫집에서 연락이 왔어요.');
    const ask = vi.fn(async () => '');
    expect((await addMissingSentences({ lines: LINES, missing: [], facts: '', ending: '해요체', ask, refuse: () => false })).size).toBe(0);
    expect(ask).not.toHaveBeenCalled();
  });
});
