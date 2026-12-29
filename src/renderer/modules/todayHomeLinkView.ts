// src/renderer/modules/todayHomeLinkView.ts
// [2026-12-29] The markup of 「내 링크로 글쓰기」: what to press in the member's own browser while the app waits for the link.
import { todayHomeEscape } from './todayHomeView.js';
import { TODAY_HOME_LANES } from './todayHomeShelfView.js';
import type { TodayHomeShelfItem } from './todayHomeShelf.js';

export type TodayHomeLane = (typeof TODAY_HOME_LANES)[number]['id'];
export interface TodayHomeLinkState {
  readonly item: TodayHomeShelfItem;
  readonly lane: TodayHomeLane;
  /** Brand Connect opened on its front page: the member's number is not known yet. */
  readonly first: boolean;
  /** The link is here, and only the name of the picked product is still asked. */
  readonly link: string;
  readonly problem: string;
}

export const todayHomeLaneName = (lane: TodayHomeLane): string => TODAY_HOME_LANES.find((item) => item.id === lane)?.name ?? '';

function todayHomeLinkSteps({ lane, first, item }: TodayHomeLinkState): string[] {
  if (lane === 'coupang') return ['열린 쿠팡 파트너스에서 상품을 고르고 링크를 만들어 복사하세요.'];
  if (lane === 'toss') return [`열린 토스 쉐어링크에서 상품을 찾으세요. Ctrl+F 를 누르고 붙여 넣으면 됩니다. 「${todayHomeEscape(item.keyword)}」는 복사해 두었습니다.`, '상품 옆 「링크 발급」을 누르세요.'];
  return first
    // The address comes first: the link that is copied after it ends this window.
    ? ['처음 한 번만, 열린 화면에서 주소창의 주소를 복사해 주세요. 앱이 검색 결과를 바로 열어 드립니다.', '상품 옆 「링크 발급」을 누르세요.']
    : ['열린 검색 결과에서 상품 옆 「링크 발급」을 누르세요. 결과가 없으면 검색어를 짧게 줄여 보세요.'];
}

export function todayHomeLinkHtml(state: TodayHomeLinkState): string {
  const { item, lane, link, problem } = state;
  const shop = todayHomeLaneName(lane);
  const body = link
    ? `<fieldset><legend>${shop}에서 고른 상품의 이름</legend><div class="today-home-inline">`
      + `<input type="text" id="today-home-goods-name" maxlength="200" value="${todayHomeEscape(item.product?.name ?? '')}" placeholder="상품 이름 그대로"></div>`
      + `<p class="today-home-note">링크를 받았습니다. 고르신 상품과 이름이 다르면 바꿔 주세요. 이 이름으로 자료를 찾아 씁니다.</p></fieldset>`
    : `<ol class="today-home-steps">${todayHomeLinkSteps(state).map((step) => `<li>${step}</li>`).join('')}<li>링크가 복사되면 나머지는 앱이 채웁니다.</li></ol>`
      + `<fieldset><legend>직접 붙여 넣기</legend><div class="today-home-inline"><input type="text" id="today-home-link-text" placeholder="복사한 링크" autocomplete="off">`
      + `<button type="button" class="today-home-plain" data-act="take">넣기</button></div></fieldset>`
      + '<p class="today-home-note">로그인 화면이 나오면 로그인한 뒤 「화면 다시 열기」를 누르세요.</p>'
      + (state.first ? `<p class="today-home-note">주소 대신 상품 검색 칸에 바로 붙여 넣어 찾아도 됩니다. 「${todayHomeEscape(item.keyword)}」는 복사해 두었습니다.</p>` : '');
  const foot = link
    ? '<button type="button" class="today-home-publish" data-act="named">글쓰기 화면 채우기</button>'
    : '<button type="button" class="today-home-plain" data-act="close">그만두기</button><button type="button" class="today-home-plain" data-act="reopen">화면 다시 열기</button>';
  return `<div class="today-home-sheet-head"><h3>${link ? '상품 이름 확인' : `${shop} 링크를 기다리는 중`}</h3>`
    + '<button type="button" class="today-home-close" data-act="close" aria-label="닫기">✕</button></div>'
    + `<div class="today-home-sheet-body"><p class="today-home-link-word">${todayHomeEscape(item.keyword)}</p>${body}</div>`
    + `<div class="today-home-sheet-foot"><p id="today-home-link-problem" role="alert">${todayHomeEscape(problem)}</p>${foot}</div>`;
}
