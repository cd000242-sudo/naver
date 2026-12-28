// src/crawler/issueHarness/storyQuery.ts
// [2026-12-28 owner "it must understand what the post is about"] The words that find other posts about this very story.
// The blog search used the post's title when no keyword came with it. A whole title found no post at all; the short
// words a person types ("programme, season, name, event") found exactly the posts that show the event. Pure but for
// the injected search.

import { cohortCaptionRank, namedWithCohort, requestedCohort } from './programCohort.js';
import { shortenIssueQuery } from './queryLength.js';
import type { HeadingQuerySet, IssueCandidateImage, IssueCollectPayload, IssueHarnessOptions, IssueQueryPlan } from './types.js';

type Story = Pick<IssueQueryPlan, 'mainSubject' | 'subjectType' | 'storyQuery'>;
type Article = Pick<IssueCollectPayload, 'title' | 'mainKeyword'>;

const STORY_MAX_WORDS = 6;
/** A keyword longer than this is a sentence (the image tab sends the title), not something to search with. */
const TYPED_MAX_WORDS = 5;
const EVENT_MAX_WORDS = 2;

export const STORY_QUERY_PLAN_RULE = `- storyQuery: 같은 사건을 다룬 다른 글을 찾을 때 사람이 검색창에 치는 짧은 말. 이름 + 사건 한 낱말, 여섯 낱말 이내.
  사건은 한 낱말로 줄인다 (딸 돌잔치 → 돌잔치). 낱말이 늘수록 딱 맞는 글이 빠진다.
  방송 출연자면 프로그램과 기수를 앞에 붙인다 (모양: "프로그램 N기 이름 결혼식", "가수이름 새 앨범", "배우이름 공항패션").
  제목의 꾸밈말·옷차림·감상은 넣지 않는다. 사건이 없는 글이면 빈 문자열`;

const words = (text: string): string[] => text.split(/\s+/).filter(Boolean);

