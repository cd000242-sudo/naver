/**
 * An article that stopped halfway (2026-12-25): the engine closed the JSON after the first section, so parsing, the
 * integrity check and the publish decision all said "fine" and a one-section post would have gone out. The same happens
 * the other way round when the JSON cannot be read: shopping articles have no parse retry and the whole run was lost.
 *
 * This looks at which parts exist, never at length. The same engine is asked once more with the same instruction; the
 * first draft stays when the second is no better, so nothing the user already has is lost.
 */
interface DraftParts {
  introduction?: unknown;
  headings?: unknown;
  conclusion?: unknown;
  hashtags?: unknown;
}

const hasText = (value: unknown): boolean => typeof value === 'string' && value.trim().length > 0;

export function missingArticleParts(draft: DraftParts | null | undefined): string[] {
  const written = Array.isArray(draft?.headings)
    // The reader of the answer (contentStructuredParsePolicy) accepts "body" for "content" as well.
    ? draft.headings.map((heading) => heading as { content?: unknown; body?: unknown } | null).filter((heading) => hasText(heading?.content) || hasText(heading?.body)).length
    : 0;
  // Three sections and the keys that come after the ending: the article is whole and simply ends inside its last section. Asking again
  //   cost a second full article and came back the same (2026-12-26).
  const endsInside = written >= 3 && Array.isArray(draft?.hashtags) && draft.hashtags.length > 0;
  return [
    hasText(draft?.introduction) ? '' : '도입',
    written >= 2 ? '' : '소제목',
    hasText(draft?.conclusion) || endsInside ? '' : '맺음말',
  ].filter(Boolean);
}

export async function finishDraftOnce<T extends DraftParts>(
  read: () => T,
  /** null = this engine may not be asked a second time (it bills per call, or it was asked already). */
  askAgain: (() => Promise<T>) | null,
  signal?: AbortSignal,
): Promise<T> {
  let draft: T;
  try {
    draft = read();
  } catch (error) {
    if (signal?.aborted || !askAgain) throw error;
    console.warn('[덜 쓴 글] 답을 읽을 수 없습니다 — 같은 AI에게 한 번 더 받습니다:', (error as Error)?.message?.split('\n')[0]);
    return askAgain();
  }
  const missing = missingArticleParts(draft);
  if (missing.length === 0) return draft;
  if (!askAgain) {
    console.warn(`[덜 쓴 글] ${missing.join(' · ')} 이(가) 없이 끝났습니다 — 발행 전에 확인이 필요합니다`);
    return draft;
  }
  console.warn(`[덜 쓴 글] ${missing.join(' · ')} 이(가) 없이 끝났습니다 — 같은 AI에게 한 번 더 받습니다`);
  try {
    const again = await askAgain();
    const stillMissing = missingArticleParts(again);
    if (stillMissing.length < missing.length) {
      console.log(`[덜 쓴 글] 다시 받은 글을 씁니다${stillMissing.length ? ` (아직 없는 것: ${stillMissing.join(' · ')})` : ''}`);
      return again;
    }
    console.warn('[덜 쓴 글] 다시 받은 글도 끝까지 쓰이지 않아 처음 글을 둡니다 — 발행 전에 확인이 필요합니다');
  } catch (error) {
    if (signal?.aborted) throw error;
    console.warn('[덜 쓴 글] 다시 받지 못해 처음 글을 둡니다 — 발행 전에 확인이 필요합니다:', (error as Error)?.message);
  }
  return draft;
}
