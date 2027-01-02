/**
 * The shape of ONE article: three shapes, three ways to open, three ways to end, picked from a longer list (2026-12-26).
 *
 * Why: the instruction used to spell out one order of sections. Each article was fine alone, but a blog of ten read like one form
 * filled in ten times (charm, scene, worries, "I'll pick for you", season; and every homefeed post ending on "which one are you?").
 * A writer who never sees the other nine cannot vary by themselves, and asked to "vary", a model still takes the first option of a
 * fixed list. So the list itself is dealt differently for each article, and the writer keeps the choice: the shape that fits the
 * material, or its own when none does.
 */
import type { SentenceEnding } from '../sentenceEnding.js';
import { endingCards, endingLine, wordCards, wordLine } from './compactEndings.js';
import { INFO_DECK } from './compactInfoShapes.js';
import { isInfoMode, type CompactMode } from './compactOutput.js';

export interface ShapeDeck {
  readonly shapes: readonly string[]; readonly openings: readonly string[]; readonly endings: readonly string[];
  /** How the length is shared out, and how much of the writer shows. One card each: read side by side, eight posts had the same beat. */
  readonly flows: readonly string[]; readonly voices: readonly string[];
  /** How this one laughs, and how its section names sound. Judged side by side (2026-12-26), "four ㅋ, then two", one tidy "저는 ~ 편이에요" and
   *  bare-noun section names were what tied eight good articles on eight subjects to one hand. */
  readonly laughs?: readonly string[]; readonly heads?: readonly string[];
  /** Where the lines break. All eight of ours broke at 15-19 letters; ranked posts range from 15 to a whole sentence per line. */
  readonly lines: readonly string[];
  readonly picks?: readonly string[]; readonly prices?: readonly string[];
  /** Searched-for posts only: what stands behind the searched words. Homefeed titles have their own cards (compactTitleShape.ts). */
  readonly titles?: readonly string[];
}

const LINES: readonly string[] = [
  '스무 자 안팎이면 숨 쉬는 곳에서 줄을 바꾼다', '한 줄에 한 문장. 마흔 자까지는 끊지 않고 그대로 둔다', '보통은 한 문장을 한 줄에 그대로 두고, 꽂힌 대목에서만 짧게 뚝뚝 끊는다',
  '스무 자 안팎으로 끊되, 이어지는 이야기는 여덟아홉 줄도 비우지 않고 붙여 간다',
];

