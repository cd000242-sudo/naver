import type { HeadingQuerySet, IssueCollectPayload, IssueHarnessOptions, IssueQueryPlan, IssueHarnessResult } from '../../crawler/issueHarness/types.js';
import { isCoverSlot, meetsSectionMinimum } from '../../crawler/issueHarness/sectionPhotoQuality.js';
import { shortenIssueQuery } from '../../crawler/issueHarness/queryLength.js';
import { sparePhotoSources } from './issueSectionPursuit.js';
import type { IssueCollectResult, IssueWidenDeps } from './issueCollectWiden.js';

const MAX_RECHECKS = 16;

function materialQuery(set: HeadingQuerySet, subject: string): HeadingQuerySet {
  const credits = /작곡|작사|피처링|참여진|크레디트/.test(set.heading + ' ' + (set.sceneNeed || ''));
  const target = set.sectionSubject || subject;
  const words = (set.focusedQuery || set.koreanQuery).split(/\s+/).filter(w => !target.split(/\s+/).includes(w));
  // Only the previously approved search terms and fixed material types go to search.
  const koreanQuery = shortenIssueQuery(credits ? '트랙리스트 ' + words.slice(0,2).join(' ') : '현장 ' + words.join(' '),target);
  return {...set, koreanQuery, focusedQuery:koreanQuery, recommendedImages:1, broaderQuery:'',
    fandomQuery:shortenIssueQuery(credits ? '앨범 크레디트' : '공식 ' + words.join(' '),target),
    eventQuery:credits ? shortenIssueQuery('작곡진 트랙리스트',target) : set.eventQuery};
}

function portraitSlots(plan: IssueQueryPlan, current: IssueCollectResult) {
  return plan.querySets.flatMap(set => {
    const urls=current.images[set.heading];
    if (isCoverSlot(set.heading) || urls?.length !== 1 || set.requiredRoles?.length) return [];
    const old=current.candidates[set.heading]?.find(p=>p.url===urls[0]);
    return old?.evidenceLevel==='portrait' && meetsSectionMinimum(old) ? [{set,old}] : [];
  }).sort((a,b)=>a.old.relevanceScore! - b.old.relevanceScore!).slice(0,2);
}

function preferMaterial(current:IssueCollectResult, checked:IssueHarnessResult, slots:ReturnType<typeof portraitSlots>,
  placed:Set<string>, log:IssueHarnessOptions['log']) {
  return slots.reduce<IssueCollectResult>((result,{set,old})=>{
    const title=set.heading;
    const next=checked.candidates[title]?.find(photo=>checked.images[title]?.includes(photo.url) && !placed.has(photo.url)
      && (photo.evidenceLevel==='direct' || photo.evidenceLevel==='context') && meetsSectionMinimum(photo)
      && photo.relevanceScore! >= old.relevanceScore!);
    if (!next) return result;
    placed.add(next.url);
    log?.('📷 "'+title+'" — 문단 적합도 '+next.relevanceScore+'점 자료로 인물 사진 교체');
    return {...result,images:{...result.images,[title]:[next.url]},
      candidates:{...result.candidates,[title]:[next,...result.candidates[title].filter(c=>c.url!==next.url)]}};
  },current);
}

/** An optional still-photo comparison may use spare subscription inspections only
 * after all required photos have been secured. Keep the original as a backup. */
export async function improvePortraits(payload:IssueCollectPayload, options:IssueHarnessOptions, plan:IssueQueryPlan,
  current:IssueCollectResult, collect:IssueWidenDeps['collect']):Promise<IssueCollectResult>{
  const budget=options.visionBudget;
  if (!budget || budget.inspected>=budget.maxImages || options.signal?.aborted || !options.pursueSectionPhotos ||
    !options.visionRoute?.free || options.visionRoute.vendor!=='agent-codex' || plan.subjectType==='private' ||
    current.stats.creditedFallbacks || current.coverage?.missing.length || payload.headings.some(h=>!current.images[h.title]?.length)) return current;
  const slots=portraitSlots(plan,current);
  if(!slots.length) return current;
  const placed=new Set(Object.values(current.images).flat());
  const querySets=slots.map(({set})=>materialQuery(set,plan.mainSubject));
  const initial=budget.inspected;
  let result=current;
  try {
    options.log?.('🔍 인물 사진 대신 문단을 직접 보여 줄 자료를 비교합니다.');
    const checked=await collect({...payload,headings:payload.headings.filter(h=>querySets.some(q=>q.heading===h.title))},{
      ...options,plan:{...plan,querySets},quickSourcePass:true,visionInspectionLimit:Math.min(MAX_RECHECKS,budget.maxImages-initial),
      scenePhotos:sparePhotoSources(current,placed),instagramPhotoCapture:false,youtubeSceneCapture:false,
      scope:{...options.scope,candidateFilter:c=>!placed.has(c.url) && (options.scope?.candidateFilter?.(c) ?? true)},
      onPhotosPlaced:undefined,onProgress:undefined,log:undefined,creditedFallbackSink:undefined,
    });
    if(!options.signal?.aborted) result=preferMaterial(current,checked,slots,placed,options.log);
  } catch {
    options.log?.('추가 자료 비교를 마치지 못해 검증된 기존 사진을 유지합니다.');
  }
  return {...result,stats:{...result.stats,visionInspected:(current.stats.visionInspected || 0)+budget.inspected-initial}};
}
