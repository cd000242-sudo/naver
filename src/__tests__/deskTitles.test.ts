// Titles offered by the desk after the article is written (2026-12-26): one is taken only when the material carries it.
import { describe, expect, it } from 'vitest';
import type { StructuredContent } from '../contentGenerator';
import { createGuardContext, rejectReason, type DeskEdit } from '../content/deskEdit/deskPatch';
import { buildDeskPrompt } from '../content/deskEdit/deskPrompt';
import { runDeskEdit } from '../content/deskEdit/deskEdit';
import { describeDeskTitles, otherDeskTitles, parseDeskTitles, pickDeskTitle, rivalTitlesRule } from '../content/deskEdit/deskTitles';

const NOW_TITLE = '허경환 자필 편지로 전한 결혼 소식';
const MATERIAL = `허경환은 12월 21일 인스타그램에 자필 편지로 결혼 소식을 알렸다. "늦은 만큼 더욱 성숙하고 예쁘게 잘 살겠다"고 했다. 조회수 800만 회를 넘었다. ${'자료 문장이 이어진다. '.repeat(30)}`;
const BODY = '12월 21일 인스타그램에 자필 편지가 올라왔어요\n손글씨라 더 놀랐네요\n댓글이 줄줄이 달렸죠\n동료들도 바로 축하했고요\n그날 하루 종일 이 얘기였어요\n조회수가 800만 회를 넘었대요\n그때는 다들 농담인 줄 알았죠\n지금 보면 복선이었네요\n한 번 더 보게 되더라고요\n편지지 색도 고왔고 글씨도 또박또박했어요\n팬들은 그 아래에 저마다 옛날 사진을 올렸네요';
const MORE = '늦은 만큼 더 잘 살겠다는 말이 제일 앞에 있었어요\n읽다가 괜히 웃음이 났네요\n편지 끝에는 이름만 작게 적혀 있었습니다';
const answer = (titles: string[], order: string, proof = '늦은 만큼 더욱 성숙하고 예쁘게 잘 살겠다'): string =>
  `고칠 곳 없음\n\n[새 제목]\n${titles.map((title, i) => `${i + 1}. ${title}`).join('\n')}\n[고른 순서] ${order}\n근거: ${proof}`;
const GOOD = '"더욱 성숙하고 예쁘게 잘 살겠다" 허경환이 손으로 쓴 편지';
const INPUT = {
  content: { selectedTitle: NOW_TITLE, titleCandidates: [{ text: NOW_TITLE, score: 90 }], introduction: BODY, headings: [{ title: '편지에 적힌 말', content: MORE }], conclusion: '', bodyPlain: `${BODY}\n\n편지에 적힌 말\n${MORE}`, hashtags: [] } as unknown as StructuredContent,
  mode: 'homefeed' as const, material: MATERIAL, today: '2026년 12월 26일', env: {}, onLog: () => undefined,
};
const ctx = createGuardContext('homefeed', MATERIAL, BODY);
const holds = (edit: DeskEdit): boolean => !rejectReason(edit, ctx);

