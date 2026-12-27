// src/crawler/issueHarness/sources/youtubeScenePlan.ts
// Which (clip, second) pairs to capture for one heading. Moments picked from the storyboard for this heading go first;
// a clip without picks for it continues its even grid (sceneMomentsAt). No moment is captured twice in a post.

import { isEntitySubject } from '../entitySubject.js';
import type { IssueHeadingInput, IssueQueryPlan } from '../types.js';
import type { SceneHeading } from './youtubeSceneMomentPick.js';
import { sceneMomentsAt } from './youtubeScenePick.js';
import { ownClipQuery } from './youtubeSceneOwnClip.js';
import type { YoutubeSearchVideo } from './youtubeSceneSearch.js';
import { postTopicWords } from './youtubeSceneTopical.js';

export interface PlannedShot {
  readonly video: YoutubeSearchVideo;
  readonly second: number;
  /** Chosen from the storyboard (false: an even-grid moment). */
  readonly picked: boolean;
}

/** Picked seconds of this heading for a clip; undefined when the clip was not asked. */
export type PickedFor = (video: YoutubeSearchVideo) => readonly number[] | undefined;

export interface ShotPlanner {
  plan(videos: readonly YoutubeSearchVideo[], want: number, pickedFor: PickedFor): PlannedShot[];
}

export function createShotPlanner(): ShotPlanner {
  const gridNext = new Map<string, number>();
  const used = new Set<string>();
  const key = (video: YoutubeSearchVideo, second: number): string => `${video.videoId}@${second}`;

  function nextGridMoment(video: YoutubeSearchVideo): number | undefined {
    for (;;) {
      const index = gridNext.get(video.videoId) ?? 0;
      const [second] = sceneMomentsAt(video.durationSec ?? 0, index, 1);
      if (second === undefined) return undefined;
      gridNext.set(video.videoId, index + 1);
      if (!used.has(key(video, second))) return second;
    }
  }

  function take(plan: PlannedShot[], video: YoutubeSearchVideo, second: number, picked: boolean): void {
    used.add(key(video, second));
    plan.push({ video, second, picked });
  }

  return {
    plan(videos, want, pickedFor) {
      const plan: PlannedShot[] = [];
      const gridVideos: YoutubeSearchVideo[] = [];
      for (const video of videos) {
        const approved = pickedFor(video);
        // An empty decision means no suitable scene, not permission to capture random moments.
        if (approved === undefined) { gridVideos.push(video); continue; }
        const fresh = approved.filter((second) => !used.has(key(video, second)));
        for (const second of fresh) if (plan.length < want) take(plan, video, second, true);
      }
      // Round-robin over the clips without picks, each continuing its own grid.
      let open = gridVideos;
      while (plan.length < want && open.length > 0) {
        const next: YoutubeSearchVideo[] = [];
        for (const video of open) {
          if (plan.length >= want) break;
          const second = nextGridMoment(video);
          if (second === undefined) continue;
          take(plan, video, second, false);
          next.push(video);
        }
        open = next;
      }
      return plan;
    },
  };
}

/** [2026-12-27] Capture attempts for a whole post: 3 a heading, 12 to 18. A flat 12 left a cover and five headings with none for the last two. */
export const shotAllowance = (headingCount: number): number => Math.min(18, Math.max(12, headingCount * 3));

/**
 * What the collector hands the scene source from its plan: subject, program and every heading with its query.
 * [2026-12-16] Topical clips (other channels' recent, widely watched clips matching the post) are allowed for everyone
 * but a private person: a search on a private person's name brings up namesakes, so only broadcasters' clips are kept.
 * [2026-12-17] `entitySubject` is present only for a subject that is not a person (stricter clip choice, youtubeScenePick),
 * and a heading carries `subject` only when the plan named another subject for it (sectionSubject).
 * [2026-12-27] `postText` is present only when the post tells of the subject's YouTube channel: the clip it is about goes first.
 */
export function sceneSourcePlan(
  plan: IssueQueryPlan, headings: readonly IssueHeadingInput[], post?: { title?: string; mainKeyword?: string },
): { mainSubject: string; programName: string; allowTopical: boolean; topicWords: string[]; headings: SceneHeading[]; entitySubject?: boolean; postText?: string } {
  const postText = [post?.title, ...headings.map((heading) => heading.body)].filter(Boolean).join('\n');
  return {
    mainSubject: plan.mainSubject,
    programName: plan.programName,
    allowTopical: plan.subjectType !== 'private',
    topicWords: postTopicWords(post, plan.mainSubject),
    headings: plan.querySets.map((set) => ({ heading: set.heading, query: set.koreanQuery,
      body: headings.find(heading => heading.title.trim() === set.heading.trim())?.body,
      ...(set.sceneNeed ? { sceneNeed: set.sceneNeed } : {}), ...(set.sectionSubject ? { subject: set.sectionSubject } : {}) })),
    ...(isEntitySubject(plan.subjectType) ? { entitySubject: true } : {}),
    ...(plan.subjectType !== 'private' && ownClipQuery(plan.mainSubject, postText) ? { postText } : {}),
  };
}
