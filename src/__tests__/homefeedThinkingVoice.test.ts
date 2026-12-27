import { describe, expect, it } from 'vitest';
import { buildCompactPrompt } from '../content/compactPrompt/buildCompactPrompt';
import { COMPACT_GPT_HOMEFEED_NOTE, COMPACT_GPT_INFO_NOTE, gptEngineNote } from '../content/compactPrompt/compactGptNote';
import { buildShapeBlock } from '../content/compactPrompt/compactShapes';
import { COMPACT_HOMEFEED_RULES, COMPACT_SHOPPING_RULES } from '../content/compactPrompt/compactVoiceRules';
import { findHabitHints } from '../content/deskEdit/deskHabits';
import { buildDeskPrompt } from '../content/deskEdit/deskPrompt';
import { findMachineTells } from '../content/deskEdit/deskTells';

// 2026-12-26: 실제 홈판 글 212편을 한 편씩 가려 보니 사람 글로 읽힌 것은 "보면서 생각하는" 글뿐이었다.
const section = (title: string, lines: string) => `## ${title}\n${lines}`;
const article = (ending: string) => ['# 가인이 막내와 카페에서 만난 날', '가인이 12월 3일 유튜브에 나왔습니다\n미료와 나르샤가 같이 앉았습니다',
  section('카페', '막내가 상추를 꺼내서 씻었습니다\n언니들이 옆에서 지켜봤습니다\n가인은 웃었습니다'),
  section('무대', '무대 의상을 골랐습니다\n안무는 그대로였습니다\n가인은 연습을 했습니다'),
  section('앨범', `새 앨범은 내년에 나옵니다\n녹음은 끝났습니다\n\n${ending}`)].join('\n\n');

