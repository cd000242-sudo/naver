// src/main/services/issueStandIns.ts
// [2026-12-28 owner "it must understand what the post is about"] A portrait that only stands in for the scene does not
// close its slot. A post about an event in a participant's life has no scene in the news photos, so the portrait found
// there kept the real event photo (found in the posts about that event) off the cover. Such slots are searched again,
// after the empty ones, and the portrait stays when nothing better is found.

import { isParticipantStory } from '../../crawler/issueHarness/storyQuery.js';
import type { IssueCandidateImage, IssueCollectPayload, IssueHarnessOptions, IssueHarnessResult, IssueQueryPlan } from '../../crawler/issueHarness/types.js';

const FIRST_PASS_LIMIT = 60;
/** One picture check per heading: the news and official photos rarely hold a private event, and time is needed for the posts that do. */
const STORY_FIRST_PASS_LIMIT = 24;

export const STAND_IN_NOTICE = '🔎 인물 사진으로 대신한 칸 — 이 소식을 다룬 글에서 실제 장면을 찾습니다';

type Placed = Pick<IssueHarnessResult, 'images' | 'candidates'>;

/** How the first (news and official) pass runs. */
export function firstPass(payload: IssueCollectPayload, plan: IssueQueryPlan, options: IssueHarnessOptions, pursue: boolean): Pick<IssueHarnessOptions, 'quickSourcePass' | 'visionInspectionLimit'> {
  const short = isParticipantStory(plan, payload) && Boolean(options.sceneResearch && options.visionRoute);
  return { quickSourcePass: pursue || short, visionInspectionLimit: short ? STORY_FIRST_PASS_LIMIT : FIRST_PASS_LIMIT };
}

function placedPhoto(current: Placed, heading: string): IssueCandidateImage | undefined {
  const urls = current.images[heading];
  return urls?.length === 1 ? current.candidates[heading]?.find(candidate => candidate.url === urls[0]) : undefined;
}

const isCover = (heading: string): boolean => /^(?:🖼️?\s*)?(?:썸네일|대표\s*이미지)$/u.test(heading.trim());

// A portrait from a different event says little about the outfit either.
function fashionCover(payload: IssueCollectPayload): string | undefined {
  if (!/패션|착장|공항룩|출국룩|출근룩/.test([payload.title, payload.mainKeyword].join(' '))) return undefined;
  return payload.headings.find(heading => isCover(heading.title))?.title;
}

/** Headings to search again in this round although they hold a photo. A fashion cover only joins a search that empty headings started. */
export function standIns(payload: IssueCollectPayload, plan: IssueQueryPlan, current: Placed, round: number, searching: boolean): string[] {
  const cover = round === 0 && searching ? fashionCover(payload) : undefined;
  const watched = isParticipantStory(plan, payload) ? payload.headings.map(heading => heading.title) : cover ? [cover] : [];
  return watched.filter(heading => placedPhoto(current, heading)?.evidenceLevel === 'portrait');
}

/**
 * The order of one search: empty headings before the stand-ins. An event in a participant's life has a handful of photos
 * in all, and the cover decides whether the post is opened, so there the cover chooses first.
 */
export function searchOrder(plan: IssueQueryPlan, payload: IssueCollectPayload, extra: readonly string[]): IssueQueryPlan {
  if (!extra.length) return plan;
  const story = isParticipantStory(plan, payload);
  const turn = (heading: string): number => !extra.includes(heading) ? 1 : story && isCover(heading) ? 0 : 2;
  return { ...plan, querySets: [...plan.querySets].sort((a, b) => turn(a.heading) - turn(b.heading)) };
}

/** Puts a photo of the scene itself in the place of a portrait. A photo already used elsewhere never counts. */
export function replaceStandIns<T extends Placed>(merged: T, next: Placed, headings: readonly string[], story: boolean): T {
  const better = (photo: IssueCandidateImage, old: IssueCandidateImage | undefined): boolean => photo.evidenceLevel === 'direct'
    || (story && photo.evidenceLevel === 'context' && (photo.relevanceScore ?? 0) > (old?.relevanceScore ?? 0));
  return headings.reduce<T>((result, heading) => {
    const used = new Set(Object.values(result.images).flat());
    const found = next.candidates[heading]?.find(photo => next.images[heading]?.includes(photo.url) && !used.has(photo.url) && better(photo, placedPhoto(result, heading)));
    return found ? { ...result, images: { ...result.images, [heading]: [found.url] },
      candidates: { ...result.candidates, [heading]: [found, ...(result.candidates[heading] ?? [])] } } : result;
  }, merged);
}
