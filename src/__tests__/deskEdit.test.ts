// The desk edit (2026-12-25): one more look at the finished article, and nothing the model says is used unless the material backs it.
import { describe, expect, it } from 'vitest';
import type { StructuredContent } from '../contentGenerator';
import { applyDeskEdits, createGuardContext, locate, parseDeskReply, rejectReason, type DeskEdit } from '../content/deskEdit/deskPatch';
import { buildDeskPrompt } from '../content/deskEdit/deskPrompt';
import { runDeskEdit } from '../content/deskEdit/deskEdit';

const MATERIAL = `기사 1: 허경환은 12월 21일 인스타그램에 자필 편지로 결혼 소식을 알렸다. "늦은 만큼 더욱 성숙하고 예쁘게 잘 살겠다"고 했다.
영상은 7월 25일 올라왔고 조회수 800만 회를 넘었다. 부산 2호점은 3월에 문을 닫았다. 예약은 5월까지 차 있었다. ${'자료 문장이 이어진다. '.repeat(40)}`;
const edit = (over: Partial<DeskEdit>): DeskEdit => ({ why: '말맛', find: '한 달 전 영상이 다시 떴어요', replace: '한 달 전 영상이 다시 올라왔어요', proof: '', ...over });

function article(): StructuredContent {
  const intro = '“더욱 성숙하고 예쁘게 잘 살겠다”\n허경환이 편지에 쓴 말이에요';
  const one = '12월 20일 인스타그램에 자필 편지가 올라왔어요\n손글씨라 더 놀랐네요 ㅋㅋ\n\n댓글이 줄줄이 달렸죠\n동료들도 바로 축하했고요\n그날 하루 종일 이 얘기였어요';
  const two = '7월 25일 영상이 다시 떴어요\n조회수가 800만 회를 넘었대요\n\n그때는 다들 농담인 줄 알았죠\n지금 보면 복선이었네요\n한 번 더 보게 되더라고요';
  const end = '여러분은 언제 눈치채셨어요?';
  return {
    selectedTitle: '허경환 자필 편지, 부산 2호점까지 닫고 전한 결혼 소식',
    titleCandidates: [{ text: '허경환 자필 편지, 부산 2호점까지 닫고 전한 결혼 소식', score: 90 }],
    introduction: intro,
    headings: [{ title: '12월 20일 편지 한 장', content: one }, { title: '7월 영상이 다시 뜬 이유', content: two }],
    conclusion: end,
    bodyPlain: `${intro}\n\n12월 20일 편지 한 장\n${one}\n\n7월 영상이 다시 뜬 이유\n${two}\n\n${end}`,
    hashtags: ['#허경환'],
  } as unknown as StructuredContent;
}
const lines: string[] = [];
const run = (reply: string | Error, over: Record<string, unknown> = {}) => runDeskEdit({
  content: article(), mode: 'homefeed', material: MATERIAL, today: '2026년 12월 25일', titleLocked: false, env: {}, onLog: (line) => { lines.push(line); },
  resolveCall: async () => async () => { if (reply instanceof Error) throw reply; return reply; }, ...over,
});

describe('reading the answer', () => {
  it('reads a change, a removal and the proof line', () => {
    const reply = '@@ 사실\n<<<\n12월 20일 편지\n둘째 줄\n===\n12월 21일 편지\n둘째 줄\n>>>\n근거: 12월 21일 인스타그램에\n\n@@ 처음끝\n<<<\n뺄 줄이에요\n===\n>>>\n';
    expect(parseDeskReply(reply)).toEqual([
      { why: '사실', find: '12월 20일 편지\n둘째 줄', replace: '12월 21일 편지\n둘째 줄', proof: '12월 21일 인스타그램에' },
      { why: '처음끝', find: '뺄 줄이에요', replace: '', proof: '' },
    ]);
  });
  it('tells "nothing to change" from an answer it cannot read', () => {
    expect(parseDeskReply('고칠 곳 없음')).toEqual([]);
    expect(parseDeskReply('글이 참 좋네요')).toBeNull();
  });
});

