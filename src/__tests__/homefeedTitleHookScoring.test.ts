/**
 * [2026-12-08 owner] "제목이 아직도 별로야 … 사람들이 어떻게든 클릭할 수밖에 없게 만들어야지."
 *
 * The new hook rules (homefeedTitleHookRules.ts) were scored as weak by the code-side scorer and gate: quote hooks
 * past width 40, number-first titles, "vs" and cut-reading endings counted zero devices, and the 0~100 score capped
 * at 100 so candidates could not be told apart. Fixed sample titles only — nothing reads a file on this PC.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../titleSelector', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../titleSelector')>()),
  getRecentPeriods: () => [],
}));

import { evaluateTitleQuality, evaluateTitleQualityDetailed } from '../contentTitleEvaluator';
import { countHomefeedTitleHookSignals } from '../content/homefeedTitleHookFloor';
import { computeHomefeedTitleGateIssues } from '../content/homefeedTitleGate';
import { computeHomefeedTitleCriticalIssues } from '../contentTitleValidators';
import { compareHomefeedTitleRank, rankHomefeedTitle } from '../content/homefeedTitleRank';
import { selectBestTitleCandidate } from '../content/titleCandidateSelection';
import { scoreTitleForHomefeed } from '../content/ctrCombat';
import { scoreNeoHookTitle } from '../content/neoHookTitles';

interface Sample { readonly title: string; readonly keyword: string; readonly category: string }

const GOOD: readonly Sample[] = [
  { title: '"세상이 이렇게 돌아가는지 모르고 있다가 오늘 나와서 알았다"…가인이 캠핑장에서 털어놨다', keyword: '가인', category: '연예' },
  { title: '17만원 카리나 산타 드레스, 정작 카리나가 입은 그 옷은 살 수 없다', keyword: '카리나', category: '연예' },
  { title: '"골든걸 그 자체!" vs "너무 말랐다"…로제 황금 포토월 영상에 팬 반응이 엇갈렸다', keyword: '로제', category: '연예' },
  { title: '18세 김예건이 중앙선에서 공을 잡았다…10경기 만에 터진 즈베즈다 첫 골의 시작', keyword: '김예건', category: '스포츠' },
  { title: '"비가 오네요"…콘서트 당일 수액 사진을 지운 비가 올린 글은 날씨 이야기였다', keyword: '비', category: '연예' },
  { title: '"한 경기도 못 던진 금메달"…3년 전 마운드에 못 섰던 곽빈, 이번엔 결승 선발이었다', keyword: '곽빈', category: '스포츠' },
  { title: '"100억 쓰고 9위"…작년 한국시리즈 갔던 한화에 1년 만에 생긴 일', keyword: '한화', category: '스포츠' },
];

const WEAK: readonly Sample[] = [
  { title: '브아걸 가인 복귀, 7년 만에 함께한 완전체 영상과 캠핑장 고백', keyword: '가인', category: '연예' },
  { title: '카리나 맞춤 산타복이 일반 판매까지 이어진 까닭', keyword: '카리나', category: '연예' },
  { title: '로제의 황금빛 포토월에 찬사와 걱정이 함께 나온 까닭', keyword: '로제', category: '연예' },
  { title: '김예건 즈베즈다 데뷔골, 수비수 2명 제친 컵대회 역습', keyword: '김예건', category: '스포츠' },
  { title: '비 공연 당일 수액 이유는 미공개, 콘서트 일정과 공지 상황', keyword: '비', category: '연예' },
];

function measure(sample: Sample) {
  const ev = evaluateTitleQualityDetailed(sample.title, sample.keyword, 'homefeed', sample.category);
  return {
    hooks: countHomefeedTitleHookSignals(sample.title),
    gate: computeHomefeedTitleGateIssues(sample.title, sample.keyword).length,
    raw: ev.rawScore,
    rank: rankHomefeedTitle(sample.title, sample.keyword, ev.rawScore),
  };
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
});

describe('견본 12개 — 새 규칙으로 쓴 제목이 앱이 냈던 제목보다 앞선다', () => {
  for (const good of GOOD) {
    for (const weak of WEAK) {
      it(`${good.title.slice(0, 14)}… > ${weak.title.slice(0, 12)}…`, () => {
        const g = measure(good);
        const w = measure(weak);
        expect(g.gate).toBeLessThanOrEqual(w.gate);
        expect(g.hooks).toBeGreaterThan(w.hooks);
        expect(compareHomefeedTitleRank(g.rank, w.rank)).toBeGreaterThan(0);
      });
    }
  }

  it('좋은 쪽 7개는 후킹 바닥(2개)을 넘고 게이트 미달이 없다', () => {
    for (const good of GOOD) {
      expect(countHomefeedTitleHookSignals(good.title), good.title).toBeGreaterThanOrEqual(2);
      expect(computeHomefeedTitleGateIssues(good.title, good.keyword), good.title).toEqual([]);
    }
  });

  it('장치가 3개 이상인 좋은 제목은 원점수도 약한 제목 전부보다 높다 (0~100 은 100 에서 막혀 있어도)', () => {
    const weakMax = Math.max(...WEAK.map((w) => measure(w).raw));
    for (const good of GOOD.filter((g) => countHomefeedTitleHookSignals(g.title) >= 3)) {
      expect(measure(good).raw, good.title).toBeGreaterThan(weakMax);
    }
  });

  it('후보 [약한 것, 좋은 것, 약한 것] 가운데서 좋은 것을 고른다 (0~100 점수가 전부 100이어도)', () => {
    for (const good of GOOD) {
      const weak = WEAK.find((w) => w.keyword === good.keyword) ?? WEAK[0];
      const other = WEAK.find((w) => w !== weak) ?? WEAK[1];
      const pick = selectBestTitleCandidate({
        selectedTitle: weak.title,
        candidates: [{ text: good.title, whyClick: '이유' }, { text: other.title, whyClick: '이유' }],
        keyword: good.keyword,
        mode: 'homefeed',
        scoreTitle: () => 100,
        scoreTitleRaw: (t) => evaluateTitleQualityDetailed(t, good.keyword, 'homefeed', good.category).rawScore,
      });
      expect(pick.title, good.title).toBe(good.title);
      expect(pick.changed).toBe(true);
    }
  });

  it('원점수 없이 0~100 점수만 주어도(옛 호출) 게이트·장치 순서로 좋은 것을 고른다', () => {
    const pick = selectBestTitleCandidate({
      selectedTitle: WEAK[0].title,
      candidates: [{ text: GOOD[6].title }, { text: WEAK[2].title }],
      keyword: '한화',
      mode: 'homefeed',
      scoreTitle: () => 100,
    });
    expect(pick.title).toBe(GOOD[6].title);
  });

  it('게이트 미달 · 장치 수가 같고 원점수 차이가 8 미만이면 모델이 고른 제목을 지킨다', () => {
    const pick = selectBestTitleCandidate({
      selectedTitle: WEAK[2].title,
      candidates: [{ text: WEAK[3].title }, { text: WEAK[4].title }],
      keyword: '로제',
      mode: 'homefeed',
      scoreTitle: () => 100,
      scoreTitleRaw: (t) => (t === WEAK[3].title ? 105 : 100),
    });
    expect(pick.title).toBe(WEAK[2].title);
    expect(pick.changed).toBe(false);
  });

  it('seo 모드는 장치 순서를 쓰지 않는다 — 점수만으로 고른다', () => {
    const pick = selectBestTitleCandidate({
      selectedTitle: GOOD[6].title,
      candidates: [{ text: WEAK[0].title }],
      keyword: '한화',
      mode: 'seo',
      scoreTitle: (t) => (t === WEAK[0].title ? 95 : 60),
    });
    expect(pick.title).toBe(WEAK[0].title);
  });
});

describe('감점은 그대로다', () => {
  it('빈 감탄사 제목은 여전히 감점된다', () => {
    const issues = evaluateTitleQuality('충격! 가인이 캠핑장에서 털어놓은 7년 만의 고백', '가인', 'homefeed', '연예').issues;
    expect(issues).toContain('홈판: 뻔한 AI티 표현');
  });

  it('물음표로 끝낸 제목은 같은 제목보다 원점수가 낮다', () => {
    const base = '"비가 오네요"…콘서트 당일 수액 사진을 지운 비가 올린 글은 무엇이었을까';
    const asked = evaluateTitleQualityDetailed(`${base}?`, '비', 'homefeed', '연예').rawScore;
    const plain = evaluateTitleQualityDetailed(base, '비', 'homefeed', '연예').rawScore;
    expect(asked).toBeLessThan(plain);
  });

  it('요약 명사 종결은 여전히 감점된다', () => {
    const issues = evaluateTitleQuality('로제 황금빛 포토월 영상에 찬사와 걱정이 함께 나온 반응 정리', '로제', 'homefeed', '연예').issues;
    expect(issues).toContain('홈판: 요약 명사 종결 (클릭 사유 없음)');
  });

  it('SEO · 쇼핑 점수는 고치기 전과 같다', () => {
    const score = (title: string, keyword: string, mode: string) => evaluateTitleQuality(title, keyword, mode as never).score;
    expect(score('여권 재발급 방법과 준비물 순서', '여권 재발급', 'seo')).toBe(100);
    expect(score('"가격이 달라졌다"…무선 청소기 공개 후 반드시 확인할 점', '무선 청소기', 'seo')).toBe(88);
    expect(score('무선 청소기 흡입력과 배터리 지속시간을 따져 본 기준', '무선 청소기', 'affiliate')).toBe(100);
  });

  it('evaluateTitleQuality 의 0~100 점수는 장치 가점(장치당 5점, 최대 15점)을 뺀 원점수를 100으로 자른 값이다', () => {
    for (const s of [...GOOD, ...WEAK]) {
      const detailed = evaluateTitleQualityDetailed(s.title, s.keyword, 'homefeed', s.category);
      const hookBonus = Math.min(countHomefeedTitleHookSignals(s.title), 3) * 5;
      expect(evaluateTitleQuality(s.title, s.keyword, 'homefeed', s.category).score)
        .toBe(Math.max(0, Math.min(100, detailed.rawScore - hookBonus)));
    }
  });
});

describe('장치 검출 — 새로 세는 것과 세지 않는 것', () => {
  it('숫자+단위로 시작하면 숫자 충격 1개다 (따옴표 안 시작 포함)', () => {
    expect(countHomefeedTitleHookSignals('17만원 짜리 드레스가 매장에 나왔다')).toBe(1);
    expect(countHomefeedTitleHookSignals('"100억 쓰고 꼴찌" 라는 말이 나왔다')).toBe(2);
  });

  it('날짜 · 연도로 시작하는 제목은 숫자 충격이 아니다', () => {
    expect(countHomefeedTitleHookSignals('12월 5일 열리는 행사 일정이 바뀌었다')).toBe(0);
    expect(countHomefeedTitleHookSignals('2026년 새해 첫 발표가 나왔다')).toBe(0);
    expect(countHomefeedTitleHookSignals('2026 본인부담상한제 환급금이 달라진다')).toBe(0);
  });

  it('"N경기 만에" 는 시간 간격이고, 숫자로 시작해도 한 번만 센다', () => {
    expect(countHomefeedTitleHookSignals('팀이 10경기 만에 첫 골을 넣었다')).toBe(1);
    expect(countHomefeedTitleHookSignals('10경기 만에 터진 첫 골이었다')).toBe(1);
    expect(countHomefeedTitleHookSignals('팀이 3회 만에 승부를 갈랐다')).toBe(1);
  });

  it('"7년간" 은 시간 간격이 아니다', () => {
    expect(countHomefeedTitleHookSignals('7년간 한 번도 쉬지 않고 이어 온 일이다')).toBe(0);
  });

  it('"이 차 · 이 선수 · 이 팀" 은 정체 숨김이고, "이 차이" 는 아니다', () => {
    expect(countHomefeedTitleHookSignals('미국서 처음 나온 이 차는 7인승이다')).toBe(1);
    expect(countHomefeedTitleHookSignals('코치가 눈여겨본 이 선수가 돌아왔다')).toBe(1);
    expect(countHomefeedTitleHookSignals('이 팀이 갑자기 달라졌다')).toBe(1);
    expect(countHomefeedTitleHookSignals('이 차이를 만든 건 한 장면이었다')).toBe(0);
    expect(countHomefeedTitleHookSignals('이 차이가 결과를 갈랐다')).toBe(0);
    expect(countHomefeedTitleHookSignals('이 차이 때문에 결과가 갈렸다')).toBe(0);
  });

  it('"vs" 는 대조다', () => {
    expect(countHomefeedTitleHookSignals('팬 반응이 "최고" vs "별로" 로 갈렸다')).toBeGreaterThanOrEqual(2);
    expect(countHomefeedTitleHookSignals('팬 반응이 최고 VS 별로 로 갈렸다')).toBe(1);
  });

  it('따옴표 뒤에 "…" 로 끊어 읽으면 인용과 별개로 결론 차단 1개가 더해진다', () => {
    expect(countHomefeedTitleHookSignals('"비가 오네요"…올린 글은 날씨 이야기였다')).toBe(2);
    expect(countHomefeedTitleHookSignals('"비가 오네요" 라고 올린 글은 날씨 이야기였다')).toBe(1);
  });

  it('"…" 뒤에 결론 차단 어구가 오면 결론 차단 1개다', () => {
    expect(countHomefeedTitleHookSignals('버티던 가게의 마지막 날…결국 이렇게 됐다')).toBe(1);
    expect(countHomefeedTitleHookSignals('작년 준우승 팀…한 시즌 만에 생긴 일')).toBe(1);
  });

  it('말줄임 자체는 여전히 장치가 아니다', () => {
    expect(countHomefeedTitleHookSignals('심권호 근황…')).toBe(0);
    expect(countHomefeedTitleHookSignals('심권호 근황… 지금은 이렇다')).toBe(0);
    expect(countHomefeedTitleHookSignals('수술 아니고 시술… 심권호 근황')).toBe(1);
  });
});

describe('결함 검사 — 새 규칙 제목이 억울하게 걸리지 않는다', () => {
  it('작은따옴표는 금지 문자가 아니다 (인용으로 인정하는 곳과 맞춘다)', () => {
    const issues = computeHomefeedTitleCriticalIssues("'이것' 하나로 바뀐 아침 식탁의 결과", '아침 식탁');
    expect(issues.some((i) => i.includes('금지 특수문자'))).toBe(false);
  });

  it('가운뎃점 · 세미콜론은 여전히 금지 문자다', () => {
    expect(computeHomefeedTitleCriticalIssues('서승재·김원호 조가 바꾼 결승의 흐름과 이유', '서승재').some((i) => i.includes('금지 특수문자'))).toBe(true);
  });

  it('정체 숨김 제목은 키워드가 없어도 미달이 아니다', () => {
    const issues = computeHomefeedTitleCriticalIssues('미국서 팰리세이드보다 싸게 나온 이 차, 7인승인데 5천만 원대', '기아 EV9');
    expect(issues.some((i) => i.startsWith('키워드 미포함'))).toBe(false);
  });

  it('정체를 숨기지 않은 제목은 키워드가 없으면 여전히 미달이다', () => {
    const issues = computeHomefeedTitleCriticalIssues('미국서 팰리세이드보다 싸게 나온 7인승 SUV, 5천만 원대 가격표', '기아 EV9');
    expect(issues.some((i) => i.startsWith('키워드 미포함'))).toBe(true);
  });

  it('"배우" 낱말이 있다는 이유만으로 키워드 없는 제목을 면제하지 않는다', () => {
    const issues = computeHomefeedTitleCriticalIssues('배우 출신 감독이 연출한 영화가 개봉 첫 주에 1위를 차지했다', '김수현');
    expect(issues.some((i) => i.startsWith('키워드 미포함'))).toBe(true);
  });

  it('따옴표 안의 낱말이 밖의 낱말과 겹쳐도 키워드 반복이 아니다', () => {
    const issues = computeHomefeedTitleCriticalIssues('"비가 오네요"…수액 사진을 지운 비가 올린 글은 날씨 이야기였다', '비');
    expect(issues.some((i) => i.startsWith('키워드 반복'))).toBe(false);
  });

  it('따옴표 밖에서 낱말이 반복되면 여전히 키워드 반복이다', () => {
    const issues = computeHomefeedTitleCriticalIssues('"괜찮다" 라던 손흥민, 경기 뒤 손흥민 표정과 말', '손흥민');
    expect(issues.some((i) => i.startsWith('키워드 반복'))).toBe(true);
  });

  it('따옴표 훅이 있으면 폭 45까지 길이 미달이 아니고, 훅이 없으면 40 초과가 그대로 미달이다', () => {
    const quoted = GOOD[0].title;
    const plain = '세상이 이렇게 돌아가는지 모르고 있다가 오늘 나와서 알았다고 가인이 캠핑장에서 털어놨다';
    expect(computeHomefeedTitleCriticalIssues(quoted, '가인').some((i) => i.startsWith('제목 너무 김'))).toBe(false);
    expect(computeHomefeedTitleCriticalIssues(plain, '가인').some((i) => i.startsWith('제목 너무 김'))).toBe(true);
  });

  it('따옴표 훅이어도 폭 45를 넘으면 미달이다', () => {
    const tooLong = `${GOOD[0].title} 오랜 침묵 끝에 나온 한마디`;
    expect(computeHomefeedTitleCriticalIssues(tooLong, '가인').some((i) => i.startsWith('제목 너무 김'))).toBe(true);
  });
});

describe('채점기 — 정상 문장을 광고 어투로 깎지 않는다', () => {
  it('"공개한 뒤" · "그래서" · "필수적" 은 AI 클리셰 감점이 아니다', () => {
    const ctr = scoreTitleForHomefeed('영상이 공개한 뒤 그래서 팬들이 놀랐다').breakdown;
    expect(ctr['AI 클리셰 감점']).toBeUndefined();
    expect(scoreNeoHookTitle('영상이 공개된 뒤 그래서 팬들이 놀랐다').clicheHits).toEqual([]);
    expect(scoreNeoHookTitle('필수적으로 거쳐야 하는 단계가 있었다').clicheHits).toEqual([]);
  });

  it('"전격 공개" · "대공개" · "공개!" 같은 광고 어투는 그대로 감점이다', () => {
    for (const title of ['신제품 전격 공개 소식에 팬들이 반응했다', '겨울 신상 대공개 현장에서 벌어진 일', '새 앨범 티저 공개! 팬들이 반응했다']) {
      expect(scoreTitleForHomefeed(title).breakdown['AI 클리셰 감점'], title).toBeLessThan(0);
      expect(scoreNeoHookTitle(title).clicheHits.length, title).toBeGreaterThan(0);
    }
  });

  it('"충격 · 대박 · 실화 · 난리" 는 그대로 감점이다', () => {
    expect(scoreTitleForHomefeed('대박 소식에 난리가 났다').breakdown['AI 클리셰 감점']).toBeLessThan(0);
    expect(scoreNeoHookTitle('충격 실화 대박 난리').clicheHits).toEqual(expect.arrayContaining(['충격', '실화', '대박', '난리']));
  });

  it('근거 있는 "반전" 끊어 읽기는 감점하지 않고, 장치 없는 "반전" 은 감점한다', () => {
    const hooked = evaluateTitleQuality('"한 경기도 못 던진 금메달"…3년 전 마운드에 못 섰던 곽빈, 이번엔 결승 반전', '곽빈', 'homefeed').issues;
    const bare = evaluateTitleQuality('곽빈 결승 선발 소식에 반전이 이어졌다', '곽빈', 'homefeed').issues;
    expect(hooked).not.toContain('홈판: 뻔한 AI티 표현');
    expect(bare).toContain('홈판: 뻔한 AI티 표현');
  });
});
