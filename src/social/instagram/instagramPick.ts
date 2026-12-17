// src/social/instagram/instagramPick.ts
// Pure choices of the Instagram photo source (2026-12-01 실측, C:\vc\insta_probe\probe4.mjs · probe6.mjs):
//   - account: the first search result with the verified badge is the person's own ("곽시양" → siyang87k,
//     "안세영" → a_sy_2225). No badge → the person is skipped (a similar-named fan account is never used).
//   - posts: the profile grid mixes in collaboration posts of other accounts (/etihad/reel/…) — only the account's own
//     photo posts (/handle/p/code/) count. The picture text carries "… on November 23, 2026." as the date.
//   - per heading: the post whose text shares words with the heading, recent ones first; never one post twice.

export interface InstagramSearchResult { href: string; text: string; verified: boolean }
export interface InstagramAccount { handle: string; displayName: string }
export interface InstagramPostLink { code: string; handle: string; alt: string; postedAt?: number }

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const HANGUL = /[가-힣]/;
const STALE_AFTER_MS = 183 * 86_400_000;
const compact = (value: string): string => String(value || '').replace(/\s+/g, '').toLowerCase();

/** "handle | 표시 이름 • 팔로워 47.9만명" → "표시 이름" */
function displayNameOf(text: string): string {
  const parts = String(text || '').split('|').map((part) => part.trim());
  return (parts[1] || '').split('•')[0].trim();
}

export function pickInstagramAccount(results: readonly InstagramSearchResult[], name: string): InstagramAccount | null {
  for (const result of results || []) {
    const handle = /^\/([\w.]+)\/$/.exec(String(result?.href || ''))?.[1];
    if (!handle || !result.verified) continue;
    const displayName = displayNameOf(result.text);
    // A Korean display name that is not the person's name belongs to someone else with a badge.
    if (HANGUL.test(displayName) && !compact(displayName).includes(compact(name))) continue;
    return { handle, displayName };
  }
  return null;
}

/**
 * [2026-12-17] A foreign star's own account carries a Latin name ("테일러 스위프트" → taylorswift | Taylor Swift), and a
 * search on the Korean spelling does not bring it up. On the romanized search only a verified account whose display
 * name or handle holds that whole name is taken: "Taylor Nation" (verified, same search) is someone else.
 */
export function pickInstagramAccountByLatinName(results: readonly InstagramSearchResult[], latinName: string): InstagramAccount | null {
  const key = compact(latinName).replace(/[^a-z0-9]/g, '');
  if (key.length < 4) return null;
  for (const result of results || []) {
    const handle = /^\/([\w.]+)\/$/.exec(String(result?.href || ''))?.[1];
    if (!handle || !result.verified) continue;
    const displayName = displayNameOf(result.text);
    const names = [displayName, handle].map((value) => compact(value).replace(/[^a-z0-9]/g, ''));
    if (names.some((value) => value.includes(key))) return { handle, displayName };
  }
  return null;
}

/** The plan's romanized subject split like the Korean names; [] when the two lists do not pair up one to one. */
export function instagramLatinNames(romanizedSubject: string, personCount: number): string[] {
  const names = String(romanizedSubject || '').split(/\s*(?:[,·/&]|\sand\s)\s*/i).map((name) => name.trim())
    .filter((name) => /[A-Za-z]/.test(name) && !HANGUL.test(name));
  return names.length === personCount ? names : [];
}

export function parseInstagramAltDate(alt: string): number | undefined {
  const match = /\bon ([A-Z][a-z]+) (\d{1,2}), (\d{4})/.exec(String(alt || ''));
  if (!match) return undefined;
  const month = MONTHS.indexOf(match[1].toLowerCase());
  return month < 0 ? undefined : Date.UTC(Number(match[3]), month, Number(match[2]));
}

export function parseInstagramPostLinks(raw: ReadonlyArray<{ href?: string; alt?: string }>, handle: string): InstagramPostLink[] {
  const seen = new Set<string>();
  const posts: InstagramPostLink[] = [];
  for (const item of raw || []) {
    const match = /^\/([\w.]+)\/p\/([\w-]+)\/?$/.exec(String(item?.href || ''));
    if (!match || match[1].toLowerCase() !== handle.toLowerCase() || seen.has(match[2])) continue;
    seen.add(match[2]);
    const alt = String(item.alt || '').replace(/\s+/g, ' ').trim();
    const postedAt = parseInstagramAltDate(alt);
    posts.push(postedAt === undefined ? { code: match[2], handle: match[1], alt } : { code: match[2], handle: match[1], alt, postedAt });
  }
  return posts;
}

/** Words of two letters or more; particles are left in (a shared stem still matches by inclusion). */
function words(text: string): string[] {
  return String(text || '').toLowerCase().split(/[^0-9a-z가-힣]+/).filter((word) => word.length >= 2);
}

function matchScore(alt: string, query: string): number {
  const altText = compact(alt);
  return words(query).filter((word) => altText.includes(word.slice(0, Math.max(2, word.length - 1)))).length;
}

const DESCRIBED = /이미지일 수 있음|May be an image of/i;
const SHOWS_PEOPLE = /사람|\d\s*명|\bpeople\b|\bperson\b/i;

/**
 * What the picture text says about people: 1 = someone is in it ("사람 1명 이상", "키스하는 사람", "2 people"),
 * -1 = it lists only things ("운동화, 여행용 가방…의 이미지일 수 있음"), 0 = no description (a bare date, or the caption).
 * [2026-12-02 measured] The two newest posts of a player's account were cleats and a street shot with the face
 * turned away; both carried a things-only description.
 */
export function instagramPeopleSignal(alt: string): -1 | 0 | 1 {
  const text = String(alt || '');
  if (!DESCRIBED.test(text)) return 0;
  const described = text.slice(text.search(/\.\s|$/));
  return SHOWS_PEOPLE.test(described) ? 1 : -1;
}

/**
 * Best heading match first, then posts that show a person, then things-only posts last.
 * Grid order is newest first, except pinned posts: a dated post older than half a year goes to the back.
 */
export function pickInstagramPost(posts: readonly InstagramPostLink[], query: string, used: ReadonlySet<string>, now: number = Date.now()): InstagramPostLink | null {
  const scored = posts.filter((post) => !used.has(post.code)).map((post, index) => ({
    post, index, match: matchScore(post.alt, query), people: instagramPeopleSignal(post.alt),
    stale: post.postedAt !== undefined && now - post.postedAt > STALE_AFTER_MS ? 1 : 0,
  }));
  scored.sort((a, b) => b.match - a.match || b.people - a.people || a.stale - b.stale || a.index - b.index);
  return scored[0]?.post ?? null;
}

export function instagramCredit(account: InstagramAccount, personName: string): string {
  const name = HANGUL.test(account.displayName) ? account.displayName : personName;
  return `사진 : ${String(name).trim()} 인스타그램`;
}

/** Up to two names from the plan's subject (or the main keyword); none for a private person or (2026-12-17) a subject that is not a person ('entity'). */
export function instagramPersonNames(mainSubject: string, mainKeyword: string, subjectType?: string): string[] {
  if (subjectType === 'private' || subjectType === 'entity') return [];
  const source = String(mainSubject || '').trim() || String(mainKeyword || '').trim();
  return source.split(/\s*(?:[,·/&]|\s와\s|\s그리고\s)\s*/).map((name) => name.trim())
    .filter((name) => name.length >= 2 && name.length <= 20).slice(0, 2);
}