const HOMEFEED: ShapeDeck = {
  lines: LINES,
  shapes: [
    '결과부터: 어떻게 됐는지를 먼저 다 말해 버리고, 어쩌다 그렇게 됐는지로 간다',
    '거꾸로 되짚기: 지금 벌어진 일에서 출발해 앞서 있던 일을 하나씩 거슬러 올라간다',
    '한 장면에 오래: 제일 센 장면 하나를 두 소제목에 걸쳐 눈에 보이게 풀고, 나머지는 짧게 몬다',
    '사람마다 다르게: 소제목마다 다른 사람의 말이나 처지로 간다(서로 다른 말을 한 자료일 때)',
    '궁금증 하나: 읽는 사람이 품을 궁금증을 앞에 놓고, 사실을 하나씩 대며 답으로 좁혀 간다',
    '내 일부터: 읽는 사람의 돈, 시간, 생활에 닿는 것부터 풀고 소식은 뒤에 붙인다(돈, 제도, 값 이야기일 때)',
    '숫자 하나 따라가기: 제일 놀라운 숫자가 어디서 나왔고 무엇을 뜻하는지로 끌고 간다',
  ],
  openings: [
    '그 사람의 말 한마디', '눈에 보이는 장면 하나', '놀라운 숫자 하나', '그 사람이 누구인지 한 줄(하는 일, 나이, 요즘 하던 것)', '툭 던지는 혼잣말 한 줄', '날짜와 자리를 못 박는 한 줄',
  ],
  endings: [
    '이 글에서만 나올 수 있는 질문 하나(정말 묻고 싶을 때만)', '그 사람의 말 한마디에서 뚝', '앞으로 남은 날 하나(읽은 사람이 정말 기다릴 일일 때만)', '마지막 대목의 사실 하나를 말하고 그대로 끝',
    '하던 이야기가 끝난 자리에서 그냥 끝(따로 맺지 않는다)', '하던 생각이 답을 못 낸 채 멈춘다', '마지막 대목에서 든 마음 한 줄(부럽다, 좀 아쉽다처럼 짧게. 교훈은 아니다)',
  ],
  flows: [
    '한 대목이 글의 절반을 차지하고 나머지는 짧다', '앞의 두 대목은 짧게 몰고 마지막 대목에서 제일 오래 머문다', '소제목 세 개로 짧고 빠르게 끝낸다', '첫 대목에서 제일 오래 머물고 뒤로 갈수록 빨라진다',
    '길고 짧은 대목이 번갈아 나온다',
  ],
  voices: [
    '앞뒤가 안 맞는 데를 보면 그냥 못 지나간다', '좋아서 보는 사람이다. 한쪽 편이고 그걸 숨기지 않는다', '심드렁하다. 다들 놀라는 데서는 안 놀라고 엉뚱한 데서 꽂힌다',
    '말이 많다. 옆길로 잠깐 샜다가 돌아온다', '그 순간 옆에 있던 사람들 얼굴을 자꾸 떠올린다', '한 사람을 오래 본다. 그 사람 편에서 앞뒤를 헤아린다',
  ],
  laughs: [
    'ㅋㅋㅋ 를 쓴다. 한두 번이면 된다', 'ㅎㅎ 를 쓰는 사람이다. ㅋㅋ 는 안 쓴다', '제일 어이없는 한 군데서 ㅋㅋㅋㅋㅋㅋ 터지고, 다른 데서는 안 웃는다',
    'ㅋㅋ 를 문장 가운데나 끝에 가볍게 붙인다', 'ㅠㅠ, ㅎㄷㄷ, ;; 가 ㅋㅋ 보다 많다', 'ㅋ큐ㅠ, ㅋㅋㅋ, ㅎ 처럼 그때그때 손 가는 대로다',
    '웃음 표시를 안 쓴다. 웃긴 말은 그대로 들려주기만 한다', '글 끝까지 덤덤하다가 딱 한 줄에서만 ㅋㅋ',
  ],
  heads: [
    '그 사람이 한 말을 그대로 딴 것이 많다', '무슨 이야기인지 바로 아는 짧은 문장', '이름과 무슨 일인지를 그대로 적는다(찾는 사람이 칠 만한 말)',
    '읽는 사람이 속으로 물을 말 한두 개를 섞는다', '저마다 꼴이 다르다. 긴 것도 있고 한 낱말도 있다',
  ],
};

