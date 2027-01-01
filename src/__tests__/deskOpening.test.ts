// The opening of a shopping post must not read as the writer's own past (2027-01-01, a real codex draft about a lint remover).
import { describe, expect, it } from 'vitest';
import { buildDeskPrompt } from '../content/deskEdit/deskPrompt';
import { findOwnedOpening } from '../content/deskEdit/deskOpening';

const OWNED = `# 버릴까 했던 니트에 양말까지 꺼내게 한 보풀제거기

전동 보풀제거기로 옷을 정리하다가 구멍이 난 일이 있어요
모터까지 망가져서 결국 버렸고요
그러다 손으로 보풀을 뜯기도 했죠

## 니트에서 나온 보풀이 눈앞에 모여요
살살 쓸어내리면 돼요`;

const prompt = (article: string, memo?: string, mode: 'affiliate' | 'homefeed' = 'affiliate'): string =>
  buildDeskPrompt({ mode, article, material: '자료', today: '2027-01-01', ...(memo ? { memo } : {}) });

describe('쇼핑 글 첫 대목이 겪은 일로 읽히면 짚는다', () => {
  it('임자가 없는 지난 일 두 줄', () => {
    expect(findOwnedOpening(OWNED).join('\n')).toContain('글쓴이가 겪은 일로 읽힌다');
    expect(findOwnedOpening(OWNED).join('\n')).toContain('모터까지 망가져서');
  });
  it('누구 일인지 밝혔거나, 누구나 하는 일로 말했으면 그대로 둔다', () => {
    expect(findOwnedOpening(OWNED.replace('전동 보풀제거기로', '산 분은 전동 보풀제거기로'))).toEqual([]);
    expect(findOwnedOpening('# 제목\n\n처음엔 싹 밀어요\n그러다 옷을 들면 묘하게 가벼워요\n\n## 소제목\n작년에 샀어요\n잘 썼고요')).toEqual([]);
    expect(findOwnedOpening('')).toEqual([]);
  });
  it('글쓴이 메모가 있으면 겪은 일이니 짚지 않고, 홈판 글도 짚지 않는다', () => {
    expect(prompt(OWNED)).toContain('글쓴이가 겪은 일로 읽힌다');
    expect(prompt(OWNED, '제가 직접 샀어요')).not.toContain('글쓴이가 겪은 일로 읽힌다');
    expect(prompt(OWNED, undefined, 'homefeed')).not.toContain('글쓴이가 겪은 일로 읽힌다');
  });
});
