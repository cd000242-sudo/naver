import { describe, expect, it } from 'vitest';
import { applyDeskEdits, createGuardContext, parseDeskReply, type DeskSection } from '../content/deskEdit/deskPatch';
import { buildDeskPrompt } from '../content/deskEdit/deskPrompt';
import { findMachineTells } from '../content/deskEdit/deskTells';

const FACTS = '유튜브 영상에서 양상국이 물었어요\n허경환이 받아쳤습니다\n옆에 있던 김원효가 웃었습니다';
/** A different scene per section: the same lines twice are a tell of their own (deskSpareLines.ts). */
const SCENES = [FACTS, '저녁에는 국밥집으로 옮겼습니다\n박영진이 먼저 와 있었습니다\n반찬은 깍두기뿐이었습니다', '다음 날은 비가 왔습니다\n택시가 한참 늦었습니다\n우산은 하나였습니다', '사진은 새벽에 올라왔습니다\n축하 이모티콘이 줄을 이었습니다\n댓글이 금세 쌓였습니다'];
const scene = (i: number): string => SCENES[i % SCENES.length] ?? FACTS;
const ARTICLE = `# 허경환 결혼

리그 선발은 0번
그런 선수가 골을 넣었습니다

## 첫 대목
${scene(0)}

물어본 사람만 한 대 맞았네요 ㅋㅋ

## 둘째 대목
${scene(1)}

총각 졸업 인사를
자기 유행어로 하네요 ㅋㅋㅋㅋ

## 셋째 대목
${scene(2)}

여기서 진짜? 했습니다

선발 0번이
1번으로 바뀌는 날일 수도 있으니까요`;

describe('AI 티를 코드로 찾기', () => {
  it('대목 끝마다 붙은 한마디, 되돌아온 끝, 놀란 척을 줄까지 짚는다', () => {
    const { hints, removable } = findMachineTells(ARTICLE, 'homefeed');
    expect(hints.join('\n')).toContain('대목을 내 한마디로 닫은 곳이 2군데');
    expect(hints.join('\n')).toContain('첫머리의 말이나 숫자를 다시 불러');
    expect(hints.join('\n')).toContain('놀란 척');
    expect(removable).toContain('물어본 사람만 한 대 맞았네요 ㅋㅋ');
  });

  it('사실로 끝나는 글, 날짜가 다시 나온 끝, 따옴표 말은 건드리지 않는다', () => {
    const plain = `# 제목\n\n12월 6일 경기였습니다\n\n## 하나\n${FACTS}\n\n"해야죠" 하고 웃었습니다\n\n## 둘\n${scene(1)}\n\n다음 경기는 12월 6일입니다`;
    expect(findMachineTells(plain, 'homefeed')).toEqual({ hints: [], removable: [] });
    expect(findMachineTells('', 'homefeed')).toEqual({ hints: [], removable: [] });
  });

  it('쇼핑 글에서는 권하는 말투를 티로 보지 않는다', () => {
    const shop = `# 잠옷\n\n도입입니다\n\n## 하나\n보들보들하거든요\n\n뒤척여도 편하잖아요\n\n빨아도 그대로예요\n\n## 둘\n사이즈는 둘입니다\n색은 넷입니다\n고르면 됩니다`;
    expect(findMachineTells(shop, 'affiliate').hints.join('')).not.toContain('사실 몇 줄마다');
  });

  it('찾은 줄은 편집장 지시문에 그대로 실린다', () => {
    const prompt = buildDeskPrompt({ mode: 'homefeed', article: ARTICLE, material: '자료', today: '2026년 12월 26일' });
    expect(prompt).toContain('총각 졸업 인사를 / 자기 유행어로 하네요');
    expect(prompt).toContain('군더더기');
  });
});

describe('까닭 없는 감상, 자꾸 긋는 선', () => {
  const HEDGED = ['가격은 기아가 아직 발표하지 않았습니다', '기아는 어느 쪽인지 확인해 준 적이 없습니다'];
  const article = (lines: string[]): string => `# 새 차 소식\n\n${lines.map((line, i) => `## 대목 ${i + 1}\n${scene(i)}\n\n${line}`).join('\n\n')}`;

  it('느꼈다고만 하는 줄을 짚고, 남이 따옴표 안에서 한 말은 세지 않는다', () => {
    const tells = findMachineTells(article(['저는 이 대목이 참 좋습니다', '그는 "이 장면이 제일 좋았다"고 했습니다']), 'homefeed');
    expect(tells.hints.filter((hint) => hint.includes('까닭이 없다'))).toHaveLength(1);
    expect(tells.removable).toContain('저는 이 대목이 참 좋습니다');
  });

  it('"확인해 준 적이 없다"도 홈판 글에서는 같은 선으로 센다. 물건 글에서는 세지 않는다', () => {
    const count = (mode: 'homefeed' | 'affiliate'): number => findMachineTells(article(HEDGED), mode).hints.filter((hint) => hint.includes('아직 안 정해졌다')).length;
    expect(count('homefeed')).toBe(1);
    expect(count('affiliate')).toBe(0);
  });
});