describe('a change must hold against the material', () => {
  const ctx = createGuardContext('homefeed', MATERIAL, '한 달 전 영상이 다시 떴어요 ㅋㅋ');
  const shop = createGuardContext('affiliate', MATERIAL, '한 달 전 영상이 다시 떴어요');
  it.each([
    ['a number the material does not have', edit({ replace: '조회수가 900만 회예요' }), /없는 숫자 900/],
    ['a quotation nobody said', edit({ replace: '“정말 행복하게 살겠다”고 했어요' }), /없는 말/],
    ['a fact without its source words', edit({ why: '사실', replace: '부산 2호점은 3월에 닫았어요' }), /근거/],
    ['a fact with made-up source words', edit({ why: '알맹이', replace: '예약이 5월까지였어요', proof: '예약은 내년까지 꽉 찼다' }), /근거/],
    ['taking a line out as taste', edit({ why: '말맛', replace: '' }), /빼기만/],
    ['a claim the material does not make', edit({ replace: '역대 최고 영상이 다시 떴어요' }), /센 말/],
  ])('drops %s', (_name, bad, why) => { expect(rejectReason(bad, ctx)).toMatch(why); });
  it('drops a line that reads as having bought it', () => {
    expect(rejectReason(edit({ replace: '제가 직접 써 봤는데 좋았어요' }), shop)).toMatch(/산 사람/);
  });
  it('does not let a shopping line turn into a relayed review or homework', () => {
    expect(rejectReason(edit({ replace: '한 달 전 영상이 다시 떴다고 해요' }), shop)).toMatch(/옮기는/);
    expect(rejectReason(edit({ replace: '한 달 전 영상이 다시 뜬 사례가 있어요' }), shop)).toMatch(/옮기는/);
    expect(rejectReason(edit({ replace: '길이는 맞는지 값도 같이 봐 주세요' }), shop)).toMatch(/숙제/);
    expect(rejectReason(edit({ why: '말맛', replace: '한 달 전 영상을 다시 봤다고 말했어요' }), ctx)).toMatch(/옮기는 말로/);
    expect(rejectReason(edit({ replace: '한 달 전 영상이 다시 떴다고 해요' }), ctx)).toBe('');
  });
  // [2026-12-25] Blind judging: the desk turned "wear gloves or let it cool" into "the heat is nothing to worry about".
  it('does not let a shopping line lose what it warned about', () => {
    const hot = { find: '쇠 부분이 뜨거우니 장갑을 끼고 빼 주세요' };
    expect(rejectReason(edit({ ...hot, replace: '쇠 부분만 조심하면 걱정할 정도가 아니에요' }), shop)).toMatch(/조심할 말/);
    expect(rejectReason(edit({ ...hot, why: '사실', replace: '' }), shop)).toMatch(/조심할 말/);
    expect(rejectReason(edit({ ...hot, replace: '쇠 부분이 뜨거워요 장갑 끼고 빼면 돼요' }), shop)).toBe('');
  });
  it('keeps the experience of a writer who left a memo', () => {
    const own = createGuardContext('affiliate', MATERIAL, '한 달 전 영상이 다시 떴어요', '두 달째 직접 써 봤다');
    expect(rejectReason(edit({ replace: '제가 직접 써 봤는데 좋았어요' }), own)).toBe('');
    const prompt = buildDeskPrompt({ mode: 'affiliate', article: '글', material: '자료', today: '오늘', memo: '두 달째 직접 써 봤다', request: '존댓말로 써 줘' });
    expect(prompt).toContain('두 달째 직접 써 봤다');
    expect(prompt).toContain('존댓말로 써 줘');
  });
  it('lets a sourced fact, a real quotation and a plain rewording through', () => {
    expect(rejectReason(edit({ why: '사실', replace: '부산 2호점은 3월에 닫았어요', proof: '부산 2호점은 3월에 문을 닫았다' }), ctx)).toBe('');
    expect(rejectReason(edit({ replace: '“늦은 만큼 더욱 성숙하고\n예쁘게 잘 살겠다”고 했어요' }), ctx)).toBe('');
    expect(rejectReason(edit({}), ctx)).toBe('');
  });
});

