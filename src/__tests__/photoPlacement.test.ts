import { describe, expect, it } from 'vitest';
import { photoNumbers, placeByGroups, placeByWriter, readPhotoRef, toPlanSections } from '../imageNarrative/narrativeBuilder/photoPlacement';
import { applyReviewEditsToPlan } from '../imageNarrative/reviewEdits';
import { planImageTextInterleave } from '../automation/imageTextInterleavePlan';
import { mapInferencesToImageMap } from '../imageNarrative/placement/inferenceImageMapper';
import { businessModeOf, isInferenceMode, readPhotoDetails } from '../imageNarrative/sceneModes';
import type { ImageInferenceResult, InferenceMode, InferenceResponse, NarrativePlan } from '../imageNarrative/types';

const photo = (imageId: string, scene: InferenceMode = 'work', extra: Partial<ImageInferenceResult> = {}): InferenceResponse => ({
  imageId, provider: 'gemini', latencyMs: 1,
  result: { scene_type: scene, location_hint: '', food_items: [], mood_keywords: [], description_ko: `${imageId} 설명`, confidence: 0.9, ...extra },
});
const plan = (ids: readonly string[], groups: ReadonlyArray<readonly string[]>, mode: InferenceMode = 'work', extra: Record<string, Partial<ImageInferenceResult>> = {}): NarrativePlan => ({
  mode, needsUserReview: false, warnings: [],
  orderedResults: ids.map((id) => photo(id, mode, extra[id])),
  sections: groups.map((imageRefs, index) => ({ heading: `묶음 ${index + 1}`, imageRefs, beats: imageRefs.map((id) => `${id} 비트`) })),
});
const refsOf = (article: { sections: ReadonlyArray<{ paragraphs: ReadonlyArray<{ imageRef?: string }> }> }): Array<string | undefined> => article.sections.flatMap((section) => section.paragraphs.map((paragraph) => paragraph.imageRef));

describe('사진 번호 — 메모가 말하는 번호와 같은 번호를 쓴다', () => {
  it('썸네일 순서로 번호를 매기고, "3번" · "사진 3" · 3 을 모두 알아듣는다', () => {
    const numbers = photoNumbers(plan(['b', 'a', 'c'], [['b', 'a', 'c']]), ['a', 'b', 'c']);
    expect([...numbers]).toEqual([['a', 1], ['b', 2], ['c', 3]]);
    for (const said of ['사진 3', '3번', '3번 사진', 3, '[사진 3]', 'c']) expect(readPhotoRef(said, numbers), String(said)).toBe('c');
    expect(readPhotoRef('사진 9', numbers)).toBeUndefined();
    expect(readPhotoRef('', numbers)).toBeUndefined();
  });
});

