import { describe, expect, it } from 'vitest';

import { filterOnTopicSupplement, pickAnchorToken } from '../content/supplementTopicGuard';
import { supplementLinkSource } from '../crawler/textResearch/linkSupplement';

const BASE = [
  '개그맨 허경환이 결혼 소식을 알렸다. 허경환은 방송에서 결혼 상대를 공개하지 않았다.',
  '허경환의 소속사는 결혼 준비가 진행 중이라고 설명했다. 소속사는 예식 일정도 정리 중이다.',
  '팬들은 허경환의 결혼 발표에 축하를 보냈다. 동료들도 축하 인사를 남겼다고 한다.',
  '허경환은 오랜 기간 방송에서 솔로 이미지로 사랑받았기에 이번 소식은 더 화제가 됐다.',
  '허경환은 결혼 이후에도 방송 활동을 이어 간다고 밝혔고 소속사는 응원을 당부했다.',
].join(' ');

const HEADER = '=== 사실 자료 (수치·조건·절차는 이 범위에서만 사용) ===\n※ 내부 안내';
const ON = '[자료 1 — 허경환 결혼]\n허경환이 결혼을 발표했다. 소속사도 인정했다.';
const OFF = '[자료 2 — 다른 가수]\n가수 김수현의 디즈니 시리즈 공개가 무기한 보류됐다.';
const OTHER_PERSON = '[자료 3 — 다른 사람 결혼]\n배우 박민수가 결혼을 발표했다. 소속사도 인정했다.';

describe('filterOnTopicSupplement with the current "[자료 N]" label', () => {
  it('judges each block, not the whole bundle', () => {
    const r = filterOnTopicSupplement(BASE, `${HEADER}\n${ON}\n\n${OFF}`);
    expect(r.text).toContain('허경환이 결혼을 발표');
    expect(r.text).not.toContain('김수현');
    expect(r.kept).toBe(1);
    expect(r.dropped).toBe(1);
  });

  it('requires two shared nouns and the subject when asked to', () => {
    const anchor = pickAnchorToken('허경환, 결혼 발표', BASE);
    expect(anchor).toBe('허경환');
    const r = filterOnTopicSupplement(BASE, `${ON}\n\n${OTHER_PERSON}`, { minShared: 2, anchor });
    expect(r.text).toContain('허경환이');
    expect(r.text).not.toContain('박민수');
  });

  it('honours an explicit character budget', () => {
    const blocks = [1, 2, 3, 4].map((n) => `[자료 ${n} — 허경환]\n허경환 결혼 ${'이야기. '.repeat(100)}`).join('\n\n');
    const r = filterOnTopicSupplement(BASE, blocks, { maxChars: 1500 });
    expect(r.text.length).toBeLessThanOrEqual(1500);
    expect(r.overflowDropped).toBeGreaterThan(0);
  });

  it('adds nothing in strict mode when the original has too few proper nouns to judge', () => {
    const r = filterOnTopicSupplement('짧다.', `${ON}`, { minShared: 2 });
    expect(r.text).toBe('');
  });
});

describe('supplementLinkSource search words', () => {
  it('never searches with the newsroom tag of the headline', async () => {
    const asked: string[] = [];
    await supplementLinkSource({
      title: "[단독] '혼전임신' 허경환 결혼 발표 [종합]",
      body: BASE,
      urls: ['https://m.entertain.naver.com/article/108/1'],
      keywords: [],
      collectArticles: async (query) => { asked.push(query); return { text: '', count: 0, urls: [], documents: [] }; },
      collectTranscripts: async (query) => { asked.push(query); return []; },
      logger: () => undefined,
    });
    expect(asked).toEqual(['허경환 결혼 발표', '허경환 결혼 발표']);
  });
});