export function storyQueryField(parsed: { storyQuery?: unknown }): { storyQuery?: string } {
  const told = typeof parsed.storyQuery === 'string' ? words(parsed.storyQuery.replace(/["'“”‘’]/g, ' ')).join(' ') : '';
  return told ? { storyQuery: told } : {};
}

/** Words that say something was told, not what happened. Alone they find every post about the person. */
const TELLS_NOTHING = /^(?:발표|공개|소식|근황|현장|사진|영상|모습|화제|이유|반응|정리|총정리|이야기|최초|직접)$/;

/** What happened, without the programme, season and name. A story told about another season is dropped. */
function eventWords(told: string, name: string, cohort: string | undefined): string[] {
  const seasons = [...told.matchAll(/(\d{1,3})\s*기/g)].map(match => match[1]);
  if (cohort && seasons.some(season => season !== cohort)) return [];
  const bare = cohort ? told.replace(/나는\s*(?:솔로|solo)|나솔/gi, ' ').replace(/\d{1,3}\s*기/g, ' ') : told;
  return words(bare).filter(word => !words(name).includes(word));
}

/** The one word for the event itself ("딸 돌잔치" is "돌잔치"). */
const eventCore = (event: readonly string[]): string | undefined => [...event].reverse().find(word => !TELLS_NOTHING.test(word));

/** The keyword the owner typed, when it is short enough to search with and names the subject ("공항패션" alone does not). */
function typedKeyword(plan: Story, article: Article): string {
  const keyword = article.mainKeyword?.trim() || '';
  return words(keyword).length <= TYPED_MAX_WORDS && keyword.includes(plan.mainSubject.trim()) ? keyword : '';
}

/**
 * The searches for this very story, the closest first. A post must hold every word asked for, so one word too many
 * loses the exact posts ("딸 돌잔치" found none, "돌잔치" found two); the last one is always the name and one event word.
 */
export function storyTopics(plan: Story, article: Article): string[] {
  const topic = article.mainKeyword?.trim() || article.title;
  const name = namedWithCohort(plan.mainSubject.trim(), topic);
  if (!name) return [topic];
  if (!plan.storyQuery) return [typedKeyword(plan, article) || name];
  const cohort = requestedCohort(topic);
  const event = eventWords(plan.storyQuery, name, cohort);
  if (!event.length) return [name];
  const whole = cohort ? [name, ...event.slice(0, EVENT_MAX_WORDS)].join(' ') : shortenIssueQuery(plan.storyQuery, name, STORY_MAX_WORDS);
  const core = eventCore(event) ?? event[event.length - 1];
  return [...new Set([whole, `${name} ${core}`])];
}

export function storyTopic(plan: Story, article: Article): string {
  const topics = storyTopics(plan, article);
  return topics[topics.length - 1];
}

/** An event in the life of somebody who is not a public figure. A programme's participant counts whatever the planner called them. */
export function isParticipantStory(plan: Story, article: Article): boolean {
  return Boolean(plan.storyQuery) && (plan.subjectType === 'private' || Boolean(requestedCohort(article.mainKeyword || article.title)));
}

/** The event a participant's story is about, for the picture check's context. A public figure's post keeps its order: news and official photos lead. */
export function participantEvent(plan: Story, article: Article): { storyEvent?: string } {
  if (!isParticipantStory(plan, article)) return {};
  const topic = article.mainKeyword?.trim() || article.title;
  const event = eventCore(eventWords(plan.storyQuery ?? '', namedWithCohort(plan.mainSubject.trim(), topic), requestedCohort(topic)));
  return event ? { storyEvent: event } : {};
}

/** The photo's own post names this person and this event in its title. Changes the order of inspection only, never approves. */
export function tellsThisEvent(photo: Pick<IssueCandidateImage, 'caption'>, about: { originalTopic?: string; mainSubject: string; storyEvent?: string }): boolean {
  const title = photo.caption || '';
  const name = words(about.mainSubject).pop();
  if (!about.storyEvent || !name || !title.includes(about.storyEvent)) return false;
  const cohort = requestedCohort(about.originalTopic || '');
  return cohort ? cohortCaptionRank(cohort, title, name) === 2 : title.includes(name);
}

/** What the per-scene searches start with. Such a person is only found through the event; a known one through the typed keyword. */
export function sceneTopic(plan: Story, article: Article): string {
  const typed = typedKeyword(plan, article);
  return plan.subjectType === 'private' || isParticipantStory(plan, article) || !typed ? storyTopic(plan, article) : typed;
}

/** A bare "영숙" keyword is every season's name: when only the title tells the season, the title is the topic. */
export function seasonTopic(article: IssueCollectPayload): IssueCollectPayload {
  if (!article.mainKeyword || requestedCohort(article.mainKeyword) || !requestedCohort(article.title)) return article;
  const { mainKeyword: _bareName, ...rest } = article;
  return rest;
}

/** Body photos of the posts about this story, for the given headings. Each one still goes to the picture check. */
export async function researchStory(
  options: Pick<IssueHarnessOptions, 'sceneResearch' | 'visionRoute' | 'signal' | 'log'>, plan: Story, article: IssueCollectPayload,
  sets: readonly HeadingQuerySet[], round: number,
): Promise<IssueCandidateImage[]> {
  if (!options.visionRoute || !options.sceneResearch) return [];
  const sections = sets.map(set => ({ ...set, headingBody: article.headings.find(heading => heading.title.trim() === set.heading.trim())?.body }));
  const topic = sceneTopic(plan, article);
  const stories = storyTopics(plan, article);
  const found = await options.sceneResearch(topic, sections, round, options.signal, stories);
  const keyword = typedKeyword(plan, article);
  const photos = found.length || !keyword || keyword === topic ? found : await options.sceneResearch(keyword, sections, round, options.signal);
  const posts = new Set(photos.map(photo => photo.pageUrl).filter(Boolean)).size;
  options.log?.(`🔎 같은 소식을 다룬 글 찾기 ("${stories.join('" · "')}") — 글 ${posts}개에서 사진 ${photos.length}장`);
  return photos;
}
