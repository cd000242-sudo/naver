// How people really end their sentences (2026-12-30): one speaker per article, each ending in its own place, and a desk that leaves it.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { endingCards, endingLine, wordCards, wordLine, type SpeechPlace } from '../content/compactPrompt/compactEndings';
import { buildCompactPromptFromSource } from '../content/compactPrompt/compactSelect';
import { findEndingHints, deskEndingRule } from '../content/deskEdit/deskEndings';
import { findHabitHints } from '../content/deskEdit/deskHabits';
import { findTailRunHints, tailOf, tailRuns } from '../content/deskEdit/deskTails';
import { keptEnding } from '../content/deskEdit/keptEnding';
import { buildEndingFinalBlock, endingToKeep } from '../content/sentenceEnding';
import { findFlatLines } from '../imageNarrative/narrativeBuilder/photoTails';

const PLACES: readonly SpeechPlace[] = ['homefeed', 'affiliate', 'seo', 'mate', 'business', 'custom', 'photo'];
const line = (prompt: string, name: string): string => prompt.split('\n').find((row) => row.startsWith(`${name}: `)) ?? '';

describe('글마다 한 사람의 말투', () => {
  const make = (keyword: string, mode: 'homefeed' | 'seo' | 'business' | 'affiliate' = 'homefeed', sentenceEnding?: string): string =>
    buildCompactPromptFromSource({ rawText: '자료 '.repeat(100), toneStyle: 'friendly', sentenceEnding, categoryHint: '연예', metadata: { keywords: [keyword] } }, mode, { keyword });
  const many = Array.from({ length: 60 }, (_, i) => `찾는 말 ${i}`);

  it('글이 다르면 사람도 다르다. 같은 글은 늘 같은 사람이다', () => {
    const cards = many.map((keyword) => line(make(keyword), '말끝'));
    expect(new Set(cards).size).toBeGreaterThanOrEqual(7);
    expect(line(make('찾는 말 1'), '말끝')).toBe(cards[1]);
    expect(new Set(many.map((keyword) => line(make(keyword), '입버릇'))).size).toBeGreaterThanOrEqual(6);
  });

  it('고르지 않은 글 가운데 몇은 ~어요 와 ~습니다 를 섞고, ~해요 를 고른 글은 섞지 않는다', () => {
    const mixed = (sentenceEnding?: string): number => many.filter((keyword) => /~어요 와 ~습니다|~습니다 와 ~어요/u.test(line(make(keyword, 'homefeed', sentenceEnding), '말끝'))).length;
    expect(mixed()).toBeGreaterThan(4);
    expect(mixed()).toBeLessThan(30);
    expect(mixed('haeyo')).toBe(0);
    expect(mixed('mix')).toBeGreaterThan(30);
  });

  it('말끝마다 쓰이는 자리를 함께 적고, 고루 섞으라고는 하지 않는다', () => {
    for (const place of PLACES) for (const card of endingCards('haeyo', place)) {
      for (const [ending, where] of [['~거든요', '앞말의 이유'], ['~잖아요', '아는 것'], ['~더라고요', '알게 된 '], ['~는데요', '깔아 둘 때']] as const) {
        if (card.includes(ending)) expect(card, `${place} ${ending}`).toContain(where);
      }
      expect(endingLine('haeyo', card)).toContain('줄마다 돌려 쓰지는 않는다');
    }
  });

  it('쇼핑 글의 ~더라고요 는 써 본 말이 되지 않고, 업체와 사진 글은 적힌 일에만 붙인다', () => {
    const seen = (place: SpeechPlace): string => endingCards('haeyo', place).find((card) => card.includes('~더라고요')) ?? '';
    expect(seen('affiliate')).toContain('써 봐야 아는 느낌에는 안 붙인다');
    expect(seen('business')).toContain('적혀 있는 일만');
    expect(seen('photo')).toContain('재료에 있는 일만');
  });

  it('본보기 문장은 카드에 적힌 말끝을 실제로 들려주고, 적히지 않은 말끝은 들려주지 않는다', () => {
    for (const ending of ['mix', 'haeyo', 'hamnida'] as const) for (const card of endingCards(ending, 'homefeed')) {
      const [rule = '', sample = ''] = card.split('말투 보기(');
      const heard = new Set((/"(.+)"/u.exec(sample)?.[1] ?? '').split(/(?<=[.?])\s+/u).map(tailOf).filter(Boolean));
      expect(heard.size, card).toBeGreaterThan(0);
      for (const tail of ['~죠', '~잖아요', '~거든요', '~더라고요', '~네요', '~는데요', '~고요', '~까요']) if (heard.has(tail)) expect(rule, `${tail} | ${sample}`).toContain(tail);
      for (const tail of ['~잖아요', '~거든요', '~더라고요', '~네요', '~는데요', '~고요', '~까요']) if (rule.includes(tail)) expect(heard.has(tail), `${tail} | ${sample}`).toBe(true);
      expect(card).toContain('비 이야기는 빼고');
    }
  });

  it('업체 글에는 가벼운 입버릇도 혼잣말도 없다', () => {
    expect(wordCards('business').join(' ')).not.toMatch(/근데|너무/u);
    for (const ending of ['mix', 'haeyo', 'hamnida'] as const) expect(endingCards(ending, 'business', false).join(' ')).not.toContain('반말');
    expect(wordLine('')).toContain('없다');
  });

  it('지시문이 "근데", "좀", "그냥"을 모든 글에 불러 주지 않는다', () => {
    for (const mode of ['homefeed', 'affiliate', 'seo', 'business'] as const) {
      const prompt = make('찾는 말 3', mode).split('\n').filter((row) => !row.startsWith('입버릇: ')).join('\n');
      expect(prompt, mode).not.toMatch(/"근데", "좀", "그냥"[^\n]*(?:둔다|나오는 대로)/u);
    }
  });

  it('사진 글도 같은 카드를 받는다', () => {
    const code = readFileSync(new URL('../imageNarrative/narrativeBuilder/photoPrompt.ts', import.meta.url), 'utf8');
    expect(code).toContain('endingCards(ending, place, Boolean(options.sentenceEnding))');
    expect(code).toContain('wordLine(pick(wordCards(place)))');
  });
});

