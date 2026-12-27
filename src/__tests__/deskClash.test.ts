// Two lines of one article that cannot both be true (2026-12-27). The case is a real one: a singer "stopped performing there", and
// further down the wife "kept seeing news of her fan meetings". Each line had a source; the desk never read them side by side.
import { describe, expect, it } from 'vitest';
import type { StructuredContent } from '../contentGenerator';
import { runDeskEdit } from '../content/deskEdit/deskEdit';
import { applyDeskEdits, createGuardContext, parseDeskReply, readFindings, rejectReason, type DeskEdit } from '../content/deskEdit/deskPatch';
import { buildDeskPrompt, type DeskMode } from '../content/deskEdit/deskPrompt';

const STOPPED = '그 일이 알려지면서 출연하던 방송에서 하차했고, 활동도 거기서 멈췄어요';
const WENT_ON = '소송하는 동안에도 팬미팅이나 콘서트 기사를 계속 봐야 했어요';
const ARTICLE = `# 1년 만에 나온 신곡 소식\n\n## 방송에서 빠진 날\n${STOPPED}\n목소리는 그대로 나갔고요\n\n## 이긴 쪽의 말\n${WENT_ON}\n이긴 사람이 한 말인데 후련하게 안 들려요`;
const MATERIAL = `가수는 출연 중이던 방송에서 하차한 후 활동을 중단했다. 소송 중 팬미팅이나 콘서트를 진행한다는 기사가 계속 나왔다. ${'자료 문장이 이어진다. '.repeat(20)}`;
const ctx = createGuardContext('homefeed', MATERIAL, ARTICLE);
const clash = (over: Partial<DeskEdit> = {}): DeskEdit => ({ why: '앞뒤', find: STOPPED, replace: '그 일이 알려지면서 출연하던 방송에서 하차했어요', proof: WENT_ON, ...over });

