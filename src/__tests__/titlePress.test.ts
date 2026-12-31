/**
 * What makes people press a title (2026-12-31): one list, and nothing in the app that asks for the opposite.
 * Every title here is invented.
 */
import { describe, expect, it } from 'vitest';
import { HOMEFEED_TITLE_HOOK_REVIEW_NOTE, HOMEFEED_TITLE_HOOK_RULES } from '../content/homefeedTitleHookRules';
import { computeHomefeedTitleGateIssues, judgeTitleReplacement } from '../content/homefeedTitleGate';
import { compareHomefeedTitleRank, isClearlyBetterRank, rankHomefeedTitle } from '../content/homefeedTitleRank';
import { DIRECTION_COUNT, buildCheckPrompt, buildOrderPrompt, buildTitleWriterPrompt } from '../content/titleContest/contestPrompts';
import { PRESS_ELEMENTS, PRESS_ELEMENT_RULES, PRESS_SHORT, PRESS_TRUTH } from '../content/titlePress/pressElements';
import { PRESS_CLEAR_GAIN, listTitlePressSigns, scoreTitlePress } from '../content/titlePress/titlePressScore';

const MUTTERED = '이 정도면 감독이 진 경기네.. 교체 한 번 없이 끝난 청운 레이븐스';
const SCOLDED = '스무 골 넣은 공격수를 벤치에 앉혀 놓고 고작 한 골';
const JOINED = '청운 레이븐스 0대 3 패배, 감독이 교체 카드를 쓰지 않은 배경은';
const GUIDE = '청운 레이븐스 일정과 출연진 프로필 총정리';

describe('누르게 하는 것들 — 목록 하나', () => {
  it('두 심사가 모두 뜬 제목에서 더 많이 본 것만 들어 있다', () => {
    expect(PRESS_ELEMENTS.length).toBeGreaterThanOrEqual(10);
    for (const { id, lift } of PRESS_ELEMENTS) for (const times of lift) expect(times, id).toBeGreaterThan(1.2);
    expect(new Set(PRESS_ELEMENTS.map(({ id }) => id)).size).toBe(PRESS_ELEMENTS.length);
  });

  it('제목 겨루기와 공통 제목 규칙이 같은 이름을 같은 목록에서 받는다', () => {
    for (const { name, example } of PRESS_ELEMENTS) {
      expect(HOMEFEED_TITLE_HOOK_RULES).toContain(name);
      expect(PRESS_ELEMENT_RULES).toContain(example);
    }
    expect(HOMEFEED_TITLE_HOOK_RULES).toContain(PRESS_SHORT);
    for (let direction = 0; direction < DIRECTION_COUNT; direction += 1) expect(buildTitleWriterPrompt({ direction, article: '글', keyword: '말' })).toContain(PRESS_ELEMENT_RULES);
  });

  it('사람을 깎지 않고 한 일만 나무란다는 선이 어디에나 같이 간다', () => {
    for (const text of [PRESS_SHORT, PRESS_ELEMENT_RULES]) {
      expect(text).toContain('나무라는 것은 한 일까지다');
      for (const word of ['됨됨이', '병', '죽음', '수사', '미성년자']) expect(text).toContain(word);
      expect(text).toMatch(/까닭[은이] 글 안에 있어야/);
    }
    expect(HOMEFEED_TITLE_HOOK_REVIEW_NOTE).toMatch(/나무라는 제목[^\n]*떨어뜨리지 않는다/);
    expect(HOMEFEED_TITLE_HOOK_REVIEW_NOTE).toMatch(/됨됨이나 타고난 외모를 깎았으면 탈락/);
  });

  it('세게 뱉는 말도 때와 까닭을 지키고, 확인하는 두 눈이 같은 것을 따진다', () => {
    expect(PRESS_ELEMENT_RULES).toContain(PRESS_TRUTH);
    for (const word of ['결국', '이제 와서', '~해 놓고', '~라서 아는 거네']) {
      expect(PRESS_TRUTH).toContain(word);
      expect(buildOrderPrompt('글', ['제목'])).toContain(word);
    }
    for (const text of [PRESS_TRUTH, buildCheckPrompt('글', ['제목'])]) expect(text).toMatch(/극 중 인물이 겪은 일/);
  });

  it('같은 말머리가 글마다 되풀이되지 않게 묶어 둔다', () => {
    const third = buildTitleWriterPrompt({ direction: DIRECTION_COUNT - 1, article: '글', keyword: '말' });
    expect(third).toMatch(/말머리와 말끝을 아홉 개 모두 다르게/);
    expect(PRESS_ELEMENTS.filter(({ how, example }) => /이 정도면/.test(how + example))).toEqual([]);
  });

  it('서로 반대로 시키던 옛 문장이 돌아오지 않는다', () => {
    expect(HOMEFEED_TITLE_HOOK_RULES).not.toMatch(/열에 셋은 묻는다|앞뒤를 맞춰 대조하지 않는다|이름은 꼭 들어가고/);
    expect(buildTitleWriterPrompt({ direction: 0, article: '글', keyword: '말' })).not.toMatch(/훈수 두는 말투|다 했네\)/);
  });
});

describe('누름 점수 — 글자로 보이는 만큼만', () => {
  it('뱉고 나무라는 제목이 쉼표로 이은 설명문과 안내문보다 앞선다', () => {
    expect(scoreTitlePress(MUTTERED)).toBeGreaterThanOrEqual(PRESS_CLEAR_GAIN);
    expect(scoreTitlePress(SCOLDED)).toBeGreaterThanOrEqual(PRESS_CLEAR_GAIN);
    expect(scoreTitlePress(JOINED)).toBeLessThan(0);
    expect(scoreTitlePress(GUIDE)).toBeLessThan(scoreTitlePress(JOINED));
    expect(listTitlePressSigns(JOINED).join()).toContain('쉼표로 이음-2');
    expect(scoreTitlePress('')).toBe(0);
  });

  it('남이 한 물음은 제목이 묻는 것으로 치지 않고, 33자 뒤는 보지 않는다', () => {
    expect(listTitlePressSigns('"왜 안 팔아?" 아내 말에 웃기만 한 김두팔').join()).not.toContain('묻기');
    expect(scoreTitlePress(`${'가'.repeat(33)} 총정리`)).toBe(0);
  });

  it('관문은 누르게 하는 제목을 장치가 모자라다며 돌려보내지 않는다', () => {
    const short = (title: string): string[] => computeHomefeedTitleGateIssues(title).filter((issue) => issue.startsWith('후킹 구조 부족'));
    expect(short(MUTTERED)).toEqual([]);
    expect(short(SCOLDED)).toEqual([]);
    expect(short('청운 레이븐스 새 감독 선임')).toHaveLength(1);
  });

  it('후보를 고를 때 앞서고, 다시 쓴 제목은 힘이 뚜렷이 늘었을 때만 받는다', () => {
    const [strong, plain] = [rankHomefeedTitle(MUTTERED, undefined, 0), rankHomefeedTitle(JOINED, undefined, 90)];
    expect(compareHomefeedTitleRank(strong, plain)).toBeGreaterThan(0);
    expect(isClearlyBetterRank(strong, plain)).toBe(true);
    expect(isClearlyBetterRank(plain, strong)).toBe(false);
    expect(judgeTitleReplacement(SCOLDED, '청운 레이븐스 공격수를 벤치에 앉힌 감독의 경기').accept).toBe(false);
  });
});
