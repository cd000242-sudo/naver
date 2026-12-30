/**
 * What a person sees after typing the keyword into NAVER (2026-12-27, owner: "check the gap and the angle, search, look at the empty
 * seats and the AI answer before writing"). Read once per article, before the first line is written.
 */

/** One block of the result page as the page function hands it over: visible text plus every link with its text. */
export interface RawScreenBlock {
  readonly text: string;
  readonly links: ReadonlyArray<readonly [href: string, text: string]>;
}

export type ScreenPlace = 'blog' | 'cafe' | 'news' | 'video' | 'web';

export interface ScreenPost {
  readonly place: ScreenPlace;
  readonly title: string;
  readonly snippet: string;
  readonly url: string;
}

/** A post the AI answer names as its source. */
export interface CitedLink { readonly title: string; readonly url: string }

export interface SearchScreen {
  readonly keyword: string;
  /** Lines of the AI answer at the top of the page, without the names of its sources; [] when there is none. */
  readonly briefing: readonly string[];
  /** The posts that answer was taken from, in the order of the box. */
  readonly cited?: readonly CitedLink[];
  readonly posts: readonly ScreenPost[];
  /** What people type next. */
  readonly related: readonly string[];
}
