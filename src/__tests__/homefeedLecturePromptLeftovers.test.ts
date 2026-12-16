import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { selectDailyHomefeedTopics } from '../main/services/dailyHomefeedEditorial.js';
import type { SourceDocument } from '../content/sourceDocument.js';

/**
 * v2.11.419 — three instruction lines that still disagreed with the lectures after the 2026-12-02 re-audit.
 *   T11  1탄 54  "질문형 제목으로는 만들지 않는 겁니다" — base.prompt still listed "질문" among title options
 *   B2   1탄 74  "그다음이 지금 상태를 따로 묶어 주는 것" — the issue-story body order never asked for it
 *   S1·S2 1탄 143·151 "독자가 아는 숫자 옆에 밖에서 매긴 값" / "제품 스펙이 아니라 그 제품을 쓴 인물의 근황으로요"
 *         — the daily topic review rejected product material outright
 * Every addition is bounded by "only when the material has it": nothing here asks the model to invent.
 */
const read = (rel: string): string => readFileSync(new URL(`../prompts/${rel}`, import.meta.url), 'utf8');

describe('T11 — 홈판 제목은 질문형으로 만들지 않는다', () => {
  const base = read('homefeed/base.prompt');

  it('제목이 보여 줄 것 목록에 "질문"이 없다', () => {
    expect(base).not.toContain('이유, 질문 중 하나를 보여준다');
    expect(base).toContain('구체 상황, 차이, 기준, 이유 중 하나를 보여준다');
  });

  it('질문형 제목을 쓰지 말라고 적혀 있다', () => {
    expect(base).toContain('질문형 제목은 쓰지 않는다');
  });

  it('본문 안의 독자 질문 · 끝 질문 규칙은 그대로다', () => {
    expect(base).toContain('[질문 하한 — 필수]');
    // [2026-12-09 R16] 끝 질문은 여전히 하나이고, 이제는 둘 중 하나를 고르게 하는 질문이다(요약·교훈 없이).
    expect(base).toContain('둘 중 하나를 고르게 하는 질문 하나로 닫는다');
  });

  // [2026-12-08] 2,500 -> 3,000 with homefeedGuideV52Alignment (title "strongest hook" rule; no body rule was removed for it).
  // [2026-12-09] 3,000 -> 4,600: the R16 opening / structure / closing rules replaced the old ones in place (a net +1.5 KB).
  it('길이 예산(기준 15,727 + 4,600바이트) 안이다', () => {
    expect(Buffer.byteLength(base, 'utf8')).toBeLessThanOrEqual(15727 + 4600);
  });
});

describe('B2 — 이슈형 본문: 자료에 지금 상태가 있으면 따로 묶는다', () => {
  const issue = read('homefeed/issue-story.prompt');

  it('지금 상태를 소제목 하나로 묶으라는 줄이 있고, 자료에 있을 때만이다', () => {
    const line = issue.split('\n').find((text) => text.includes('지금 상태')) ?? '';
    expect(line).toContain('소제목 하나');
    expect(line).toMatch(/자료에 (?:있으면|없으면)/u);
    expect(line).toContain('만들지 않는다');
  });

  it('없는 모순을 만들지 말라는 줄은 그대로고 기본 전개 순서는 없다', () => {
    expect(issue).toContain('없는 모순을 만들어내지는 않는다');
    // [2026-12-09 R16] 기본 전개 순서 줄은 없앴다(기사 순서로 채우지 않는다).
    expect(issue).not.toContain('기본 전개 순서');
  });
});

describe('S1 · S2 — 매일 발행 소재 심사: 제품 소재도 인물의 근황 · 바깥의 값이 있으면 고를 수 있다', () => {
  const now = new Date('2026-10-20T09:00:00Z');
  const scene = '촬영하는 날이면 동료 배우가 직접 집 앞으로 데리러 왔다.';
  const gap = '당시 그는 정식 매니저가 아니라 같은 작품에 출연하는 배우였다.';
  const payoff = '두 사람의 인연은 극단 시절부터 30여 년 동안 이어졌다.';
  const doc: SourceDocument = {
    id: 'one', title: '배우의 촬영 이야기', url: 'https://news.example.com/one',
    body: `${scene} ${gap} ${payoff} ${'취재 자료의 문맥입니다. '.repeat(80)}`,
    sourceTier: 'NEWS', sourceType: 'news', dateStatus: 'KNOWN', pubDate: '2026-10-20',
  };
  const selected = { sourceId: 'D1', decision: 'select', reason: '동료와 매니저 역할의 대비를 실제 장면으로 설명할 수 있다.',
    angle: { scene, expectationGap: gap, visualHook: scene, bodyPayoff: payoff,
      targetReader: '배우의 작품 밖 관계가 궁금한 독자', readerQuestion: '같은 배우가 왜 매번 집 앞까지 왔을까?',
      whyCareNow: '오늘 공개한 촬영 일화에서 직업과 행동의 간극을 확인할 수 있다.', titleDirection: '집 앞까지 데리러 온 행동과 동료 관계를 대비한다.' } };

  it('심사 지시문에 두 각도가 들어 있고, 자료에 있을 때만이다', async () => {
    const complete = vi.fn(async (_prompt: string, _options?: unknown) => JSON.stringify({ reviews: [selected] }));
    await selectDailyHomefeedTopics([doc], { topic: '방송 이슈', complete, now });
    const prompt = complete.mock.calls[0][0] as string;
    expect(prompt).toContain('그 제품을 쓴 인물의 근황');
    expect(prompt).toContain('바깥에서 매긴 값');
    expect(prompt).toMatch(/자료에 있으면/u);
    // The rejection of plain announcements and the rule against inventing stay.
    expect(prompt).toContain('단순 신제품/행사 발표·홍보문');
    expect(prompt).toContain('없는 경험·반응·폭로·논란·정체·직접 인용을 만들지 않는다');
  });
});
