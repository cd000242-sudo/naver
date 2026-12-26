// Pet phrases and dates, counted against what nine ranked posts in ten stay under (2026-12-26).
import { describe, expect, it } from 'vitest';
import { findHabitHints } from '../content/deskEdit/deskHabits';
import { findDeskHints } from '../content/deskEdit/deskHints';

const post = (...lines: string[]): string => lines.join('\n');

describe('한 글에 박힌 말버릇 세기', () => {
  it('한두 번은 사람도 쓰는 말이라 그냥 둔다', () => {
    expect(findHabitHints(post('## 편지 한 장', '이거 진짜 놀랐거든요', '그런데 댓글이 더 웃겨요', '축하도 했고요', '12월 21일 이야기예요'))).toEqual([]);
  });

  it('"~거든요"가 두 번이면 하나만 남기게 하고 그 줄을 그대로 보여 준다', () => {
    const [hint] = findHabitHints(post('이거 진짜 놀랐거든요', '사실 7월부터 티가 났거든요 ㅋㅋ', '이제 봐요'));
    expect(hint).toContain('2번 나온다');
    expect(hint).toContain('하나만');
    expect(hint).toContain('"사실 7월부터 티가 났거든요 ㅋㅋ"');
    expect(hint).not.toContain('"이제 봐요"');
  });

  it('남이 한 말 속의 말끝은 세지 않는다', () => {
    expect(findHabitHints(post('“저는 원래 이렇거든요”', '"제가 좀 그랬거든요"라고 했어요', '놀랐거든요'))).toEqual([]);
  });

  it('"그런데"로 뒤집는 줄, "~고요"로 끊은 줄, "아니 ~" 농담이 되풀이되면 짚는다', () => {
    const hints = findHabitHints(post('그런데 달랐어요', '그런데 또 있어요', '근데 이건 몰랐죠', '근데 갔죠', '그런데 왔죠', '갔고요', '왔고요', '봤고요', '했고요', '아니 이걸요', '아니 진짜요')).join('\n');
    for (const part of ['"그런데", "근데"로 뒤집는 줄: 5번', '"~고요"로 끊은 줄: 4번', '"아니 ~"로 시작하는 농담: 2번']) expect(hints).toContain(part);
    expect(findHabitHints('그런데도 갔어요\n근데기\n그런데이\n')).toEqual([]);
  });

  it('"~는데요"로 줄마다 끊으면 짚는다', () => {
    const lines = ['올렸는데요', '있는데요', '자리였는데요', '그런 날인데요', '읊는데요'];
    expect(findHabitHints(lines.slice(0, 4).join('\n'))).toEqual([]);
    expect(findHabitHints(lines.join('\n'))[0]).toContain('5번 나온다');
  });

  it('"나라면"을 되풀이하면 짚고, "하나라면"과 남의 말은 세지 않는다', () => {
    expect(findHabitHints('나라면 갔다\n나였으면 숨었다\n하나라면 산다\n"나라면 안 가"라고 했다')).toEqual([]);
    expect(findHabitHints('나라면 갔다\n나 같으면 숨었다\n저라면 안 간다').join('')).toContain('3번 나온다');
  });

  it('날짜가 줄마다 나오면 꼭 필요한 날만 두게 한다', () => {
    const dated = [3, 7, 11, 15, 19].map((day) => `12월 ${day}일에 올라왔어요`);
    expect(findHabitHints(dated.slice(0, 4).join('\n'))).toEqual([]);
    expect(findHabitHints(dated.join('\n'))[0]).toMatch(/5줄에 나온다.*날짜를 떼거나/u);
  });

  it('찾은 것은 편집장에게 건네는 목록에 들어간다', () => {
    const article = post('## 첫 대목', '이거 놀랐거든요', '그날이었어요', '', '## 둘째 대목', '티가 났거든요', '다들 몰랐어요');
    expect(findDeskHints(article, 'homefeed').join('\n')).toContain('"~거든요": 2번');
  });
});
