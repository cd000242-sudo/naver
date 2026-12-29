// One article = one shape out of a different hand of cards (2026-12-26): ten posts of one blog must not read like one form.
import { describe, expect, it } from 'vitest';
import { buildCompactPrompt } from '../content/compactPrompt/buildCompactPrompt';
import { COMPACT_FACT_RULES, COMPACT_SHOPPING_LAW_RULES } from '../content/compactPrompt/compactFactRules';
import { buildShapeBlock } from '../content/compactPrompt/compactShapes';
import { COMPACT_HOMEFEED_RULES, COMPACT_SHOPPING_RULES } from '../content/compactPrompt/compactVoiceRules';
import { buildDeskPrompt } from '../content/deskEdit/deskPrompt';
import { splitPromptByMarker } from '../promptSplitter';

const now = new Date(2026, 11, 26);
const first = (block: string): string => block.split('\n').find((line) => line.startsWith('①')) ?? '';

describe('이번 글의 짜임', () => {
  it('같은 글이면 같은 패, 다른 글이면 다른 패가 나온다', () => {
    expect(buildShapeBlock('affiliate', '커플 잠옷')).toBe(buildShapeBlock('affiliate', '커플 잠옷'));
    const words = ['커플 잠옷', '후드 재킷', '와이퍼', '공기압 주입기', '점프스타터', '가습기', '텀블러', '차량용 충전기', '무선 청소기', '전기요'];
    for (const mode of ['affiliate', 'homefeed'] as const) {
      const firsts = new Set(words.map((word) => first(buildShapeBlock(mode, word))));
      expect(firsts.size).toBeGreaterThanOrEqual(4);
    }
  });

  it('짜임 셋, 여는 법 셋, 맺는 법 셋을 주고 고르는 건 글쓴이에게 맡긴다', () => {
    const block = buildShapeBlock('homefeed', '허경환 결혼');
    expect(block.match(/^[①②③] /gmu)).toHaveLength(3);
    for (const name of ['여는 법: ', '맺는 법: ']) expect(block.split('\n').find((line) => line.startsWith(name))?.split(' / ')).toHaveLength(3);
    expect(block).toContain('재료에 제일 잘 맞는 것');
    expect(block).toContain('셋 다 안 맞으면 네가 짠다');
    expect(block).toContain('사고, 사건, 죽음 이야기면');
    expect(buildShapeBlock('affiliate', '잠옷')).not.toContain('죽음');
    expect(block).not.toContain('골라 주는 말');
    expect(buildShapeBlock('affiliate', '잠옷')).toMatch(/\n골라 주는 말: [^\n]+ \/ [^\n]+ \/ /);
    expect(block).not.toContain('값을 말하는 결');
  });

  it('값 이야기는 글마다 다른 말로, 옵션에 따라 다를 수 있다는 뜻은 늘 남긴다', () => {
    const words = ['커플 잠옷', '후드 재킷', '와이퍼', '공기압 주입기', '점프스타터', '가습기', '텀블러', '전기요'];
    const lines = words.map((word) => buildShapeBlock('affiliate', word).split('\n').find((line) => line.startsWith('값을 말하는 결: ')) ?? '');
    expect(new Set(lines).size).toBeGreaterThanOrEqual(3);
    for (const line of lines) expect(line).toMatch(/○.*(?:고르|담는|옵션).*수 있/u);
  });

  it('요약표가 있으면 값은 표에 적고, 본문에서 같은 값 문장을 되풀이하게 하지 않는다', () => {
    const make = (summaryTable: boolean) => splitPromptByMarker(buildCompactPrompt({ mode: 'affiliate', rawText: '자료', keyword: '잠옷', now, summaryTable })).user;
    expect(make(true)).toContain('값은 요약표에 적는다');
    expect(make(true)).not.toContain('값을 말하는 결: ');
    expect(make(false)).toContain('값을 말하는 결: ');
    expect(make(false)).not.toContain('값은 요약표에 적는다');
  });

  it('글마다 같은 말이 새어 나오게 하던 문구를 카드와 규칙에서 뺐다 (눈가림 심사 1226)', () => {
    for (const seed of ['가', '나', '다', '라', '마', '바', '사', '아']) expect(buildShapeBlock('affiliate', seed)).not.toMatch(/딱 맞는지|딱인/);
    expect(COMPACT_SHOPPING_RULES).not.toMatch(/솔직하게 (?:정리|말한)/);
    expect(COMPACT_SHOPPING_RULES).toContain('파는 글마다 나오는 말');
    expect(COMPACT_FACT_RULES).toContain('어디서 읽었는지');
    expect(COMPACT_FACT_RULES).not.toContain('글 전체에 한 번이면 된다');
  });

  // [2026-12-29] "낮춰 말한다" had become "~할 수 있어요" in every paragraph; one buyer's word is now said as "~대요" (deskShopTells.test.ts).
  it('한 사람 말은 빼지 않고 짧게 말하게 하고, "~다는 분이 있었어요"를 예시로 주지 않는다 (쇼핑 5편에 15번 나왔다, 1226)', () => {
    const desk = buildDeskPrompt({ mode: 'affiliate', article: '좋다는 분이 있었어요\n편하다는 분도 있었어요\n가볍다는 말도 있었어요', material: '자료', today: '2026년 12월 26일' });
    expect(COMPACT_SHOPPING_RULES).toContain('빼지 말고 "~대요"로 짧게 말한다');
    expect(COMPACT_SHOPPING_RULES).not.toContain('"그런 분도 있었어요"로 남긴다');
    expect(desk).not.toContain('"~다는 분이 있었어요"로 적어도 된다');
    expect(desk).toContain('한 사람 것이면 "~대요"로 짧게 말한다');
    expect(desk).toContain('제목과 첫 덩어리는 글자 그대로 읽어 본다');
    expect(desk).toContain('확인하라고 시키지 않는다');
    expect(COMPACT_FACT_RULES).toContain('하나만 골라 쓴다');
  });

  it('지시문 앞부분(모든 글이 같은 곳)이 아니라 이 글 쪽에 실린다', () => {
    const make = (keyword: string) => splitPromptByMarker(buildCompactPrompt({ mode: 'affiliate', rawText: '자료', keyword, now }));
    expect(make('잠옷').system).toBe(make('재킷').system);
    expect(make('잠옷').user).toContain('[이번 글의 짜임');
  });

  it('쇼핑 글에 소제목 순서를 하나로 못 박지 않는다', () => {
    expect(COMPACT_SHOPPING_RULES).not.toContain('[순서 —');
    expect(COMPACT_SHOPPING_RULES).toContain('어디에 넣을지는 네가 정하고');
    expect(COMPACT_SHOPPING_RULES).toContain('계절 이야기로 소제목 하나를 따로 세우지 않는다');
  });

  it('홈판 글을 질문으로만 끝내게 하지 않고, 의견을 한 덩어리로 끼우지 않게 한다', () => {
    expect(COMPACT_HOMEFEED_RULES).not.toContain('- 끝: 읽은 사람이 한마디로 답할 수 있는 질문 하나');
    expect(COMPACT_HOMEFEED_RULES).toContain('의견 덩어리는 만들지 않는다');
    expect(COMPACT_HOMEFEED_RULES).toContain('질문으로 맺는 것은 정말 묻고 싶을 때만');
  });

  it('남은 소식을 뒤에 붙이지 않고, 안 정해졌다는 말을 의무처럼 넣지 않는다 (눈가림 심사 1226)', () => {
    for (const rule of ['안 쓰면 아쉬운 것까지 버려야', '뒤로 갈수록 세진다', '"덤으로 하나 더"라며 붙이지 않는다', '여운을 만들려고 한 줄 더 붙이지 않고', '의무처럼 붙이는 "아직 발표는 없습니다"는 뺀다']) expect(COMPACT_HOMEFEED_RULES).toContain(rule);
    for (const seed of ['가', '나', '다', '라', '마', '바']) expect(buildShapeBlock('homefeed', seed)).not.toContain('덤처럼');
  });

  it('쇼핑 제목은 설명문 하나가 아니라 서로 다른 길 셋으로 쓴다', () => {
    expect(COMPACT_SHOPPING_RULES).toContain('설명문은 아무도 누르지 않는다');
    expect(COMPACT_SHOPPING_RULES).toContain('대신 권하는 옵션에 달린 나쁜 평도 똑같이 말한다');
    expect(COMPACT_SHOPPING_RULES).toContain('아직 안 겪고 쓴 글이 많으면');
    expect(COMPACT_SHOPPING_LAW_RULES).toContain('수수료나 협찬을 받은 글이라는 이야기도 본문에 쓰지 않고');
  });
});
