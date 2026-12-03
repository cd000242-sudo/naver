// src/crawler/issueHarness/sources/youtubeScenePlan.ts
// Which (clip, second) pairs to capture for one heading. Moments picked from the storyboard for this heading go first;
// a clip without picks for it continues its even grid (sceneMomentsAt). No moment is captured twice in a post.

import type { IssueHeadingInput, IssueQueryPlan } from '../types.js';
import type { SceneHeading } from './youtubeSceneMomentPick.js';
import { sceneMomentsAt } from './youtubeScenePick.js';
import type { YoutubeSearchVideo } from './youtubeSceneSearch.js';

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

/** What the collector hands the scene source from its plan: subject, program and every heading with its query. */
export function sceneSourcePlan(plan: IssueQueryPlan, headings: readonly IssueHeadingInput[]): {
  mainSubject: string; programName: string; headings: SceneHeading[];
} {
  return {
    mainSubject: plan.mainSubject,
    programName: plan.programName,
    headings: plan.querySets.map((set) => ({ heading: set.heading, query: set.koreanQuery,
      body: headings.find(heading => heading.title.trim() === set.heading.trim())?.body })),
  };
}
