/**
 * [2026-12-01 사장님 결정] Issue, entertainment and sports posts put real photos (broadcast scenes, news photos) first and
 * let AI fill only the slots left empty; shopping and information posts keep AI images.
 *
 * This file only decides whether a post belongs to those three fields. It reuses the app's own classification:
 * the category the user picked (UI article-type slug -> Korean hint -> resolveCategory) and, when no category was
 * picked, the existing homefeed issue detector (resolveHomefeedIssueHint). When neither decides, it returns null
 * and the post keeps today's behaviour — it never guesses from the keyword.
 */
import { resolveCategory } from '../../promptLoader.js';
import { resolveArticleTypeHint } from '../../shared/categoryTaxonomy.js';
import { resolveHomefeedIssueHint } from '../../content/homefeedIssueHint.js';

export type RealPhotoField = 'issue' | 'entertainment' | 'sports';

export interface RealPhotoFieldInput {
  /** Korean category hint the content generator received (explicit user pick only, not the keyword fallback). */
  readonly categoryHint?: string;
  /** UI article-type slug (#unified-article-type or a queue item's category). */
  readonly articleType?: string;
  readonly contentMode?: string;
  readonly isShopping?: boolean;
  /** Daily LEWORD plans: the Naver topic names the keywords come from. */
  readonly topics?: readonly string[];
  /** Title + material, read only when no category was picked. */
  readonly text?: string;
}

/** Society hints that are information (money, policy figures), not issue news. */
const INFORMATION_SOCIETY_HINT = /경제|금리|부동산|세금|연금|재테크/;
const SHOPPING_HINT = /쇼핑|상품/;

/** null = picked a category outside the three fields; undefined = nothing picked. */
function fieldOfHint(rawHint: string | undefined): RealPhotoField | null | undefined {
  const hint = String(rawHint ?? '').trim();
  if (!hint || hint === 'general') return undefined;
  if (SHOPPING_HINT.test(hint)) return null;
  const category = resolveCategory(hint);
  if (category === 'entertainment') return hint.includes('스포츠') ? 'sports' : 'entertainment';
  if (category === 'society') return INFORMATION_SOCIETY_HINT.test(hint) ? null : 'issue';
  return null;
}

function fieldOfTopics(topics: readonly string[] | undefined): RealPhotoField | null {
  if (!topics?.length) return null;
  const fields = topics.map(fieldOfHint);
  return fields.every(field => field) ? fields[0] as RealPhotoField : null;
}

export function resolveRealPhotoField(input: RealPhotoFieldInput): RealPhotoField | null {
  if (input.isShopping === true || input.contentMode === 'affiliate') return null;
  if (String(input.articleType ?? '').startsWith('shopping')) return null;
  const picked = fieldOfHint(String(input.categoryHint ?? '').trim() || resolveArticleTypeHint(input.articleType));
  if (picked !== undefined) return picked;
  const fromTopics = fieldOfTopics(input.topics);
  if (fromTopics) return fromTopics;
  // No category: the homefeed prompt builder's own detector. Its '사회' result also covers policy and finance
  // information posts, so only its entertainment and sports results are taken.
  if (input.contentMode !== 'homefeed' || !input.text) return null;
  const detected = resolveHomefeedIssueHint('homefeed', undefined, true, input.text);
  if (!detected.upgraded) return null;
  return detected.hint === '연예' ? 'entertainment' : detected.hint === '스포츠' ? 'sports' : null;
}
