// A reader who sees nothing but the title says what it told them, and that is held against the article (2026-12-28).
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { buildBlindReadPrompt, buildMendPrompt, buildReadingPrompt, vetTitles } from '../content/titleContest/titleReading';
import { BODY, compared, CURRENT, FOURTH, GOOD, orders, play, SECOND, THIRD, verdicts, WRONG } from './helpers/titleContestPlay';

const MENDED = '2009년에 40만원어치 산 주식, 78세 김두팔은 지금도 계좌를 안 연다';

describe('제목만 본 사람이 알게 된 것', () => {
  it('글을 아는 눈은 넘긴 제목도, 제목만 본 사람이 잘못 알면 빼고 다음 제목을 쓴다', async () => {
    const { asked, logs, result } = play({ misread: [GOOD] });
    const { status, content: next } = await result;
    expect(status).toBe('changed');
    expect(next.selectedTitle).toBe(SECOND);
    expect(next.titleAlternatives).not.toContain(GOOD);
    expect(asked.filter((kind) => kind === 'blind')).toHaveLength(3);
    expect(logs.join('\n')).toContain('제목만 본 사람이 안 것이 글과 맞지 않아 뺌');
  });

  it('한 번 넘긴 제목도 맨 앞에 서면 한 번 더 보고, 그때 걸리면 뺀다', async () => {
    let looks = 0;
    const { logs, result } = play({ events: (prompt) => { looks += 1; return orders(prompt, looks === 1 ? [] : [GOOD]); } });
    await expect(result).resolves.toMatchObject({ status: 'changed', content: { selectedTitle: SECOND } });
    expect(looks).toBe(2);
    expect(logs.join('\n')).toContain(`한 번 더 보니 때나 앞뒤가 맞지 않아 뺌 — "${GOOD}"`);
  });

  it('셋이 다 두 번째 눈에 걸리면 다음 셋을 보고, 두 번째 답을 못 받으면 첫 확인대로 간다', async () => {
    let looks = 0;
    const next = play({ events: (prompt) => { looks += 1; return orders(prompt, looks === 1 ? [] : [GOOD, SECOND, THIRD]); } });
    expect((await next.result).content.selectedTitle).toBe(FOURTH);
    let silent = 0;
    const deaf = play({ events: (prompt) => { silent += 1; return silent === 1 ? orders(prompt, []) : ''; } });
    expect((await deaf.result).content.selectedTitle).toBe(GOOD);
  });

  it('제목은 한 번에 하나씩만 보여 준다: 나란히 보면 다른 제목이 이야기를 일러 준다', async () => {
    const seen: string[] = [];
    await play({ blind: (prompt) => { seen.push(prompt); return '소식: 모름'; } }).result;
    for (const prompt of seen) expect([GOOD, SECOND, THIRD, FOURTH, WRONG, CURRENT].filter((title) => prompt.includes(title))).toHaveLength(1);
    expect(seen.join('\n')).not.toContain('비밀번호도 몰랐다고');
  });

  it('앞선 제목이 모두 잘못 읽히면 무엇을 잘못 알았는지 보여 주고 고쳐 지은 것을 쓴다', async () => {
    const { asked, logs, result } = play({ misread: [GOOD, SECOND, THIRD, FOURTH, CURRENT], mended: [MENDED] });
    const { status, content: next, ground } = await result;
    expect(status).toBe('changed');
    expect(next.selectedTitle).toBe(MENDED);
    expect(ground?.body.join(' ')).toContain('40만원');
    expect(asked.filter((kind) => kind === 'mend')).toHaveLength(1);
    expect(logs.join('\n')).toContain('고쳐 짓는 중');
  });

  it('고쳐 지어도 안 되면 한 번으로 그치고 지금 제목을 지킨다', async () => {
    const { asked, result } = play({ misread: [GOOD, SECOND, THIRD, FOURTH, CURRENT, MENDED], mended: [MENDED] });
    await expect(result).resolves.toMatchObject({ status: 'kept', content: { selectedTitle: CURRENT } });
    expect(asked.filter((kind) => kind === 'mend')).toHaveLength(1);
  });

  it('새 제목이 모자라면 지금 제목부터 확인하고, 잘못 읽히면 맞는 새 제목을 쓴다', async () => {
    const wrong = play({ lists: [[GOOD], []], bad: [], misread: [CURRENT] });
    expect((await wrong.result).content.selectedTitle).toBe(GOOD);
    const fine = play({ lists: [[GOOD], []], bad: [] });
    expect((await fine.result).status).toBe('kept');
    for (const { asked } of [wrong, fine]) expect(asked).not.toContain('vote');
    const none = play({ lists: [[], []] });
    expect((await none.result).status).toBe('kept');
    expect(none.asked).toEqual(['write', 'write', 'write']);
  });

  it('고쳐 지은 제목에도 글에 없는 숫자는 못 들어간다', async () => {
    const { result } = play({ misread: [GOOD, SECOND, THIRD, FOURTH, CURRENT], mended: ['3천만원어치 산 주식을 지금도 안 여는 78세 김두팔'] });
    await expect(result).resolves.toMatchObject({ status: 'kept', content: { selectedTitle: CURRENT } });
  });

  it('제목만 보고 읽는 답을 못 받으면 앞의 두 확인만으로 정한다', async () => {
    const { logs, result } = play({ blind: () => '' });
    await expect(result).resolves.toMatchObject({ status: 'changed', content: { selectedTitle: GOOD } });
    expect(logs.join('\n')).toContain('답을 못 받음');
  });

  it('제목만 읽는 일은 가벼운 모델에 맡기고, 그 모델이 없으면 고른 모델이 읽는다', async () => {
    const light = vi.fn(async () => '소식: 주식이 올랐다');
    const { asked, result } = play({}, { resolveReader: async () => light });
    await expect(result).resolves.toMatchObject({ content: { selectedTitle: GOOD } });
    expect(light).toHaveBeenCalledTimes(3);
    expect(asked).not.toContain('blind');
    const none = play({}, { resolveReader: async () => null });
    await none.result;
    expect(none.asked).toContain('blind');
  });
});

