/**
 * The ending of an article's sentences, as the writer reads it (2026-12-27). The family (해요 / 습니다 / 다) is the person's choice or
 * follows the field (sentenceEnding.ts); only the small habit inside the family is dealt per article, so ten posts keep one voice
 * without sounding like one form.
 */
import type { SentenceEnding } from '../sentenceEnding.js';
import type { CompactMode } from './compactOutput.js';

type Group = 'homefeed' | 'affiliate' | 'info';

const HAEYO: readonly string[] = [
  '~어요, ~해요 로 말하는 사람. ~습니다 는 거의 안 쓴다', '~어요 로 말하는데 ~죠, ~잖아요 가 서너 번 섞인다', '~어요 로 말하고 혼잣말만 반말로 툭 나온다(두 번쯤)',
];
const HAMNIDA: readonly string[] = [
  '~습니다 로 말하는데 말이 풀리면 ~는데, ~긴 한데 로 길어진다', '~습니다 로 말하는데 ~죠 가 서너 번 섞인다',
];
const CARDS: Readonly<Record<SentenceEnding, Readonly<Record<Group, readonly string[]>>>> = {
  haeyo: { homefeed: HAEYO, affiliate: HAEYO, info: HAEYO },
  hamnida: {
    homefeed: [...HAMNIDA, '~습니다 로 가다가 꽂힌 대목에서만 말이 짧아진다(~했음, ~인 듯, ~인데..)'],
    affiliate: [...HAMNIDA, '~습니다 로 말하고 반가운 데서만 ~네요 가 두세 번 나온다'],
    info: [...HAMNIDA, '~습니다 로 말하고 권할 때만 ~요 가 나온다'],
  },
  da: {
    homefeed: ['~다 로 혼자 적듯이 쓴다(민망했다, 없는 것 같다, 모르겠다)', '~다 로 쓰다가 웃긴 데서만 ~음, ~함 으로 짧아진다'],
    affiliate: ['~다 로 혼자 적듯이 쓴다(이게 낫다, 살짝 비친다, 여기서 갈린다)', '~다 로 쓰다가 웃긴 데서만 ~음, ~함 으로 짧아진다'],
    info: ['~다 로 적어 두듯이 쓴다(된다, 안 된다, 이쪽이 낫다)', '~다 로 쓰다가 귀찮거나 어이없는 데서만 ~음, ~함 으로 짧아진다'],
  },
};
/** Every rule in this instruction was written with polite samples in it. */
const NOTE: Readonly<Record<SentenceEnding, string>> = {
  haeyo: '',
  hamnida: ' ~요 로 끝나는 줄은 위에 적힌 만큼만 나온다.',
  da: ' ~요, ~습니다 로 끝나는 줄은 하나도 없다. 신문 기사 말투(~로 알려졌다, ~라고 밝혔다)도 아니다.',
};
const SAMPLES = ' 보기의 말끝이 이것과 다르면 뜻만 따르고 말끝은 이것으로 쓴다.';

export const endingCards = (ending: SentenceEnding, mode: CompactMode): readonly string[] => {
  const cards = CARDS[ending][mode === 'homefeed' || mode === 'affiliate' ? mode : 'info'];
  // A shop does not talk to itself in front of its customers.
  return mode === 'business' ? cards.filter((card) => !/반말|웃긴|어이없는/u.test(card)) : cards;
};

export const endingLine = (ending: SentenceEnding, card: string): string => `말끝: ${card}.${NOTE[ending]}${SAMPLES}`;
