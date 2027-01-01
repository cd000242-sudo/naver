// src/renderer/modules/customerNeedsView.ts
// [2027-01-01] The markup of 「손님이 찾는 글감」. Styles: public/customer-needs.css. Identifiers: custNeeds / CUST_NEEDS_.
import type { NeedsCard } from '../../content/customerNeeds/customerNeeds.js';
import type { KeptNeeds } from '../../main/services/customerNeedsStore.js';
import { todayHomeEscape } from './todayHomeView.js';

export type CustNeedsFilter = 'all' | 'help' | 'hire';
export interface CustNeedsState {
  readonly jobs: string;
  readonly kept: KeptNeeds | null;
  readonly filter: CustNeedsFilter;
  readonly shown: number;
  readonly used: ReadonlySet<string>;
  /** null = not searching. */
  readonly run: { readonly step: number; readonly notes: readonly string[]; readonly seconds: number } | null;
  readonly problem: string;
}

/** Long lists open five at a time. */
export const CUST_NEEDS_PAGE = 5;
export const CUST_NEEDS_STEPS = ['손님이 칠 말을 고르는 중', '검색창에 치는 말을 모으는 중', '지식인 질문을 읽는 중', '글감을 고르는 중'] as const;
const CUST_NEEDS_KINDS = { help: '도움 글', hire: '맡길 글' } as const;

export const custNeedsKey = (card: Pick<NeedsCard, 'keyword' | 'title'>): string => `${card.keyword}|${card.title}`;

export const custNeedsTime = (seconds: number): string => (seconds < 60 ? `${seconds}초` : `${Math.floor(seconds / 60)}분 ${seconds % 60}초`);

function custNeedsInsideHtml(card: NeedsCard): string {
  const esc = todayHomeEscape;
  const quotes = card.quotes.map(({ said, url }) => `<blockquote>${esc(said)} <button type="button" class="today-home-link" data-act="source" data-url="${esc(url)}">원문 보기</button></blockquote>`).join('');
  return '<details class="cust-needs-inside"><summary>손님 속마음과 쓸 내용 보기</summary>'
    + (quotes ? `<h5>지식인에 이렇게 물었어요</h5>${quotes}` : '')
    + (card.fear ? `<h5>속으로 걱정하는 것</h5><p>${esc(card.fear)}</p>` : '')
    + `<h5>글에서 알려 줄 것</h5><ul>${card.tips.map((tip) => `<li>${esc(tip)}</li>`).join('')}</ul>`
    + (card.photo ? `<h5>찍어 두면 좋은 사진</h5><p>${esc(card.photo)}</p>` : '')
    + (card.askShop ? `<h5>업체 정보에 적어 두면 더 믿음직해요</h5><p>${esc(card.askShop)} <button type="button" class="today-home-link" data-act="shop">업체 정보 열기</button></p>` : '')
    + '</details>';
}

export function custNeedsCardHtml(card: NeedsCard, index: number, used: boolean): string {
  const esc = todayHomeEscape;
  const typed = card.typed.map((word) => `<span>${esc(word)}${word === card.keyword && card.monthly ? ` <b>한 달 ${card.monthly.toLocaleString('ko-KR')}번</b>` : ''}</span>`).join('');
  return `<article class="cust-needs-card" data-kind="${card.kind}"${used ? ' data-used="true"' : ''}>`
    + `<header><span class="today-home-kind">${CUST_NEEDS_KINDS[card.kind]}</span>${used ? '<span class="cust-needs-used">쓴 글감</span>' : ''}</header>`
    + `<h4>${esc(card.title)}</h4><p>${esc(card.trouble)}</p><div class="cust-needs-typed"><small>검색창에 치는 말</small>${typed}</div>`
    + `${custNeedsInsideHtml(card)}<button type="button" class="today-home-go" data-act="use" data-index="${index}" aria-label="${esc(card.title)} 이 글감으로 쓰기">이 글감으로 쓰기</button></article>`;
}

