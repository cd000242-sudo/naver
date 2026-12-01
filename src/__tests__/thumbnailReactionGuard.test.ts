import { describe, expect, it } from 'vitest';
import { allowsReactionCut, coverDirectionLines, stockCoverLines } from '../image/director/thumbnailStrategy.js';
import { buildCoverItem, type ThumbnailDirectorInput } from '../image/director/thumbnailDirector.js';
import { buildContextualImagePrompt, prepareProviderContextualImagePrompt } from '../image/contextualImagePrompt.js';
import type { ImageRequestItem } from '../image/types.js';

/**
 * v2.11.415 — where the reaction cut stops, and that one brief never carries two opposite orders.
 *   · Accusation, crime and accident titles keep the old cover: an AI face beside them could be read as the person involved.
 *   · A cover that asks for a reacting person must not also say "omit posed people" / "No posed person".
 */
const input = (overrides: Partial<ThumbnailDirectorInput>): ThumbnailDirectorInput => ({
  title: '코스트코 먹어 본 사람만 아는 추천템 3가지', cardPromise: '',
  item: { heading: '🖼️ 썸네일', prompt: 'thumbnail', englishPrompt: 'thumbnail' } as ImageRequestItem,
  textMode: 'auto', qualityMode: 'standard', kind: 'info', allowBakedText: true, engineDrawsText: false,
  realImages: [], realWorkDir: 'C:/work', ...overrides,
});
const linesOf = (item: ImageRequestItem): string => ((item as { coverDirection?: readonly string[] }).coverDirection ?? []).join('\n');

describe('반응 컷을 넣지 않는 제목 — 고소 · 폭로 · 논란 · 사고', () => {
  it.each(['나나를 고소한 강도범 논란', '폭로 뒤에 나온 해명', '음주운전 혐의로 적발', '전세 사기 피해가 커진 이유', '고속도로 사고 현장', '두 사람의 갈등이 드러났다'])(
    '"%s" → 반응 컷 없음', (title) => { expect(allowsReactionCut(title)).toBe(false); });

  it.each(['코스트코 먹어 본 사람만 아는 추천템 3가지', '루테인 부작용 3가지', '청약 탈락 뒤에 확인할 것', '제주 봄 산책길', '청년월세 20만원 받는 법'])(
    '"%s" → 반응 컷 허용', (title) => { expect(allowsReactionCut(title)).toBe(true); });

  it('카드 약속에 들어 있어도 막는다', () => {
    expect(allowsReactionCut('그날 무슨 일이 있었나', '고소장에 적힌 한 줄')).toBe(false);
  });

  it('기사 삽화 표지: 막힌 제목은 예전처럼 얼굴을 화면 밖에 두고 반응 줄이 없다', () => {
    const lines = coverDirectionLines('problem-scene', { titleBandPlanned: false, reaction: false }).join('\n');
    expect(lines).toContain('with faces out of frame');
    expect(lines).not.toMatch(/reacting to/iu);
    expect(lines).toContain("do not depict that person's face or a lookalike");
  });

  it('기본(스톡) 표지: 막힌 제목은 반응 줄이 없고 나머지는 그대로다', () => {
    const lines = stockCoverLines({ cardPromise: '약속', reaction: false }).join('\n');
    expect(lines).not.toMatch(/reacting to/iu);
    expect(lines).toContain('Korean setting');
    expect(lines).toContain("do not depict that person's face or a lookalike");
  });

  it.each(['stock', 'editorial'] as const)('썸네일 감독(%s): 제목을 보고 반응 줄을 넣거나 뺀다', (imageLook) => {
    const blocked = linesOf(buildCoverItem(input({ title: '나나를 고소한 강도범 논란', imageLook }), 'problem-scene'));
    const allowed = linesOf(buildCoverItem(input({ imageLook }), 'numeric'));
    const sideEffect = linesOf(buildCoverItem(input({ title: '루테인 부작용 3가지', imageLook }), 'problem-scene'));
    expect(blocked).not.toMatch(/reacting to/iu);
    expect(allowed).toMatch(/reacting to it over the object alone/u);
    expect(sideEffect).toMatch(/reacting to it over the object alone/u);
    expect(sideEffect).not.toContain('faces out of frame');
    for (const lines of [blocked, allowed, sideEffect]) expect(lines).toContain('real, named person');
  });
});

describe('한 요청문에 반대 지시가 같이 들어가지 않는다', () => {
  const title = '코스트코 먹어 본 사람만 아는 추천템 3가지';
  const base = { existingPrompt: title, heading: title, articleTitle: title, sectionHeading: title, sectionContent: '먹어 본 사람만 아는 기준 세 가지', isThumbnail: true, coverStyle: 'photo' };

  it('전체 요청문(기사 삽화 표지): 반응 줄이 있으면 "No posed person" 줄이 없다', () => {
    const prompt = buildContextualImagePrompt({ ...base, coverDirection: coverDirectionLines('numeric', { titleBandPlanned: false }) } as never);
    expect(prompt).toContain('reacting to it over the object alone');
    expect(prompt).not.toContain('No posed person');
  });

  it('전체 요청문: 반응 줄이 없는 표지(고소 · 논란)는 "No posed person" 줄이 그대로 있다', () => {
    const prompt = buildContextualImagePrompt({ ...base, coverDirection: coverDirectionLines('problem-scene', { titleBandPlanned: false, reaction: false }) } as never);
    expect(prompt).not.toMatch(/reacting to/iu);
    expect(prompt).toContain('No posed person');
  });

  it('ImageFX 짧은 요청문: 반응 줄이 있으면 "posed people"을 빼라는 말이 없고, 없으면 그대로 있다', () => {
    const withReaction = prepareProviderContextualImagePrompt('imagefx', { ...base, coverDirection: coverDirectionLines('numeric', { titleBandPlanned: false }) } as never);
    const without = prepareProviderContextualImagePrompt('imagefx', { ...base, coverDirection: coverDirectionLines('problem-scene', { titleBandPlanned: false, reaction: false }) } as never);
    expect(withReaction).toContain('reacting to it over the object alone');
    expect(withReaction).not.toContain('posed people');
    expect(without).toContain('posed people');
  });

  it('표지 줄이 없는 옛 호출은 그대로다', () => {
    expect(buildContextualImagePrompt({ ...base } as never)).toContain('No posed person');
  });
});
