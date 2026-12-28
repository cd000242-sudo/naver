// src/renderer/modules/todayHomeSheetView.ts
// [2026-12-28] The markup of the publish window of 「오늘의 홈판」. Three questions only: title, my blog category, pictures.
import { todayHomeEscape } from './todayHomeView.js';
import type { TodayHomeBlogCategory } from './todayHomeBlogCategories.js';
import type { TodayHomeAngle, TodayHomeStory } from './todayHomeData.js';

export interface TodayHomeEngineOption { readonly value: string; readonly label: string }

export interface TodayHomeSheetState {
  readonly story: TodayHomeStory;
  readonly angle: TodayHomeAngle;
  readonly title: string;
  readonly collect: boolean;
  readonly engine: string;
  readonly engines: readonly TodayHomeEngineOption[];
  readonly publishMode: 'publish' | 'draft';
  /** What the person has in the request box: it goes along, so the window shows it. */
  readonly own: string;
  readonly naverId: string;
  readonly categories: readonly TodayHomeBlogCategory[];
  readonly category: string;
  /** '' = nothing to say. Shown under the category list. */
  readonly categoryNote: string;
  readonly loading: boolean;
  /** Shown above the button when the run cannot start or something is missing. */
  readonly problem: string;
}

function todayHomeChoice(name: string, value: string, checked: boolean, label: string, note = ''): string {
  return `<label class="today-home-choice"><input type="radio" name="${name}" value="${todayHomeEscape(value)}"${checked ? ' checked' : ''}>`
    + `<span>${todayHomeEscape(label)}${note ? `<small>${todayHomeEscape(note)}</small>` : ''}</span></label>`;
}

function todayHomeCategoryHtml(state: TodayHomeSheetState): string {
  if (!state.naverId) {
    return '<p class="today-home-note">네이버 아이디가 아직 없습니다. <button type="button" class="today-home-link" data-act="login">로그인 관리 열기</button></p>';
  }
  const first = state.loading && state.categories.length === 0 ? '내 블로그에서 불러오는 중입니다' : '카테고리를 골라 주세요';
  const options = state.categories.map((item) => (
    `<option value="${todayHomeEscape(item.name)}"${item.name === state.category ? ' selected' : ''}>${todayHomeEscape(item.name)}</option>`
  )).join('');
  return `<div class="today-home-inline"><select id="today-home-blog-category" aria-label="내 블로그 카테고리"><option value="">${first}</option>${options}</select>`
    + `<button type="button" class="today-home-plain" data-act="reload-categories"${state.loading ? ' disabled' : ''}>다시 불러오기</button></div>`
    + (state.categoryNote ? `<p class="today-home-note">${todayHomeEscape(state.categoryNote)}</p>` : '');
}

function todayHomeImageHtml(state: TodayHomeSheetState): string {
  const engines = state.engines.map((item) => (
    `<option value="${todayHomeEscape(item.value)}"${item.value === state.engine ? ' selected' : ''}>${todayHomeEscape(item.label)}</option>`
  )).join('');
  return '<div class="today-home-two">'
    + todayHomeChoice('today-home-image', 'collect', state.collect, '사진 수집하기', '이미지 탭의 「AI 자동 수집」과 똑같이 기사와 방송 장면을 찾아 넣습니다')
    + todayHomeChoice('today-home-image', 'ai', !state.collect, 'AI로 그리기', '고른 그림 엔진이 새로 그립니다')
    + `</div><div class="today-home-inline" id="today-home-engine-row"${state.collect ? ' hidden' : ''}><select id="today-home-engine" aria-label="그림 엔진">${engines}</select></div>`;
}

export function todayHomeSheetHtml(state: TodayHomeSheetState): string {
  const { story, angle } = state;
  return `<div class="today-home-sheet-head"><h3>바로 발행하기</h3><button type="button" class="today-home-close" data-act="close" aria-label="닫기">✕</button></div>`
    + '<div class="today-home-sheet-body">'
    + `<fieldset><legend>제목</legend>${angle.titles.map((title) => todayHomeChoice('today-home-title', title, title === state.title, title)).join('')}`
    + `${todayHomeChoice('today-home-title', '', state.title === '', '앱이 새로 짓게 하기')}</fieldset>`
    + `<fieldset><legend>내 블로그 카테고리</legend>${todayHomeCategoryHtml(state)}</fieldset>`
    + `<fieldset><legend>사진</legend>${todayHomeImageHtml(state)}</fieldset>`
    + `<fieldset><legend>올리는 방식</legend><div class="today-home-two">${todayHomeChoice('today-home-mode', 'publish', state.publishMode === 'publish', '바로 공개')}`
    + `${todayHomeChoice('today-home-mode', 'draft', state.publishMode === 'draft', '임시저장')}</div></fieldset>`
    + '<details class="today-home-auto"><summary>알아서 채워지는 것</summary><dl>'
    + `<dt>키워드</dt><dd>${todayHomeEscape(angle.keyword)}</dd><dt>글 분야</dt><dd>${todayHomeEscape(story.field || '정하지 않음')}</dd>`
    + `<dt>글 방식</dt><dd>홈판</dd><dt>지시문</dt><dd><pre>${todayHomeEscape([state.own, angle.guide].filter(Boolean).join('\n\n'))}</pre></dd></dl></details></div>`
    + `<div class="today-home-sheet-foot"><p id="today-home-problem" role="alert">${todayHomeEscape(state.problem)}</p>`
    + '<button type="button" class="today-home-plain" data-act="fill">발행 화면에서 손보기</button>'
    + `<button type="button" class="today-home-publish" data-act="publish">${state.publishMode === 'draft' ? '글 쓰고 임시저장' : '발행하기'}</button></div>`;
}