describe('홈판 글은 소식 정리가 아니라 보면서 하는 생각이다', () => {
  it('생각은 사실을 말하는 문장 안에 두고, 밑에 따로 얹지 않게 한다', () => {
    for (const rule of ['쓰기 전에 네 속을 먼저 정한다', '내 눈은 사실을 말하는 문장 안에 있다', '제일 평범한 줄이다', '다시 부르기']) expect(COMPACT_HOMEFEED_RULES).toContain(rule);
    expect(COMPACT_HOMEFEED_RULES).not.toContain('한 줄에 두 문장을 붙이지 않고');
  });

  it('짐작은 허락하되 사람을 깎는 짐작과 지어낸 내 이야기는 막는다', () => {
    expect(COMPACT_HOMEFEED_RULES).toContain('그 사람을 깎는 짐작은 하지 않는다');
    expect(COMPACT_HOMEFEED_RULES).toContain('나에 대해 지어내지 않는다');
    expect(COMPACT_HOMEFEED_RULES).toMatch(/\[사고, 사건, 죽음[^[]*앞뒤를 맞춰 보는 짐작[^[]*쓰지 않는다/u);
  });

  it('쇼핑 글은 안내문이 아니라 대신 골라 주며 따지는 글이다', () => {
    for (const rule of ['따지는 생각은 사실을 말하는 문장 안에 있다', '두 가지를 놓고 견주는 대목', '고르는 과정을 중계하지 않는다', '누구인지 모르는 사람이 나오는 연출 장면']) expect(COMPACT_SHOPPING_RULES).toContain(rule);
    expect(buildShapeBlock('affiliate', '가')).toContain('글쓴이가 보이는 만큼:');
    expect(buildShapeBlock('homefeed', '가')).toContain('글쓴이의 결(글에는 적지 않는다):');
  });
});

describe('끝에서 앞 이야기를 다시 부르는 버릇을 앱이 찾는다', () => {
  it('앞 대목의 물건을 농담으로 다시 부르며 닫으면 짚고, 빼도 되는 줄로 둔다', () => {
    const { hints, removable } = findMachineTells(article('그나저나 상추는\n누가 다 먹었는지'), 'homefeed');
    expect(hints.join('\n')).toContain('"상추"을(를) 다시 불러');
    expect(removable).toContain('그나저나 상추는\n누가 다 먹었는지');
  });

  it('마지막 대목에서 하던 이야기, 글 내내 나온 이름, 할 일은 짚지 않는다', () => {
    for (const ending of ['녹음을 언제 했는지는\n말하지 않았습니다', '가인은 내년에\n다시 나온다고 합니다', '상추 할인 신청은\n이번 주에 합니다']) {
      expect(findMachineTells(article(ending), 'homefeed').hints.join('\n'), ending).not.toContain('다시 불러 맞추며');
    }
  });

  it('사실이 든 마지막 줄은 짚기만 하고 그냥 빼게 두지 않는다', () => {
    const { hints, removable } = findMachineTells(article('상추는 20년째\n막내가 씻었습니다'), 'homefeed');
    expect(hints.join('\n')).toContain('"상추"을(를) 다시 불러');
    expect(removable).toHaveLength(0);
  });
});

describe('답을 안 내도 된다고 했더니 생긴 새 버릇', () => {
  it('"잘 모르겠다"는 글에 한 번까지다', () => {
    expect(COMPACT_HOMEFEED_RULES).toContain('"잘 모르겠다"는 글 전체에 한 번까지다');
    expect(findHabitHints('그건 잘 모르겠어요\n갔어요').join('')).toBe('');
    expect(findHabitHints('그건 잘 모르겠어요\n이것도 잘 모르겠습니다').join('')).toContain('"잘 모르겠다": 2번');
    expect(findHabitHints('"저도 잘 모르겠어요"라고 했어요\n그건 모르겠네요').join('')).toBe('');
  });
});

describe('편집장은 새 목소리를 지운 뒤 점잖게 만들지 않는다', () => {
  const prompt = buildDeskPrompt({ mode: 'homefeed', article: article('녹음은 끝'), material: '자료', today: '2026년 12월 26일' });
  it('짐작과 입말은 두고, 깎는 짐작과 지어낸 내 이야기는 뺀다', () => {
    expect(prompt).toContain('앞뒤 사실을 맞춰 보는 짐작');
    expect(prompt).toContain('그 사람을 깎는 짐작(거짓말, 불화, 딴 속셈)은 짐작이라도 뺀다');
    expect(prompt).toContain('지어낸 것이니 뺀다');
  });
});

describe('GPT 는 생각부터 적고 쓴다 (홈판만)', () => {
  it('Codex 와 OpenAI 의 홈판 글에만 붙고, 쇼핑 글과 다른 엔진에는 붙지 않는다', () => {
    for (const engine of ['openai', 'agent-codex']) {
      expect(gptEngineNote('homefeed', engine)).toBe(COMPACT_GPT_HOMEFEED_NOTE);
      expect(gptEngineNote('affiliate', engine)).toBe('');
      for (const mode of ['seo', 'mate', 'business', 'custom']) expect(gptEngineNote(mode, engine)).toBe(COMPACT_GPT_INFO_NOTE);
    }
    for (const engine of ['agent-claude', 'claude', 'agent-gemini', undefined]) expect(gptEngineNote('homefeed', engine)).toBe('');
  });

  it('지시문에서는 이번 글 쪽에 한 번만 실린다', () => {
    const prompt = buildCompactPrompt({ mode: 'homefeed', rawText: '자료', keyword: '가인', now: new Date('2026-12-26T00:00:00Z'), engineNote: COMPACT_GPT_HOMEFEED_NOTE });
    expect(prompt.split(COMPACT_GPT_HOMEFEED_NOTE)).toHaveLength(2);
    expect(prompt.indexOf('"lines"')).toBeGreaterThan(prompt.indexOf('[원본 텍스트]'));
  });
});

describe('쇼핑 글 편집장도 따지는 말투를 지운다거나 고른 척을 남기지 않는다', () => {
  it('견주는 말과 군말은 두고, 고르는 척과 한 사람씩 소개하는 줄은 고친다', () => {
    const prompt = buildDeskPrompt({ mode: 'affiliate', article: '# 잠옷\n\n라지로 가요', material: '자료', today: '2026년 12월 26일' });
    expect(prompt).toContain('견주고 따지는 말');
    expect(prompt).toContain('거꾸로 고른 척하는 줄');
    expect(findHabitHints('접으면 됩니다\n빨면 됩니다\n널면 됩니다').join('')).toContain('하면 됩니다');
  });
});
