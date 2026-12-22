import type { HeadingQuerySet } from '../types.js';

type SceneQuery = Pick<HeadingQuerySet, 'heading' | 'koreanQuery' | 'focusedQuery' | 'sceneNeed'>;

// An announcement about a concert is still a document. A singer reading
// that announcement on stage, or a broadcast showing it, needs footage.
const DOCUMENT = /크레디트|크레딧|트랙리스트|곡목표|공지(?:문|사항)?|입장문|공식발표문|성명서|보도자료|원문|자필편지|일정표|대진표|포스터|\b(?:credits?|tracklist)\b/i;
const FOOTAGE = /video|teaser|interview|footage|highlights?|영상|티저|뮤직비디오|직캠|실황|하이라이트|인터뷰|기자회견|중계|리허설|라이브무대|(?:공연|무대|방송|경기|훈련|녹화)(?:장면|현장|화면|에서|중|캡처)|(?:읽|설명하|발표하|소개하|노래하|부르)는|(?:복귀|콘서트|라이브|가수의)무대/i;

/** runTier skips an empty query. Leave the still-image sources and their queries alone. */
export function pickSceneCaptureQuery(q: SceneQuery): string {
  const scene = q.sceneNeed?.trim() || [q.heading, q.focusedQuery].join(' ');
  const compact = scene.replace(/\s+/g, '');
  return (DOCUMENT.test(compact) || DOCUMENT.test(scene)) && !FOOTAGE.test(compact) ? '' : q.koreanQuery;
}
