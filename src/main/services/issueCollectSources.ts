import { createSiteNameResolver } from './collectPhotosSiteName.js';
import { findPhotoOrigin, type PhotoOrigin, type UnsourcedPhoto } from './issuePhotoOrigin.js';
import { sceneSourceDetail, type SceneOrigin } from '../../crawler/issueHarness/sceneCaptureView.js';

/**
 * Source line for photos the image tab's "AI 자동 수집" places: the same wording and lookup as the "관련 사진 찾기"
 * engine (og:site_name of the article page, else its host). A candidate without an article page is looked up by its title
 * (issuePhotoOrigin.ts); when nobody can be named it gets no entry, so the caption never shows an image server's domain.
 */
export interface IssueCollectSource {
  readonly sourceUrl: string;
  readonly caption: string;
  /** [2026-12-16] Screen-only line of a captured broadcast scene: the caption plus the clip and the moment ("2분 13초"). Never published. */
  readonly detail?: string;
}

interface PlacedCandidate {
  readonly url: string;
  readonly pageUrl?: string;
  /** The picture's title in the search result; for a news photo it is the article's headline. */
  readonly caption?: string;
  /** Ready-made line of a captured broadcast scene ("사진 : JTBC 아는 형님"); used as it is. */
  readonly credit?: string;
  readonly sceneOrigin?: SceneOrigin;
}

/** The photos are already chosen: finding their names may not hold the result back for long. */
const LOOKUP_LIMIT_MS = 12_000;

function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

export async function buildIssueCollectSources(
  images: Readonly<Record<string, readonly string[]>>,
  candidates: Readonly<Record<string, readonly PlacedCandidate[]>>,
  resolveSiteName: (pageUrl: string | undefined) => Promise<string | undefined> = createSiteNameResolver(),
  findOrigin: (photo: UnsourcedPhoto) => Promise<PhotoOrigin | undefined> = findPhotoOrigin,
): Promise<Record<string, IssueCollectSource>> {
  const pageByImage = new Map<string, string>();
  const creditByImage = new Map<string, string>();
  const originByImage = new Map<string, SceneOrigin>();
  const titleByImage = new Map<string, string>();
  for (const list of Object.values(candidates || {})) {
    for (const candidate of list || []) {
      if (candidate?.url && candidate.caption && !titleByImage.has(candidate.url)) titleByImage.set(candidate.url, candidate.caption);
      if (candidate?.url && candidate.pageUrl && /^https?:\/\//i.test(candidate.pageUrl) && !pageByImage.has(candidate.url)) {
        pageByImage.set(candidate.url, candidate.pageUrl);
        if (candidate.credit) creditByImage.set(candidate.url, candidate.credit);
        if (candidate.sceneOrigin) originByImage.set(candidate.url, candidate.sceneOrigin);
      }
    }
  }
  const sources: Record<string, IssueCollectSource> = {};
  const lookUntil = Date.now() + LOOKUP_LIMIT_MS;
  for (const urls of Object.values(images || {})) {
    for (const url of urls || []) {
      if (sources[url]) continue;
      const known = pageByImage.get(url);
      // One at a time: Naver refuses a burst of searches.
      const origin = known || Date.now() > lookUntil ? undefined : await findOrigin({ url, title: titleByImage.get(url) }).catch(() => undefined);
      const pageUrl = known ?? origin?.pageUrl;
      if (!pageUrl) continue;
      const credit = creditByImage.get(url);
      if (credit) {
        const scene = originByImage.get(url);
        sources[url] = { sourceUrl: pageUrl, caption: credit, ...(scene ? { detail: sceneSourceDetail(credit, scene) } : {}) };
        continue;
      }
      const name = origin?.name || (await resolveSiteName(pageUrl).catch(() => undefined)) || hostOf(pageUrl);
      if (name) sources[url] = { sourceUrl: pageUrl, caption: `출처: ${name}` };
    }
  }
  return sources;
}
