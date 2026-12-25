/**
 * What the one-page instruction keeps from the policy block the app prepends to every article (contentPolicyPrompt).
 *
 * That block carries the last 15 posts with openings, headings, angle and structure labels plus "CURRENT_BUSINESS_FACTS" —
 * sentences lifted from the collected material, including unrelated articles (measured on run 20261221-174142: gold prices
 * inside a wedding post). Only two parts help the writer: the titles and openings already used, and the blog's own profile.
 */
const OPEN = '[CONTENT_POLICY_RECENT_POSTS_V1]';
const CLOSE = '[/CONTENT_POLICY_RECENT_POSTS_V1]';
const RECENT_LIMIT = 8;
const OPENING_CHARS = 40;

interface RecentPost { readonly title?: unknown; readonly introduction?: unknown }

function readPosts(block: string): RecentPost[] {
  for (const line of block.split('\n')) {
    if (!line.startsWith('[{')) continue;
    try {
      const parsed: unknown = JSON.parse(line);
      if (Array.isArray(parsed)) return parsed.filter((post): post is RecentPost => !!post && typeof post === 'object');
    } catch { /* not the record line */ }
  }
  return [];
}

const clean = (value: unknown): string => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');

/** Never throws: an unknown shape simply yields no recent-post lines and leaves the rest of the block untouched. */
export function compactPolicyContext(policyPrompt: unknown): { readonly recent: string; readonly rest: string } {
  const text = typeof policyPrompt === 'string' ? policyPrompt : '';
  const start = text.indexOf(OPEN);
  const end = text.indexOf(CLOSE);
  if (start < 0 || end < start) return { recent: '', rest: text.trim() };
  const lines = readPosts(text.slice(start + OPEN.length, end))
    .map((post) => ({ title: clean(post.title), opening: clean(post.introduction).slice(0, OPENING_CHARS) }))
    .filter((post) => post.title)
    .slice(0, RECENT_LIMIT)
    .map((post) => `- ${post.title}${post.opening ? ` / ${post.opening}…` : ''}`);
  const recent = lines.length
    ? `[이 블로그에 최근 올린 글 — 제목 / 첫 줄]\n비슷한 제목, 비슷한 첫 줄, 비슷한 소제목으로 쓰지 않는다. 여기 적힌 내용은 이번 글의 자료가 아니다.\n${lines.join('\n')}`
    : '';
  return { recent, rest: `${text.slice(0, start)}${text.slice(end + CLOSE.length)}`.trim() };
}
