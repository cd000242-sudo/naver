// The finished article is read by people, what they still had to search for is looked up, and only mends that win a blind choice are used (2026-12-28).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { StructuredContent } from '../contentGenerator';
import { buildFactPrompt, parseFacts } from '../content/readerGate/gateFacts';
import { buildReaderPrompts, isGateMode, parseReaderNotes } from '../content/readerGate/gateReaders';
import { newIsFirst, parsePlaces, showPlaces } from '../content/readerGate/gateReferee';
import { runReaderGate, type ReaderGateInput } from '../content/readerGate/runReaderGate';

const DULL = '방송은 매주 월요일 밤 9시에 하고 모두 12부작이에요';
const HELD = '어머니는 논 한가운데서 한참을 웃으셨어요';
const BODY = `김두팔이 논에서 결혼식을 올렸다는 소식 들으셨나요
${DULL}
${HELD}
하객들은 볏짚을 깔고 앉아 국수를 먹었다고 해요
신랑은 장화를 신은 채로 입장했대요
비가 올까 봐 전날까지 마음을 졸였다고 하네요
저는 장화 신은 신랑이 제일 기억에 남아요`;
const MATERIAL = `${BODY}\n그날 새벽까지 비가 내렸지만 식이 시작되자 그쳤다. 김두팔은 여동생이 드레스를 직접 지었다고 말했다.`;
const EXTRA = '김두팔의 어머니는 이 논을 삼십 년 동안 직접 지어 왔다고 이웃이 전했다. 식이 끝난 뒤 하객 모두에게 햅쌀을 한 봉지씩 나눠 주었다고 한다.';
const content = { selectedTitle: '논에서 결혼한 김두팔이 장화를 신고 입장한 까닭', introduction: BODY, bodyPlain: BODY, headings: [], conclusion: '' } as unknown as StructuredContent;

const NOTES = `나감: ${DULL} | 편성표 같다\n붙듦: ${HELD} | 그림이 그려진다\n댓글: 없음 | 어머니 이야기가 더 듣고 싶었다\n남은 물음: 왜 하필 그 논이었는지 | 김두팔 결혼식 논`;
const block = (why: string, find: string, replace: string, proof = ''): string => `@@ ${why}\n<<<\n${find}\n===\n${replace}\n>>>${proof ? `\n근거: ${proof}` : ''}`;
const GOES = block('군더더기', DULL, '');
const TOUCHES_HELD = block('말맛', HELD, '어머니는 논에서 웃으셨어요');
const LOOKED_UP = block('알맹이', '하객들은 볏짚을 깔고 앉아 국수를 먹었다고 해요', '어머니가 삼십 년 동안 직접 지어 온 논이래요', '이 논을 삼십 년 동안 직접 지어 왔다고');
const INVENTED = block('알맹이', '신랑은 장화를 신은 채로 입장했대요', '신랑은 500만원짜리 장화를 신었대요', '없는 근거를 지어냈다');

type Kind = 'read' | 'mend' | 'fact' | 'choose';
const kindOf = (prompt: string): Kind => (prompt.includes('마지막으로 손보는 사람') ? 'mend' : prompt.includes('사실만 맞춰 보는 사람') ? 'fact' : prompt.includes('〔자리 1〕') ? 'choose' : 'read');
/** Chooses the wanted line whatever side it stands on. */
const chooser = (likes: (line: string) => boolean) => (prompt: string): string => [...prompt.matchAll(/〔자리 (\d+)〕\n가: ([\s\S]*?)\n나: ([\s\S]*?)\n〔자리/gu)]
  .map((m) => `자리 ${m[1]}: ${likes(m[2]) ? '가' : '나'} | 까닭`).join('\n');
const NEW_LINES = ['(이 줄 없이', '삼십 년', '어머니는 논에서'];
const likesNew = chooser((line) => NEW_LINES.some((text) => line.startsWith(text) || line.includes(text)));
const likesOld = chooser((line) => !NEW_LINES.some((text) => line.startsWith(text) || line.includes(text)));
const allRight = (prompt: string): string => [...prompt.matchAll(/^자리 (\d+)\n원래:/gmu)].map((m) => `자리 ${m[1]}: 맞음`).join('\n');

