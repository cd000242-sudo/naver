import { describe, it, expect } from 'vitest';
import { resolveHomefeedIssueHint } from '../content/homefeedIssueHint';
import { resolveCategory, HOMEFEED_ISSUE_STORY_CATEGORIES, isSportsHint } from '../promptLoader';

/**
 * [2026-09-17] 홈판 이슈 글에서 issue-story 골격이 조용히 빠지던 사고의 회귀 테스트.
 * 연예 이슈 자료인데 글 유형 미선택 → 'general' → 골격 미적용 → 설명형 제목·소제목 5개.
 */
const 연예이슈자료 = `
〈전현무계획4〉 촬영팀이 식당 오픈 전부터 대기했다는 목격담이 퍼졌다.
제작진은 사전 섭외나 상황 연출은 사실과 다르다고 밝혔다.
이 예능은 2024년 2월 첫 방송 이후 즉흥 탐방을 원칙으로 내세워 왔다.
시청률과 회차 구성에 대한 시청자 반응도 갈렸다.
`;

const 실용자료 = `
전기밥솥 내솥 코팅이 벗겨졌을 때 교체 비용과 자가 교체 방법을 정리했다.
내솥 규격은 모델명으로 확인해야 하고, 용량별로 가격이 다르다.
세척 시 금속 수세미를 쓰면 코팅이 빨리 상한다.
`;

describe('홈판 이슈 카테고리 보정', () => {
  it('글 유형 미선택 + 연예 이슈 자료면 연예로 보정한다', () => {
    const r = resolveHomefeedIssueHint('homefeed', undefined, true, 연예이슈자료);
    expect(r.upgraded).toBe(true);
    expect(r.hint).toBe('연예');
  });

  it('보정된 힌트는 실제로 issue-story 골격 게이트를 통과한다', () => {
    const r = resolveHomefeedIssueHint('homefeed', undefined, true, 연예이슈자료);
    expect(HOMEFEED_ISSUE_STORY_CATEGORIES.has(resolveCategory(r.hint))).toBe(true);
  });

  it('보정 전 상태는 골격 게이트를 통과하지 못한다 (사고 재현)', () => {
    expect(HOMEFEED_ISSUE_STORY_CATEGORIES.has(resolveCategory(undefined))).toBe(false);
  });

  it('정책·수사 자료면 사회로 보정한다', () => {
    const 사회자료 = `
      정부가 발표한 지원금 정책의 소득 기준을 두고 국회에서 법안 논의가 이어졌다.
      경찰은 관련 고발 건에 대해 수사에 착수했다고 밝혔다.
      금리와 세금 부담을 함께 봐야 한다는 지적도 나왔다.
    `;
    const r = resolveHomefeedIssueHint('homefeed', undefined, true, 사회자료);
    expect(r.upgraded).toBe(true);
    expect(r.hint).toBe('사회');
  });

  it('이미 고른 카테고리는 건드리지 않는다', () => {
    const r = resolveHomefeedIssueHint('homefeed', '맛집', false, 연예이슈자료);
    expect(r.upgraded).toBe(false);
    expect(r.hint).toBe('맛집');
  });

  it('실용 정보 자료는 보정하지 않는다', () => {
    const r = resolveHomefeedIssueHint('homefeed', undefined, true, 실용자료);
    expect(r.upgraded).toBe(false);
    expect(r.hint).toBeUndefined();
  });

  it('홈판이 아닌 모드는 보정하지 않는다', () => {
    const r = resolveHomefeedIssueHint('seo', undefined, true, 연예이슈자료);
    expect(r.upgraded).toBe(false);
  });

  it('자료가 너무 짧으면 판정을 보류한다', () => {
    const r = resolveHomefeedIssueHint('homefeed', undefined, true, '예능 논란');
    expect(r.upgraded).toBe(false);
  });
});

/**
 * [2026-12-08] 실제 저장 원문(generation-runs B-research-input) 발췌. 연예 · 스포츠 글이 "카테고리 미선택 → general" 로 떨어져
 * 이슈형 골격이 빠지던 사고. 앱이 원문 앞에 붙이는 안내문(세금 · 소속사 문구)도 실제처럼 그대로 넣었다.
 */
