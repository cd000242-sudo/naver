// src/crawler/issueHarness/sceneNeed.ts
// [2026-12-16 사장님] "인물은 맞지만 글 내용과 안 맞는 사진이 들어온다. 사람이 하듯 글 · 소제목의 핵심을 파악하고
// 그 장면을 찾아야 한다."
// The plan call writes, per heading, the ONE scene the paragraph needs ("who · doing what · where"). That sentence
// is shown to the owner, given to the picture check as its yardstick, and used to tell a photo that shows the scene
// from a plain portrait. It is never made up here: when the model gave none, every path behaves as it did before.

import type { FetchedCandidate } from './candidateFetcher.js';
import type { EditorialEvidenceLevel } from './types.js';
import { PHOTO_HINT_LABEL } from '../../content/photoNotes.js';

export const SCENE_NEED_MAX_CHARS = 60;
export const PORTRAIT_SUBSTITUTE_TAIL = '(장면 대신 인물 사진)';

/** Added to the existing plan prompt (queryFanout.ts): one more field in the same answer, no extra call. */
export const SCENE_NEED_PLAN_RULE = `- sceneNeed: 이 문단에 사진으로 보여야 할 장면을 한국어 한 문장(${SCENE_NEED_MAX_CHARS}자 이내)으로.
  "누가 · 무엇을 하는 · 어디/어느 자리의 장면" 형태로 쓴다 (예: "한다감 남편이 미운 우리 새끼 스튜디오에서 눈물을 닦는 장면").
  반드시 그 소제목 본문에 나온 사실만 쓴다. 본문에 없는 행동 · 장소 · 표정을 추정하거나 꾸미지 않는다.
  본문에 장면으로 옮길 사실이 없으면 빈 문자열. "🖼️ 썸네일" · "📝 마무리" 같은 이미지 자리 소제목도 빈 문자열.`;

/** [2026-12-28] The writer named the photo ("[사진: …]", content/photoNotes.ts). Said only when a paragraph really carries one. */
export function writerSceneRule(texts: ReadonlyArray<string | undefined>): string {
  return texts.some((text) => text?.includes(`[${PHOTO_HINT_LABEL}`))
    ? `\n  본문 앞에 「[${PHOTO_HINT_LABEL} …]」 이 있으면 글쓴이가 정해 둔 장면이다. sceneNeed 와 koreanQuery · focusedQuery 는 그 장면부터 찾게 쓰고,
  방송 · 인스타그램 · 공식 홈페이지처럼 어디서 구하는지 적혀 있으면 그 말도 검색어에 쓴다. 서론에 있으면 대표 사진의 장면이다.`
    : '';
}

/** The model's sentence, whitespace collapsed and cut to the limit; undefined for anything that is not a sentence. */
export function parseSceneNeed(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const sentence = [...value.replace(/\s+/g, ' ').trim()].slice(0, SCENE_NEED_MAX_CHARS).join('').trim();
  // A placeholder such as "..." or "-" is not a scene.
  return /[가-힣A-Za-z]/.test(sentence) ? sentence : undefined;
}

/** `{ sceneNeed }` for one plan set, or `{}` (image-slot headings and missing answers carry no scene). */
export function sceneNeedField(set: unknown, skip = false): { sceneNeed?: string } {
  const sceneNeed = skip ? undefined : parseSceneNeed((set as { sceneNeed?: unknown } | null | undefined)?.sceneNeed);
  return sceneNeed ? { sceneNeed } : {};
}

export function formatSceneNeedLine(heading: string, sceneNeed: string): string {
  return `🔎 「${heading}」 → 찾는 장면: ${sceneNeed}`;
}

/** One progress line per heading that has a scene. */
export function sceneNeedLines(querySets: ReadonlyArray<{ heading: string; sceneNeed?: string }>): string[] {
  return querySets.flatMap((set) => {
    const sceneNeed = parseSceneNeed(set.sceneNeed);
    return sceneNeed ? [formatSceneNeedLine(set.heading, sceneNeed)] : [];
  });
}

