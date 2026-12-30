/**
 * How the person who writes this article talks: which endings come out of them, and where (2026-12-30, owner: "learn how people really
 * end their sentences - ~했어요, ~습니다, ~잖아요? - all of it, and put it in").
 *
 * Measured on 960 homefeed posts that rose (32,033 sentences). In a "~요" post "~어요" ends 39 lines in 100 and the rest is 죠 9, 는데요 7,
 * 더라고요 6, 까요 4, 네요 3, 거든요 2, 고요 2; the same ending rarely stands more than three times in a row. Ours ended 84 lines in 100 the
 * same way, ten to fifteen in a row. One post in three mixes "~어요" and "~습니다", one in five of the "~요" posts half and half.
 *
 * Told to "vary", every article took the same favourites ("~거든요" in 21 of 24, 2026-12-26). So nobody is told to vary: the posts fall
 * into a dozen ways of talking, each card is one of those people, and an article gets one card. An ending comes with the place it
 * belongs to ("~더라고요" only for what was seen), because an ending in the wrong place is a lie or a tic.
 */
import type { SentenceEnding } from '../sentenceEnding.js';
import type { CompactMode } from './compactOutput.js';

/** 'photo' is a post about the writer's own photos: there "I saw it" is true. */
export type SpeechPlace = CompactMode | 'photo';
type Use = 'jyo' | 'janayo' | 'geodeunyo' | 'deoragoyo' | 'neyo' | 'neundeyo' | 'goyo' | 'kkayo' | 'mutter' | 'firm' | 'soft';
/** `says` is written for this file: told only the rule, GPT went on ending every line in "~어요"; shown four sentences, it hears the voice. */
interface Speaker { readonly who: string; readonly uses: readonly Use[]; readonly says: string }

const SEEN: Readonly<Partial<Record<SpeechPlace, string>>> = {
  homefeed: '영상이나 사진에서 알게 된 것은 ~더라고요',
  affiliate: '찾아보다 알게 된 사실은 ~더라고요(써 봐야 아는 느낌에는 안 붙인다)',
  business: '가서 보거나 뜯어 보고 알게 된 것은 ~더라고요(적혀 있는 일만)',
  photo: '가 보고 먹어 보고 알게 된 것은 ~더라고요(재료에 있는 일만)',
};
const USES: Readonly<Record<Exclude<Use, 'deoragoyo'>, string>> = {
  // A reader who caught 12 of 12 of our posts named the quip in "~죠" at the end of every paragraph.
  jyo: '누구나 고개를 끄덕일 말은 ~죠(재치 있게 맺는 데는 안 쓴다)',
  janayo: '읽는 사람도 아는 것은 ~잖아요',
  geodeunyo: '바로 앞말의 이유는 ~거든요(한두 번)',
  neyo: '지금 막 눈에 띈 것은 ~네요',
  neundeyo: '다음 말을 깔아 둘 때는 ~는데요',
  goyo: '앞말에 하나 더 붙일 때는 ~고요',
  // Asked and answered at once, three times in one post, it sounded staged.
  kkayo: '정말 궁금한 것은 ~까요?, ~나요?(한두 번, 묻고 바로 답하지 않는다)',
  // Closing paragraph after paragraph with a muttered line was named as the machine's habit (2026-12-30).
  mutter: '혼잣말은 반말로, 말하는 중간에 한두 번(덩어리 끝에 붙이지 않는다)',
  firm: '값, 날짜, 결과처럼 딱 자르는 줄은 ~습니다',
  soft: '말을 건네는 줄은 ~어요',
};

