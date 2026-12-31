/**
 * Where the person's own link ends and the related material the app added begins (2026-12-26).
 *
 * linkSupplement.ts, productResearch.ts and shelf/shelfSection.ts append to rawText. A check that compares the article with "the original" must not count
 * those pages: a 2,000-character link with 14,000 characters of related articles always looked "85% missing", and the whole post
 * was written a second time for nothing.
 */
const SUPPLEMENT_LINE = /^[^\S\n]*(?:-{3,}[^\S\n]*참고[^\S\n]*자료[^\n]*-{3,}|={3,}[^\S\n]*(?:같은 제품을 다룬 글·영상에서 확인한 내용|같은 종류로 같이 뜨는 상품)[^\S\n]*={3,})[^\S\n]*$/mu;

/** The text of the link itself. Unchanged when nothing was added, or when nothing stands before the mark. */
export function withoutSupplement(rawText: unknown): string {
  const text = String(rawText ?? '');
  const at = text.search(SUPPLEMENT_LINE);
  const original = at > 0 ? text.slice(0, at).trim() : '';
  return original || text;
}