function custNeedsRunHtml({ step, notes, seconds }: NonNullable<CustNeedsState['run']>): string {
  const rows = CUST_NEEDS_STEPS.map((name, i) => `<li data-state="${i < step ? 'done' : i === step ? 'now' : 'next'}">${i < step && notes[i + 1] ? todayHomeEscape(notes[i + 1]!) : name}</li>`).join('');
  return `<div class="cust-needs-run" role="status"><strong>글감을 찾고 있어요 · <span id="cust-needs-clock">${custNeedsTime(seconds)}</span></strong><ol>${rows}</ol>`
    + '<p class="today-home-note">2분쯤 걸려요. 이 창을 닫아도 계속 찾아요.</p><button type="button" class="today-home-plain" data-act="stop">멈추기</button></div>';
}

const CUST_NEEDS_GUIDE = '<details class="cust-needs-inside cust-needs-guide"><summary>어떻게 섞어 쓰면 되나요?</summary><ol>'
  + '<li><b>도움 글 둘에 맡길 글 하나</b>로 섞어요. 도움 글만 있으면 부를 사람이 지나치고, 맡길 글만 있으면 광고 블로그로 보여요.</li>'
  + '<li>「이 글감으로 쓰기」를 누르면 키워드와 추가 요청사항이 채워져요. 고치고 싶은 줄은 그 자리에서 고치세요.</li>'
  + '<li>업체 정보의 값 칸에는 <b>하는 일마다 한 줄씩</b> 적어 두세요. 값이 빠진 글은 덜 믿어요.</li>'
  + '<li>글이 나오면 직접 찍은 사진을 한두 장 넣고 올리세요.</li></ol></details>';

function custNeedsListHtml(state: CustNeedsState, kept: KeptNeeds): string {
  const count = (kind: CustNeedsFilter): number => (kind === 'all' ? kept.cards.length : kept.cards.filter((card) => card.kind === kind).length);
  const tab = (kind: CustNeedsFilter, name: string): string => `<button type="button" class="today-home-plain" data-act="filter" data-filter="${kind}" aria-pressed="${state.filter === kind}">${name} ${count(kind)}</button>`;
  const mine = kept.cards.map((card, index) => ({ card, index })).filter(({ card }) => state.filter === 'all' || card.kind === state.filter);
  const rest = mine.length - state.shown;
  const day = kept.foundAt ? new Date(kept.foundAt) : null;
  const when = day && !Number.isNaN(day.getTime()) ? `${day.getMonth() + 1}월 ${day.getDate()}일에 ` : '';
  return `<p class="today-home-note">${when}검색창에 치는 말 ${kept.words}개와 지식인 질문 ${kept.questions}개에서 골랐어요.</p>`
    + `<div class="cust-needs-tabs">${tab('all', '전체')}${tab('help', '도움 글')}${tab('hire', '맡길 글')}</div>${CUST_NEEDS_GUIDE}`
    + mine.slice(0, state.shown).map(({ card, index }) => custNeedsCardHtml(card, index, state.used.has(custNeedsKey(card)))).join('')
    + (rest > 0 ? `<button type="button" class="today-home-more" data-act="more">${rest}개 더 보기</button>` : '');
}

export function custNeedsHtml(state: CustNeedsState): string {
  const again = state.kept ? '다른 글감 찾기' : '글감 찾기';
  return '<div class="today-home-sheet-head"><h3>손님이 찾는 글감</h3><button type="button" class="today-home-close" data-act="close" aria-label="닫기">✕</button></div>'
    + '<div class="today-home-sheet-body"><label class="cust-needs-label" for="cust-needs-jobs">어떤 일을 하세요?</label>'
    + `<div class="today-home-inline"><input type="text" id="cust-needs-jobs" maxlength="200" value="${todayHomeEscape(state.jobs)}" placeholder="예: 하수구막힘, 변기막힘, 누수탐지"${state.run ? ' disabled' : ''}>`
    + `<button type="button" class="today-home-publish" data-act="find"${state.run ? ' disabled' : ''}>${again}</button></div>`
    + `<p class="cust-needs-problem" role="alert">${todayHomeEscape(state.problem)}</p>`
    + (state.run ? custNeedsRunHtml(state.run) : state.kept ? custNeedsListHtml(state, state.kept) : '<p class="today-home-note">손님이 검색창에 치는 말과 지식인에 올린 질문을 읽고, 바로 쓸 수 있는 글감 여덟 개를 골라 드려요.</p>')
    + '</div>';
}