describe('글 안에서 앞뒤가 안 맞는 줄을 고친다', () => {
  it('부딪히는 말만 덜어 낸 고침은 받는다', () => {
    expect(rejectReason(clash(), ctx)).toBe('');
    expect(rejectReason(clash({ proof: `${STOPPED} / ${WENT_ON}` }), ctx)).toBe('');
    expect(rejectReason(clash({ find: '목소리는 그대로 나갔고요', replace: '' }), ctx)).toBe('');
  });
  it.each([
    ['부딪히는 다른 줄을 대지 못하면', { proof: '' }, /부딪히는 줄이 글에 없음/],
    ['글에 없는 줄을 대면', { proof: '팬미팅은 한 번도 없었다고 했어요' }, /부딪히는 줄이 글에 없음/],
    ['고치는 그 줄을 근거로 대면', { proof: '활동도 거기서 멈췄어요' }, /부딪히는 줄이 글에 없음/],
    ['둘을 이으려고 까닭을 지어내면', { replace: '그 일이 알려지면서 출연하던 방송에서 하차했고, 방송만 쉬고 작은 무대에는 가끔 서면서 지냈어요' }, /덜어 내지 않고 늘림/],
    ['말만 무디게 바꾸면', { replace: '그 일이 알려지면서 출연하던 방송에서 하차했고, 활동도 잠정 중단했어요' }, /무디게만 함/],
    ['"사실상"을 붙이기만 하면', { replace: '그 일이 알려지면서 출연하던 방송에서 하차했고, 활동도 사실상 멈췄어요' }, /무디게만 함/],
    ['여러 줄을 한꺼번에 빼면', { find: `${STOPPED}\n목소리는 그대로 나갔고요`, replace: '' }, /여러 줄/],
    ['글에 없던 숫자를 넣으면', { replace: '그 일로 방송 7개에서 하차했어요' }, /없는 숫자/],
  ])('%s 버린다', (_name, over, why) => { expect(rejectReason(clash(over as Partial<DeskEdit>), ctx)).toMatch(why); });

  it('빼면 앞줄의 문장이 끊기는 줄은 빼지 않는다', () => {
    const text = '치수 때문에 계속 망설였다면\n순정 길이를 재서 담으세요\n날은 하나 더 들어 있어요\n여분 날이 없는 건 아쉬워요\n저는 호환표 치수를 따르는 쪽이에요\n박스에 있는 그림을 보면 설명이 나와요';
    const guard = createGuardContext('homefeed', MATERIAL, text);
    const apply = (find: string, replace: string, proof: string) => applyDeskEdits({ title: '와이퍼 고르기', sections: [{ id: 's1', title: '', text, editable: true }], titleLocked: true }, [{ why: '앞뒤', find, replace, proof }], guard);
    expect(apply('순정 길이를 재서 담으세요', '', '저는 호환표 치수를 따르는 쪽이에요').skipped[0]).toContain('앞줄의 문장이 끊김');
    expect(apply('순정 길이를 재서 담으세요', '호환표 치수로 담으세요', '저는 호환표 치수를 따르는 쪽이에요').sections.s1).toContain('망설였다면\n호환표 치수로 담으세요');
    expect(apply('여분 날이 없는 건 아쉬워요', '', '날은 하나 더 들어 있어요').used).toHaveLength(1);
  });

  it('답에서 "앞뒤" 고침과 "앞뒤" 찾은 것을 읽는다', () => {
    const reply = `[찾은 것]\n앞뒤: "${STOPPED}" / "${WENT_ON}" - 어긋남\n반대: 해당 없음\n\n@@ 앞뒤\n<<<\n${STOPPED}\n===\n방송에서 하차했어요\n>>>\n근거: ${WENT_ON}`;
    expect(parseDeskReply(reply)).toEqual([{ why: '앞뒤', find: STOPPED, replace: '방송에서 하차했어요', proof: WENT_ON }]);
    expect(readFindings(reply)[0]).toContain('어긋남');
  });

  it('모든 글 종류의 편집장에게 글 안의 줄끼리 맞추라고 말한다', () => {
    for (const mode of ['homefeed', 'affiliate', 'seo', 'mate', 'business', 'custom'] as DeskMode[]) {
      const prompt = buildDeskPrompt({ mode, article: ARTICLE, material: MATERIAL, today: '2026년 12월 27일' });
      for (const text of ['글 안의 줄끼리도 맞춘다', '\n앞뒤: 자료를 덮고', '@@ 뒤에는 사실, 앞뒤, 알맹이', '알고 맞대어 놓은 줄']) expect(prompt).toContain(text);
    }
  });

  it('다 쓴 글에서 그 줄만 바뀌고 나머지는 그대로다', async () => {
    const [one, two] = [`${STOPPED}\n목소리는 그대로 나갔고요\n그날 방송은 다들 봤을 거예요\n저도 그때 처음 알았어요`, `${WENT_ON}\n이긴 사람이 한 말인데 후련하게 안 들려요\n판결은 그대로 확정됐고요\n이제는 안 보고 지냈으면 해요`];
    const intro = '눈 쌓인 길을 한복 차림의 여성이 혼자 걸어가요\n얼굴은 안 보이고 뒷모습만 나와요';
    const content = {
      selectedTitle: '1년 만에 나온 신곡 소식', introduction: intro, conclusion: '', hashtags: [],
      headings: [{ title: '방송에서 빠진 날', content: one }, { title: '이긴 쪽의 말', content: two }],
      bodyPlain: `${intro}\n\n방송에서 빠진 날\n${one}\n\n이긴 쪽의 말\n${two}`,
    } as unknown as StructuredContent;
    const lines: string[] = [];
    const result = await runDeskEdit({
      content, mode: 'homefeed', material: MATERIAL, today: '2026년 12월 27일', titleLocked: false, env: {}, onLog: (line) => { lines.push(line); },
      resolveCall: async () => async () => `[찾은 것]\n앞뒤: 어긋남\n\n@@ 앞뒤\n<<<\n${STOPPED}\n===\n그 일이 알려지면서 출연하던 방송에서 하차했어요\n>>>\n근거: ${WENT_ON}`,
    });
    expect(result.changed).toBe(1);
    expect(result.content.bodyPlain).not.toContain('활동도 거기서 멈췄어요');
    expect(result.content.bodyPlain).toContain(WENT_ON);
    expect(result.content.headings?.[1]?.content).toBe(two);
    expect(lines.join('\n')).toContain('앞뒤: "');
  });
});
