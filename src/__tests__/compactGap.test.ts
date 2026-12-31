import { describe, expect, it } from 'vitest';
import { buildCompactPrompt } from '../content/compactPrompt/buildCompactPrompt';
import { takeAngleNotes } from '../content/compactPrompt/compactAngleRules';
import { buildTitleShapeBlock, isWornTitle } from '../content/compactPrompt/compactTitleShape';
import { buildShapeBlock } from '../content/compactPrompt/compactShapes';
import { COMPACT_HOMEFEED_RULES } from '../content/compactPrompt/compactVoiceRules';
import { buildUsedAnglesBlock, collectedTitles } from '../content/compactPrompt/compactUsedAngles';

const RAW = [
  '[최신성 규칙]', '- 기준일: 2026-12-21', '',
  '[자료 S01]', '제목: 허경환, 결혼·임신 깜짝 발표…예비 신부는 비연예인', '출처: 네이버 뉴스', '21일 손편지를 올렸다.', '',
  '[자료 S02]', '제목: 허경환, 결혼·임신 깜짝 발표… 예비 신부는 비연예인 - 연합뉴스', '출처: 연합뉴스', '같은 기사', '',
  '[자료 S03]', '제목: 허경환 “양상국보다 먼저 결혼하면 혜택있냐” 2주 전 발언', '출처: 네이버 뉴스', '',
  '[2026-12-20 작성 · 이번 달]', '【무당이 새신랑 기운 느껴진다고 했던 그날】', '본문',
].join('\n');

describe('남들이 이미 쓴 제목', () => {
  it('자료의 제목을 한 목록으로 모으고, 같은 기사 제목은 한 번만 적는다', () => {
    expect(collectedTitles(RAW)).toEqual([
      '허경환, 결혼·임신 깜짝 발표…예비 신부는 비연예인',
      '허경환 “양상국보다 먼저 결혼하면 혜택있냐” 2주 전 발언',
      '무당이 새신랑 기운 느껴진다고 했던 그날',
    ]);
  });

  it('제목이 하나뿐이거나 자료가 비면 목록을 붙이지 않는다', () => {
    expect(buildUsedAnglesBlock('제목: 허경환 결혼 발표 소식입니다')).toBe('');
    expect(buildUsedAnglesBlock(undefined)).toBe('');
  });

  it('홈판 지시문에는 목록과 각도 찾기가 들어가고, 쇼핑 지시문에는 들어가지 않는다', () => {
    const home = buildCompactPrompt({ mode: 'homefeed', rawText: RAW, keyword: '허경환' });
    const shop = buildCompactPrompt({ mode: 'affiliate', rawText: RAW, keyword: '잠옷' });
    for (const text of ['[남들이 이미 쓴 제목', '[각도 찾기', '"angles":', '[이번 글의 제목 꼴']) {
      expect(home).toContain(text);
      expect(shop).not.toContain(text);
    }
  });

  it('사람이 정한 제목이 있으면 제목 꼴을 권하지 않는다', () => {
    expect(buildCompactPrompt({ mode: 'homefeed', rawText: RAW, keyword: '허경환', confirmedTitle: '내가 정한 제목' })).not.toContain('[이번 글의 제목 꼴');
  });
});

describe('각도 메모', () => {
  it('기록에는 남기고 글에서는 뺀다', () => {
    const draft = { angles: [{ from: '옆 사람', fact: '하하는 안 믿었다', used: '안 나옴' }, { from: '' }], selectedTitle: '제목' };
    const { article, notes } = takeAngleNotes(draft);
    expect(article).toEqual({ selectedTitle: '제목' });
    expect(notes).toEqual(['옆 사람 — 하하는 안 믿었다 (안 나옴)']);
    expect(draft.angles).toHaveLength(2);
  });

  it('메모가 없거나 이상해도 글은 그대로다', () => {
    const plain = { selectedTitle: '제목' };
    expect(takeAngleNotes(plain).article).toBe(plain);
    expect(takeAngleNotes(null)).toEqual({ article: null, notes: [] });
    expect(takeAngleNotes({ angles: '글자', title: 'a' })).toEqual({ article: { title: 'a' }, notes: [] });
  });
});