describe('빼면 손해인 줄은 군더더기로 치지 않는다', () => {
  const article = (first: string, lines: string[]): string => `# 새 소식\n\n${first}\n\n${lines.map((line, i) => `## 대목 ${i + 1}\n${scene(i)}\n\n${line}`).join('\n\n')}`;
  const read = (first: string, lines: string[]) => findMachineTells(article(first, lines), 'homefeed');

  it('끝에 다시 적은 신청 기한과 금액', () => {
    const tells = read('25만원을 준다고 합니다', ['둘째 줄입니다', '셋째 줄입니다', '25만원 신청은 10월 31일까지입니다']);
    expect(tells.removable).toEqual([]);
    expect(tells.hints.join('')).not.toContain('첫머리의 말이나 숫자');
  });

  it('첫머리 말로 되돌아왔어도 새 숫자가 있으면 빼지 말고 고치라고 한다', () => {
    const tells = read('조회수가 800만회 나왔습니다', ['둘째 줄입니다', '셋째 줄입니다', '800만회 영상은 9분짜리입니다']);
    expect(tells.hints.join('')).toContain('하던 이야기로 고쳐 끝낸다');
    expect(tells.removable).toEqual([]);
  });

  it('다른 사람이 멈추고 다시 본 것은 있었던 일이다', () => {
    const tells = read('경기 이야기입니다', ['경기가 잠시 멈췄습니다', '감독은 판정을 두 번 확인했고 고개를 저었습니다', '관중들도 놀랐습니다']);
    expect(tells.hints.join('')).not.toContain('놀란 척');
    expect(read('경기 이야기입니다', ['저는 이 장면에서 잠깐 멈췄습니다', '이 대목은 두 번 읽었습니다']).removable).toHaveLength(2);
  });

  it('"따로 신청할 필요 없습니다"는 알려 줄 일이고, "아직"은 마지막 하나를 남긴다', () => {
    const tells = read('바뀌는 제도입니다', ['따로 신청할 필요 없습니다', '날짜는 아직 발표하지 않았습니다', '값도 아직 알려지지 않았습니다']);
    expect(tells.hints.join('')).toContain('"아직 안 정해졌다"가 2번');
    expect(tells.removable).toEqual(['날짜는 아직 발표하지 않았습니다']);
  });
});

describe('군더더기 빼기', () => {
  const sections: DeskSection[] = [
    { id: 'intro', title: '', text: '리그 선발은 0번\n그런 선수가 골을 넣었습니다', editable: true },
    { id: 'h1', title: '첫 대목', text: `${FACTS}\n\n물어본 사람만 한 대 맞았네요 ㅋㅋ`, editable: true },
    { id: 'h2', title: '둘째 대목', text: `${FACTS.replace('양상국', '하하')}\n\n골을 넣은 선수는 원래 선발이 아니었습니다`, editable: true },
  ];
  const run = (reply: string) => applyDeskEdits({ title: '허경환 결혼', sections, titleLocked: false }, parseDeskReply(reply) ?? [], createGuardContext('homefeed', '자료에 있는 글', ARTICLE));

  it('앱이 짚은 줄은 근거 없이 뺄 수 있다', () => {
    const outcome = run('@@ 군더더기\n<<<\n물어본 사람만 한 대 맞았네요 ㅋㅋ\n===\n\n>>>');
    expect(outcome.used).toHaveLength(1);
    expect(outcome.sections.h1).toBe(FACTS);
  });

  it('앞에서 한 말을 되풀이하는 줄은 그 앞줄을 대면 뺄 수 있다', () => {
    const cut = '@@ 군더더기\n<<<\n골을 넣은 선수는 원래 선발이 아니었습니다\n===\n\n>>>\n근거: ';
    expect(run(`${cut}그런 선수가 골을 넣었습니다`).used).toHaveLength(1);
    expect(run(`${cut}글에 없는 줄입니다`).skipped[0]).toContain('빼기만 함');
  });

  it('그냥 마음에 안 드는 줄은 여전히 못 뺀다', () => {
    expect(run('@@ 군더더기\n<<<\n허경환이 받아쳤습니다\n===\n\n>>>').used).toHaveLength(0);
    expect(run('@@ 말맛\n<<<\n물어본 사람만 한 대 맞았네요 ㅋㅋ\n===\n\n>>>').used).toHaveLength(0);
  });
});