describe('섞어서 쓰는 말투를 끝까지 지킨다', () => {
  const MIXED = ['값이 올랐습니다', '그래서 저도 찾아봤어요', '생각보다 비싸죠', '12월까지입니다', '이건 좀 아쉬웠어요', '다들 아시잖아요', '내일부터 바뀝니다'].join('\n');

  it('고르지 않았으면 다 쓴 글의 말끝을 읽어 그대로 간다', () => {
    expect(endingToKeep({ article: MIXED })).toBe('mix');
    expect(endingToKeep({ article: '올랐어요\n비싸죠\n갔어요\n왔어요\n봤어요\n샀어요\n있어요\n12월까지입니다' })).toBe('haeyo');
    expect(endingToKeep({ article: '올랐습니다\n갔습니다\n왔습니다' })).toBe('hamnida');
    expect(endingToKeep({ article: '올랐다\n갔다\n왔다', toneStyle: 'friendly' })).toBe('da');
    expect(endingToKeep({ article: MIXED, chosen: 'haeyo' })).toBe('haeyo');
    expect(endingToKeep({ article: '', category: '경제' })).toBe('hamnida');
    expect(keptEnding({ categoryHint: '연예' }, { introduction: MIXED, headings: [], conclusion: '', bodyPlain: MIXED } as never)).toBe('mix');
  });

  it('편집장은 섞인 존댓말을 한 가지로 깎지 않고, ~다 로 샌 줄만 짚는다', () => {
    expect(findEndingHints(MIXED, 'mix')).toEqual([]);
    expect(findEndingHints(`${MIXED}\n값이 올랐다\n그래도 샀다\n잘 썼다\n또 산다`, 'mix')[0]).toContain('또 산다');
    expect(deskEndingRule('mix')).toContain('앞뒤 줄을 읽고');
    expect(deskEndingRule('haeyo')).toContain('~죠');
  });

  it('옛 지시문에도 섞는 법이 붙는다', () => {
    const block = buildEndingFinalBlock('mix');
    for (const ending of ['~어요', '~습니다', '~잖아요', '~죠']) expect(block).toContain(ending);
    expect(block).toContain('줄마다 번갈아 쓰지 않는다');
  });
});

