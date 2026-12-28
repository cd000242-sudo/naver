// src/renderer/modules/todayHomeView.ts
// [2026-12-28] First screen 「오늘의 홈판」: the markup of the topic list. Styles: public/today-home.css.
import {
  TODAY_HOME_ALL, todayHomeAgo, todayHomeAngleKey, todayHomeGroups,
  type TodayHomeAngle, type TodayHomeStory,
} from './todayHomeData.js';

/** Two full rows of the grid on a wide window. */
export const TODAY_HOME_PAGE_SIZE = 6;

export function todayHomeEscape(value: string): string {
  return String(value || '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] as string));
}

export function todayHomeTabsHtml(stories: readonly TodayHomeStory[], current: string): string {
  const tab = (name: string, count: number): string => (
    `<button type="button" role="tab" class="today-home-tab" data-group="${todayHomeEscape(name)}" aria-selected="${name === current}">`
    + `${todayHomeEscape(name)} <span>${count}</span></button>`
  );
  return tab(TODAY_HOME_ALL, stories.length) + todayHomeGroups(stories).map((group) => tab(group.name, group.stories.length)).join('');
}

function todayHomeAngleHtml(story: TodayHomeStory, angle: TodayHomeAngle, index: number, used: ReadonlySet<string>): string {
  const done = used.has(todayHomeAngleKey(story, angle));
  return `<li class="today-home-angle"${done ? ' data-done="true"' : ''}>`
    + `<span class="today-home-kind">${todayHomeEscape(angle.kind)}</span>`
    + `<div class="today-home-angle-text"><strong>${todayHomeEscape(angle.titles[0])}</strong>`
    + `<p>${done ? '<b>쓴 각도</b> · ' : ''}${todayHomeEscape(angle.why)}</p></div>`
    + `<button type="button" class="today-home-go" data-story="${todayHomeEscape(story.id)}" data-angle="${index}" `
    + `aria-label="${todayHomeEscape(angle.titles[0])} 바로 발행하기">바로 발행하기</button></li>`;
}

/** The strongest words of the topic stand here until its picture arrives, and stay when there is none (todayHomePictures.ts). */
function todayHomePhotoHtml(story: TodayHomeStory): string {
  return `<div class="today-home-photo" data-photo-of="${todayHomeEscape(story.id)}"><b>${todayHomeEscape(story.words[0] || story.group)}</b></div>`;
}

export function todayHomeCardHtml(story: TodayHomeStory, used: ReadonlySet<string>, now: number = Date.now()): string {
  const facts = [...story.signs, todayHomeAgo(story.publishedAt, now)].filter(Boolean);
  return `<article class="today-home-card">${todayHomePhotoHtml(story)}<header><span class="today-home-card-label">소재</span><h4>${todayHomeEscape(story.seen)}</h4>`
    + `<p>${facts.map((fact) => `<span>${todayHomeEscape(fact)}</span>`).join('')}</p></header>`
    + `<ul>${story.angles.map((angle, index) => todayHomeAngleHtml(story, angle, index, used)).join('')}</ul></article>`;
}

/** 전체 = the first topic of every tab. One tab = six topics, and six more each time. */
export function todayHomeListHtml(stories: readonly TodayHomeStory[], current: string, shown: number, used: ReadonlySet<string>, now: number = Date.now()): string {
  if (stories.length === 0) return '<p class="today-home-empty">지금은 고를 만한 글감이 없습니다. 잠시 뒤 다시 불러오기를 눌러 주세요.</p>';
  if (current === TODAY_HOME_ALL) {
    return `<div class="today-home-grid">${todayHomeGroups(stories).map((group) => (
      `<section class="today-home-group"><h3>${todayHomeEscape(group.name)}`
      + (group.stories.length > 1 ? `<button type="button" class="today-home-open" data-group="${todayHomeEscape(group.name)}">${group.stories.length}개 모두 보기</button>` : '')
      + `</h3>${todayHomeCardHtml(group.stories[0], used, now)}</section>`
    )).join('')}</div>`;
  }
  const mine = stories.filter((story) => story.group === current);
  const rest = mine.length - shown;
  return `<section class="today-home-grid">${mine.slice(0, shown).map((story) => todayHomeCardHtml(story, used, now)).join('')}</section>`
    + (rest > 0 ? `<button type="button" class="today-home-more">${Math.min(rest, TODAY_HOME_PAGE_SIZE)}개 더 보기</button>` : '');
}