const SHOPPING: ShapeDeck = {
  lines: LINES,
  shapes: [
    '그 순간 먼저: 산 사람들이 제일 신나 한 순간을 첫 소제목에서 눈에 보이게 풀고, 왜 그렇게 되는지로 간다',
    '고르기 먼저: 뭘 골라야 할지부터 딱 정해 주고, 그걸 골랐을 때 벌어지는 일을 하나씩 들려준다(색, 크기, 종류가 많을 때)',
    '받은 날부터 따라가기: 처음 써 보는 날, 손이 자꾸 가는 날, 없으면 아쉬운 날로 가며 재미있는 데서 오래 머문다',
    '쓰던 것과 나란히: 지금까지 하던 짓을 웃기게 들려주고, 이걸로 하면 어떻게 달라지는지를 그 옆에 놓는다',
    '뜻밖의 쓰임으로: 사려던 까닭보다 사고 나서 더 좋아한 쓰임을 뒤로 갈수록 크게 풀어 간다(자료에 그런 말이 있을 때)',
    '한 가지만 깊게: 제일 좋아한 점 하나를 두 소제목에 걸쳐 다른 장면으로 보여 주고, 나머지는 짧게 몬다',
  ],
  openings: [
    '이런 물건을 보면 늘 드는 생각 하나', '산 사람들이 제일 놀란 사실 하나', '툭 던지는 혼잣말', '다들 흔히 하는 아까운 선택 하나', '산 사람이 적은 제일 웃긴 말 한마디', '이게 없어서 아쉬웠을 법한 순간 한 줄(등장인물을 세우지 않는다)',
  ],
  endings: [
    '고른 이름만 말하고 뚝', '사고 나면 다시 하게 될 일 하나', '고를 것 하나만 다시 짚고 바로', '이걸 누구랑 같이 쓰면 좋을지 한 줄',
    '하던 이야기가 끝난 자리에서 그냥 끝(따로 맺지 않는다)', '받으면 제일 먼저 해 볼 것 하나',
  ],
  flows: [
    '갖고 싶어지는 대목이 글의 절반을 차지하고 나머지는 짧다', '앞은 짧게 몰고 산 사람들이 신나 한 대목에서 제일 오래 머문다', '소제목 세 개로 짧고 빠르게 끝낸다', '제일 센 증거를 대는 대목에서 오래 머문다',
    '길고 짧은 대목이 번갈아 나온다',
  ],
  voices: [
    '깐깐한 사람인데 이 물건 앞에서는 신난 게 티가 난다', '좋아하는 대목에서 말이 빨라지고 길어진다', '짧은 혼잣말이 두어 번 끼어든다', '하나를 대놓고 편든다. 다른 옵션을 왜 걸렀는지까지 말한다',
  ],
  // [2027-01-02 owner] 207 of 256 saved headings ended like speech ("블랙은 ~ 색이에요"). All end on a name now, each post in its own mix.
  heads: [
    '맨 뒤 이름에 “ ” 를 두른 것 둘, 나머지는 그냥 이름씨로 끝', '맨 뒤 이름에 “ ” 를 두른 것 하나, "~할까"로 짧게 묻는 것 하나, 나머지는 이름씨로 끝',
    '맨 뒤 이름에 “ ” 를 두른 것 하나, 나머지는 이름씨로 끝', '맨 뒤 이름에 “ ” 를 두른 것 둘, 하나는 서너 낱말로 짧다',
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
const PRICE_IN_TABLE = '값은 요약표에 적는다("값 | ○원, 옵션에 따라 달라요"처럼). 본문에서는 다른 상품과 견줄 때 또렷한 숫자로 한 번 말하고, 옵션 이야기는 되풀이하지 않는다.';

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

export function buildShapeBlock(mode: CompactMode, seed: string, priceInTable = false, ending: SentenceEnding = 'haeyo', endingPicked = true): string {
  const deck = mode === 'affiliate' ? SHOPPING : isInfoMode(mode) ? INFO_DECK : HOMEFEED;
  // A business post closes on its contact lines and does not laugh at its own customers.
  const business = mode === 'business';
  const calm = mode !== 'homefeed' ? '' : ' 사고, 사건, 죽음 이야기면 이 짜임 대신 위의 차분한 순서를 따른다.';
  const price = mode !== 'affiliate' ? '' : priceInTable ? PRICE_IN_TABLE : deck.prices && `값을 말하는 결: ${deal(deck.prices, `${seed}|c`)[0]}`;
  return `[이번 글의 짜임 — 재료에 제일 잘 맞는 것으로 하나씩 고른다]
셋 다 안 맞으면 네가 짠다. 고른 이름은 글에 쓰지 않는다. 길이 나누기부터 아래는 적힌 대로 한다.${calm}
${numbered(deal(deck.shapes, `${seed}|s`))}
여는 법: ${deal(deck.openings, `${seed}|o`).join(' / ')}${business ? '' : `\n맺는 법: ${deal(deck.endings, `${seed}|e`).join(' / ')}`}
길이 나누기: ${deal(deck.flows, `${seed}|f`)[0]}
${mode === 'affiliate' ? '글쓴이가 보이는 만큼' : '글쓴이의 결(글에는 적지 않는다)'}: ${deal(deck.voices, `${seed}|v`)[0]}${deck.laughs && !business ? `\n웃는 법: ${deal(deck.laughs, `${seed}|l`)[0]}` : ''}${deck.heads ? `\n소제목 결: ${deal(deck.heads, `${seed}|h`)[0]}` : ''}\n줄 모양: ${deal(deck.lines, `${seed}|n`)[0]}\n${endingLine(ending, deal(endingCards(ending, mode, endingPicked), `${seed}|t`)[0])}\n${wordLine(deal(wordCards(mode), `${seed}|w`)[0])}${deck.picks ? `\n골라 주는 말: ${deal(deck.picks, `${seed}|p`).join(' / ')}` : ''}${deck.titles ? `\n제목 후보 셋(하나에 하나씩): ${deal(deck.titles, `${seed}|t2`).join(' / ')}` : ''}${price ? `\n${price}` : ''}`;
}