const 최신성안내 = '[최신성 규칙] - 연말정산/종합소득세 등 세금 관련 내용은 2025년 귀속 기준으로 작성하세요.';
const 출처안내 = "※ 아래 [자료 Sxx] 번호표는 내부 식별자다. '소속사 입장에 따르면', 'OO일보 보도에 따르면'처럼 그 자료의 기관/매체 이름을 그대로 쓴다.";
const 카리나 = '카리나 산타의상 예약판매\n크리스마스가 아직 한참 남았는데 벌써부터 연말 분위기를 제대로 살려준 연예인이 등장했어요. 바로 에스파 카리나인데요. 최근 팬미팅에서 선보인 빨간색 벨벳 산타 드레스가 화제를 모으면서 의상을 제작한 브랜드에서 일반 고객을 대상으로 예약판매까지 진행한다고 해요. 에스파 데뷔 6주년 기념 팬미팅이 열렸는데요.';
const 김도영 = `김도영 MVP 2회\n${최신성안내}\n- KIA 김도영은 정규시즌 MVP를 포함해 4관왕에 올랐고, 한화 허인서는 16년 만에 포수 신인왕으로 탄생했습니다. 역대 최연소 2회 최우수선수(MVP)를 수상한 김도영(23·KIA 타이거즈)이 KBO리그 대기록을 세운 날에도 새로운 도전을 이야기했다. 2026 신한은행 SOL KBO 시상식이 26일 열렸다.`;
const KBO시상식 = `2026 KBO 시상식\n${최신성안내}\n- 만 23세 1개월 24일의 나이로 이승엽이 보유하고 있던 최연소 2회 MVP 기록을 19일 앞당겼습니다. 허인서는 신인상 투표에서 136표 중 92표를 획득하며 생애 단 한 번뿐인 신인왕의 영예를 안았습니다. 2010년 양의지 이후 16년 만이자 KBO리그 역대 네 번째 포수 신인왕입니다.`;
const EV7 = `ev7 가격\n${최신성안내}\n【기아 신차 일정 공개! 스포티지 2027년·쏘렌토 2028년, EV7은 언제?】 요즘 SUV 구매를 고민하고 있다면 주목해 보세요. 구체적인 외관 디자인과 엔진 구성, 가격, 출시일은 아직 확정된 정보가 아닙니다. 업계에서는 EV7이라는 이름이 거론되고 있는데요. 국내 가격·주행거리 EV7 가격 가정 시작 가격 5,190만 원으로 가정 EV9 라이트 6,197만 원 EV9 롱레인지 6,642만 원.`;
const 알리광군제 = `알리 광군제 할인코드 소진됐을 때 다시 받는 방법 안내\n${최신성안내}\n- 겹치는 상한은 코드 1개 + 스토어 쿠폰 + 결제수단 할인 1개인데요. 결제수단 최소 결제액 즉시 할인 KB VISA $100~150 $22 우리 VISA $100 $20 알리익스프레스 11월 광군절 알리 광군제 프로모션 할인 페이지 바로가기 전상품 적용 가능 100,000원 이상 구매`;
const 기초연금 = '정부는 기초연금 수급 대상 선정 기준액을 올해 소득인정액 기준으로 조정했다. 국회 보건복지위원회는 지원금과 연금 개편 법안을 논의했고, 물가 상승률도 함께 반영하기로 했다.';
const 제주축제 = `제주 10월 가볼만한곳\n${출처안내}\n- 개막일인 23일 오후 6시 30분에는 메인무대에서 시니어모델 패션쇼를 시작으로 점등식과 빛 공연이 펼쳐진다. 제주특별자치도교육청 소속 오케스트라 예술인들이 무대에 올라 음악을 들려준다. 열린 관광 콘서트로 문을 연다. 제주목 관아는 9월 21일부터 10월 8일까지 무료로 개방한다.`;
const 드라마선수역 = `변우석 텐텐\n${출처안내}\n드라마 제작진은 촬영 현장에서 배우 변우석이 수영 선수 역을 맡았다고 밝혔다. 소속사는 방송 출연 계획을 설명했다.`;

describe('홈판 이슈 카테고리 보정 — 실제 원문 발췌 (2026-12-08)', () => {
  const run = (text: string) => resolveHomefeedIssueHint('homefeed', undefined, true, text);

  it('팬미팅 · 의상 이야기인 카리나 글은 연예로 보정한다 (예전엔 신호 1개로 general)', () => {
    expect(run(카리나)).toMatchObject({ upgraded: true, hint: '연예' });
  });

  it.each([['김도영 MVP 2회', 김도영], ['2026 KBO 시상식', KBO시상식]])('스포츠 글 "%s" 은 스포츠로 보정하고, 안내문의 세금 낱말이 있어도 스포츠가 이긴다', (_name, text) => {
    const r = run(text);
    expect(r).toMatchObject({ upgraded: true, hint: '스포츠' });
    expect(r.reason).toContain('스포츠');
  });

  it('스포츠 힌트는 이슈형 골격 게이트와 스포츠 프롬프트 게이트를 모두 통과한다', () => {
    const hint = run(김도영).hint;
    expect(HOMEFEED_ISSUE_STORY_CATEGORIES.has(resolveCategory(hint))).toBe(true);
    expect(isSportsHint(hint)).toBe(true);
  });

  it.each([['EV7 가격', EV7], ['알리 광군제', 알리광군제], ['제주 축제(무대 · 콘서트 낱말)', 제주축제], ['드라마 속 선수 역', 드라마선수역]])('"%s" 는 잘못 넘어가지 않는다', (name, text) => {
    const r = run(text);
    if (name === '드라마 속 선수 역') expect(r).toMatchObject({ upgraded: true, hint: '연예' });
    else expect(r).toMatchObject({ upgraded: false, hint: undefined });
  });

  it('기초연금 정책 글은 연예 · 스포츠로 가지 않고 지금처럼 사회로 남는다', () => {
    expect(run(기초연금)).toMatchObject({ upgraded: true, hint: '사회' });
  });

  it('사용자가 이미 고른 카테고리는 어떤 신호가 있어도 바뀌지 않는다', () => {
    expect(resolveHomefeedIssueHint('homefeed', '맛집', false, 김도영)).toMatchObject({ upgraded: false, hint: '맛집' });
    expect(resolveHomefeedIssueHint('homefeed', '연예', false, 김도영)).toMatchObject({ upgraded: false, hint: '연예' });
    expect(resolveHomefeedIssueHint('homefeed', '스포츠', false, 카리나)).toMatchObject({ upgraded: false, hint: '스포츠' });
    expect(resolveHomefeedIssueHint('seo', undefined, true, 김도영)).toMatchObject({ upgraded: false });
  });
});
