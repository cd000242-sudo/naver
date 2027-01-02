import { describe, expect, it } from 'vitest';

import { COMPACT_SHOPPING_RULES } from '../content/compactPrompt/compactVoiceRules';
import { buildShapeBlock } from '../content/compactPrompt/compactShapes';
import { applyDeskEdits, createGuardContext, type DeskEdit } from '../content/deskEdit/deskPatch';
import { buildHeadingRepairPrompt, endsLikeTalk, parseHeadingRepairResponse, repairSentenceStyleHeadings, selectHeadingRepairTargets } from '../content/headingStyleRepair';

/**
 * [2027-01-02 owner] "쇼핑커넥트는 소제목이 전부 해요체만 나오는데 … 얼룩이 앉아도 눈이 덜 가는 색 "블랙" 이런식으로".
 * Measured on 68 saved shopping posts: 207 of 256 headings ended like a spoken sentence.
 */
const HEADS = [
  { title: '블랙은 얼룩이 앉아도 눈이 덜 가는 색이에요', content: 'a' },
  { title: '장갑 낀 손으로 여닫는 벨크로 덮개', content: 'b' },
  { title: '숫자가 클수록 순하거든요', content: 'c' },
];

describe('쇼핑 소제목은 본문 말투로 끝나지 않는다', () => {
  it('지시문이 이름을 뒤에 놓는 꼴과 본문 말투 금지를 같이 말한다', () => {
    expect(COMPACT_SHOPPING_RULES).toContain('얼룩이 앉아도 눈이 덜 가는 색 “블랙”');
    expect(COMPACT_SHOPPING_RULES).toContain('소제목에는 말끝을 붙이지 않는다');
  });

  it('글마다 소제목 결이 하나 정해져 모든 글이 한 꼴이 되지 않는다', () => {
    const line = (seed: string) => /소제목 결: (.+)/.exec(buildShapeBlock('affiliate', seed))?.[1] ?? '';
    const seen = new Set(Array.from({ length: 24 }, (_, i) => line(`상품 ${i}`)));
    expect(seen.has('')).toBe(false);
    expect(seen.size).toBeGreaterThan(2);
  });

  it('말끝으로 끝난 소제목만 짚고, 담요 같은 물건 이름은 건드리지 않는다', () => {
    for (const title of ['날이 세 개인데 숫자가 클수록 순해요', '숫자가 클수록 순하거든요', '손이 자꾸 가요', '어깨가 커 보이더라고요', '무겁지는 않죠', '끝까지 갑니다']) expect(endsLikeTalk(title), title).toBe(true);
    for (const title of ['무릎에 덮는 “담요”', '겨울 차 안에 두는 담요', '왜 다들 두 개씩 담을까', '얼룩이 앉아도 눈이 덜 가는 색 “블랙”', '양말 한 켤레면 충분한 까닭']) expect(endsLikeTalk(title), title).toBe(false);
    expect(selectHeadingRepairTargets(HEADS, 'affiliate')).toEqual([0, 2]);
  });

  it('남은 말끝은 고른 엔진이 한 번 고치고, 그래도 말끝이면 원래 것을 둔다', async () => {
    const prompt = buildHeadingRepairPrompt([HEADS[0].title], '', 'affiliate');
    expect(prompt).toContain('이름을 맨 뒤에');
    const fixed = await repairSentenceStyleHeadings({ headings: HEADS }, { mode: 'affiliate' }, { complete: async () => '["얼룩이 앉아도 눈이 덜 가는 색 “블랙”", "숫자가 클수록 순한 칼날"]' });
    expect(fixed.headings.map((h) => h.title)).toEqual(['얼룩이 앉아도 눈이 덜 가는 색 “블랙”', '장갑 낀 손으로 여닫는 벨크로 덮개', '숫자가 클수록 순한 칼날']);
    expect(parseHeadingRepairResponse('["숫자가 클수록 순하거든요"]', 1, 'affiliate')).toBeNull();
  });

  it('편집장이 소제목을 다시 본문 말투로 바꾸지 못한다', () => {
    const sections = [{ id: 's0', title: '얼룩이 앉아도 눈이 덜 가는 색 “블랙”', text: '커피를 흘려도 티가 안 나요', editable: true }];
    const run = (mode: 'affiliate' | 'homefeed') => applyDeskEdits(
      { title: '가방', sections, titleLocked: false }, [{ why: '소제목', find: '얼룩이 앉아도 눈이 덜 가는 색 “블랙”', replace: '블랙은 얼룩이 눈에 덜 띄어요', proof: '' } as DeskEdit],
      createGuardContext(mode, '블랙은 얼룩이 앉아도 눈이 덜 간다', '얼룩이 앉아도 눈이 덜 가는 색 “블랙”\n커피를 흘려도 티가 안 나요'),
    );
    expect(run('affiliate').headings).toEqual({});
    expect(Object.values(run('homefeed').headings)).toEqual(['블랙은 얼룩이 눈에 덜 띄어요']);
  });
});