describe('다 쓴 글을 보고 다시 지은 제목', () => {
  it('번호 줄과 고른 순서를 읽는다', () => {
    expect(parseDeskTitles(answer(['가', '나'], '2, 0, 1'))).toEqual({ titles: ['가', '나'], order: [2, 0, 1], proof: '늦은 만큼 더욱 성숙하고 예쁘게 잘 살겠다' });
    expect(parseDeskTitles(answer(['가', '나'], '2, 0, 1').replace('[새 제목]\n', '[새 제목]\n- 내 처지: 45세에 첫 아이\n- 큰일: 3. 결혼 발표\n'))?.titles).toEqual(['가', '나']);
    expect(parseDeskTitles('고칠 곳 없음')).toBeNull();
    expect(parseDeskTitles('[새 제목]\n1. 제목만 있고 순서가 없다')).toBeNull();
  });

  it('맨 앞에 세운 제목이 자료에 있는 말이면 근거와 함께 쓴다', () => {
    expect(pickDeskTitle(answer([GOOD], '1, 0'), NOW_TITLE, holds)).toEqual({ why: '사실', find: NOW_TITLE, replace: GOOD, proof: '늦은 만큼 더욱 성숙하고 예쁘게 잘 살겠다' });
  });

  it('아무도 하지 않은 말, 자료에 없는 숫자, 수수께끼로 된 제목은 건너뛰고 다음 것을 본다', () => {
    const bad = ['"평생 행복하게 해 주겠다" 허경환이 쓴 편지', '허경환 결혼 소식에 조회수 950만 넘었네', '허경환은 왜 하필 손글씨로 편지를 썼을까'];
    expect(pickDeskTitle(answer([...bad, GOOD], '1, 2, 3, 4'), NOW_TITLE, holds)?.replace).toBe(GOOD);
    expect(pickDeskTitle(answer(bad, '1, 2, 3'), NOW_TITLE, holds)).toBeNull();
  });

  it('쓰지 않은 제목도 쓸 수 있는 것이면 화면의 제목 단추로 넘긴다', () => {
    const other = '허경환 결혼 소식, 손글씨 편지에 담은 한마디';
    const reply = answer([GOOD, '허경환 결혼 소식에 조회수 950만 넘었네', other], '1, 2, 3');
    expect(otherDeskTitles(reply, NOW_TITLE, GOOD, holds)).toEqual([other]);
    expect(otherDeskTitles('고칠 곳 없음', NOW_TITLE, GOOD, holds)).toEqual([]);
  });

  it('무엇을 견주었는지 기록에 남긴다', () => {
    expect(describeDeskTitles(answer(['가', '나'], '2, 0, 1'))).toBe('1. 가 / 2. 나 → 고른 순서 2, 0, 1');
    expect(describeDeskTitles('고칠 곳 없음')).toBe('');
  });

  it('지금 제목이 먼저면 그대로 둔다', () => {
    expect(pickDeskTitle(answer([GOOD], '0, 1'), NOW_TITLE, holds)).toBeNull();
    expect(pickDeskTitle('고칠 곳 없음', NOW_TITLE, holds)).toBeNull();
  });

  it('홈판 글에서만, 제목을 정해 두지 않았을 때만 청한다', () => {
    const make = (mode: 'homefeed' | 'affiliate', titleLocked: boolean) => buildDeskPrompt({ mode, article: BODY, material: MATERIAL, today: '2026년 12월 26일', titleLocked });
    expect(make('homefeed', false)).toContain('[새 제목]');
    expect(make('homefeed', true)).not.toContain('[새 제목]');
    expect(make('affiliate', false)).not.toContain('[새 제목]');
  });

  it('제목에 두른 별표, 낫표, 따옴표 기호는 벗기고 쓴다', () => {
    const plain = '허경환 결혼 소식, 손글씨 편지에 담은 한마디';
    for (const wrapped of [`**${plain}**`, `「${plain}」`, `\`${plain}\``, `__${plain}__`]) expect(pickDeskTitle(answer([wrapped], '1, 0', ''), NOW_TITLE, holds)?.replace).toBe(plain);
  });

  it('검색으로도 들어올 글이면 주인공 이름이 빠진 제목을 고르지 않는다', async () => {
    const nameless = '"더욱 성숙하고 예쁘게 잘 살겠다" 손으로 쓴 편지 한 장';
    const pick = async (searched: boolean) => (await runDeskEdit({ ...INPUT, titleLocked: false, keyword: '허경환 결혼', searched, resolveCall: async () => async () => answer([nameless, GOOD], '1, 2') })).content.selectedTitle;
    expect(await pick(false)).toBe(nameless);
    expect(await pick(true)).toBe(GOOD);
    const prompt = (searched: boolean) => buildDeskPrompt({ mode: 'homefeed', article: BODY, material: MATERIAL, today: '2026년 12월 26일', keyword: '허경환 결혼', searched });
    expect(prompt(true)).toContain('빠지면 앱이 버린다');
    expect(prompt(false)).toContain('이 글은 "허경환 결혼" 이야기다');
    expect(prompt(false)).not.toContain('빠지면 앱이 버린다');
  });

  it('지금 떠 있는 제목이 셋 이상이면 그 사이에서 고르게 하고, 적으면 말하지 않는다', () => {
    const rivals = ['허경환 결혼 발표', '허경환 예비신부 누구', '허경환 자필 편지 전문'];
    expect(rivalTitlesRule(rivals.slice(0, 2))).toBe('');
    expect(rivalTitlesRule(rivals)).toContain('- 허경환 예비신부 누구');
    const prompt = (extra: { rivals?: string[] }): string => buildDeskPrompt({ mode: 'homefeed', article: BODY, material: MATERIAL, today: '2026년 12월 26일', ...extra });
    expect(prompt({ rivals })).toContain('지금 이 소식으로 떠 있는 제목들이다');
    expect(prompt({})).not.toContain('지금 이 소식으로 떠 있는 제목들이다');
  });

  const run = (titleLocked: boolean) => runDeskEdit({ ...INPUT, titleLocked, resolveCall: async () => async () => answer([GOOD], '1, 0') });
  it('본문은 고칠 곳이 없어도 제목은 바뀌고, 정해 둔 제목은 안 바뀐다', async () => {
    const changed = await run(false);
    expect(changed.content.selectedTitle).toBe(GOOD);
    expect(changed.content.bodyPlain).toContain(MORE);
    expect((await run(true)).content.selectedTitle).toBe(NOW_TITLE);
  });
});
