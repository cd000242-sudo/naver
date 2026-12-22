import type { FetchedCandidate } from './candidateFetcher.js';
import type { IssueCandidateImage } from './types.js';

type LoadPhoto = (candidate: IssueCandidateImage) => Promise<FetchedCandidate | null>;

/** Discard at the end of this collection. Do not share a caption or a verdict between sections. */
export function createPhotoReuse(load: LoadPhoto, limitBytes = 32 * 1024 * 1024): LoadPhoto {
  const photos = new Map<string, Pick<FetchedCandidate, 'buffer' | 'width' | 'height' | 'dhash' | 'panelPrint'>>();
  let bytes = 0;
  return async candidate => {
    const hit = photos.get(candidate.url);
    if (hit) return { ...hit, candidate };
    const result = await load(candidate);
    if (!result || result.candidate.url !== candidate.url || photos.has(candidate.url)) return result;
    const { buffer, width, height, dhash, panelPrint } = result;
    if (!buffer.length || buffer.length > limitBytes) return result;
    for (const [key, older] of photos) {
      if (bytes + buffer.length <= limitBytes) break;
      photos.delete(key);
      bytes -= older.buffer.length;
    }
    photos.set(candidate.url, { buffer, width, height, dhash, panelPrint });
    bytes += buffer.length;
    return result;
  };
}

/** Only a measured size disqualifies the URL. A failed request may be retried in a later section. */
export function createPostPhotoLoader(
  fetchPhoto: (candidate: IssueCandidateImage, rejectSmall: (url: string) => void) => ReturnType<LoadPhoto>,
): { loadPhoto: LoadPhoto; tooSmall: ReadonlySet<string> } {
  const tooSmall = new Set<string>();
  const loadPhoto = createPhotoReuse(candidate => {
    const input = candidate.thumbnailUrl && tooSmall.has(candidate.thumbnailUrl)
      ? { ...candidate, thumbnailUrl: undefined }
      : candidate;
    return fetchPhoto(input, url => tooSmall.add(url));
  });
  return { loadPhoto, tooSmall };
}
