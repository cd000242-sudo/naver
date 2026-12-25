// src/crawler/issueHarness/entitySubject.ts
// [2026-12-17 사장님 실측: 지원금 글, 주체 "무안군"] The collector was built on posts about a person. A post about a
// place, a public body, a company or a policy got years-old clips of other events (the place name alone was enough),
// an Instagram search on the county's name, three repair rounds for a heading about ANOTHER county, and a 55-point
// scene that ended the picture check before any article photo was looked at.
// Everything here is switched on only by the plan's subjectType "entity" (a heading's sectionSubject is read only then).
// With neither, every path runs exactly as it did before. Pure — no network.

import { shortenIssueQuery } from './queryLength.js';

/** A subject that is neither a person nor a team: a place, a public body, a company, a policy, a scheme. */
export const ENTITY_SUBJECT_TYPE = 'entity';

export const isEntitySubject = (subjectType: string | undefined): boolean => subjectType === ENTITY_SUBJECT_TYPE;

/** Added to the subjectType rule of the plan prompt (queryFanout.ts). */
export const ENTITY_SUBJECT_PLAN_RULE = `  "${ENTITY_SUBJECT_TYPE}"(지역 · 기관 · 기업 · 정책 · 제도 · 서비스 · 앱 · 제품처럼 사람도 팀 · 그룹도 아닌 주체. 예: "무안군", "국민연금", "청년도약계좌", "클로드").
  주체가 사람이나 팀 · 그룹이면 ${ENTITY_SUBJECT_TYPE} 를 고르지 않는다.`;

export const SECTION_SUBJECT_MAX_CHARS = 20;
const SECTION_SUBJECT_MAX_WORDS = 3;
/** Korean, Latin letters, digits, spaces and a hyphen: a name. Quotes, periods and brackets mean a sentence or a note. */
const NAME_RE = /^[가-힣A-Za-z0-9 -]+$/;
const LIST_SEPARATOR_RE = /[,·/&]/;

/** Added to the per-heading rules of the plan prompt: one more field in the same answer, no extra call. */
export const SECTION_SUBJECT_PLAN_RULE = `- sectionSubject: subjectType 이 "${ENTITY_SUBJECT_TYPE}" 인 글에서만 쓴다(그 밖의 글은 항상 빈 문자열).
  이 소제목이 mainSubject 가 아닌 **다른 대상**(다른 지역 · 다른 기관)을 다룰 때만
  그 대상의 이름 하나를 적는다(${SECTION_SUBJECT_MAX_CHARS}자 이내, 본문에 나온 고유한 이름 그대로. 여럿이면 본문이 먼저 다루는 하나).
  "남편" · "소속사" · "다른 지역" 같은 일반 명사는 이름이 아니므로 적지 않는다.
  mainSubject 를 다루는 소제목, "🖼️ 썸네일" · "📝 마무리" 같은 이미지 자리 소제목은 빈 문자열.
  이 값을 적은 소제목의 검색어(koreanQuery · focusedQuery · eventQuery)는 mainSubject 대신 그 이름으로 시작한다.`;

const compact = (text: string): string => String(text || '').replace(/\s+/g, '').toLowerCase();

/**
 * The model's name for a heading about another subject: the first name of a list, whitespace collapsed.
 * Undefined for anything that is not a short name (a sentence, a placeholder, too long — a cut name is a wrong name)
 * and for the main subject itself, so the heading then runs on the main subject exactly as before.
 */
export function parseSectionSubject(value: unknown, mainSubject: string): string | undefined {
  if (typeof value !== 'string') return undefined;
  const name = value.split(LIST_SEPARATOR_RE)[0].replace(/\s+/g, ' ').trim();
  const length = [...name].length;
  if (length < 2 || length > SECTION_SUBJECT_MAX_CHARS || name.split(' ').length > SECTION_SUBJECT_MAX_WORDS) return undefined;
  if (!NAME_RE.test(name) || !/[가-힣A-Za-z]/.test(name)) return undefined;
  return compact(name) === compact(mainSubject) ? undefined : name;
}

/** `{ sectionSubject }` for one plan set, or `{}` (image-slot headings and missing answers carry none). */
export function sectionSubjectField(set: unknown, mainSubject: string, skip = false): { sectionSubject?: string } {
  const sectionSubject = skip ? undefined
    : parseSectionSubject((set as { sectionSubject?: unknown } | null | undefined)?.sectionSubject, mainSubject);
  return sectionSubject ? { sectionSubject } : {};
}

/**
 * A query of a heading that has its own subject: the main subject's words are taken out, the heading's subject goes
 * in front, then the usual five-word cut. "무안군 장성군 지원금 20만" (section "장성군") → "장성군 지원금 20만".
 */
export function anchorSectionQuery(query: string, sectionSubject: string, mainSubject: string): string {
  const sectionWords = sectionSubject.split(/\s+/).filter(Boolean);
  const mainWords = String(mainSubject || '').split(/\s+/).filter((word) => word && !sectionWords.includes(word));
  const rest = String(query || '').split(/\s+/).filter((word) => word && !mainWords.includes(word)).join(' ');
  return shortenIssueQuery(rest || sectionSubject, sectionSubject);
}

/** A pass scored under this does not end the picture check for an entity subject (the next batch is judged too). */
export const ENTITY_KEEP_LOOKING_BELOW_SCORE = 70;

/**
 * Whether the picture check should judge the next batch although the heading already has enough passes.
 * Only for an entity subject whose best pass is under the line; false for every other subject type, as before.
 */
export function keepsLookingAfterPass(subjectType: string | undefined, passed: ReadonlyArray<{ relevanceScore?: number }>): boolean {
  if (!isEntitySubject(subjectType)) return false;
  const best = passed.reduce((top, item) => Math.max(top, typeof item.relevanceScore === 'number' ? item.relevanceScore : -1), -1);
  return best < ENTITY_KEEP_LOOKING_BELOW_SCORE;
}
