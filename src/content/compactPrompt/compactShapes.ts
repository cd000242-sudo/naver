/**
 * The shape of ONE article: three shapes, three ways to open, three ways to end, picked from a longer list (2026-12-26).
 *
 * Why: the instruction used to spell out one order of sections. Each article was fine alone, but a blog of ten read like one form
 * filled in ten times (charm, scene, worries, "I'll pick for you", season; and every homefeed post ending on "which one are you?").
 * A writer who never sees the other nine cannot vary by themselves, and asked to "vary", a model still takes the first option of a
 * fixed list. So the list itself is dealt differently for each article, and the writer keeps the choice: the shape that fits the
 * material, or its own when none does.
 */
import type { CompactMode } from './compactOutput.js';

interface ShapeDeck { readonly shapes: readonly string[]; readonly openings: readonly string[]; readonly endings: readonly string[]; readonly picks?: readonly string[]; readonly prices?: readonly string[] }

const HOMEFEED: ShapeDeck = {
  shapes: [
    '뒤집기: 다들 짐작하는 이야기를 먼저 꺼내고 사실 하나로 뒤집은 뒤, 어쩌다 그렇게 됐는지로 간다',
    '거꾸로 되짚기: 지금 벌어진 일에서 출발해 앞서 있던 일을 하나씩 거슬러 올라간다',
    '한 장면에 오래: 제일 센 장면 하나를 두 소제목에 걸쳐 눈에 보이게 풀고, 나머지는 짧게 몬다',
    '사람마다 다르게: 소제목마다 다른 사람의 말이나 처지로 간다(서로 다른 말을 한 자료일 때)',
    '궁금증 하나: 읽는 사람이 품을 궁금증을 앞에 놓고, 사실을 하나씩 대며 답으로 좁혀 간다',
    '내 일부터: 읽는 사람의 돈, 시간, 생활에 닿는 것부터 풀고 소식은 뒤에 붙인다(돈, 제도, 값 이야기일 때)',
    '숫자 하나 따라가기: 제일 놀라운 숫자가 어디서 나왔고 무엇을 뜻하는지로 끌고 간다',
  ],
  openings: [
    '그 사람의 말 한마디', '눈에 보이는 장면 하나', '놀라운 숫자 하나', '사람들이 반대로 알고 있던 것', '내 놀람 한 줄', '날짜와 자리를 못 박는 한 줄',
  ],
  endings: [
    '이 글에서만 나올 수 있는 질문 하나', '그 사람의 말 한마디에서 뚝', '앞으로 남은 날짜 하나와 그날 무엇이 갈리는지', '글의 한마디를 짧게 한 번 더, 다른 말로',
    '첫 장면으로 돌아가 달라진 것 하나', '읽는 사람이 오늘 해 둘 일 하나(돈, 제도, 신청 이야기일 때)',
  ],
};

const SHOPPING: ShapeDeck = {
  shapes: [
    '걱정 먼저: 사려다 멈추는 제일 큰 이유를 첫 소제목에서 바로 풀고, 그다음에 좋은 점으로 간다',
    '고르기 먼저: 뭘 골라야 할지부터 딱 정해 주고, 그 까닭을 하나씩 댄다(색, 크기, 종류가 많을 때)',
    '쓰는 순서대로: 꺼내고, 쓰고, 넣어 두는 순서로 가며 좋은 점과 걸리는 점을 그 자리에서 말한다',
    '쓰던 것과 나란히: 지금 쓰는 물건이나 방법과 갈리는 점마다 하나씩 짚는다(자료에 견줄 말이 있을 때)',
    '사람으로 나누기: 누구에게 맞고 누구에게 안 맞는지로 소제목을 가르고, 장점과 흠을 그 사람 자리에서 말한다',
    '한 가지만 깊게: 제일 좋아한 점 하나를 두 소제목에 걸쳐 다른 장면으로 보여 주고, 나머지는 짧게 몬다',
  ],
  openings: [
    '그게 필요해지는 순간의 장면', '산 사람들이 제일 놀란 사실 하나', '툭 던지는 혼잣말', '다들 흔히 하는 아까운 선택 하나', '숫자 하나', '이 물건이 제일 반가울 사람의 하루',
  ],
  endings: [
    '이 물건이 제일 반가울 사람을 한 줄로 그리고 뚝', '이 물건이 있는 하루의 한 장면', '제일 망설이던 것에 대한 마지막 대답', '고를 것 하나만 다시 짚고 바로',
    '도입의 그 순간이 어떻게 달라지는지', '받으면 제일 먼저 해 볼 것 하나',
  ],
  // None of these may read as "I bought it".
  picks: ['골라 드리면', '하나만 고르라면', '고민되면 이쪽', '저라면 이걸 권해요', '딱 하나만 담는다면', '망설이는 분은 이걸로'],
  // The legal meaning (a listed price that may differ by option) stays; ten posts must not carry the same two sentences.
  prices: [
    '○원으로 올라와 있어요, 뭘 고르느냐에 따라 달라질 수 있고요', '값은 ○원이 적혀 있는데 담는 옵션마다 움직일 수 있어요', '○만 원대로 생각하면 돼요, 옵션에 따라 값이 다를 수 있거든요',
    '지금 적힌 값은 ○원, 옵션을 바꾸면 값도 바뀔 수 있어요', '○원이라 적혀 있네요, 고르는 구성에 따라 차이가 날 수 있고요',
  ],
};

const DEAL = 3;
/** With the summary table on, the price was told twice in the same words: once in the table, once near the end of all five posts. */
const PRICE_IN_TABLE = '값은 요약표에 적는다(상품에 적힌 값이고 옵션마다 다를 수 있다는 뜻까지). 본문에서는 값이 이 물건을 고르는 까닭일 때만 한 번 말하고, 두 개나 세트를 권하면 합친 값이 아닐 수 있다고 한 줄 붙인다.';

/** FNV-1a: small, stable, and different for every article. Nothing secret depends on it. */
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (const char of text) value = Math.imul(value ^ (char.codePointAt(0) ?? 0), 0x01000193) >>> 0;
  return value;
}

/** The three cards with the lowest mark, in that order: the first place of the list goes round as well. */
function deal(cards: readonly string[], seed: string): string[] {
  return cards.map((card) => ({ card, mark: hash(`${seed}|${card}`) })).sort((a, b) => a.mark - b.mark).slice(0, DEAL).map(({ card }) => card);
}

const numbered = (cards: readonly string[]): string => cards.map((card, index) => `${'①②③'[index]} ${card}`).join('\n');

export function buildShapeBlock(mode: CompactMode, seed: string, priceInTable = false): string {
  const deck = mode === 'affiliate' ? SHOPPING : HOMEFEED;
  const calm = mode === 'affiliate' ? '' : ' 사고, 사건, 죽음 이야기면 이 짜임 대신 위의 차분한 순서를 따른다.';
  const price = priceInTable ? PRICE_IN_TABLE : deck.prices && `값을 말하는 결: ${deal(deck.prices, `${seed}|c`)[0]}`;
  return `[이번 글의 짜임 — 재료에 제일 잘 맞는 것으로 하나씩 고른다]
셋 다 안 맞으면 네가 짠다. 고른 이름은 글에 쓰지 않는다.${calm}
${numbered(deal(deck.shapes, `${seed}|s`))}
여는 법: ${deal(deck.openings, `${seed}|o`).join(' / ')}
맺는 법: ${deal(deck.endings, `${seed}|e`).join(' / ')}${deck.picks ? `\n골라 주는 말: ${deal(deck.picks, `${seed}|p`).join(' / ')}` : ''}${price ? `\n${price}` : ''}`;
}