describe('사진으로 쓰는 개인 글 — 묶음과 순서는 그대로', () => {
  const travel = plan(['a', 'b', 'c'], [['a', 'b'], ['c']], 'travel');
  const numbers = photoNumbers(travel);

  it('모델이 순서를 바꿔 줘도 사진 순서대로 세운다', () => {
    const { sections, borrowed } = placeByGroups([
      { heading: '첫째', paragraphs: [{ imageRef: '사진 2', text: '둘째 글' }, { imageRef: '사진 1', text: '첫째 글' }] },
      { heading: '둘째', paragraphs: [{ imageRef: '사진 3', text: '셋째 글' }] },
    ], travel, numbers);
    expect(sections[0]?.paragraphs).toEqual([{ imageRef: 'a', text: '첫째 글' }, { imageRef: 'b', text: '둘째 글' }]);
    expect(borrowed).toEqual([]);
  });

  it('빠뜨린 사진은 설명을 빌려 자리를 지키고, 다시 쓸 줄로 알린다', () => {
    const { sections, borrowed } = placeByGroups([
      { heading: '첫째', paragraphs: [{ imageRef: '사진 1', text: '첫째 글' }] },
      { heading: '둘째', paragraphs: [{ imageRef: '사진 3', text: '셋째 글' }] },
    ], travel, numbers);
    expect(sections[0]?.paragraphs[1]).toEqual({ imageRef: 'b', text: 'b 설명' });
    expect(borrowed).toEqual(['b']);
  });

  it('한 사진의 글 안에 빈 줄이 있어도 한 덩이로 만들어, 발행할 때 사진과 글이 밀리지 않는다', () => {
    const { sections } = placeByGroups([
      { heading: '첫째', paragraphs: [{ imageRef: '사진 1', text: '첫 줄\n\n\n둘째 줄' }, { imageRef: '사진 2', text: '둘째 글' }] },
      { heading: '둘째', paragraphs: [{ imageRef: '사진 3', text: '셋째 글' }] },
    ], travel, numbers);
    const body = (sections[0]?.paragraphs ?? []).map(({ text }) => text).join('\n\n');
    const steps = planImageTextInterleave(['a', 'b'], body);
    expect(steps.map((step) => [step.images[0], step.text])).toEqual([['a', '첫 줄\n둘째 줄'], ['b', '둘째 글']]);
  });

  it('어디인지 모르는 묶음은 쓰는 사람이 곳이 바뀌는 자리에서 나눌 수 있고, 순서는 못 바꾼다', () => {
    const lost = plan(['a', 'b', 'c'], [['a', 'b', 'c']], 'travel');
    const say = (...cuts: ReadonlyArray<readonly number[]>): ReturnType<typeof placeByGroups> => placeByGroups(cuts.map((cut, k) => ({ heading: `소제목 ${k + 1}`, paragraphs: cut.map((n) => ({ imageRef: `사진 ${n}`, text: `글 ${n}` })) })), lost, photoNumbers(lost));
    expect(say([1, 2], [3]).sections.map(({ heading, paragraphs }) => [heading, paragraphs.length])).toEqual([['소제목 1', 2], ['소제목 2', 1]]);
    // Moved photos or a missing one: the given group stands.
    expect(refsOf(say([2, 1], [3]))).toEqual(['a', 'b', 'c']);
    expect(say([2, 1], [3]).sections).toHaveLength(1);
    expect(say([1], [3]).sections).toHaveLength(1);
    // "일본 간사이" on every photo only repeats what the person wrote about the whole trip.
    const wide = plan(['a', 'b', 'c'], [['a', 'b', 'c']], 'travel', { a: { location_hint: '일본 간사이' }, b: { location_hint: '간사이' }, c: { location_hint: '일본 간사이' } });
    const cut = [{ heading: '하나', paragraphs: [{ imageRef: 1, text: '가' }] }, { heading: '둘', paragraphs: [{ imageRef: 2, text: '나' }, { imageRef: 3, text: '다' }] }];
    expect(placeByGroups(cut, wide, photoNumbers(wide), '일본 간사이').sections).toHaveLength(2);
    expect(placeByGroups(cut, wide, photoNumbers(wide)).sections).toHaveLength(1);
    // A group whose place is known is never cut.
    const known = plan(['a', 'b', 'c'], [['a', 'b', 'c']], 'travel', { a: { location_hint: '매미성' } });
    expect(placeByGroups([{ heading: '하나', paragraphs: [{ imageRef: 1, text: '가' }] }, { heading: '둘', paragraphs: [{ imageRef: 2, text: '나' }, { imageRef: 3, text: '다' }] }], known, photoNumbers(known)).sections).toHaveLength(1);
  });

  it('소제목은 그 사진들을 말한 대목의 것을 쓴다', () => {
    const { sections } = placeByGroups([
      { heading: '셋째 사진 이야기', paragraphs: [{ imageRef: '사진 3', text: '다' }] },
      { heading: '앞의 두 장', paragraphs: [{ imageRef: '사진 1', text: '가' }, { imageRef: '사진 2', text: '나' }] },
    ], plan(['a', 'b', 'c'], [['a', 'b'], ['c']], 'travel', { a: { location_hint: '굴' }, c: { location_hint: '성' } }), numbers);
    expect(sections.map(({ heading }) => heading)).toEqual(['앞의 두 장', '셋째 사진 이야기']);
  });

  it('사진 없이 덧붙인 이야기는 끝에 남긴다', () => {
    const { sections } = placeByGroups([
      { heading: '첫째', paragraphs: [{ imageRef: '사진 1', text: '가' }, { imageRef: '사진 2', text: '나' }] },
      { heading: '둘째', paragraphs: [{ imageRef: '사진 3', text: '다' }] },
      { heading: '주차', paragraphs: [{ text: '주차는 골목 끝' }] },
    ], travel, numbers);
    expect(sections[2]).toEqual({ heading: '주차', paragraphs: [{ text: '주차는 골목 끝' }] });
  });
});