/** The picture check's yardstick. Empty without a scene, so the prompt is then exactly the one asked before. */
export function visionSceneNeedBlock(sceneNeed: string | undefined): string {
  const need = parseSceneNeed(sceneNeed);
  if (!need) return '';
  return `# 이 문단에 필요한 장면
- 찾는 장면: ${need}
evidenceLevel 과 relevanceScore 는 "이 장면이 사진에 실제로 보이는가"를 기준으로 매긴다(아래 일반 기준보다 우선).
- 장면이 그대로 보인다(그 사람이 · 그 행동을 · 그 자리에서): evidenceLevel=direct, 가장 높은 점수.
- 장면 그대로는 아니지만 그 장면의 활동 · 장소 · 자료가 보인다: evidenceLevel=context, 그다음 점수.
- 주체의 얼굴 · 모습만 보이고 장면의 행동 · 자리 · 자료는 보이지 않는다: evidenceLevel=portrait, direct · context 보다 낮은 점수.
  인물이 맞다는 이유만으로 direct · context 로 올리지 않는다.
- 공식 일정 공지·트랙리스트·편지처럼 원문을 찾으면 이미지에서 문서명·날짜·곡명 등 해당 문단의 식별 단서를 먼저 확인한다.
  출처 설명과 대조해 일치하는 원문은 얼굴이 없어도 isPrimaryMaterial=true, direct다. 본문에서 다루는 자료 자체의 글씨는 자막이 아니다.
  발매일 기사에 실린 일상 인물컷처럼 제목만 일치하는 경우는 portrait다. 티저·무대는 실제 의상·행동·배경과 출처가 일치하는지 본다.
- 사진과 출처 설명으로 확인할 수 없는 것을 추정해 "장면이 보인다"고 판정하지 않는다.
- 이 기준은 등급과 점수만 정한다. relevant · sectionRelevant · clean 은 아래 기준 그대로 판정한다(인물 사진을 이 이유로 탈락시키지 않는다).

`;
}

const showsScene = (level: EditorialEvidenceLevel | undefined): boolean => level === 'direct' || level === 'context';

/** Sort key: photos judged to show the paragraph's scene or its context come before portraits and unjudged photos. */
export function compareSceneEvidence(a: { evidenceLevel?: EditorialEvidenceLevel }, b: { evidenceLevel?: EditorialEvidenceLevel }): number {
  return Number(showsScene(b.evidenceLevel)) - Number(showsScene(a.evidenceLevel));
}

export function portraitSubstituteNotice(heading: string): string {
  return `⚠️ 「${heading}」 장면을 찾지 못해 인물 사진으로 대신했습니다`;
}

/**
 * The placed photos of one heading. When the heading has a scene and no candidate showed it, the portraits placed
 * instead are marked (candidate.portraitSubstitute) and the owner's log says so once. Nothing is removed: a portrait
 * still fills the slot. Inputs are not changed.
 */
export function markPortraitSubstitutes(
  qs: { heading: string; sceneNeed?: string },
  placed: readonly FetchedCandidate[],
  pool: readonly FetchedCandidate[],
  log?: (message: string) => void,
): FetchedCandidate[] {
  const standsIn = (item: FetchedCandidate): boolean => item.evidenceLevel === 'portrait';
  if (!parseSceneNeed(qs.sceneNeed) || pool.some((item) => showsScene(item.evidenceLevel)) || !placed.some(standsIn)) return [...placed];
  try { log?.(portraitSubstituteNotice(qs.heading)); } catch { /* the caller's log is display only */ }
  return placed.map((item) => (standsIn(item) ? { ...item, candidate: { ...item.candidate, portraitSubstitute: true } } : item));
}

/** The progress window label of a placed photo, with the tail when it stands in for a scene. */
export function withPortraitSubstituteTail(label: string, candidate: { portraitSubstitute?: boolean }): string {
  return candidate.portraitSubstitute ? `${label} ${PORTRAIT_SUBSTITUTE_TAIL}` : label;
}
