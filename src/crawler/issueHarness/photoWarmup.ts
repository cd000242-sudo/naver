import type { HeadingQuerySet, IssueCandidateImage } from './types.js';

type Photos = IssueCandidateImage[];
const MIN_WEB_POOL = 12;

/** Load one active Instagram lookup, never a second login. A well supplied
 * web search may proceed while it starts. Only URLs are shared, not verdicts. */
export function createPhotoWarmup(read: (index:number)=>Promise<Photos>) {
  let pending: Promise<Photos> | undefined;
  let settled = false;
  let startedAt = -1;
  return {
    start(index:number) {
      if (pending) return;
      startedAt = index;
      settled = false;
      pending = read(index).catch(error => {
        console.warn('[IssueHarness] 사진 세션 준비 실패', error instanceof Error ? error.name : 'unknown');
        return [];
      }).finally(()=>{ settled = true; });
    },
    busy: () => Boolean(pending),
    async take(allowOverlap:boolean, index?:number):Promise<Photos> {
      if (!pending || (allowOverlap && !settled)) return [];
      const current = pending;
      const data = await current;
      const previousIndex = startedAt;
      pending = undefined;
      // A pending cover must not consume a later explicit social/role query.
      if (!allowOverlap && index !== undefined && previousIndex !== index) {
        return [...await read(index),...data];
      }
      return data;
    },
  };
}

export function canCheckWebFirst(set:HeadingQuerySet, photos:Photos, hasNext:boolean):boolean {
  if (!hasNext || set.requiredRoles?.length) return false;
  if (/인스타|instagram|sns|자필|손편지|게시물|스토리/i.test([set.focusedQuery,set.koreanQuery,set.sceneNeed,set.heading].join(' '))) return false;
  return new Set(photos.map(p=>p.url)).size >= MIN_WEB_POOL;
}