describe('제목 살피기', () => {
  const ask = (bad: readonly string[]) => async (prompt: string): Promise<string> => (prompt.includes('적어 두었다') ? compared(prompt, bad)
    : prompt.includes('[글 끝]') ? orders(prompt, []) : verdicts(prompt, []));
  const titles = [GOOD, SECOND, THIRD, FOURTH, CURRENT];
  const vet = (bad: readonly string[]) => vetTitles({ article: BODY, titles, ask: ask(bad), askReader: async () => '소식: 모름', log: () => undefined });

  it('앞의 셋 가운데 맞는 것이 있으면 거기서 멈추고, 안 읽은 것은 따로 돌려준다', async () => {
    await expect(vet([GOOD])).resolves.toMatchObject({ good: [SECOND, THIRD], unread: [FOURTH, CURRENT], misread: [{ title: GOOD }] });
  });

  it('앞의 셋이 다 틀리면 다음 셋까지 읽는다', async () => {
    await expect(vet([GOOD, SECOND, THIRD])).resolves.toMatchObject({ good: [FOURTH, CURRENT], unread: [] });
  });

  it('물음에는 제목만 넣고, 견줄 때는 글과 읽은 것을 나란히 넣는다', () => {
    expect(buildBlindReadPrompt(GOOD)).toMatch(/^소식: [\s\S]*^때: [\s\S]*^까닭: [\s\S]*^임자: /mu);
    const compare = buildReadingPrompt(BODY, [{ title: GOOD, reading: '소식: 주식이 올랐다' }]);
    expect(compare).toContain(`1. 제목: ${GOOD}\n소식: 주식이 올랐다`);
    expect(compare).toContain('그냥 잊고 살았어요');
    expect(buildMendPrompt('짓는 법', [{ title: GOOD, why: '때 (방금 산 줄 알았다)' }])).toContain(`- ${GOOD} — 때 (방금 산 줄 알았다)`);
  });

  it('글쓰기 길에서 가벼운 모델로 이어져 있다', () => {
    expect(readFileSync(new URL('../contentGenerator.ts', import.meta.url), 'utf8')).toContain("'title-reader', 'utility'");
  });
});
