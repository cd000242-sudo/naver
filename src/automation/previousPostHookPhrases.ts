/**
 * Hook line above the previous-post cards at the end of a post.
 *
 * Lecture 홈판 1탄 97~98: entertainment, sports, IT and cars are written in plain endings (~다);
 * everything else keeps polite endings. The old hook lines were 해요체 with an emoji, which clashed with both.
 * Homefeed posts now take a hook in the body's own register, without emoji. [2026-12-29] Shopping posts too: an emoji banner line
 * right after a written article is what reads as automated. Every other mode keeps the legacy list.
 * [2026-12-26] When a card really is about the same person or thing, the line says so by name: "이어서 읽으면 좋은 글이에요" fits any
 * post, and a line that fits any post gives nobody a reason to press.
 */
import { sharedTopicWord } from '../shared/previousPostTopic.js';

export type PreviousPostHookRegister = 'plain' | 'polite';

/** 평서체 글(연예 · 스포츠 · IT · 자동차)용. */
export const PREV_POST_HOOKS_PLAIN: readonly string[] = [
  '이어 읽을 만한 지난 글이다',
  '같은 흐름으로 쓴 이전 글이다',
  '함께 보면 좋은 이전 글이다',
  '같은 주제로 쓴 글이 더 있다',
  '앞서 다룬 글을 붙였다',
];

/** 존댓말 글(그 밖의 홈판 주제)용. */
export const PREV_POST_HOOKS_POLITE: readonly string[] = [
  '이어서 읽으면 좋은 글이에요',
  '함께 보면 좋은 이전 글입니다',
  '같은 주제로 쓴 글도 있어요',
  '이 글과 이어지는 이전 글입니다',
  '앞서 다룬 글도 함께 보세요',
];

/** With the shared subject in it. Neutral on purpose: the subject can be a death as well as a wedding. No particle after the word. */
const TOPIC_HOOKS: Readonly<Record<PreviousPostHookRegister, readonly string[]>> = {
  plain: ['{w} 이야기, 여기 더 있다', '{w} 글이 더 있다', '{w} 이야기는 여기서 이어진다'],
  polite: ['{w} 이야기, 여기 더 있어요', '{w} 글이 더 있어요', '{w} 이야기는 여기서 이어져요'],
};

export interface PreviousPostHookContext {
  readonly contentMode?: string;
  /** Clean nouns of this post: keyword box and hashtags. */
  readonly nouns?: readonly unknown[];
  readonly cardTitles?: readonly unknown[];
  /** Stamped on the generated content; missing means the register is unknown. */
  readonly register?: string;
}

/**
 * Picks one hook line. Homefeed and shopping → register pool (unknown register falls to polite, the common case);
 * any other mode → the legacy list unchanged.
 */
export function pickPreviousPostHook(
  context: PreviousPostHookContext,
  legacyHooks: readonly string[],
  random: () => number = Math.random,
): string {
  const written = context.contentMode === 'homefeed' || context.contentMode === 'affiliate';
  const word = written ? sharedTopicWord(context.nouns ?? [], context.cardTitles ?? []) : '';
  const register: PreviousPostHookRegister = context.register === 'plain' ? 'plain' : 'polite';
  const pool = !written ? legacyHooks
    : word ? TOPIC_HOOKS[register].map((line) => line.replace('{w}', word))
    : register === 'plain' ? PREV_POST_HOOKS_PLAIN : PREV_POST_HOOKS_POLITE;
  if (pool.length === 0) return '';
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
}
