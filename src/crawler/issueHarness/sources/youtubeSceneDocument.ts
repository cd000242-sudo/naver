import type { HeadingQuerySet } from '../types.js';

type SceneQuery = Pick<HeadingQuerySet, 'heading' | 'koreanQuery' | 'focusedQuery' | 'sceneNeed'>;

// An announcement about a concert is still a document. A singer reading
// that announcement on stage, or a broadcast showing it, needs footage.
const DOCUMENT = /크레디트|크레딧|트랙리스트|곡목표|공지(?:문|사항)?|입장문|공식발표문|성명서|보도자료|원문|자필편지|일정표|대진표|포스터|\b(?:credits?|tracklist)\b/i;
const FOOTAGE = /video|teaser|interview|footage|highlights?|영상|티저|뮤직비디오|직캠|실황|하이라이트|인터뷰|기자회견|중계|리허설|라이브무대|(?:공연|무대|방송|경기|훈련|녹화)(?:장면|현장|화면|에서|중|캡처)|(?:읽|설명하|발표하|소개하|노래하|부르)는|(?:복귀|콘서트|라이브|가수의)무대/i;

const MUSIC_CREDITS = /작곡진|작사진|(?:공동|함께|단독)(?:작사|작곡|편곡)|피[처쳐]링|(?:앨범|음반|신곡|수록곡|타이틀곡|정규\d+집).{0,8}(?:제작진|참여진|작사|작곡|프로듀서)/;
const SCHEDULE_CHANGE = /(?:앨범|음반|발매|공연|콘서트|투어).{0,8}(?:일정|발매일|날짜).{0,4}(?:변경|조정|연기|취소|미뤄|미룬)/;
const LIVE_ACTION = /깜짝등장|등장하|등장했|열창|합동공연|메이킹|녹음실|비하인드|라이브|직관|시구|득점|세리머니|(?:공연|무대|콘서트)(?:를|에|위|모습)/;

function requestsFootage(text: string, compact: string): boolean {
  return FOOTAGE.test(compact) || LIVE_ACTION.test(compact)
    || /\bM\/?V\b/i.test(text) || /안무연습|합동무대|첫무대|함께한(?:공연|무대)/.test(compact);
}

function requestsStill(text: string, compact: string): boolean {
  return DOCUMENT.test(text) || DOCUMENT.test(compact)
    || MUSIC_CREDITS.test(compact) || SCHEDULE_CHANGE.test(compact);
}

/** runTier skips an empty query. Leave the still-image sources and their queries alone. */
export function pickSceneCaptureQuery(q: SceneQuery): string {
  const scene = q.sceneNeed?.trim();
  // A specific scene overrides the heading. A generic performance query cannot
  // turn a personnel list or a date change into a request for concert clips.
  if (scene) {
    const compact = scene.replace(/\s+/g, '');
    return requestsStill(scene, compact) && !requestsFootage(scene, compact) ? '' : q.koreanQuery;
  }
  if (/썸네일|대표\s*(?:이미지|사진)|thumbnail/i.test(q.heading)) return q.koreanQuery;
  const hints = [q.heading, q.focusedQuery || '', q.koreanQuery];
  const compact = hints.map(text => text.replace(/\s+/g, ''));
  if (/(?:공연|무대|콘서트)$/.test(compact[0]) || hints.some((text, i) => requestsFootage(text, compact[i]))) return q.koreanQuery;
  return hints.some((text, i) => requestsStill(text, compact[i])) ? '' : q.koreanQuery;
}
