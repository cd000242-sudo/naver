import type { IssueCandidateImage } from './types.js';

// Only public Naver pages and static photo hosts encountered by the app's own
// keyword collector. No file paths, renderer-specified URLs or browser credentials.
const NEWS = new Set(['n.news.naver.com', 'news.naver.com', 'm.entertain.naver.com', 'entertain.naver.com',
  'sports.news.naver.com', 'm.sports.naver.com', 'm.news.naver.com']);
const BLOG = new Set(['blog.naver.com', 'm.blog.naver.com']);
const IMAGES = new Set(['imgnews.pstatic.net', 'mimgnews.pstatic.net', 'postfiles.pstatic.net',
  'blogfiles.pstatic.net', 'blogthumb.pstatic.net', 'mblogthumb-phinf.pstatic.net']);

function publicUrl(value: unknown): URL | undefined {
  if (typeof value !== 'string' || value.length > 2048) return;
  try {
    const u = new URL(value);
    if (u.protocol === 'https:' && !u.username && !u.password && !u.port) return u;
  } catch { return undefined; }
}

interface ResearchPage { title: string; link: string; images?: string[]; imageContexts?: Record<string, string>; publishedAt?: string }
export function collectResearchPhotos(input: ResearchPage): IssueCandidateImage[] {
  const page = publicUrl(input.link);
  if (!page || (!NEWS.has(page.hostname) && !BLOG.has(page.hostname))) return [];
  const news = NEWS.has(page.hostname);
  const photos: IssueCandidateImage[] = [];
  for (const value of new Set(input.images || [])) {
    if (photos.length >= 20) break;
    const img = publicUrl(value);
    if (!img || !IMAGES.has(img.hostname) || img.searchParams.get('type')?.endsWith('_blur')) continue;
    const context = input.imageContexts?.[value]?.trim().slice(0, 240);
    // Only contextualised photos from the editor body, never comments or profile images.
    if (!news && !context) continue;
    if (news && !/^m?imgnews\.pstatic\.net$/.test(img.hostname)) continue;
    photos.push({
      url: img.href, pageUrl: page.href, caption: input.title.slice(0, 160), query: '',
      ...(context ? { photoCaption: context } : {}),
      sourceName: news ? 'news-og' : 'naver',
      ...(news && input.publishedAt ? { sourcePublishedAt: input.publishedAt, publicationDateSource: 'news-api' as const } : {}),
    });
  }
  return photos;
}

/** Spend the inspection budget on photos whose own nearby text describes this scene.
 * The text only changes order. It cannot override vision, source or deduplication checks. */
export function orderResearchScenes(pool: IssueCandidateImage[], scene: string): IssueCandidateImage[] {
  const words = new Set((scene.toLowerCase().match(/[가-힣a-z0-9]{2,}/g) || [])
    .map(w => w.replace(/(?<=.{2})(?:에게|에서|으로|이랑|와|과|을|를|가|이|는|은|의|에|도)$/, ''))
    .filter(w => !/^(?:장면|사진|모습|있는|하는|하고|해당)$/.test(w)));
  if (!words.size) return pool;
  const score = (c: IssueCandidateImage) => {
    if (c.sourceName === 'youtube-scene' || c.sourceName === 'instagram') return words.size + 1;
    const evidence = (c.photoCaption || '').toLowerCase();
    return [...words].filter(w => evidence.includes(w)).length;
  };
  return pool.map(candidate => ({ candidate, score: score(candidate) }))
    .sort((a, b) => b.score - a.score).map(row => row.candidate);
}

const bank = new Map<string, { time: number; photos: IssueCandidateImage[] }>();
const TTL = 30 * 60 * 1000;
function expire(now: number) {
  for (const [key, row] of bank) if (now - row.time >= TTL) bank.delete(key);
}

export function rememberResearchPhotos(keyword: string, photos: IssueCandidateImage[], now = Date.now()): void {
  expire(now);
  const key = keyword.trim();
  bank.delete(key);
  if (!key || !photos.length) return;
  if (bank.size >= 8) bank.delete(bank.keys().next().value!);
  const ordered = [...photos].sort((a, b) => Number(b.sourceName === 'news-og') - Number(a.sourceName === 'news-og')
    || (b.sourcePublishedAt || '').localeCompare(a.sourcePublishedAt || ''));
  bank.set(key, { time: now, photos: ordered.slice(0, 240).map(photo => ({ ...photo, query: key })) });
}

export function readResearchPhotos(keyword: string, now = Date.now()): IssueCandidateImage[] {
  expire(now);
  return (bank.get(keyword.trim())?.photos ?? []).map(photo => ({ ...photo }));
}
