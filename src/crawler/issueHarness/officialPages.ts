// src/crawler/issueHarness/officialPages.ts
// [2026-12-25 사장님 "10분 동안 찾고 결과는 하나도 없어"] Live run: a post about a service's price plans asked the picture
// search for "the billing settings screen", and the check then refused every screen, table and card it was shown.
// 120 photos, 43 checks, 0 placed. A post about a service, a scheme or a product is illustrated by its own public
// pages, so the plan now names those pages and the collector captures them first (pageCapture).
// Pure: prompt text and parsing only. Read for subjectType "entity"; every other subject runs as before.

export const MAX_OFFICIAL_PAGES = 4;
export const MAX_OFFICIAL_QUERIES = 2;

/** Added to the plan prompt: two more fields in the same answer, no extra call. */
export const OFFICIAL_PAGES_PLAN_RULE = `- officialPages: subjectType 이 "entity" 인 글에서만 쓴다(그 밖의 글은 항상 []).
  이 글의 내용을 누구나 로그인 없이 볼 수 있는 공식 페이지 주소를 최대 ${MAX_OFFICIAL_PAGES}개 적는다(요금 안내, 고객센터 도움말, 공고 · 신청 안내, 제품 소개).
  확실히 아는 주소만 적는다. 자세한 주소를 모르면 그 회사 · 기관 누리집 첫 주소를 적고, 주소를 지어내지 않는다.
- officialQueries: subjectType 이 "entity" 인 글에서만. 공식 안내 페이지를 찾을 검색어 최대 ${MAX_OFFICIAL_QUERIES}개(기관 · 회사 이름 + 안내 이름).
  subjectType 이 "entity" 이면 sceneNeed 에 로그인한 뒤에만 보이는 개인 화면(내 결제 · 내 설정 · 버튼을 누르는 화면)을 적지 않는다.
  공개된 안내 화면, 요금표, 공고문, 제품이나 현장 사진으로 보여 줄 수 있는 것을 적는다.`;

/** Paths that only show a form or a personal screen, and files a browser cannot show. */
const PRIVATE_PATH_RE = /\/(?:login|signin|sign-in|signup|sign-up|account|settings|billing|checkout|cart|mypage|oauth)(?:[/?#.]|$)/i;
const FILE_RE = /\.(?:pdf|hwpx?|docx?|xlsx?|pptx?|zip|jpe?g|png|gif|webp|mp4)(?:[?#]|$)/i;

/** Social sites and a portal whose pages are other people's posts, not an official notice. */
const BLOCKED_HOST_RE = /(?:^|\.)(?:instagram\.com|threads\.net|threads\.com|facebook\.com|nate\.com)$/i;

/** An https address of a public page, without its fragment; undefined for anything else (including local addresses). */
export function publicPageUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined;
    if (url.username || url.password || url.port) return undefined;
    if (!/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(url.hostname) || /\.(?:local|localhost|internal|test|lan|home|arpa|corp|intranet)$/i.test(url.hostname)) return undefined;
    if (BLOCKED_HOST_RE.test(url.hostname)) return undefined;
    if (PRIVATE_PATH_RE.test(url.pathname) || FILE_RE.test(url.pathname)) return undefined;
    url.hash = '';
    return url.href;
  } catch {
    return undefined;
  }
}

export function parseOfficialPages(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const pages = value.map(publicPageUrl).filter((url): url is string => Boolean(url));
  return [...new Set(pages)].slice(0, MAX_OFFICIAL_PAGES);
}

export function parseOfficialQueries(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const queries = value.filter((q): q is string => typeof q === 'string').map(q => q.replace(/\s+/g, ' ').trim())
    .filter(q => q.length >= 2 && q.length <= 40);
  return [...new Set(queries)].slice(0, MAX_OFFICIAL_QUERIES);
}

/** The two plan fields for an entity subject; `{}` for every other subject and for an answer that has neither. */
export function officialPageFields(parsed: unknown, isEntity: boolean): { officialPages?: string[]; officialQueries?: string[] } {
  if (!isEntity || !parsed || typeof parsed !== 'object') return {};
  const { officialPages, officialQueries } = parsed as { officialPages?: unknown; officialQueries?: unknown };
  const pages = parseOfficialPages(officialPages);
  const queries = parseOfficialQueries(officialQueries);
  return { ...(pages.length ? { officialPages: pages } : {}), ...(queries.length ? { officialQueries: queries } : {}) };
}