describe('같은 말끝이 길게 이어질 때', () => {
  it('문장 끝의 갈래를 읽는다', () => {
    const cases: ReadonlyArray<readonly [string, string | null]> = [
      ['다들 아시잖아요?', '~잖아요'], ['비가 왔거든요 ㅋㅋ', '~거든요'], ['비어 있더라구요', '~더라고요'], ['가 봤는데요', '~는데요'], ['값도 내렸고요', '~고요'], ['왜 그럴까요?', '~까요'],
      ['예쁘네요~', '~네요'], ['그렇죠', '~죠'], ['간대요', '~대요'], ['와 보세요', '~세요'], ['올랐어요.', '~어요'], ['올랐습니다', '~습니다'], ['올랐다', '~다'], ['그날 저녁에', null], ['"안 가요"', null],
    ];
    for (const [text, tail] of cases) expect(tailOf(text), text).toBe(tail);
  });

  it('제목과 표는 빼고, 끊긴 줄은 건너뛰며 센다', () => {
    expect(tailRuns('올랐어요\n## 소제목이다\n그날 저녁에\n갔어요\n그렇죠').map(({ tail, lines }) => [tail, lines.length])).toEqual([['~어요', 2], ['~죠', 1]]);
  });

  it('~어요 는 여덟 번, ~습니다 는 스물두 번부터 짚고, 평서체는 짚지 않는다', () => {
    const rows = (text: string, count: number): string => Array.from({ length: count }, (_, i) => `${i}번째로 ${text}`).join('\n');
    expect(findTailRunHints(rows('갔어요', 7))).toEqual([]);
    expect(findTailRunHints(rows('갔어요', 8), 'haeyo')[0]).toMatch(/8개 잇달아.*~고요/u);
    expect(findTailRunHints(rows('갔습니다', 21), 'hamnida')).toEqual([]);
    expect(findTailRunHints(rows('갔습니다', 22), 'hamnida')).toHaveLength(1);
    expect(findTailRunHints(rows('갔다', 40), 'da')).toEqual([]);
    expect(findEndingHints(rows('갔어요', 9), 'haeyo')).toHaveLength(1);
  });

  it('사진 글에서는 길게 이어진 말끝을 가장 많이 품은 줄을 짚고, 연락처 줄은 두고 간다', () => {
    const lines = [{ key: 'intro', text: '비가 왔어요. 물이 샜어요.' }, { key: '1-1', text: '뜯었어요. 젖어 있었어요. 말렸어요.' }, { key: '1-2', text: '칠했어요. 또 칠했어요. 기다렸어요.' }, { key: 'end', text: '전화 주시면 돼요. 사진도 좋아요.' }];
    const found = findFlatLines(lines);
    expect(found.map(({ key }) => key)).toEqual(['1-1', '1-2', 'intro']);
    expect(found[0]?.why).toContain('10개나 이어져');
    expect(findFlatLines(lines, 'da')).toEqual([]);
    expect(findFlatLines(lines.map((line) => (line.key === '1-1' ? { ...line, text: '뜯었어요. 젖어 있었죠. 말렸고요.' } : line)))).toEqual([]);
  });

  it('긴 글에서는 말버릇 허용치도 길이를 따라 늘어난다', () => {
    const filler = (count: number): string[] => Array.from({ length: count }, (_, i) => `${i}번 갔어요`);
    const heard = Array.from({ length: 8 }, (_, i) => `${i}번은 비어 있더라고요`);
    expect(findHabitHints([...heard, ...filler(10)].join('\n')).join('')).toContain('"~더라고요": 8번');
    expect(findHabitHints([...heard, ...filler(45)].join('\n'))).toEqual([]);
  });
});
