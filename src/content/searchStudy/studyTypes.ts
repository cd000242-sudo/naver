/**
 * What the writer is told before the first line (2026-12-27, owner: "check the gap and the angle, search, analyse thoroughly what would
 * make people come to my post - without anybody having to step in").
 */
import type { SearchScreen } from '../../crawler/searchScreen/screenTypes.js';
import type { CitedStudy } from '../citedAnswers/citedStudy.js';

export interface StudyGap {
  /** What the reader still wants to know after the result page. For a homefeed post: the thing nobody has put in a title yet. */
  readonly question: string;
  /** What changes for the reader once they know it; for a homefeed post, why a thumb would stop. */
  readonly why: string;
  /** 'material': the collected text answers it; 'searched': looked up for this article; 'open': nothing was found. */
  readonly answer: 'material' | 'searched' | 'open';
}

export interface SearchStudy {
  readonly screen: SearchScreen | null;
  /** The person behind the search, in one line. */
  readonly reader: string;
  /** What the result page has already told everybody. */
  readonly told: readonly string[];
  readonly gaps: readonly StudyGap[];
  /** Where the AI answer and the material disagree, if they do. */
  readonly conflict: string;
  /** Mate posts only: the posts the AI answer quotes and what each of their answers lacks. */
  readonly cited?: CitedStudy;
}

/** The study's answer as the engine gives it, before anything was looked up. */
export interface StudyPlan {
  readonly reader: string;
  readonly told: readonly string[];
  readonly gaps: ReadonlyArray<{ readonly question: string; readonly why: string; readonly found: string; readonly search: string }>;
  readonly conflict: string;
}
