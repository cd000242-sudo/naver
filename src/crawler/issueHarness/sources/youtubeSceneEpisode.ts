import { requestedCohort, cohortCaptionRank } from '../programCohort.js';
import { isOfficialBroadcastVideo } from './youtubeSceneOfficial.js';
import type { SceneHeading } from './youtubeSceneMomentPick.js';
import type { YoutubeSearchVideo } from './youtubeSceneSearch.js';

const programme = /(?:나는\s*(?:솔로|SOLO)|나솔)/i;
const episodeOf = (title: string) => {
  const matches = [...title.matchAll(/(?:\bep[.\s]*(\d{1,4})(?!\d)|(?<!\d)(\d{1,4})\s*회(?!차례))/gi)];
  return matches.length === 1 ? (matches[0][1] || matches[0][2]) : undefined;
};

/** The same cast aliases recur every season. A repair query cannot change the original cohort. */
export function createEpisodeSearch(input: { topicWords?: readonly string[]; programName?: string; headings?: readonly SceneHeading[] }) {
  const topic = (input.topicWords || []).join(' ');
  const cohort = requestedCohort(topic) || requestedCohort([input.programName, topic, ...(input.headings || []).map(h => h.query)].join(' '));
  const anchors = new Map<string, string>();
  const candidates = new Map<string, YoutubeSearchVideo>();
  const tried = new Set<number>();

  function query(text: string): string {
    if (!cohort) return text;
    const cleaned = text.replace(programme, '').replace(/(?<!\d)\d{1,3}\s*기(?=\s|$)/g, '')
      .replace(/\s+(?:인스타그램|공식|자료)$/, '').trim().replace(/\s+/g, ' ');
    const exact = anchors.size === 1 && cleaned !== text && /(?:인스타그램|공식|자료)$/.test(text)
      ? [...anchors.keys()][0] + '회' : cohort + '기';
    return ['나는솔로', exact, cleaned].join(' ').trim();
  }

  function pool(videos: YoutubeSearchVideo[]): YoutubeSearchVideo[] {
    if (!cohort) return videos;
    for (const video of videos) {
      if (!isOfficialBroadcastVideo(video) || !programme.test(video.title)) continue;
      const rank = cohortCaptionRank(cohort, video.title, '');
      const episode = episodeOf(video.title);
      if (episode && rank > 0) anchors.set(episode, video.videoId);
      if (rank >= 0 && candidates.size < 160) candidates.set(video.videoId, video);
    }
    return [...candidates.values()].filter(video => {
      const episode = episodeOf(video.title);
      return cohortCaptionRank(cohort, video.title, '') > 0 || (episode && anchors.has(episode));
    });
  }

  function evidence(video: YoutubeSearchVideo): string {
    const episode = episodeOf(video.title);
    if (!cohort || !episode || !anchors.has(episode) || cohortCaptionRank(cohort, video.title, '') !== 0) return '';
    return ' · 같은 방송 회차 근거: 나는솔로 ' + episode + '회 ' + cohort + '기 (공식 영상 ' + anchors.get(episode) + ')';
  }

  // Never allocate every shot to the first four headings. Unspent shares return
  // to the common budget, including when the storyboard ruled a section out.
  function share(want: number, remaining: number, index: number, total: number): number {
    if (!cohort || index < 0 || tried.has(index)) return want;
    const count = Math.max(1, total - tried.size);
    tried.add(index);
    return Math.min(want, Math.ceil(remaining / count));
  }

  function rank(videos: YoutubeSearchVideo[], heading: SceneHeading | undefined, subject?: string): YoutubeSearchVideo[] {
    if (!cohort || !heading) return videos;
    const tokens = new Set((heading.query + ' ' + (heading.sceneNeed || '')).split(/\s+/)
      .map(w => w.replace(/(?<=.{2})(?:에게|에서|으로|가|이|은|는|을|를|와|과|의)$/, ''))
      .filter(w => w.length >= 2 && w !== subject && w !== cohort + '기' && !programme.test(w) && w !== '장면'));
    const score = (v: YoutubeSearchVideo) => [...tokens].filter(w => v.title.includes(w)).length;
    return [...videos].sort((a, b) => score(b) - score(a));
  }
  return { cohort, query, pool, evidence, share, rank };
}