const YO: readonly Speaker[] = [
  { who: '~어요 로 말하는 사람', uses: ['jyo', 'deoragoyo', 'goyo'],
    says: '비 오는 날 버스는 늘 늦죠. 그날도 10분을 더 기다렸어요. 정류장 지붕이 짧아서 어깨가 다 젖더라고요. 우산은 하나뿐이었고요' },
  { who: '~어요 로 조곤조곤 말하는 사람', uses: ['neyo', 'geodeunyo', 'kkayo'],
    says: '우산을 또 두고 왔네요. 아침에는 해가 났거든요. 왜 꼭 두고 온 날만 비가 올까요? 현관에 세워 둔 우산이 벌써 네 개예요' },
  { who: '~어요 로 말하는데 말수가 많은 사람', uses: ['neundeyo', 'deoragoyo', 'kkayo', 'neyo'],
    says: '우산을 하나 사려고 들어갔는데요. 제일 싼 게 만 원이더라고요. 그냥 맞고 갈까요? 한참 서 있다가 결국 샀어요. 나오니까 비가 그쳤네요' },
  { who: '~어요 로 옆 사람에게 말을 거는 사람', uses: ['janayo', 'jyo', 'neundeyo'],
    says: '비 오는 날 버스는 창이 뿌옇잖아요. 어디쯤인지 안 보이죠. 정류장을 세면서 갔는데요. 하나 더 가서 내렸어요' },
  { who: '~어요 와 ~죠 를 비슷하게 쓰는 사람', uses: ['jyo', 'kkayo', 'neundeyo'],
    says: '비가 오면 버스는 늦죠. 사람도 몰리죠. 그날은 앞에 자리가 하나 났는데요. 왜 아무도 안 앉을까요? 앉고 나서야 알았어요' },
  { who: '~어요 로 짧게 말하는 사람. 말끝은 거의 이것뿐이고 문장 길이로 결이 바뀐다', uses: ['jyo'],
    says: '비가 왔어요. 편의점까지 뛰었는데 앞사람이 마지막 우산을 들고 나오던 참이라 그냥 맞고 걸었어요. 춥진 않았어요. 오히려 시원했죠' },
  { who: '~어요 로 말하다가 저 혼자 중얼거리는 사람', uses: ['mutter', 'jyo', 'deoragoyo'],
    says: '우산을 또 두고 왔어요. 아니 이게 몇 개째야. 편의점 우산은 다 똑같이 생겼죠. 집에 와서 세어 보니까 네 개더라고요' },
];
const MIX: readonly Speaker[] = [
  { who: '~어요 와 ~습니다 를 반반 쓰는 사람', uses: ['firm', 'jyo', 'neundeyo'],
    says: '비는 오후 3시에 그쳤습니다. 우산은 그때까지 못 샀어요. 이런 날은 편의점 우산이 먼저 떨어지죠. 두 군데를 더 돌았는데요. 세 번째 집에 딱 하나 남아 있었습니다' },
  { who: '~습니다 와 ~어요 가 말하는 대로 섞이는 사람', uses: ['soft', 'kkayo', 'deoragoyo'],
    says: '버스는 12분 늦게 왔습니다. 다들 그러려니 하는 얼굴이더라고요. 젖은 우산은 어디에 둬야 할까요? 저는 그냥 손에 들고 있었어요. 신발은 다 젖었습니다' },
  { who: '~습니다 와 ~는데요 를 번갈아 쓰는 사람', uses: ['neundeyo', 'jyo', 'soft'],
    says: '편의점에 우산이 하나 남아 있었는데요. 살이 하나 휘어 있었습니다. 그래도 비는 막아 주죠. 그 우산을 3년째 쓰고 있어요' },
];
const NIDA: readonly Speaker[] = [
  { who: '~습니다 로 반듯하게 말하는 사람. 다른 말끝은 거의 안 쓰고 문장 길이로 결이 바뀐다', uses: [],
    says: '비가 왔습니다. 편의점까지 뛰었는데 앞사람이 마지막 우산을 들고 나오던 참이라, 그냥 맞고 걸었습니다. 춥지는 않았습니다' },
  { who: '~습니다 로 말하는 사람', uses: ['jyo', 'kkayo', 'neundeyo'],
    says: '버스는 12분 늦었습니다. 비 오는 날은 늘 그렇죠. 젖은 우산은 어디에 둬야 할까요? 앞에 걸어 두려고 했는데요. 고리가 이미 다 차 있었습니다' },
  { who: '~습니다 와 ~죠 를 같이 쓰는 사람', uses: ['jyo', 'neundeyo'],
    says: '비가 오면 버스는 늦죠. 그날은 12분을 더 기다렸는데요. 우산 하나에 둘이 서 있으면 한쪽 어깨는 젖게 돼 있죠. 제 쪽이었습니다' },
  { who: '~습니다 로 말하다가 저 혼자 중얼거리는 사람', uses: ['mutter', 'jyo'],
    says: '우산을 또 두고 왔습니다. 아니 이게 몇 개째야. 편의점 우산은 다 똑같이 생겼죠. 집에 있는 것만 네 개입니다' },
];
const DA: Readonly<Record<'feed' | 'shop' | 'info', readonly string[]>> = {
  feed: ['~다 로 혼자 적듯이 쓴다(민망했다, 없는 것 같다, 모르겠다)', '~다 로 쓰다가 웃긴 데서만 ~음, ~함 으로 짧아진다'],
  shop: ['~다 로 혼자 적듯이 쓴다(이게 낫다, 살짝 비친다, 여기서 갈린다)', '~다 로 쓰다가 웃긴 데서만 ~음, ~함 으로 짧아진다'],
  info: ['~다 로 적어 두듯이 쓴다(된다, 안 된다, 이쪽이 낫다)', '~다 로 쓰다가 귀찮거나 어이없는 데서만 ~음, ~함 으로 짧아진다'],
};
const SPEAKERS: Readonly<Record<Exclude<SentenceEnding, 'da'>, readonly Speaker[]>> = { haeyo: YO, hamnida: NIDA, mix: MIX };

