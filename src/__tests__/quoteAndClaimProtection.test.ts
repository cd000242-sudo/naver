import { describe, expect, it } from 'vitest';
import { filterExaggeratedContent } from '../contentExaggerationFilter.js';
import { humanizeContent } from '../aiHumanizer.js';

/**
 * v2.11.418 — wording passes never touch a direct quote, and never delete an absolute word that the sentence itself
 * denies or questions (project rule: 숫자 · 인물명 · 직접 인용은 어떤 강도에서도 변경 금지).
 * Measured 2026-12-02 on the app's saved homefeed drafts and their collected material:
 *   · "곽빈, 류현진 이후 최고의 국대1선발" → "… 만족스러운 국대1선발", "무조건 5,000km마다 교체해야 한다" → "5,000km마다 …"
 *   · outside quotes, 5 of the 6 deletions were in sentences that deny the word:
 *     "무조건 좋은 경우는 거의 없다" → "좋은 경우는 거의 없다" (the opposite claim).
 * The softening of a plain promise ("반드시 낫습니다") stays.
 */
describe('과장 순화 — 직접 인용 안은 그대로 둔다', () => {
  it.each([
    ['곧은 따옴표', '해설위원은 "곽빈, 류현진 이후 최고의 국대1선발"이라고 했다.'],
    ['둥근 따옴표', '해설위원은 “곽빈, 류현진 이후 최고의 국대1선발”이라고 했다.'],
    ['작은 둥근 따옴표', '설명서에는 ‘무조건 5,000km마다 교체’라고 적혀 있다.'],
    ['낫표', '설명서에는 「반드시 시동을 끈 뒤 점검」이라고 적혀 있다.'],
    ['작은 곧은 따옴표', "그는 '완벽한 경기였다'고 했다."],
  ])('%s 안의 말은 바꾸지 않는다', (_name, sentence) => {
    expect(filterExaggeratedContent(sentence)).toBe(sentence);
  });

  it('인용 밖의 과장 표현은 지금처럼 순화하고, 같은 문장의 인용은 그대로 둔다', () => {
    const out = filterExaggeratedContent('이 제품은 최고의 선택입니다. 그는 "최고의 선택"이라고 했다.');
    expect(out).toContain('만족스러운 선택입니다');
    expect(out).toContain('"최고의 선택"');
  });

  it('닫는 따옴표가 없는 줄은 인용으로 보지 않는다(지금처럼 순화)', () => {
    expect(filterExaggeratedContent('그는 "최고의 선택이라고 했다')).toContain('만족스러운 선택');
  });
});

describe('과장 순화 — 문장이 스스로 부정하거나 묻는 낱말은 지우지 않는다', () => {
  it.each([
    '노후차라고 해서 엔진 상태가 무조건 좋은 경우는 거의 없다는 내용입니다.',
    '주행거리가 적은 차라도 엔진 상태가 반드시 좋다고 단정할 수는 없습니다.',
    '그렇다면 새 제품이면 무조건 괜찮은 걸까요?',
    '범퍼 배치가 무조건 디자인 때문이냐고 묻는다면 그렇지 않아요.',
    '새 타이어를 무조건 뒤에 둔다는 말보다 손상 위치를 먼저 봅니다.',
    '비싸다고 반드시 오래가는 것은 아닙니다.',
    '확실히 낫는다고 말하기는 어렵습니다.',
  ])('"%s"', (sentence) => {
    expect(filterExaggeratedContent(sentence)).toBe(sentence);
  });

  it.each([
    ['이 방법이면 반드시 낫습니다.', '이 방법이면 낫습니다.'],
    ['무조건 이 제품을 고르세요.', '이 제품을 고르세요.'],
    ['공격의 출발 장면은 확실히 달랐습니다.', '공격의 출발 장면은 달랐습니다.'],
    ['무조건 사야 하고 반드시 후회 없습니다.', '사야 하고 후회 없습니다.'],
    ['반드시 사세요, 후회하지 않습니다.', '사세요, 후회하지 않습니다.'],
    ['무조건 조건 없이 드립니다.', '조건 없이 드립니다.'],
  ])('단정으로 쓴 낱말은 지금처럼 뺀다: "%s"', (input, expected) => {
    expect(filterExaggeratedContent(input)).toBe(expected);
  });

  it('부정은 같은 문장 안에서만 본다(다음 문장의 "없다"는 상관없다)', () => {
    expect(filterExaggeratedContent('무조건 이 제품을 고르세요. 다른 선택지는 없습니다.')).toBe('이 제품을 고르세요. 다른 선택지는 없습니다.');
  });
});

describe('다듬기 — 둥근 따옴표 인용과 순위 · 나이 숫자도 보호한다', () => {
  const run = (text: string, intensity: 'light' | 'strong' = 'strong') => humanizeContent(text, intensity, true);

  it.each(['light', 'strong'] as const)('둥근 따옴표 인용은 %s 강도에서도 글자 하나 바뀌지 않는다', (intensity) => {
    const quote = '“그 다음날 충전 후 다시 바람 넣고 운전석에 뜬 경고표시(공기압) 사라지지 않아 안되는가 했는데, 차량운전 중에경고등 사라짐”';
    expect(run(`차주는 ${quote}이라고 적었다. 또한 이것은 매우 중요한 부분이라고 할 수 있습니다.`, intensity)).toContain(quote);
  });

  it('작은 둥근 따옴표 안의 숫자와 단위도 그대로다', () => {
    const quote = '‘7년 14만큼(km)’';
    expect(run(`보증은 ${quote}으로 적혀 있다. 또한 이것은 매우 중요한 부분이라고 할 수 있습니다.`)).toContain(quote);
  });

  it.each(['3위', '34세', '2살', '5대', '12승', '3패', '40표', '2골', '89점'])('숫자+단위 "%s"는 바뀌지 않는다', (token) => {
    expect(run(`그는 올해 ${token}를 기록했다. 또한 이것은 매우 중요한 부분이라고 할 수 있습니다.`)).toContain(token);
  });
});
