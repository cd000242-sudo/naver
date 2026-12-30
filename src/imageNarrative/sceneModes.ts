/**
 * What kinds of photos there are, said once (2026-12-30).
 *
 * The list stood in seven files (three API adapters, the subscription adapter, the payload check, the review edits, the guard), so a
 * new kind needed seven edits and one forgotten copy threw "Invalid scene_type" for the whole photo. Work photos (before / during /
 * after a job) and promotional pictures (flyer, menu board, price list) are read here as well: they need the printed words and the
 * stage of the job, which no travel or food photo has.
 */
import type { ImageInferenceResult, InferenceMode, InferenceResponse, PhotoWorkStage } from './types.js';

export const INFERENCE_MODES: readonly InferenceMode[] = Object.freeze([
  'travel', 'food', 'lodging', 'daily', 'review', 'cafe', 'work', 'promo', 'auto',
] as const);
const MODE_SET: ReadonlySet<string> = new Set(INFERENCE_MODES);

export const isInferenceMode = (value: unknown): value is InferenceMode => typeof value === 'string' && MODE_SET.has(value);

/** Posts a shop or contractor writes about its own work: facts, law and contact rules differ from a personal post. */
export const isBusinessMode = (mode: unknown): boolean => mode === 'work' || mode === 'promo';

/** 'none' instead of an empty string: Gemini refuses an empty enum value. */
export const WORK_STAGES: readonly PhotoWorkStage[] = Object.freeze(['none', 'before', 'during', 'after'] as const);
const STAGE_NAMES: Readonly<Record<PhotoWorkStage, string>> = { none: '', before: '손대기 전', during: '작업 중', after: '끝난 뒤' };
export const stageName = (stage: PhotoWorkStage | undefined): string => STAGE_NAMES[stage ?? 'none'];

/** Fields every engine returns next to the older ones. */
export const PHOTO_DETAIL_FIELDS: readonly string[] = Object.freeze(['visible_text', 'work_stage', 'work_part']);

const VISIBLE_TEXT_MAX = 600;
const WORK_PART_MAX = 60;

/** Only the parts that say something, so a travel photo keeps the shape it had. */
export function readPhotoDetails(raw: Readonly<Record<string, unknown>>): Pick<ImageInferenceResult, 'visible_text' | 'work_stage' | 'work_part'> {
  const text = String(raw['visible_text'] ?? '').replace(/\s+/gu, ' ').trim().slice(0, VISIBLE_TEXT_MAX);
  const part = String(raw['work_part'] ?? '').replace(/\s+/gu, ' ').trim().slice(0, WORK_PART_MAX);
  const stage = WORK_STAGES.find((name) => name === raw['work_stage']);
  return {
    ...(text ? { visible_text: text } : {}),
    ...(stage && stage !== 'none' ? { work_stage: stage } : {}),
    ...(part ? { work_part: part } : {}),
  };
}

export const SCENE_CHOICES = INFERENCE_MODES.join('|');

/** Said to every engine that looks at a photo. */
export const PHOTO_KIND_GUIDE = `- scene_type 가운데 work 는 시공, 수리, 청소, 설치, 제작처럼 일하는 현장이나 일한 결과다(손대기 전, 작업 중, 끝난 뒤).
- scene_type 가운데 promo 는 전단, 배너, 가격표, 명함, 간판, 행사 안내처럼 알리려고 글자를 넣어 만든 그림이다. 손님이 식당에서 찍은 메뉴판은 food 다.
- location_hint: 그 사진을 찍은 곳의 이름만. 글쓴이가 적어 준 넓은 지역(일본, 제주, 부산)을 사진마다 되풀이하지 않는다. 이름을 알 수 없으면 빈 문자열.
- visible_text: 간판, 메뉴판, 전단, 가격표, 안내문에 또렷이 읽히는 글자를 그대로 옮긴다. 여러 줄이면 " / "로 잇고, 길면 값 · 기간 · 이름 · 연락처를 먼저 적는다. 흐릿한 글자는 짐작하지 말고 뺀다. 자동차 번호판, 사람 이름표, 택배 송장은 적지 않는다. 없으면 빈 문자열.
- work_stage: work 사진만 before(손대기 전), during(작업 중), after(끝난 뒤) 가운데 하나. 다른 사진이거나 알 수 없으면 none.
- work_part: work 사진만 어디를 찍었는지(예: 욕실 바닥, 주방 싱크대). 같은 곳은 같은 말로 적는다. 아니면 빈 문자열.
- description_ko: 사진에 보이는 것을 사실대로 1~2문장. 개수, 색, 놓인 자리, 눈에 띄는 작은 것까지. 감상과 꾸밈말은 넣지 않는다. 글쓴이가 적어 준 참고 정보는 사진을 알아보는 데만 쓰고 여기에 옮기지 않는다.`;

/** 'work' / 'promo' when at least half of the photos are a shop's own; counted together, because a job is often sent with its flyer. */
export function businessModeOf(results: readonly InferenceResponse[]): 'work' | 'promo' | null {
  const count = (kind: InferenceMode): number => results.filter((item) => item.result.scene_type === kind).length;
  const work = count('work');
  const promo = count('promo');
  if (work + promo === 0 || (work + promo) * 2 < results.length) return null;
  return work >= promo ? 'work' : 'promo';
}