const describe = ({ who, uses, says }: Speaker, place: SpeechPlace): string => {
  const places = uses.map((use) => (use === 'deoragoyo' ? SEEN[place] ?? '찾아보고 알게 된 것은 ~더라고요' : USES[use]));
  return `${who}. ${places.length > 0 ? `${places.join(' / ')}. ` : ''}말투 보기(비 이야기는 빼고): "${says}"`;
};

/**
 * The people one article can be written by. `picked` is false when nobody chose an ending: then a few who mix "~어요" and "~습니다" are
 * among them, as they are among real posts. A person who did choose gets that ending only.
 */
export const endingCards = (ending: SentenceEnding, place: SpeechPlace, picked = true): readonly string[] => {
  const info = place === 'seo' || place === 'mate' || place === 'business' || place === 'custom';
  const speakers = ending === 'da' ? [] : [...SPEAKERS[ending], ...(picked || ending === 'mix' ? [] : MIX.slice(0, 2))];
  const cards = ending === 'da' ? DA[place === 'affiliate' ? 'shop' : info ? 'info' : 'feed'] : speakers.map((speaker) => describe(speaker, place));
  // A shop does not talk to itself in front of its customers.
  return place === 'business' ? cards.filter((card) => !/반말|웃긴|어이없는/u.test(card)) : cards;
};

/** Every rule in this instruction was written with polite samples in it. */
const NOTE: Readonly<Record<SentenceEnding, string>> = {
  haeyo: '',
  mix: '',
  hamnida: ' ~요 로 끝나는 줄은 위에 적힌 만큼만 나온다.',
  da: ' ~요, ~습니다 로 끝나는 줄은 하나도 없다. 신문 기사 말투(~로 알려졌다, ~라고 밝혔다)도 아니다.',
};
/** Both failures were ours: one ending ten lines long, and every ending once in turn. */
const NATURAL = ' 같은 말끝이 너덧 줄 이어지면 두 줄을 한 문장으로 잇는다. 줄마다 돌려 쓰지는 않는다.';
/** The samples in the rules are in "~요", so a "~요" writer does not need telling. */
const SAMPLES = ' 보기의 말끝이 이것과 다르면 뜻만 따르고 말끝은 이것으로 쓴다.';

export const endingLine = (ending: SentenceEnding, card: string): string => `말끝: ${card}.${NOTE[ending]}${ending === 'da' ? '' : NATURAL}${ending === 'haeyo' ? '' : SAMPLES}`;

/**
 * The small words that keep coming out of one mouth. The rules used to name "근데", "좀", "그냥" as fine to keep, and the articles took it
 * as an order: they stood in 69, 100 and 85 of our 100 posts against 14, 36 and 17 of the ranked ones. Now each writer has their own.
 */
const WORDS: readonly string[] = [
  '"진짜", "너무"', '"은근", "꽤"', '"이렇게", "그래서"', '"사실", "정말"', '"약간", "이런"', '"딱", "그런데"', '"그런데", "정말"', '"근데", "좀"', '',
];
const TOO_CASUAL = /근데|너무|약간/u;

export const wordCards = (place: SpeechPlace): readonly string[] => (place === 'business' ? WORDS.filter((words) => !TOO_CASUAL.test(words)) : WORDS);
export const wordLine = (words: string): string => (words
  ? `입버릇: ${words}. 글 전체에 서너 번.`
  : '입버릇: 없다. 군말 없이 담백하게 말한다.');
