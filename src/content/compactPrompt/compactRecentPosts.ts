/**
 * What the one-page instruction keeps from the policy block the app prepends to every article (contentPolicyPrompt).
 *
 * That block carries the last 15 posts with openings, headings, angle and structure labels plus "CURRENT_BUSINESS_FACTS" —
 * sentences lifted from the collected material, including unrelated articles (measured on run 20261221-174142: gold prices
 * inside a wedding post). What helps the writer is what is already used up: titles, openings and, for the newest few, the headings
 * (a blog of ten posts read like one form until the writer could see the headings of the others), plus the blog's own profile.
 */
const OPEN = '[CONTENT_POLICY_RECENT_POSTS_V1]';
const CLOSE = '[/CONTENT_POLICY_RECENT_POSTS_V1]';
const RECENT_LIMIT = 8;
const OPENING_CHARS = 40;
/** Headings are the shape of a post; the newest few are enough to stay clear of. */
const HEADING_POSTS = 4;
const HEADING_CHARS = 26;

interface RecentPost { readonly title?: unknown; readonly introduction?: unknown; readonly headings?: unknown }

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
const headingLine = (value: unknown): string => (Array.isArray(value) ? value : []).map((heading) => clean(heading).slice(0, HEADING_CHARS)).filter(Boolean).slice(0, 6).join(' · ');

const PROFILE = /(BLOG_PROFILE_DATA\n)(\{[^\n]*\})(?=\nEND_BLOG_PROFILE_DATA)/u;
/** What a blog profile says about HOW its writer sounds. Its reader and questions belong to the blog's own subject: a TV-talk blog told a
 *  boots post to answer "why did that scene go viral" (2026-12-29). In a shopping post the product decides who reads. */
const READER_LINE = /^이 글은 아래 블로그의 독자에게 쓴다\.[^\n]*$/mu;
const ANGLE_LINE = /^- 독자 · 상황 · 질문에 맞는 각도와 예시를 고른다\. /mu;
const VOICE_KEYS = ['profileVersion', 'status', 'exclusions', 'voiceExamples', 'voicePreferences'] as const;

export function voiceOnlyProfile(policyPrompt: unknown): string {
  const text = typeof policyPrompt === 'string' ? policyPrompt : '';
  const lines = text.replace(READER_LINE, '이 블로그의 말투와 다루지 않는 주제다. 이 글을 읽는 사람은 이 물건을 살까 말까 하는 사람이다.').replace(ANGLE_LINE, '- ');
  return lines.replace(PROFILE, (whole, open: string, json: string) => {
    try {
      const data = JSON.parse(json) as Record<string, unknown>;
      return `${open}${JSON.stringify(Object.fromEntries(VOICE_KEYS.flatMap((key) => (key in data ? [[key, data[key]]] : []))))}`;
    } catch { return whole; }
  });
}

/** Never throws: an unknown shape simply yields no recent-post lines and leaves the rest of the block untouched. */
export function compactPolicyContext(policyPrompt: unknown): { readonly recent: string; readonly rest: string } {
  const text = typeof policyPrompt === 'string' ? policyPrompt : '';
  const start = text.indexOf(OPEN);
  const end = text.indexOf(CLOSE);
  if (start < 0 || end < start) return { recent: '', rest: text.trim() };
  const lines = readPosts(text.slice(start + OPEN.length, end))
    .map((post) => ({ title: clean(post.title), opening: clean(post.introduction).slice(0, OPENING_CHARS), headings: headingLine(post.headings) }))
    .filter((post) => post.title)
    .slice(0, RECENT_LIMIT)
    .map((post, index) => `- ${post.title}${post.opening ? ` / ${post.opening}…` : ''}${index < HEADING_POSTS && post.headings ? `\n  소제목: ${post.headings}` : ''}`);
  const recent = lines.length
    ? `[이 블로그에 최근 올린 글 — 제목 / 첫 줄 / 소제목]\n이 글들과 제목, 여는 방법, 소제목의 말투와 이어지는 차례가 겹치지 않게 쓴다. 여기 적힌 내용은 이번 글의 자료가 아니다.\n${lines.join('\n')}`
    : '';
  return { recent, rest: `${text.slice(0, start)}${text.slice(end + CLOSE.length)}`.trim() };
}