function play(answers: Partial<Record<Kind, (prompt: string, nth: number) => string>> = {}, extra: Partial<ReaderGateInput> = {}) {
  const asked: Kind[] = []; const logs: string[] = []; const searched: string[] = [];
  const script: Record<Kind, (prompt: string, nth: number) => string> = { read: () => NOTES, mend: () => [GOES, LOOKED_UP].join('\n'), fact: allRight, choose: likesNew, ...answers };
  const input: ReaderGateInput = {
    content, mode: 'homefeed', provider: 'agent-claude', material: MATERIAL, keyword: '김두팔 결혼식', today: '2026년 12월 28일', env: {}, onLog: (line) => logs.push(line),
    resolveCall: async () => async (prompt) => { const kind = kindOf(prompt); asked.push(kind); return script[kind](prompt, asked.filter((k) => k === kind).length); },
    search: async (query) => { searched.push(query); return [{ title: '논 결혼식 뒷이야기', body: EXTRA.repeat(2) }]; },
    ...extra,
  };
  return { asked, logs, searched, result: runReaderGate(input) };
}
const textOf = (next: StructuredContent): string => String(next.introduction ?? '');

describe('독자 심사', () => {
  it('나간 줄은 빼고, 또 찾아볼 것은 대신 찾아와 넣는다', async () => {
    const { asked, searched, logs, result } = play();
    const { status, content: next, edits, extraMaterial } = await result;
    expect(status).toBe('changed');
    expect(textOf(next)).not.toContain(DULL);
    expect(textOf(next)).toContain('삼십 년 동안 직접 지어 온 논');
    expect(textOf(next)).toContain(HELD);
    expect(String(next.bodyPlain)).toContain('삼십 년 동안 직접 지어 온 논');
    expect(next.selectedTitle).toBe(content.selectedTitle);
    expect(searched).toEqual(['김두팔 결혼식 논']);
    expect(extraMaterial).toContain('햅쌀');
    expect(edits).toHaveLength(2);
    expect(asked).toEqual(['read', 'read', 'mend', 'fact', 'choose', 'choose', 'choose']);
    expect(logs.join('\n')).toContain('2곳 바꿈');
    expect(textOf(content)).toContain(DULL);
  });

  it('원래 줄이 낫다고 고른 자리는 그대로 두고, 모두 그러면 글을 바꾸지 않는다', async () => {
    const all = await play({ choose: likesOld }).result;
    expect(all.status).toBe('kept');
    expect(all.content).toBe(content);
    expect(all.extraMaterial).toBe('');
    // Two of three readers decide.
    const split = await play({ choose: (prompt, nth) => (nth === 1 ? likesOld(prompt) : likesNew(prompt)) }).result;
    expect(split.status).toBe('changed');
    expect((await play({ choose: (prompt, nth) => (nth === 1 ? likesNew(prompt) : likesOld(prompt)) }).result).status).toBe('kept');
  });

  it('독자가 골라도 자료와 다른 고침은 쓰지 않는다', async () => {
    const { result, logs } = play({ fact: () => '자리 1: 맞음\n자리 2: 틀림 | 이웃이 한 말' });
    const { content: next } = await result;
    expect(textOf(next)).not.toContain('삼십 년');
    expect(textOf(next)).not.toContain(DULL);
    expect(logs.join('\n')).toContain('자료와 다름(이웃이 한 말)');
  });

  it('사실을 맞춰 본 답이 없으면 새 사실은 넣지 않는다', async () => {
    const { content: next } = await play({ fact: () => '' }).result;
    expect(textOf(next)).not.toContain('삼십 년');
    expect(textOf(next)).not.toContain(DULL);
  });

  it('근거가 자료에 없는 고침과 독자가 붙들린 줄을 건드린 고침은 고르는 자리에 올리지 않는다', async () => {
    const { asked, result, logs } = play({ mend: () => [TOUCHES_HELD, INVENTED].join('\n') });
    expect((await result).status).toBe('kept');
    expect(asked).not.toContain('choose');
    expect(logs.join('\n')).toContain('자료에 없는 숫자');
  });

  it('검색해서 읽는 글은 지루하다는 까닭만으로 줄을 빼지 않는다', async () => {
    const { result, logs } = play({ mend: () => GOES }, { mode: 'seo' });
    expect((await result).status).toBe('kept');
    expect(logs.join('\n')).toContain('빼기만 함');
  });

  it('답을 못 받거나 읽을 수 없거나 부르다 실패해도 글은 그대로 나간다', async () => {
    expect((await play({ read: () => '' }).result)).toMatchObject({ status: 'failed', content });
    expect((await play({ mend: () => '음, 잘 썼네요' }).result)).toMatchObject({ status: 'failed', content });
    expect((await play({}, { resolveCall: async () => { throw new Error('ANALYSIS_TIMEOUT'); } }).result)).toMatchObject({ status: 'failed', content });
    expect((await play({ mend: () => '고칠 곳 없음' }).result)).toMatchObject({ status: 'kept', content });
    const offline = play({ mend: () => GOES }, { search: async () => { throw new Error('offline'); } });
    expect((await offline.result).status).toBe('changed');
  });

  it('재 본 엔진과 세 가지 글에서만, 시간이 있을 때만 돈다', async () => {
    for (const extra of [{ provider: 'gemini' }, { mode: 'affiliate' }, { mode: 'business' }, { timeoutMs: null }, { env: { BLN_READER_GATE: '0' } }, { material: '짧다' }]) {
      const { asked, result } = play({}, extra);
      expect((await result)).toMatchObject({ status: 'skipped', content });
      expect(asked).toEqual([]);
    }
    expect(['homefeed', 'seo', 'mate', 'custom'].map(isGateMode)).toEqual([true, true, true, false]);
  });

  it('검색 글은 검색한 사람이, AI 브리핑 글은 답을 짓는 쪽도 읽는다', () => {
    const base = { article: '# 제목\n본문', keyword: '월세 공제', told: ['연봉 8천만 원 이하'], questions: ['전입신고가 늦으면?'] };
    const seo = buildReaderPrompts({ ...base, mode: 'seo' });
    const mate = buildReaderPrompts({ ...base, mode: 'mate' });
    expect(seo).toHaveLength(2);
    expect(seo[0]).toContain('"월세 공제" 라고 쳐 본 사람');
    expect(seo[1]).toContain('연봉 8천만 원 이하');
    expect(mate).toHaveLength(3);
    expect(mate[2]).toContain('2. 전입신고가 늦으면?');
    // No score, rank or chance is ever asked for: nothing we measured could tell them.
    for (const prompt of [...seo, ...mate, ...buildReaderPrompts({ ...base, mode: 'homefeed' })]) expect(prompt).not.toMatch(/점수|확률|상위\s*노출|순위/u);
  });

  it('메이트 글은 AI 브리핑에 뽑힌 글과 이름을 가리고 견주고, 진 물음은 고칠 거리로 넘기되 그 문장은 못 베끼게 한다', async () => {
    const BEST = '논 결혼식은 하객이 앉을 볏짚과 비를 피할 천막을 미리 마련해야 치를 수 있습니다';
    const cited = { posts: [{ title: '논 결혼식 준비', body: `${BEST}. `.repeat(10) }], answers: [{ question: '논 결혼식은 무엇을 준비하나요?', best: BEST, missing: '값이 없다', answer: 'part' as const }] };
    const study = { screen: null, reader: '', told: [], gaps: [], conflict: '', cited };
    const duel = (prompt: string): string | null => { const other = /\[글 (\d)\] 논 결혼식 준비/u.exec(prompt)?.[1]; return other ? `물음 1 | 글 ${other} | ${BEST} | 준비할 것이 다 있다` : null; };
    let repair = '';
    const run = play({
      read: (prompt) => duel(prompt) ?? NOTES,
      mend: (prompt) => { repair = prompt; return [LOOKED_UP, block('알맹이', '비가 올까 봐 전날까지 마음을 졸였다고 하네요', BEST, BEST)].join('\n'); },
    }, { mode: 'mate', study });
    const { content: next } = await run.result;
    expect(run.logs.join('\n')).toContain('뽑힌 글 1편과 이름을 가리고 견줌 — 물음 1개 가운데 우리 문장이 나은 것 0개');
    expect(repair).toContain(`진 물음: 논 결혼식은 무엇을 준비하나요? | 다른 글의 이 문장이 뽑혔다: "${BEST}"`);
    expect(textOf(next)).toContain('삼십 년 동안 직접 지어 온 논');
    expect(textOf(next)).not.toContain('천막을 미리 마련해야');
    const plain = play({}, { mode: 'seo', study });
    await plain.result;
    expect(plain.logs.join('\n')).not.toContain('이름을 가리고 견줌');
  });

  it('읽은 사람의 답에서 줄과 찾을 말을 가려 읽는다', () => {
    const notes = parseReaderNotes('**나감**: "첫째 줄이 지루했다" | 까닭\n- 둘째 줄도 지루했다 | 까닭\n붙듦: 없음\n남은 물음: 어디서 떼는지 | 등본 발급\n남은 물음: 없음')!;
    expect(notes.left).toEqual(['첫째 줄이 지루했다', '둘째 줄도 지루했다']);
    expect(notes.held).toEqual([]);
    expect(notes.open).toEqual([{ question: '어디서 떼는지', search: '등본 발급' }]);
    expect(parseReaderNotes('잘 읽었습니다')).toBeNull();
    // Where the most striking line stands goes to the editor, not into the lines that must stay.
    const buried = parseReaderNotes('묻힘: 어머니는 논에서 웃으셨어요 | 셋째 소제목 밑에 묻혀 있다')!;
    expect(buried.lines).toEqual(['묻힘: 어머니는 논에서 웃으셨어요 | 셋째 소제목 밑에 묻혀 있다']);
    expect([...buried.held, ...buried.left]).toEqual([]);
    // GPT leaves the question out and writes only the search words.
    expect(parseReaderNotes('남은 물음: 월세 세액공제 전입 당월')!.open).toEqual([{ question: '월세 세액공제 전입 당월', search: '월세 세액공제 전입 당월' }]);
  });

  it('자리마다 새 줄이 서는 쪽이 바뀌고, 고른 답은 새 줄인지로 읽힌다', () => {
    const places = [{ old: '옛 줄', next: '새 줄' }, { old: '옛 둘', next: '' }];
    const [first, second] = [0, 1].map((referee) => showPlaces('앞 ⟦0⟧ 가운데 ⟦1⟧ 뒤', places, referee));
    expect(first).toContain('가: 새 줄\n나: 옛 줄');
    expect(second).toContain('가: 옛 줄\n나: 새 줄');
    expect(first).toContain('나: (이 줄 없이 바로 다음 줄로 이어진다)');
    expect(newIsFirst(0, 0)).not.toBe(newIsFirst(1, 0));
    expect(parsePlaces('자리 1: 가 | 술술\n**자리 2**: 같음', 3, 0)).toEqual([true, null, null]);
    expect(parsePlaces('자리 1: 가', 1, 1)).toEqual([false]);
  });

  it('사실을 맞춰 본 답은 자리를 모두 말했을 때만 믿는다', () => {
    expect(parseFacts('자리 1: 맞음\n자리 2: 틀림 | 어머니가 한 말', 2)).toEqual(new Map([[1, '어머니가 한 말']]));
    expect(parseFacts('자리 1: 맞음', 2)).toBeNull();
    expect(buildFactPrompt('자료', '글', [{ old: '가', next: '' }])).toContain('고침: (뺌)');
  });

  it('글쓰기 흐름에서 편집장 다음, 제목 겨루기 앞에 서고 찾아온 자료를 뒤로 넘긴다', () => {
    const source = readFileSync('src/contentGenerator.ts', 'utf8');
    const [desk, gate, contest] = ['await runDeskEdit(', 'await runReaderGate(', 'await runTitleContest('].map((text) => source.indexOf(text));
    expect(desk).toBeGreaterThan(0);
    expect(gate).toBeGreaterThan(desk);
    expect(contest).toBeGreaterThan(gate);
    expect(source.slice(gate, contest)).toContain('gate.extraMaterial');
  });
});
