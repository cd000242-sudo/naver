// A finished homefeed article gets its title from a contest: two writers, three readers, two checks against the article: the facts and the order of events (2026-12-27).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { HarmonyPacket } from '../content/agentHarmony/harmonyPacketTypes';
import { CONTEST_EXAMPLES, ROSE_TITLES } from '../content/titleContest/contestExamples';
import { followContestTitle, groundTitle } from '../content/titleContest/contestGround';
import { DIRECTION_COUNT, buildCheckPrompt, buildOrderPrompt, buildTitleWriterPrompt, buildVotePrompt, parseCheck, parseOrderCheck, parseVote, parseWrittenTitles, shuffled } from '../content/titleContest/contestPrompts';
import { BODY, content, CURRENT, FOURTH, GOOD, orders, play, reader, SECOND, THIRD, WRONG, type Script } from './helpers/titleContestPlay';

describe('제목 겨루기', () => {
  it('맨 앞에 선 제목이라도 글과 어긋나면 빼고, 다음 제목을 쓴다', async () => {
    const { asked, logs, result } = play();
    const { status, content: next, ground } = await result;
    expect(status).toBe('changed');
    expect(next.selectedTitle).toBe(GOOD);
    expect(asked).toEqual(['write', 'write', 'write', 'vote', 'vote', 'vote', 'check', 'order', 'blind', 'blind', 'blind', 'order', 'compare']);
    expect(next.titleCandidates?.[0]?.text).toBe(GOOD);
    expect(next.titleAlternatives).toEqual([SECOND, THIRD, FOURTH, CURRENT, '예전 후보 제목은 그대로 남아야 한다']);
    expect(ground?.body.join(' ')).toContain('900만원');
    expect(logs.join('\n')).toContain('글과 맞지 않아 뺌');
    expect(content.selectedTitle).toBe(CURRENT);
  });

  it('사실은 맞아도 때나 앞뒤가 어긋나면 빼고, 그 답을 못 받으면 지금 제목을 지킨다', async () => {
    const { logs, result } = play({ events: (prompt) => orders(prompt, [GOOD]) });
    await expect(result).resolves.toMatchObject({ status: 'changed', content: { selectedTitle: SECOND } });
    expect(logs.join('\n')).toContain(`때나 앞뒤가 맞지 않아 뺌 — "${GOOD}"`);
    await expect(play({ events: () => '' }).result).resolves.toMatchObject({ status: 'kept', content: { selectedTitle: CURRENT } });
  });

  it('지금 제목이 맨 앞이면 그대로 둔다', async () => {
    const { result } = play({ wanted: [CURRENT, GOOD, SECOND] });
    await expect(result).resolves.toMatchObject({ status: 'kept', content: { selectedTitle: CURRENT } });
  });

  it('글에 없는 숫자나 말이 든 제목은 겨루기에 들어가지 못한다', async () => {
    const strange = '3천만원에 산 주식이 지금 900만원.. 78세 김두팔이';
    const quoted = '"그때 팔았으면 후회했죠" 40만원 주식을 묻어 둔 김두팔';
    const { result } = play({ lists: [[strange, quoted, GOOD, SECOND], [THIRD, FOURTH]], wanted: [strange, quoted, GOOD] });
    expect((await result).content.selectedTitle).toBe(GOOD);
  });

  it.each([
    ['차례를 못 읽으면', { vote: () => '잘 모르겠습니다' }],
    ['글과 맞는지 답이 없으면', { check: () => '' }],
    ['쓸 만한 제목이 모자라면', { lists: [[GOOD], []] }],
  ] as const)('%s 지금 제목을 지킨다', async (_name, script) => {
    const { result } = play(script as Script);
    expect((await result).content).toBe(content);
  });

  it('한 번의 실패는 한 사람 몫만 잃는다', async () => {
    let votes = 0;
    const { result } = play({ vote: (prompt) => { votes += 1; if (votes === 1) throw new Error('끊김'); return reader(prompt, [GOOD, SECOND]); } });
    expect((await result).content.selectedTitle).toBe(GOOD);
  });

  it('정해 둔 제목, 다른 모드, 재 보지 않은 엔진, 남은 시간이 없을 때는 부르지 않는다', async () => {
    for (const extra of [{ titleLocked: true }, { mode: 'seo' }, { provider: 'claude' }, { provider: 'openai' }, { provider: 'agent-gemini' }, { timeoutMs: null }, { env: { BLN_TITLE_CONTEST: '0' } }]) {
      const { asked, result } = play({}, extra);
      expect((await result).status, JSON.stringify(extra)).toBe('skipped');
      expect(asked).toEqual([]);
    }
  });

  it('재 본 구독 엔진에서는 겨룬다', async () => {
    for (const provider of ['agent-claude', 'agent-codex']) {
      const { result } = play({}, { provider });
      expect((await result).content.selectedTitle, provider).toBe(GOOD);
    }
  });

  it('검색 노출도 켠 글은 주인공 이름이 빠진 제목을 쓰지 않는다', async () => {
    const nameless = '40만원에 산 주식이 지금 900만원인데 비밀번호를 모르는 78세';
    const { result } = play({ lists: [[nameless, GOOD, SECOND], [THIRD, FOURTH]], wanted: [nameless, SECOND] }, { searched: true });
    expect((await result).content.selectedTitle).toBe(SECOND);
  });

  it('글쓰기 길에서 편집장 다음에 실제로 불린다', () => {
    const code = readFileSync(new URL('../contentGenerator.ts', import.meta.url), 'utf8');
    expect(code.indexOf('await runTitleContest(')).toBeGreaterThan(code.indexOf('await runDeskEdit('));
    expect(code.indexOf('await runTitleContest(')).toBeLessThan(code.indexOf('await runSeoSkillReview('));
    expect(code).toContain('followContestTitle(packet');
  });
});

