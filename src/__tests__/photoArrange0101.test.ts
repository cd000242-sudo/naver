import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Window } from 'happy-dom';
import { normalizeInferAndWritePayload } from '../imageNarrative/inferAndWriteInput.js';
import { buildPhotoPrompt } from '../imageNarrative/narrativeBuilder/photoPrompt.js';
import type { PlacedArticle } from '../imageNarrative/narrativeBuilder/photoPlacement.js';
import { arrangePlan, keepPhotoOrder } from '../imageNarrative/photoArrange.js';
import { pickCover } from '../imageNarrative/placement/photoCover.js';
import type { InferenceMode, InferenceResponse, NarrativePlan } from '../imageNarrative/types.js';
import { focusPhotoStep, renderPhotoArrangeGrid, type ArrangeState } from '../renderer/modules/photoArrangeGrid.js';

const seen = (imageId: string, place = ''): InferenceResponse => ({
  imageId, provider: 'gemini', latencyMs: 1,
  result: { scene_type: 'work', location_hint: place, food_items: [], mood_keywords: [], description_ko: `${imageId} 설명`, confidence: 0.9 } as InferenceResponse['result'],
});
const planOf = (mode: InferenceMode, ...photos: InferenceResponse[]): NarrativePlan => ({ mode, orderedResults: photos, sections: [{ heading: '묶음', imageRefs: photos.map(({ imageId }) => imageId), beats: [] }], needsUserReview: false, warnings: [] });
const article = (...sections: Array<[string, string]>): PlacedArticle => ({
  borrowed: [],
  sections: sections.map(([heading, ids]) => ({ heading, paragraphs: ids.startsWith('-') ? [{ text: ids.slice(1) }] : [...ids].map((imageRef) => ({ imageRef, text: `${imageRef} 글` })) })),
});
const told = (made: PlacedArticle): string[] => made.sections.map(({ heading, paragraphs }) => `${heading}:${paragraphs.map(({ imageRef, text }) => (imageRef ? (text === `${imageRef} 글` ? imageRef : '!') : '-')).join('')}`);

describe('사진 순서를 사람이 정하면 글이 그 순서를 따른다', () => {
  it('찍은 시각이 아니라 화면의 순서로 계획을 다시 묶는다', () => {
    const plan = planOf('travel', seen('a', '바다'), seen('b', '바다'), seen('c', '폭포'), seen('d', '폭포'));
    const made = arrangePlan(plan, ['c', 'd', 'a', 'b']);
    expect(made.orderedResults.map(({ imageId }) => imageId)).toEqual(['c', 'd', 'a', 'b']);
    expect(made.sections.flatMap(({ imageRefs }) => imageRefs)).toEqual(['c', 'd', 'a', 'b']);
    expect(arrangePlan(plan, ['a', 'b', 'c', 'd'])).toBe(plan);
  });

  it('읽지 못한 사진이 있어도 나머지 순서는 지킨다', () => {
    const made = arrangePlan(planOf('travel', seen('a'), seen('c')), ['c', 'b', 'a']);
    expect(made.orderedResults.map(({ imageId }) => imageId)).toEqual(['c', 'a']);
  });

  it('차례가 맞으면 글을 건드리지 않는다', () => {
    const right = article(['처음', 'ab'], ['다음', 'cd']);
    expect(keepPhotoOrder(right, ['a', 'b', 'c', 'd'])).toBe(right);
  });

  it('대목이 통째로 뒤바뀌면 소제목째 옮긴다', () => {
    expect(told(keepPhotoOrder(article(['끝', 'cd'], ['처음', 'ab']), [...'abcd']))).toEqual(['처음:ab', '끝:cd']);
  });

  it('한 장만 어긋나면 그 사진만 글을 데리고 옮겨 간다', () => {
    expect(told(keepPhotoOrder(article(['처음', 'adb'], ['다음', 'cef']), [...'abcdef']))).toEqual(['처음:ab', '다음:cdef']);
    expect(told(keepPhotoOrder(article(['처음', 'ba'], ['다음', 'cd']), [...'abcd']))).toEqual(['처음:ab', '다음:cd']);
  });

  it('사진 없는 대목은 앞 대목 뒤에 그대로 남고, 사진은 한 장도 빠지지 않는다', () => {
    expect(told(keepPhotoOrder(article(['여는 말', '-인사'], ['끝', 'cd'], ['값', '-값 이야기'], ['처음', 'ab']), [...'abcd']))).toEqual(['여는 말:-', '처음:ab', '끝:cd', '값:-']);
    const mixed = keepPhotoOrder(article(['가', 'fa'], ['나', 'dbe'], ['다', 'c']), [...'abcdef']);
    expect(mixed.sections.flatMap(({ paragraphs }) => paragraphs.map(({ imageRef }) => imageRef)).join('')).toBe('abcdef');
  });

  it('업체 사진 글의 지시문은 순서를 정했을 때만 차례를 못 박는다', () => {
    const plan = planOf('work', seen('b'), seen('a'), seen('c'), seen('d'));
    const kept = buildPhotoPrompt(plan, { photoOrder: ['b', 'a', 'c', 'd'], keepOrder: true });
    expect(kept).toContain('사진을 1, 2, 3, 4 차례로 놓는다');
    expect(kept).not.toContain('어디에 놓을지는 네가 정한다');
    const free = buildPhotoPrompt(plan, { photoOrder: ['b', 'a', 'c', 'd'] });
    expect(free).toContain('어디에 놓을지는 네가 정한다');
    expect(free).not.toContain('[사진 차례]');
  });

  it('고른 사진이 대표 사진이 되고, 안 골랐으면 앱이 고른다', () => {
    const plan = planOf('travel', seen('a'), seen('b'), seen('c'));
    expect(pickCover(plan, [{ imageRefs: ['a', 'b', 'c'] }], 'a')).toEqual({ kind: 'single', id: 'a' });
    expect(pickCover(plan, [{ imageRefs: ['a', 'b', 'c'] }])).toEqual({ kind: 'single', id: 'b' });
  });

  it('화면이 보낸 것 가운데 있는 사진만 받아들인다', () => {
    const images = ['a', 'b', 'c'].map((imageId) => ({ imageId, imageBase64: 'AAAA', mimeType: 'image/png' }));
    const read = (arrange: unknown) => normalizeInferAndWritePayload({ images, arrange }).arrange;
    expect(read({ keepOrder: true, coverId: 'b' })).toEqual({ keepOrder: true, coverId: 'b' });
    expect(read({ keepOrder: 'yes', coverId: 'zzz' })).toBeUndefined();
    expect(read(undefined)).toBeUndefined();
  });
});

