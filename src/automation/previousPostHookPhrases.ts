/**
 * Hook line above the previous-post cards at the end of a post.
 *
 * Lecture 홈판 1탄 97~98: entertainment, sports, IT and cars are written in plain endings (~다);
 * everything else keeps polite endings. The old hook lines were 해요체 with an emoji, which clashed with both.
 * Homefeed posts now take a hook in the body's own register, without emoji. Every other mode keeps the legacy list
 * (shopping centering still recognises those exact lines), so this module changes nothing outside homefeed.
 * No imports: the automation layer and the generator can both use the register type.
 */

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

export interface PreviousPostHookContext {
  readonly contentMode?: string;
  /** Stamped on the generated content; missing means the register is unknown. */
  readonly register?: string;
}

/**
 * Picks one hook line. Homefeed → register pool (unknown register falls to polite, the common case);
 * any other mode → the legacy list unchanged.
 */
export function pickPreviousPostHook(
  context: PreviousPostHookContext,
  legacyHooks: readonly string[],
  random: () => number = Math.random,
): string {
  const pool = context.contentMode === 'homefeed'
    ? (context.register === 'plain' ? PREV_POST_HOOKS_PLAIN : PREV_POST_HOOKS_POLITE)
    : legacyHooks;
  if (pool.length === 0) return '';
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
}