describe('putting the changes in', () => {
  it('finds lines across a blank line, and refuses a phrase that appears twice', () => {
    expect(locate('가나다라\n\n마바사아', '가나다라\n마바사아')).toEqual({ at: 0, length: 10 });
    expect(locate('같은 줄이에요\n같은 줄이에요', '같은 줄이에요')).toBeNull();
  });
  it('keeps a section from being emptied', () => {
    const text = '첫 줄이에요\n둘째 줄이 조금 더 길어요\n셋째 줄도 있어요';
    const out = applyDeskEdits({ title: '제목이에요', sections: [{ id: 's1', title: '소제목', text, editable: true }], titleLocked: false },
      [{ why: '사실', find: text, replace: '첫 줄이에요', proof: '예약은 5월까지 차 있었다' }], createGuardContext('homefeed', MATERIAL, text));
    expect(out.used).toHaveLength(0);
    expect(out.skipped[0]).toContain('너무 줄어듦');
  });
  it('corrects text, heading and title in every place the publisher reads', async () => {
    const result = await run(`@@ 사실
<<<
12월 20일 인스타그램에 자필 편지가 올라왔어요
===
12월 21일 인스타그램에 자필 편지가 올라왔어요
>>>
근거: 허경환은 12월 21일 인스타그램에 자필 편지로
@@ 소제목
<<<
## 12월 20일 편지 한 장
===
12월 21일 편지 한 장
>>>
@@ 제목
<<<
허경환 자필 편지, 부산 2호점까지 닫고 전한 결혼 소식
===
허경환 자필 편지로 전한 결혼, 7월 영상이 다시 뜬 이유
>>>`);
    expect(result).toMatchObject({ status: 'done', changed: 3 });
    const c = result.content;
    expect(c.headings?.[0]).toMatchObject({ title: '12월 21일 편지 한 장' });
    expect(c.headings?.[0]?.content).toContain('12월 21일 인스타그램에');
    expect(c.headings?.[0]?.content).toContain('손글씨라 더 놀랐네요 ㅋㅋ');
    expect(c.bodyPlain).not.toContain('12월 20일');
    expect(c.selectedTitle).toBe('허경환 자필 편지로 전한 결혼, 7월 영상이 다시 뜬 이유');
    expect(c.titleCandidates?.[0]?.text).toBe(c.selectedTitle);
  });
  it('leaves a title the person fixed alone', async () => {
    const result = await run('@@ 제목\n<<<\n허경환 자필 편지, 부산 2호점까지 닫고 전한 결혼 소식\n===\n허경환 자필 편지로 전한 결혼, 7월 영상이 다시 뜬 이유\n>>>', { titleLocked: true });
    expect(result.content.selectedTitle).toBe(article().selectedTitle);
  });
});

describe('the draft survives every failure', () => {
  it.each([
    ['an unreadable answer', '음, 잘 모르겠어요', {}, '답을 읽을 수 없음'],
    ['a failed call', new Error('한도 초과'), {}, '한도 초과'],
    ['no route on the picked engine', '', { resolveCall: async () => null }, '부를 수 없음'],
    ['the switch', '', { env: { BLN_DESK_EDIT: '0' } }, 'BLN_DESK_EDIT=0'],
    ['a call that never ends', '', { timeoutMs: 20, resolveCall: async () => () => new Promise<string>(() => {}) }, '시간 초과'],
  ])('%s', async (_name, reply, over, why) => {
    lines.length = 0;
    const result = await run(reply as string | Error, over);
    expect(result.changed).toBe(0);
    expect(result.content).toEqual(article());
    expect(lines.join('\n')).toContain(why);
  });
});

describe('what the desk is told', () => {
  it('has the material, the day, the fact rules, and only the rules of its own mode', () => {
    const base = { article: '# 제목\n\n본문', material: '자료 본문', today: '2026년 12월 25일' };
    const home = buildDeskPrompt({ ...base, mode: 'homefeed' });
    const shop = buildDeskPrompt({ ...base, mode: 'affiliate', titleLocked: true });
    for (const text of ['자료 본문', '# 제목', '오늘은 2026년 12월 25일', '[사실 — 다른 모든 규칙보다 위]']) { expect(home).toContain(text); expect(shop).toContain(text); }
    expect(home).toContain('이야기 한가운데서 터진 웃음과 혼잣말');
    expect(home).not.toContain('[법과 심의');
    expect(shop).toContain('[법과 심의');
    expect(shop).toContain('제목은 고치지 않는다');
  });
});
