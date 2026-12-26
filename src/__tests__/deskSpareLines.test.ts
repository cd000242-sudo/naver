// Lines that add nothing: told again, or an answer to a question nobody asked (2026-12-26, GPT homefeed articles).
import { describe, expect, it } from 'vitest';
import { findRepeats, findUnasked } from '../content/deskEdit/deskSpareLines';
import { findMachineTells } from '../content/deskEdit/deskTells';
import { applyDeskEdits, createGuardContext } from '../content/deskEdit/deskPatch';

const lines = (text: string): string[] => text.split('\n').map((line) => line.trim()).filter(Boolean);

describe('앞에서 한 말을 다시 하는 문장', () => {
  it('새로 나온 것이 하나도 없는 문장만 찾는다', () => {
    const story = lines(`
      왼쪽 공격수로 나온 민호가 첫 경기에서 골을 넣었습니다
      교체 없이 끝까지 뛰었습니다
      동료들이 달려와 안았습니다
      민호는 첫 경기를 교체 없이 마쳤습니다`);
    expect(findRepeats(story)).toEqual(['민호는 첫 경기를 교체 없이 마쳤습니다']);
  });

  it('새 숫자나 새 이름이 있으면 되풀이가 아니다', () => {
    const story = lines('민호가 첫 경기에서 골을 넣었습니다\n교체 없이 뛰었습니다\n민호는 첫 경기를 교체 없이 90분 뛰었습니다\n민호가 첫 경기 교체 명단에서 영수를 봤습니다');
    expect(findRepeats(story)).toEqual([]);
  });

  it('낱말이 다 나왔어도 아니라고 하는 말과 의혹 이야기는 새 사실이다', () => {
    const story = lines('민호가 첫 경기 명단에 들었습니다\n민호는 첫 경기에 나오지 않았습니다\n경찰이 민호 혐의를 두고 첫 경기 영상을 봤습니다\n민호 혐의는 첫 경기 영상으로 풀렸습니다');
    expect(findRepeats(story)).toEqual([]);
  });

  it('여러 줄로 끊은 문장은 이어서 본다', () => {
    const story = lines('영희는 짙은 화장을 하고\n친구 집에 갔습니다\n집에서는 피부 관리를 열심히 했습니다\n짙은 화장으로\n친구 집에 간 영희가\n집에서는 피부 관리도\n열심히 했습니다');
    expect(findRepeats(story)).toEqual(['짙은 화장으로\n친구 집에 간 영희가\n집에서는 피부 관리도\n열심히 했습니다']);
  });

  it('남의 말, 물음, 신청 기한과 조심할 것은 두 번 말해도 둔다', () => {
    const story = lines('민호가 첫 경기에서 교체 없이 골을 넣었습니다\n"민호가 첫 경기에서 교체 없이 골을 넣었다"고 했습니다\n민호가 첫 경기에서 교체 없이 넣은 골, 보셨나요?\n신청 기한은 주민센터 1월 5일입니다\n주민센터 신청 기한은 1월 5일입니다');
    expect(findRepeats(story)).toEqual([]);
  });
});

describe('아무도 묻지 않은 해명', () => {
  it('자료의 한계를 짚는 줄을 찾고, 조심할 것과 남의 말은 둔다', () => {
    expect(findUnasked(lines('언제 준비했는지는 그때 한 말만으로는 알 수 없어요\n싸움이 없었던 건 아닙니다\n출전 기록이 엇갈려 판단하기 어렵습니다'))).toHaveLength(3);
    expect(findUnasked(lines('이 표만으로는 신청할 수 없습니다\n"그 말만으로는 알 수 없다"고 했습니다\n그날은 비가 왔습니다'))).toEqual([]);
    // Taking these out would turn a report into an accusation.
    expect(findUnasked(lines('부정행위가 입증됐다는 뜻은 아닙니다\n의혹이 없었던 건 아닙니다\n이 사진만으로는 열애라고 단정할 수 없습니다'))).toEqual([]);
  });
});

describe('편집장에게 건네기', () => {
  const article = `# 민호의 첫 골\n\n민호가 첫 경기에서 골을 넣었습니다\n동료들이 달려와 안았습니다\n\n## 끝까지 뛴 날\n교체 없이 뛰었습니다\n상대는 3부 팀입니다\n\n민호는 첫 경기를 교체 없이 마쳤습니다\n\n다음 상대는 아직 모릅니다\n공을 하나 챙겼습니다`;
  it('홈판에서만 짚고, 그 줄은 빼도 된다', () => {
    const { hints, removable } = findMachineTells(article, 'homefeed');
    expect(hints.join('\n')).toContain('앞에서 다 한 말을 다시 한다');
    expect(removable).toContain('민호는 첫 경기를 교체 없이 마쳤습니다');
    expect(findMachineTells(article, 'affiliate').hints.join('\n')).not.toContain('앞에서 다 한 말을');
  });

  it('편집장이 그 줄을 빼면 앱이 받아들인다', () => {
    const line = '민호는 첫 경기를 교체 없이 마쳤습니다';
    const text = `교체 없이 뛰었습니다\n상대는 3부 팀입니다\n\n${line}\n\n다음 상대는 아직 모릅니다\n공을 하나 챙겼습니다`;
    const out = applyDeskEdits({ title: '민호의 첫 골', titleLocked: false, sections: [{ id: 'h0', title: '끝까지 뛴 날', text, editable: true }] }, [{ why: '군더더기', find: line, replace: '', proof: '' }], createGuardContext('homefeed', '민호 첫 골', article));
    expect(out.used).toHaveLength(1);
    expect(out.sections.h0).not.toContain(line);
  });
});
