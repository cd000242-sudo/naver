import { describe, expect, it } from 'vitest';
import { coverDirectionLines, posterCoverLines, stockCoverLines, type ThumbnailDirection } from '../image/director/thumbnailStrategy.js';
import { prepareProviderContextualImagePrompt } from '../image/contextualImagePrompt.js';

/**
 * v2.11.415 — lecture 4탄 21~28: "음식만 보여 주지 말고, 그 음식을 먹은 사람의 반응을". The AI cover shows the
 * reaction of someone going through it, not the thing alone (owner decision 2026-12-01: allow it as far as possible).
 * A real, named person is still never drawn: an anonymous onlooker may react instead.
 */
const DIRECTIONS: readonly ThumbnailDirection[] = ['comparison', 'numeric', 'problem-scene', 'real-reconstruct'];

describe('AI 썸네일 — 겪은 사람의 반응', () => {
  it('기본(스톡) 표지: 사물만이 아니라 반응하는 사람을 보여 달라고 한다', () => {
    const lines = stockCoverLines({ cardPromise: '먹어 본 사람만 아는 차이' }).join('\n');
    expect(lines).toMatch(/reacting to/u);
    expect(lines).toContain('over the object alone');
    expect(lines).toContain('readable at card size');
  });

  it.each(DIRECTIONS)('기사 삽화 표지(%s)에도 반응 줄이 들어간다', (direction) => {
    const lines = coverDirectionLines(direction, { titleBandPlanned: false, cardPromise: '약속' }).join('\n');
    expect(lines).toMatch(/reacting to/u);
  });

  it('문제 장면 표지(부작용 · 탈락 같은 정보 글): 얼굴을 프레임 밖으로 빼라는 문구가 없다', () => {
    const lines = coverDirectionLines('problem-scene', { titleBandPlanned: false }).join('\n');
    expect(lines).not.toContain('faces out of frame');
  });

  it.each(DIRECTIONS)('제목 포스터 표지(%s): 인물은 주제에 반응하는 표정', (direction) => {
    const lines = posterCoverLines(direction, { cardPromise: '약속' }).join('\n');
    expect(lines).toMatch(/reacting to/iu);
    expect(lines).toContain('believable');
  });
});

describe('실존 인물 보호 — 반응 컷을 넣어도 그대로', () => {
  const all = [
    stockCoverLines({}).join('\n'),
    ...DIRECTIONS.map((direction) => coverDirectionLines(direction, { titleBandPlanned: false }).join('\n')),
    ...DIRECTIONS.map((direction) => posterCoverLines(direction, {}).join('\n')),
  ];

  it('모든 표지 줄에 실존 인물의 얼굴 · 닮은 얼굴 금지가 남아 있다', () => {
    for (const lines of all) {
      expect(lines).toContain('real, named person');
      expect(lines).toContain("do not depict that person's face or a lookalike");
    }
  });

  it('실존 인물 글에서는 이름 없는 구경꾼의 반응만 허용한다', () => {
    for (const lines of all) expect(lines).toContain('anonymous onlooker');
  });

  it('과장된 표정을 요구하지 않는다', () => {
    for (const lines of all) {
      expect(lines).not.toMatch(/shocked|screaming|exaggerated (?:shock|surprise)/iu);
      expect(lines).toContain('not exaggerated');
    }
  });
});

describe('ImageFX 짧은 요청문(1,800자) — 반응 줄을 넣어도 끝의 지시가 잘리지 않는다', () => {
  const title = '코스트코 "들여온 사람 상 줘야 한다더니.." 먹어 본 사람들은 말 안 해 주던 추천템 3가지';
  const promise = '먹어 본 사람들만 아는 코스트코 추천템 세 가지와 고르는 기준';
  // The longest evidence the director sends (900 characters).
  const evidence = `${promise} / ${'코스트코 매장에서 실제로 장바구니에 담는 사람이 많은 먹거리 세 가지를 맛과 가격, 보관법 기준으로 비교한다. '.repeat(8)}`.slice(0, 900);
  const brief = (coverDirection: readonly string[], extra: Record<string, unknown>): string => prepareProviderContextualImagePrompt('imagefx', {
    existingPrompt: title, heading: title, articleTitle: title, sectionContent: evidence, mainKeyword: '코스트코 추천템',
    isThumbnail: true, coverDirection, coverStyle: 'photo', ...extra,
  } as never);

  it.each([
    ['기본(스톡)', stockCoverLines({ cardPromise: promise }), { imageLook: 'stock' }],
    ['기사 삽화 · 숫자', coverDirectionLines('numeric', { titleBandPlanned: true, cardPromise: promise }), {}],
    ['기사 삽화 · 문제 장면', coverDirectionLines('problem-scene', { titleBandPlanned: true, cardPromise: promise }), {}],
    ['기사 삽화 · 비교', coverDirectionLines('comparison', { titleBandPlanned: true, cardPromise: promise }), {}],
    ['기사 삽화 · 재현', coverDirectionLines('real-reconstruct', { titleBandPlanned: true, cardPromise: promise }), {}],
  ] as Array<[string, string[], Record<string, unknown>]>)('%s 표지: 제한 안에서 글자 금지 지시로 끝난다', (_name, lines, extra) => {
    const prompt = brief(lines, extra);
    expect(prompt.length).toBeLessThanOrEqual(1800);
    expect(prompt.endsWith('Create a text-free image with no letters, labels, logos, captions, or watermark.')).toBe(true);
    expect(prompt).toContain('reacting to it over the object alone');
    expect(prompt).toContain('anonymous onlooker instead.');
    // The evidence is shortened, not removed.
    expect(prompt).toMatch(/SECTION EVIDENCE: "[^"]{120,}/u);
  });

  it('제목이 길어도(자료를 줄여서) 글자 금지 지시가 남는다 — 조립부가 끝을 자르던 경우', () => {
    const longTitle = `${title}, 매장가 아는 사람부터 집어 가는 겨울 먹거리와 보관법까지 한 번에 정리`;
    const prompt = prepareProviderContextualImagePrompt('imagefx', {
      existingPrompt: longTitle, heading: longTitle, articleTitle: longTitle, sectionContent: evidence, mainKeyword: '코스트코 추천템',
      isThumbnail: true, coverDirection: stockCoverLines({ cardPromise: promise }), coverStyle: 'photo', imageLook: 'stock',
    } as never);
    expect(prompt.length).toBeLessThanOrEqual(1800);
    expect(prompt.endsWith('Create a text-free image with no letters, labels, logos, captions, or watermark.')).toBe(true);
    expect(prompt).toContain('IDENTITY:');
    expect(prompt).toContain('reacting to it over the object alone');
    expect(prompt).toMatch(/SECTION EVIDENCE: "[^"]{120,}/u);
  });
});
