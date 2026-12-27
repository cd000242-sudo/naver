/**
 * Looks one question of the study up (2026-12-27).
 *
 * A business post must not be fed the posts of other firms: their prices, cases and names end up in the owner's article. News comes
 * first. News rarely explains why one room stays cold, though, and three gaps of three stayed unanswered on the first real run, so when
 * it has nothing the blogs are asked and every post that carries a phone number - an advertisement - is left out.
 */
import type { FoundDocument } from './searchStudy.js';

const FIRM_PHONE = /\b0\d{1,2}[-.)\s]{1,2}\d{3,4}[-.\s]\d{4}\b|\b1[568]\d{2}[-.]\d{4}\b|\b01[016789]\d{7,8}\b/u;
/** Asked for on top of the wanted number, because advertisements are dropped afterwards. */
const SPARE = 3;

export type Collect = (query: string, options: { readonly max: number; readonly deadlineAt: number; readonly newsOnly: boolean }) => Promise<readonly FoundDocument[]>;

export const isFirmAdvert = (document: FoundDocument): boolean => FIRM_PHONE.test(`${document.title}\n${document.body}`);

export async function lookUpForMode(query: string, mode: string, options: { readonly max: number; readonly deadlineAt: number }, collect: Collect): Promise<readonly FoundDocument[]> {
  if (mode !== 'business') return collect(query, { ...options, newsOnly: false });
  const news = await collect(query, { ...options, newsOnly: true });
  if (news.length > 0 || Date.now() >= options.deadlineAt) return news;
  const posts = await collect(query, { ...options, max: options.max + SPARE, newsOnly: false });
  return posts.filter((post) => !isFirmAdvert(post)).slice(0, options.max);
}