describe('제목 겨루기의 물음과 답 읽기', () => {
  it('세 방향이 서로 다르고, 글과 이미 뜬 제목을 함께 보여 준다', () => {
    const prompts = Array.from({ length: DIRECTION_COUNT }, (_v, direction) => buildTitleWriterPrompt({ direction, article: BODY, keyword: '김두팔 주식', rivals: ['가나다라 제목', '마바사아 제목', '자차카타 제목'] }));
    expect(new Set(prompts).size).toBe(3);
    // 2026-12-31 owner: take a side and be ready to be scolded for it; the facts and the person stay out of reach.
    expect(prompts[2]).toContain('욕먹을 각오로'); expect(prompts[2]).toContain('사실은 신문처럼 지킨다');
    for (const prompt of prompts) expect(prompt).toContain('나무라는 것은 한 일까지다');
    for (const prompt of prompts) expect(prompt).toContain('2. 때와 앞뒤가 맞는다.');
    for (const prompt of prompts) { expect(prompt).toContain('그냥 잊고 살았어요'); expect(prompt).toContain('- 자차카타 제목'); }
    expect(buildTitleWriterPrompt({ direction: 0, article: BODY, keyword: '', rivals: ['하나뿐'] })).not.toContain('하나뿐');
  });

  it('찾은 사실은 제목으로 읽지 않고, 겹화살괄호나 굵은 글씨는 벗긴다', () => {
    expect(parseWrittenTitles(`1. 사실 하나를 적어 둔 줄은 제목이 아니다\n[제목]\n1. **${GOOD}**\n2) 「${SECOND}」\n3. 짧다`)).toEqual([GOOD, SECOND]);
    // 2026-12-28: one writer noted the direction after its title.
    expect(parseWrittenTitles(`[제목]\n1. ${GOOD} *(처지)*\n2. ${THIRD} (진짜 말)\n3. ${FOURTH} (후배도 웃었다)`)).toEqual([GOOD, THIRD, `${FOURTH} (후배도 웃었다)`]);
  });

  it('차례는 절반도 못 매기면 버린다', () => {
    expect(parseVote('묶음 1: 3, 1, 2', 3)).toEqual([2, 0, 1]);
    expect(parseVote('3,3,9,1', 4)).toEqual([2, 0]);
    expect(parseVote('2', 5)).toEqual([]);
  });

  it('맞다는 답이 줄지어 와도 하나도 놓치지 않는다', () => {
    const read = parseCheck('1: O\n2: O\n3: X 다른 사람의 일로 읽힘\n4. ○\n**5**: X');
    expect([0, 1, 2, 3, 4].map((i) => read.get(i)?.ok)).toEqual([true, true, false, true, false]);
    expect(read.get(2)?.why).toBe('다른 사람의 일로 읽힘');
    expect(parseCheck('모두 괜찮습니다').size).toBe(0);
    expect(buildCheckPrompt(BODY, [GOOD])).toContain(`1. ${GOOD}`);
    expect(buildOrderPrompt(BODY, [GOOD])).toMatch(/^때: [\s\S]*^까닭: [\s\S]*^임자: [\s\S]*^소식: /mu);
  });

  it('앞뒤를 본 답은 줄 끝에서 읽고, 차례를 적은 줄은 답으로 읽지 않는다', () => {
    const read = parseOrderCheck('차례: 2009년 삼 → 오름\n1. (40만원이 900만원이 됐다) → O\n2. (지금 막 샀다) → **X** 때\n3) (누구 말인지 모르겠다) → X 임자\n4. 답을 못 함');
    expect([0, 1, 2, 3].map((i) => read.get(i)?.ok)).toEqual([true, false, false, undefined]);
    expect(read.get(1)?.why).toBe('때 (지금 막 샀다)');
  });

  it('보기는 지어낸 것이고, 묶음마다 뜬 것 하나에 안 뜬 것 넷이다', () => {
    expect(CONTEST_EXAMPLES).toHaveLength(36);
    for (const { rose, stayed } of CONTEST_EXAMPLES) { expect(rose.length).toBeGreaterThan(8); expect(stayed).toHaveLength(4); }
    expect(new Set(ROSE_TITLES).size).toBe(ROSE_TITLES.length);
    expect(buildVotePrompt([GOOD, SECOND]).length).toBeLessThan(9_000);
  });

  it('섞는 차례는 같은 글이면 같고, 글이나 회차가 다르면 다르다', () => {
    const items = Array.from({ length: 12 }, (_v, i) => i);
    expect(shuffled(items, 'a|0')).toEqual(shuffled(items, 'a|0'));
    expect(shuffled(items, 'a|0')).not.toEqual(shuffled(items, 'a|1'));
    expect([...shuffled(items, 'a|2')].sort((a, b) => a - b)).toEqual(items);
  });
});