describe('제목 꼴', () => {
  const seeds = Array.from({ length: 200 }, (_unused, index) => `글 ${index}`);
  const SPOKEN = '양상국이 묻자 허경환이 답했다. "있어, 왜 그렇게 물어보는데"';
  const cardsOf = (block: string) => block.split('\n').filter((line) => /^[①②③]/u.test(line));

  it('자료에 사람이 한 말이 있으면 따옴표 꼴이 늘 첫 후보다', () => {
    for (const seed of seeds) {
      const cards = cardsOf(buildTitleShapeBlock(seed, SPOKEN));
      expect(cards).toHaveLength(3);
      expect(cards[0]).toContain('그 사람이 한 말을 큰따옴표로');
    }
  });

  it('사람이 한 말이 없는 자료에는 따옴표 꼴을 내지 않는다', () => {
    for (const seed of seeds) expect(cardsOf(buildTitleShapeBlock(seed, '10월 판매량은 2037대다.')).join('')).not.toContain('큰따옴표로');
  });

  it('최근 제목이 따옴표투성이면 다른 꼴로 돌린다', () => {
    const recent = '- "하나" 말한 사람 / 첫 줄\n- "둘" 말한 사람 / 첫 줄\n- "셋" 말한 사람 / 첫 줄';
    expect(cardsOf(buildTitleShapeBlock('글', SPOKEN, recent)).join('')).not.toContain('큰따옴표로');
  });

  it('내 목소리로 말하는 꼴이 글마다 하나씩은 있고, 나머지 꼴은 돌아간다', () => {
    const hands = seeds.map((seed) => cardsOf(buildTitleShapeBlock(seed, SPOKEN)).map((card) => card.slice(2)));
    expect(new Set(hands.map((hand) => hand[1])).size).toBe(4);
    for (const hand of hands) expect(hand[1]).toMatch(/혼잣말|나무란다|잘라 말한다|처지를 넣어/);
    expect(new Set(hands.map((hand) => hand[2])).size).toBeGreaterThanOrEqual(5);
    // No quotation in the material: the voice card comes first instead of the quote card.
    for (const seed of seeds) expect(cardsOf(buildTitleShapeBlock(seed, '따옴표가 없는 자료'))[0]).toMatch(/혼잣말|나무란다|잘라 말한다|처지를 넣어/);
  });

  it('심사에서 기계가 쓴 제목으로 뽑힌 꼴을 알아본다', () => {
    for (const title of [
      '5,190만원이라던 기아 EV7…정작 기아는 이름도 정한 적이 없었다', '선발로 내보냈더니 벌어진 일', '렉스턴 스포츠 & 칸에 생긴 일', '두 번째 MVP 받은 날 꼽은 상은 따로 있었다',
      '수비상까지 받아 놓고 3루를 떠난다니', '또다시 불거진 폭락설의 정체', '일본 팬들이 다시 열광하는 이유',
    ]) expect(isWornTitle(title), title).toBe(true);
    for (const title of [
      '사람들이 못 알아볼까 봐 눈가 까맣게 칠하고 제아 집에 온 브아걸 가인', "'정경호 아버지' 정을영 PD, 박정수와 25년 사실혼 끝에 웨딩드레스 입었다",
      '200만원에 산 코인, 올해 안 팔고 내년에 팔면 세금 얼마 나와?', '"있어, 왜?" 결혼 발표 2주 전 만나는 여자 없냐는 양상국한테 되물은 허경환',
    ]) expect(isWornTitle(title), title).toBe(false);
  });
});

describe('글마다 다른 웃음과 소제목 결', () => {
  const seeds = Array.from({ length: 120 }, (_unused, index) => `글 ${index}`);
  const line = (seed: string, head: string) => buildShapeBlock('homefeed', seed).split('\n').find((row) => row.startsWith(head)) || '';

  it('홈판 글은 웃는 법과 소제목 결을 하나씩 받고, 여러 편이면 고루 갈린다', () => {
    for (const head of ['웃는 법:', '소제목 결:', '글쓴이의 결(글에는 적지 않는다):']) expect(new Set(seeds.map((seed) => line(seed, head))).size, head).toBeGreaterThanOrEqual(5);
    expect(buildShapeBlock('affiliate', '글')).not.toContain('웃는 법:');
  });

  it('의견을 "저는 ~ 편이에요" 한 덩어리로 넣으라고 시키지 않는다', () => {
    expect(COMPACT_HOMEFEED_RULES).toContain('의견 덩어리는 만들지 않는다');
    for (const seed of seeds) expect(line(seed, '글쓴이의 결(글에는 적지 않는다):')).not.toContain('대놓고 든다');
  });
});
