import { albumScheduleQueries } from './issueRepairQueries.js';
import type { IssueCandidateImage, IssueCollectPayload, IssueHarnessResult, IssueQueryPlan, HeadingQuerySet } from '../../crawler/issueHarness/types.js';
import { isCoverSlot, meetsSectionMinimum } from '../../crawler/issueHarness/sectionPhotoQuality.js';
import { shortenIssueQuery } from '../../crawler/issueHarness/queryLength.js';

export const FOLLOWUP_STEPS = ['주제·일정', '장소·행동', '본문 단서 교차 검색'] as const;

// Shared with the existing 60-image initial pass. Keep enough for later searches;
// unused inspections stay available to the remaining sections.
export const FOLLOWUP_LIMITS = [16, 12, 8, 8, 8, 8] as const;

function words(text: string): string[] {
  const tokens = text.slice(0, 800).match(/[가-힣A-Za-z0-9]{2,24}/g) ?? [];
  return [...new Set(tokens.map(s => s.replace(/(?<=.{2})(?:으로|에서|에는|에게|까지|부터|으로는|[이가을를은는의와과에도])$/, ''))
    .filter(s => !/^\d+$|^(?:사진|모습|장면|이번|당시|이번에|어떤|다른|위한|다시|함께|관련|통해|대한|있던|있는|경우|이후|사람|그런|하는)$|(?:습니다|니다|는데요|했어요|이에요|어요|했다|하는|했습니다|입니다)$/.test(s)))];
}

// Only fixed, non-personal categories may come from the paragraph. A quote, name,
// account code or location typed in a personal note is never copied into a query.
const VISUAL_TERMS = ['발매일','일정','공연','편지','포스터','공지','트랙리스트','앨범','구장','경기','골장면',
  '세리머니','무대','인터뷰','화보','패션','공항','기자회견','현장','발표','유니폼','출국','대회','콘서트',
  '촬영','드라마','공식','낚싯대','훈련','기록','결승','제작발표회','시상식','출근길','단체','공연장','영상'] as const;

function cluesFor(set: HeadingQuerySet, subject: string, body: string): string[] {
  const visual = VISUAL_TERMS.filter(term=>body.slice(0,800).includes(term));
  const subjectWords = new Set(words(subject));
  const terms = (s: string) => words(s).filter(t => !subjectWords.has(t));
  const seed = terms(set.koreanQuery);
  const event = terms(set.eventQuery || set.fandomQuery || '');
  const focus = [...new Set([...visual,...seed,...event])];
  const core = seed.slice(0,2).join(' ');
  const variants = [
    [core, visual[0]], [focus[0], focus[1], '사진'], [event[0] || seed[0], visual[1], '현장'],
    [focus[0],focus[2],'공개'], [event[0] || focus[1],focus[0],'보도사진'],
    [focus[0],'원본'], [core,'공식사진'], [focus[1] || focus[0],'자료사진'],
  ];
  return [...new Set(variants.map(v=>shortenIssueQuery(v.filter(Boolean).join(' '), subject)).filter(q=>q && q!==subject))];
}

/** Only unfilled sections, never another full article or another claim about what happened. */
export function followupPlan(plan: IssueQueryPlan, payload: IssueCollectPayload, targets: Set<string>,
  history: Map<string, Set<string>>): IssueQueryPlan {
  const querySets = plan.querySets.flatMap(set => {
    if (!targets.has(set.heading) || isCoverSlot(set.heading)) return [];
    const body = payload.headings.find(h=>h.title.trim()===set.heading.trim())?.body || '';
    const seen = history.get(set.heading) ?? new Set<string>();
    const subject = set.sectionSubject || plan.mainSubject;
    const schedule = plan.subjectType==='celebrity' ? albumScheduleQueries(set.heading,subject) : [];
    const queries = (schedule.length ? schedule : cluesFor(set,subject,body)).filter(q=>!seen.has(q)).slice(0,2);
    if (!queries.length) return [];
    history.set(set.heading,new Set([...seen,...queries]));
    return [{...set,koreanQuery:queries[0],fandomQuery:queries[1] || '',englishQuery:'',broaderQuery:'',eventQuery:''}];
  });
  return {...plan,querySets};
}

/** Apply the same verdict at merge time, including when the first source returned a partial result. */
export function scoredSections(value: IssueHarnessResult): IssueHarnessResult {
  const candidates = Object.fromEntries(Object.entries(value.candidates).map(([heading,list]) =>
    [heading, isCoverSlot(heading) ? list : list.filter(meetsSectionMinimum)] as const));
  const images = Object.fromEntries(Object.entries(value.images).map(([heading,urls]) => {
    if (isCoverSlot(heading)) return [heading,urls];
    const allowed = new Set(candidates[heading]?.map(c=>c.url));
    return [heading,urls.filter(url=>allowed.has(url))];
  }));
  return {...value,candidates,images};
}

/** Re-evaluate unused material against the missing paragraph. A previous
 * score, composition or verified role is never evidence for another slot. */
export function sparePhotoSources(result: IssueHarnessResult, placed: ReadonlySet<string>): IssueCandidateImage[] {
  const spare = new Map<string, IssueCandidateImage>();
  for (const photo of Object.values(result.candidates).flat()) {
    if (placed.has(photo.url) || spare.has(photo.url) || photo.creditedFallback) continue;
    const {relevanceScore, qualityScore, evidenceLevel, verifiedRoles, portraitSubstitute, ...source} = photo;
    spare.set(photo.url,source);
  }
  return [...spare.values()];
}