describe('시공 · 홍보 사진 — 쓰는 사람이 자리까지 정한다', () => {
  const job = plan(['a', 'b', 'c', 'd'], [['a', 'b', 'c', 'd']], 'work', { a: { work_part: '욕실' }, b: { work_part: '주방' }, c: { work_part: '욕실' }, d: { work_part: '주방' } });
  const numbers = photoNumbers(job);

  it('손대기 전 · 끝난 뒤를 짝지어 다시 묶은 순서를 그대로 살린다', () => {
    const { sections, borrowed } = placeByWriter([
      { heading: '욕실', paragraphs: [{ imageRef: '사진 1', text: '전' }, { imageRef: '사진 3', text: '후' }] },
      { heading: '주방', paragraphs: [{ imageRef: '사진 2', text: '전' }, { imageRef: '사진 4', text: '후' }] },
    ], job, numbers);
    expect(refsOf({ sections })).toEqual(['a', 'c', 'b', 'd']);
    expect(borrowed).toEqual([]);
  });

  it('잊은 사진은 같은 곳 사진 옆에 넣고, 두 번 부른 사진은 한 번만 쓴다', () => {
    const { sections, borrowed } = placeByWriter([
      { heading: '욕실', paragraphs: [{ imageRef: '사진 1', text: '전' }, { imageRef: '사진 1', text: '또 전' }] },
      { heading: '주방', paragraphs: [{ imageRef: '사진 2', text: '전' }, { imageRef: '사진 4', text: '후' }] },
    ], job, numbers);
    expect(borrowed).toEqual(['c']);
    expect(refsOf({ sections })).toEqual(['a', 'c', 'b', 'd']);
    expect(refsOf({ sections }).sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('잊은 사진이 같은 곳의 첫 사진이면 그 앞에, 가운데면 가운데에 넣는다', () => {
    const one = plan(['a', 'b', 'c'], [['a', 'b', 'c']], 'work', { a: { work_part: '욕실' }, b: { work_part: '욕실' }, c: { work_part: '욕실' } });
    const place = (said: readonly number[]): Array<string | undefined> => refsOf(placeByWriter([{ heading: '욕실', paragraphs: said.map((n) => ({ imageRef: `사진 ${n}`, text: `글 ${n}` })) }], one, photoNumbers(one)));
    expect(place([2, 3])).toEqual(['a', 'b', 'c']);
    expect(place([1, 3])).toEqual(['a', 'b', 'c']);
    expect(place([1, 2])).toEqual(['a', 'b', 'c']);
  });

  it('사진 없는 문단은 앞 사진의 글에 붙여 덩이 수와 사진 수를 같게 한다', () => {
    const { sections } = placeByWriter([
      { heading: '하나', paragraphs: [{ text: '여는 말' }, { imageRef: '사진 1', text: '가' }, { text: '덧붙임' }, { imageRef: '사진 2', text: '나' }, { imageRef: '사진 3', text: '다' }, { imageRef: '사진 4', text: '라' }] },
      { heading: '진행 방식', paragraphs: [{ text: '전화로 묻는다' }] },
    ], job, numbers);
    expect(sections[0]?.paragraphs.map(({ text }) => text)).toEqual(['여는 말\n가\n덧붙임', '나', '다', '라']);
    expect(sections[1]?.paragraphs).toEqual([{ text: '전화로 묻는다' }]);
  });

  it('사진 관리에도 글과 같은 소제목 · 같은 순서로 들어간다', () => {
    const article = placeByWriter([
      { heading: '타일', paragraphs: [{ imageRef: '사진 3', text: '가' }, { imageRef: '사진 1', text: '나' }] },
      { heading: '타일', paragraphs: [{ imageRef: '사진 2', text: '다' }, { imageRef: '사진 4', text: '라' }] },
    ], job, numbers);
    const map = mapInferencesToImageMap({ ...job, sections: toPlanSections(article) }, ['a', 'b', 'c', 'd']);
    expect([...map.keys()]).toEqual(['타일', '타일 2']);
    expect([...map.values()].map((images) => images.map((image) => (image as { blobId?: string }).blobId))).toEqual([['c', 'a'], ['b', 'd']]);
  });
});

describe('사진 종류', () => {
  it('절반이 넘게 시공 · 홍보 사진이면 업체 글로 본다', () => {
    expect(businessModeOf([photo('a'), photo('b'), photo('c', 'daily')])).toBe('work');
    expect(businessModeOf([photo('a', 'promo'), photo('b', 'promo'), photo('c')])).toBe('promo');
    expect(businessModeOf([photo('a'), photo('b', 'travel'), photo('c', 'food')])).toBeNull();
    expect(businessModeOf([])).toBeNull();
    expect(isInferenceMode('work') && isInferenceMode('promo') && !isInferenceMode('shop')).toBe(true);
  });

  it('검토 창에서 사진 종류를 바꾸면 글 종류도 따라간다', () => {
    const edit = (category: InferenceMode): { category: InferenceMode } => ({ category });
    const daily = plan(['a', 'b', 'c'], [['a', 'b', 'c']], 'daily');
    expect(applyReviewEditsToPlan(daily, { a: edit('work'), b: edit('work') } as never).mode).toBe('work');
    const work = plan(['a', 'b', 'c'], [['a', 'b', 'c']], 'work');
    expect(applyReviewEditsToPlan(work, { a: edit('daily'), b: edit('daily') } as never).mode).toBe('auto');
  });

  it('비어 있는 칸은 넣지 않고, 모르는 단계는 버린다', () => {
    expect(readPhotoDetails({ visible_text: '  영업  10시 ', work_stage: 'before', work_part: '' })).toEqual({ visible_text: '영업 10시', work_stage: 'before' });
    expect(readPhotoDetails({ work_stage: 'none', visible_text: null })).toEqual({});
    expect(readPhotoDetails({ work_stage: 'later' })).toEqual({});
  });
});