describe('제목이 딛고 선 줄', () => {
  it('숫자와 따옴표 안의 말은 글과 자료 양쪽에 있어야 한다', () => {
    expect(groundTitle(GOOD, BODY, BODY)).not.toBeNull();
    expect(groundTitle(GOOD, '자료에는 40만원 이야기만 있습니다', BODY)).toBeNull();
    expect(groundTitle('"없는 말입니다" 김두팔이 한 이야기', BODY, BODY)).toBeNull();
    expect(groundTitle('계좌 비밀번호도 모르고 살아온 김두팔', BODY, BODY)).toEqual({ source: [], body: [] });
  });

  it('자료가 아주 긴 한 줄이어도 그 안의 말과 숫자를 찾는다', () => {
    const endless = `${'다른 이야기가 길게 이어진다. '.repeat(60)}${BODY.replace(/\n/gu, ' ')}${' 뒤에도 이야기가 이어진다.'.repeat(60)}`;
    for (const title of [GOOD, SECOND]) {
      const ground = groundTitle(title, endless, BODY);
      expect(ground, title).not.toBeNull();
      for (const piece of ground?.source ?? []) { expect(piece.length).toBeLessThanOrEqual(400); expect(endless).toContain(piece); }
    }
  });

  it('두 날짜로 셈한 "2주 뒤"는 글에만 있어도 되지만, 돈과 사람 말은 안 된다', () => {
    const article = `${BODY}\n그러고 2주 뒤에 5만원을 더 샀어요. "이제는 팔 거예요"라고도 했고요.`;
    expect(groundTitle('2주 뒤에 주식을 더 샀다는 78세 김두팔', BODY, article)).not.toBeNull();
    expect(groundTitle('5만원을 더 샀다는 78세 김두팔 이야기', BODY, article)).toBeNull();
    expect(groundTitle('"이제는 팔 거예요" 김두팔이 바꾼 마음', BODY, article)).toBeNull();
    expect(groundTitle('3주 뒤에 주식을 더 샀다는 78세 김두팔', BODY, article)).toBeNull();
  });

  it('세션의 제목 기록도 새 제목과 그 줄로 바뀐다', () => {
    const packet = { titles: { chosenId: 'c1', candidates: [{ id: 'c1', title: CURRENT, sourceAnchors: ['옛 근거 줄'], bodyAnchors: ['옛 본문 줄'] }, { id: 'c2', title: '다른 후보', sourceAnchors: ['그대로'], bodyAnchors: ['그대로'] }] }, payoff: { answerSentence: '한참 웃기만 했어요.' } } as unknown as HarmonyPacket;
    const ground = groundTitle(GOOD, BODY, BODY);
    const next = followContestTitle(packet, CURRENT, GOOD, ground ?? { source: [], body: [] });
    expect(next.titles.candidates[0].title).toBe(GOOD);
    expect(next.titles.candidates[0].sourceAnchors.at(-1)).toBe('옛 근거 줄');
    expect(next.titles.candidates[0].bodyAnchors.join(' ')).toContain('900만원');
    expect(next.titles.candidates[1]).toEqual(packet.titles.candidates[1]);
  });
});
