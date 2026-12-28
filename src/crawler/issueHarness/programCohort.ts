const spinOff = /나솔\s*사계|나는\s*(?:솔로|SOLO)[,\s·:–-]*(?:그\s*후|사계)/i;

function cohorts(text: string): string[] {
  return [...new Set(Array.from(text.matchAll(/(?<!\d)([1-9]\d{0,2})\s*기(?!준|간|관|업|념|록|사)/g), m => m[1]))];
}

export function requestedCohort(topic: string): string | undefined {
  if (!/(?:나솔|나는\s*(?:솔로|SOLO))/i.test(topic) || spinOff.test(topic)) return undefined;
  const found = cohorts(topic);
  return found.length === 1 ? found[0] : undefined;
}

/** Every season has a "영숙": a search for the bare name brings the other seasons. Programme and season go in front of it. */
export function namedWithCohort(subject: string, topic: string): string {
  const cohort = requestedCohort(topic);
  if (!cohort || !subject || cohorts(subject).length) return subject;
  return `나는 솔로 ${cohort}기 ${subject}`;
}

/** Negative = contradictory source. Unknown remains eligible for visual inspection. */
export function cohortCaptionRank(cohort: string, sourceText: string, subject: string): number {
  const found = cohorts(sourceText);
  if (spinOff.test(sourceText) || found.some(number => number !== cohort)) return -1;
  if (!found.length) return 0;
  return subject && sourceText.includes(subject) ? 2 : 1;
}