describe('사진 카드', () => {
  const cards = ['a', 'b', 'c'].map((id) => ({ id, previewUrl: `blob:${id}`, fileName: `${id}.jpg`, wasConverted: false }));
  const calls: string[] = [];
  const actions = { move: (from: number, to: number) => { calls.push(`move ${from}>${to}`); }, cover: (id: string) => { calls.push(`cover ${id}`); }, remove: (index: number) => { calls.push(`remove ${index}`); }, undo: () => { calls.push('undo'); } };
  const draw = (state: ArrangeState): HTMLElement => {
    const grid = document.getElementById('grid') as HTMLElement;
    renderPhotoArrangeGrid(grid, cards, state, actions);
    return grid;
  };
  afterAll(() => vi.unstubAllGlobals());
  beforeEach(() => {
    calls.length = 0;
    const window = new Window();
    window.document.body.innerHTML = '<div><div id="grid"></div></div>';
    vi.stubGlobal('document', window.document);
  });

  it('단추로 옮기고 고르고 뺀다. 맨 앞은 더 앞으로, 맨 뒤는 더 뒤로 못 간다', () => {
    const grid = draw({ keepOrder: false, coverId: '' });
    const button = (index: number, text: string) => [...grid.children[index].querySelectorAll('button')].find((one) => one.textContent === text)!;
    expect([button(0, '◀').disabled, button(2, '▶').disabled, button(1, '◀').disabled]).toEqual([true, true, false]);
    button(1, '◀').click(); button(1, '▶').click(); button(2, '대표').click(); button(0, '×').click();
    expect(calls).toEqual(['move 1>0', 'move 1>2', 'cover c', 'remove 0']);
    expect(document.querySelector('.photo-arrange-undo')).toBeNull();
  });

  it('지금 누가 놓는지와 대표 사진이 몇 번인지를 말해 주고, 줄은 늘 하나다', () => {
    draw({ keepOrder: false, coverId: '' });
    draw({ keepOrder: true, coverId: 'c' });
    expect(document.querySelectorAll('.photo-arrange-bar')).toHaveLength(1);
    expect(document.querySelector('.photo-arrange-says')!.textContent).toBe('이 순서대로 첫 소제목부터 넣습니다. 대표 사진(썸네일): 3번');
    (document.querySelector('.photo-arrange-undo') as HTMLButtonElement).click();
    expect(calls).toEqual(['undo']);
  });

  it('옮긴 뒤에도 같은 화살표에 머물러 이어서 누를 수 있다', () => {
    const grid = draw({ keepOrder: true, coverId: '' });
    focusPhotoStep(grid, 1, 'next');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('2번 사진을 뒤로');
    focusPhotoStep(grid, 0, 'back');
    expect(document.activeElement?.textContent).toBe('대표');
  });
});
