/**
 * Audit fixes for the homefeed strong-hook title change (2026-12-08).
 *
 * One line governs all of it: never invent a fact, number or quote that is not in the source or the body.
 * Fixed sample titles only — nothing reads a file on this PC.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../titleSelector', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../titleSelector')>()),
  getRecentPeriods: () => [],
}));

import { evaluateTitleQuality, evaluateTitleQualityDetailed } from '../contentTitleEvaluator';
import { computeHomefeedTitleCriticalIssues } from '../contentTitleValidators';
import {
  countHomefeedTitleHookSignals,
  hasConcealedIdentity,
  isConcealedIdentityPhrase,
  listHomefeedTitleHookSignals,
} from '../content/homefeedTitleHookFloor';
import {
  compareHomefeedTitleRank,
  isClearlyBetterRank,
  isHomefeedQuoteGrounded,
  type HomefeedTitleRank,
} from '../content/homefeedTitleRank';
import { selectBestTitleCandidate } from '../content/titleCandidateSelection';
import { isHomefeedTitleOverLength } from '../content/titleLengthPolicy';

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
});

describe('B2 정체 숨김 — 낱말이 시작할 때만 센다', () => {
  it('주격 조사 "이" 뒤에 명사가 온 문장은 정체 숨김이 아니다', () => {
    for (const title of [
      '구단이 선수를 전격 방출했다',
      '회장이 회사를 팔았다',
      '손흥민이 팀을 떠난다',
      '고양이 가게는 문을 닫았다',
      '이것저것 챙긴 곽빈 근황',
    ]) {
      expect(hasConcealedIdentity(title), title).toBe(false);
    }
  });

  it('"이 · 그" 가 낱말 첫머리면 정체 숨김이다', () => {
    for (const title of [
      '이 선수가 한 말',
      '그 팀이 달라졌다',
      '이 차 왜 이렇게 팔렸나',
      '"비가 오네요"…이 배우의 선택',
      '이 가게 사장이 밝힌 사연',
      '가난한 집 냉장고에 꼭 쌓여있다는 \'이것\'',
      '그것이 문제였다',
    ]) {
      expect(hasConcealedIdentity(title), title).toBe(true);
    }
  });

  it('오탐 문장은 후킹 장치로 세지 않고, 키워드 미포함 면제도 받지 못한다', () => {
    expect(listHomefeedTitleHookSignals('구단이 선수를 전격 방출했다')).not.toContain('결론 차단');
    const issues = computeHomefeedTitleCriticalIssues('구단이 선수를 전격 방출한 이유는 계약 때문이었다', '손흥민');
    expect(issues.some((i) => i.startsWith('키워드 미포함'))).toBe(true);
  });

  it('진짜 정체 숨김 제목은 키워드가 없어도 면제된다', () => {
    const issues = computeHomefeedTitleCriticalIssues('이 선수가 한 말에 구단이 발칵 뒤집혔다는 사연', '손흥민');
    expect(issues.some((i) => i.startsWith('키워드 미포함'))).toBe(false);
  });

  it('isConcealedIdentityPhrase 는 구간 전체가 정체 숨김 낱말일 때만 참이다', () => {
    for (const phrase of ['이것', '그 사람', '이 배우', '이 차', '이 선수가']) {
      expect(isConcealedIdentityPhrase(phrase), phrase).toBe(true);
    }
    for (const phrase of ['이것을 먹으면 큰일난다', '이 사람 사망', '이 배우의 선택', '불화설', '이것저것']) {
      expect(isConcealedIdentityPhrase(phrase), phrase).toBe(false);
    }
  });
});

describe('B3-1 숫자 충격 — 뜻밖의 수량 · 크기 · 금액 · 나이 · 기간만', () => {
  it('"1세대" · "2위" · "3회차" 는 숫자 충격이 아니다', () => {
    expect(countHomefeedTitleHookSignals('1세대 아이폰 수리비가 올랐다')).toBe(0);
    expect(countHomefeedTitleHookSignals('2위 싸움이 끝났다')).toBe(0);
    expect(countHomefeedTitleHookSignals('3회차 접수 시작')).toBe(0);
    expect(countHomefeedTitleHookSignals('5위권 밖으로 밀려난 팀')).toBe(0);
    expect(listHomefeedTitleHookSignals('2원칙 3조건을 지킨 사람')).not.toContain('숫자 충격');
  });

  it('나이 · 금액 · 억 단위로 시작하면 지금처럼 숫자 충격이다', () => {
    expect(listHomefeedTitleHookSignals('18세 김예건이 중앙선에서 공을 잡았다')).toEqual(['숫자 충격']);
    expect(listHomefeedTitleHookSignals('17만원 카리나 산타 드레스가 매장에 나왔다')).toEqual(['숫자 충격']);
    expect(listHomefeedTitleHookSignals('"100억 쓰고 9위"…작년 한국시리즈 갔던 한화')).toContain('숫자 충격');
  });

  it('"21세기" · "2조별" 은 숫자 충격이 아니다', () => {
    expect(listHomefeedTitleHookSignals('21세기 최고의 홈런이 나왔다')).not.toContain('숫자 충격');
    expect(listHomefeedTitleHookSignals('2조별 리그 일정이 나왔다')).not.toContain('숫자 충격');
  });

  it('맨 앞 숫자 하나를 숫자 충격과 대조 두 장치로 세지 않는다', () => {
    expect(listHomefeedTitleHookSignals('3점슛 5개 넣은 곽빈의 하루 이야기 담았다')).toEqual(['숫자 충격']);
    expect(listHomefeedTitleHookSignals('17만원 내고 2개 샀다는 후기 남긴다')).toEqual(['숫자 충격']);
    // No leading shock number: the numeric gap still counts as before.
    expect(listHomefeedTitleHookSignals('한화가 100억 쓰고 9위로 끝난 시즌')).toContain('대조');
  });

  it('"40대 배우" 처럼 사이 낱말이 없어도 정체 숨김이다', () => {
    expect(hasConcealedIdentity('40대 배우가 갑자기 은퇴를 선언했다')).toBe(true);
    expect(hasConcealedIdentity('30대 남자가 남긴 한마디')).toBe(true);
  });

  it('작은따옴표 강조만으로는 폭 45 허용을 받지 못한다', () => {
    const body = '가난한 집 냉장고에 꼭 쌓여있다는 이 반찬통의 정체와 버려야 하는 까닭을 알려 드린다';
    expect(isHomefeedTitleOverLength(`'이것' ${body}`)).toBe(true);
    expect(isHomefeedTitleOverLength(`"이것"…${body}`.slice(0, 44))).toBe(false);
  });

  it('"10경기 만에" 는 시간 간격으로만 센다', () => {
    expect(listHomefeedTitleHookSignals('10경기 만에 터진 첫 골이었다')).toEqual(['시간 간격']);
  });
});

describe('B3-2 장치 가점은 원점수에만 더한다', () => {
  const samples: ReadonlyArray<readonly [string, string, string]> = [
    ['"비가 오네요"…콘서트 당일 수액 사진을 지운 비가 올린 글은 날씨 이야기였다', '비', '연예'],
    ['17만원 카리나 산타 드레스, 정작 카리나가 입은 그 옷은 살 수 없다', '카리나', '연예'],
    ['충격! 가인이 캠핑장에서 털어놓은 7년 만의 고백', '가인', '연예'],
    ['브아걸 가인 복귀, 7년 만에 함께한 완전체 영상과 캠핑장 고백', '가인', '연예'],
  ];

  it('0~100 점수는 장치 가점(장치당 5점, 최대 15점)을 뺀 계산의 자른 값이다', () => {
    for (const [title, keyword, category] of samples) {
      const detailed = evaluateTitleQualityDetailed(title, keyword, 'homefeed', category);
      const bonus = Math.min(countHomefeedTitleHookSignals(title), 3) * 5;
      expect(evaluateTitleQuality(title, keyword, 'homefeed', category).score, title)
        .toBe(Math.max(0, Math.min(100, detailed.rawScore - bonus)));
    }
  });

  it('장치가 많을수록 원점수는 벌어지지만 점수 자체는 그대로다', () => {
    const [hooked, , clickbait] = samples;
    const a = evaluateTitleQualityDetailed(hooked[0], hooked[1], 'homefeed', hooked[2]);
    expect(a.rawScore - a.score).toBeGreaterThanOrEqual(0);
    const c = evaluateTitleQualityDetailed(clickbait[0], clickbait[1], 'homefeed', clickbait[2]);
    // 충격 · 7년 만 → 감점 -40 이 걸린 제목. 가점이 점수에 섞이면 75 문턱 쪽으로 올라간다.
    expect(c.score).toBeLessThan(75);
    expect(c.score).toBe(Math.max(0, Math.min(100, c.rawScore - Math.min(countHomefeedTitleHookSignals(clickbait[0]), 3) * 5)));
  });

  it('seo · 쇼핑 점수는 그대로다', () => {
    expect(evaluateTitleQuality('여권 재발급 방법과 준비물 순서', '여권 재발급', 'seo').score).toBe(100);
    expect(evaluateTitleQualityDetailed('무선 청소기 흡입력과 배터리 지속시간을 따져 본 기준', '무선 청소기', 'affiliate').rawScore)
      .toBe(evaluateTitleQuality('무선 청소기 흡입력과 배터리 지속시간을 따져 본 기준', '무선 청소기', 'affiliate').score);
  });
});

describe('B3-4 큰따옴표일 때만 끊어 읽기를 더 센다', () => {
  it('큰따옴표 + "…" 는 인용과 끊어 읽기 2개다', () => {
    expect(countHomefeedTitleHookSignals('"비가 오네요"…올린 글은 날씨 이야기였다')).toBe(2);
  });
  it('작은따옴표 강조 + "…" 는 인용 1개다', () => {
    expect(countHomefeedTitleHookSignals('\'비가 오네요\'…올린 글은 날씨 이야기였다')).toBe(1);
    expect(countHomefeedTitleHookSignals('‘비가 오네요’…올린 글은 날씨 이야기였다')).toBe(1);
  });
});

describe('B3-5 장치 2개 이상이면 "진짜 이유 · 반전" 감점을 면제한다', () => {
  const HYPE = '홈판: 뻔한 AI티 표현';
  it('진짜 장치가 2개면 면제된다', () => {
    const title = '"비가 오네요"…콘서트 당일 올린 글의 진짜 이유';
    expect(countHomefeedTitleHookSignals(title)).toBeGreaterThanOrEqual(2);
    expect(evaluateTitleQuality(title, '비', 'homefeed', '건강').issues).not.toContain(HYPE);
  });
  it('장치가 없으면 감점된다', () => {
    expect(evaluateTitleQuality('콘서트 당일 올린 글의 진짜 이유', '비', 'homefeed', '건강').issues).toContain(HYPE);
  });
  it('정체 숨김 오탐이 장치 수를 부풀려 면제를 만들지 못한다', () => {
    const title = '구단이 선수를 방출한 진짜 이유, 작년보다 못했다';
    expect(countHomefeedTitleHookSignals(title)).toBe(1);
    expect(evaluateTitleQuality(title, '구단', 'homefeed', '건강').issues).toContain(HYPE);
  });
});

describe('B3-3 근거 없는 인용 · 빈 감탄사는 고르기에서 이기지 못한다', () => {
  const rank = (over: Partial<HomefeedTitleRank>): HomefeedTitleRank =>
    ({ gateIssues: 1, hooks: 1, hype: false, rawScore: 100, ...over });

  it('빈 감탄사 후보는 미달 건수가 같아도 장치 수로 이기지 못한다', () => {
    const hype = rank({ hype: true, hooks: 3, rawScore: 120 });
    const plain = rank({ hype: false, hooks: 1 });
    expect(isClearlyBetterRank(hype, plain)).toBe(false);
    expect(compareHomefeedTitleRank(hype, plain)).toBeLessThan(0);
    expect(isClearlyBetterRank(plain, hype)).toBe(true);
  });

  it('감탄사가 없는 쪽끼리는 지금처럼 장치 수로 가른다', () => {
    expect(isClearlyBetterRank(rank({ hooks: 3 }), rank({ hooks: 1 }))).toBe(true);
    expect(isClearlyBetterRank(rank({ gateIssues: 0 }), rank({ gateIssues: 1, hooks: 3 }))).toBe(true);
  });

  it('isHomefeedQuoteGrounded — 큰따옴표 안의 글이 원문이나 본문에 있어야 한다', () => {
    const source = '설경구는 "직접 집 앞으로 데리러 왔다"고 전했다.';
    expect(isHomefeedQuoteGrounded('"직접 집 앞으로 데리러 왔다"…설경구의 한마디', [source, ''])).toBe(true);
    expect(isHomefeedQuoteGrounded('“직접  집 앞으로 데리러 왔다!”…설경구의 한마디', ['', source])).toBe(true);
    expect(isHomefeedQuoteGrounded('"모든 걸 걸었다"…설경구의 한마디', [source, '본문 내용'])).toBe(false);
  });

  it('isHomefeedQuoteGrounded — 따옴표가 없거나 자료가 비면 막지 않는다', () => {
    expect(isHomefeedQuoteGrounded('따옴표 없는 제목이 나왔다', ['아무 자료'])).toBe(true);
    expect(isHomefeedQuoteGrounded('"모든 걸 걸었다"…한마디', ['', '  '])).toBe(true);
  });

  it('isHomefeedQuoteGrounded — 작은따옴표로 감싼 말도 자료에 있어야 하고, 정체 숨김 낱말과 아포스트로피는 예외다', () => {
    expect(isHomefeedQuoteGrounded('\'불화설\' 이 돌았던 부부', ['자료에 없음'])).toBe(false);
    expect(isHomefeedQuoteGrounded('한화 ‘불화설’ 뒤 1년 만에 터진 사건…결국 이렇게 됐다', ['한화는 올해 9위였다'])).toBe(false);
    expect(isHomefeedQuoteGrounded('\'불화설\' 이 돌았던 부부', ['한때 불화설이 돌았다'])).toBe(true);
    expect(isHomefeedQuoteGrounded('가난한 집 냉장고에 꼭 쌓여있다는 \'이것\'', ['냉장고 이야기'])).toBe(true);
    expect(isHomefeedQuoteGrounded('Don\'t stop 한화, Let\'s go 외친 날', ['한화 응원가'])).toBe(true);
  });

  const common = {
    keyword: '설경구',
    mode: 'homefeed' as const,
    scoreTitle: () => 100,
    scoreTitleRaw: () => 100,
  };
  const FORGED = '"모든 걸 걸었다"…설경구가 강신일에게 한 말의 속사정은 따로 있었다';
  const PLAIN = '설경구가 강신일의 매니저를 자처한 사연';
  const GROUNDED_QUOTE = '"직접 집 앞으로 데리러 왔다"…설경구가 강신일에게 한 말의 속사정';
  const grounded = (t: string) => t !== FORGED;

  it('근거 없는 인용 후보는 장치가 많아도 뽑히지 않는다', () => {
    const pick = selectBestTitleCandidate({
      ...common, selectedTitle: PLAIN, candidates: [{ text: FORGED, whyClick: '이유' }], isQuoteGrounded: grounded,
    });
    expect(pick.title).toBe(PLAIN);
    expect(pick.changed).toBe(false);
  });

  it('입력이 없으면 지금처럼 장치가 많은 쪽을 뽑는다', () => {
    const pick = selectBestTitleCandidate({
      ...common, selectedTitle: PLAIN, candidates: [{ text: FORGED, whyClick: '이유' }],
    });
    expect(pick.title).toBe(FORGED);
  });

  it('고른 제목 자신이 근거 없는 인용이면 근거 있는 다른 후보로 바꾼다', () => {
    const pick = selectBestTitleCandidate({
      ...common, selectedTitle: FORGED, candidates: [{ text: PLAIN, whyClick: '이유' }], isQuoteGrounded: grounded,
    });
    expect(pick.title).toBe(PLAIN);
    expect(pick.changed).toBe(true);
  });

  it('근거 있는 인용 후보는 그대로 뽑힌다', () => {
    const pick = selectBestTitleCandidate({
      ...common, selectedTitle: PLAIN, candidates: [{ text: GROUNDED_QUOTE, whyClick: '이유' }], isQuoteGrounded: grounded,
    });
    expect(pick.title).toBe(GROUNDED_QUOTE);
  });

  it('근거 없는 후보뿐이고 고른 제목도 그렇다면 바꾸지 않는다', () => {
    const pick = selectBestTitleCandidate({
      ...common, selectedTitle: FORGED, candidates: [{ text: FORGED + ' 2', whyClick: '이유' }], isQuoteGrounded: () => false,
    });
    expect(pick.title).toBe(FORGED);
  });

  it('seo 모드는 이 입력을 쓰지 않는다', () => {
    const pick = selectBestTitleCandidate({
      selectedTitle: PLAIN, candidates: [{ text: FORGED }], keyword: '설경구', mode: 'seo',
      scoreTitle: (t) => (t === FORGED ? 95 : 60), isQuoteGrounded: grounded,
    });
    expect(pick.title).toBe(FORGED);
  });
});
