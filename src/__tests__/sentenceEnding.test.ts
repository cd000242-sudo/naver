// The ending of the sentences is the person's choice (2026-12-27): the value that travels, the prompt, the desk, and the screen.
import { readFileSync } from 'node:fs';
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { buildCompactPromptFromSource } from '../content/compactPrompt/compactSelect';
import { endingCards } from '../content/compactPrompt/compactEndings';
import { compactToneLine } from '../content/compactPrompt/compactVoiceRules';
import { findEndingHints } from '../content/deskEdit/deskEndings';
import { buildDeskPrompt } from '../content/deskEdit/deskPrompt';
import {
  ENDING_SEPARATOR, buildEndingFinalBlock, countEndings, endingOf, resolveSentenceEnding, splitToneStyle, withSentenceEnding, type SentenceEnding,
} from '../content/sentenceEnding';
import { normalizeInferAndWritePayload } from '../imageNarrative/inferAndWriteInput';
import { SENTENCE_ENDING_SEPARATOR, initSentenceEndingControl, sentenceEndingSelectId, splitToneAndEnding, toneAndEndingLabel } from '../renderer/modules/sentenceEndingControl';

const MODES = ['homefeed', 'affiliate', 'seo', 'mate', 'business', 'custom'] as const;
const ENDINGS: readonly SentenceEnding[] = ['mix', 'haeyo', 'hamnida', 'da'];
const tailLine = (prompt: string): string => prompt.split('\n').find((line) => line.startsWith('말끝: ')) ?? '';

describe('말투 값 속의 말끝', () => {
  it('한 값으로 다니다가 글쓰기 입구에서 둘로 나뉜다', () => {
    expect(splitToneStyle('friendly+da')).toEqual({ toneStyle: 'friendly', sentenceEnding: 'da' });
    expect(splitToneStyle('friendly')).toEqual({ toneStyle: 'friendly' });
    expect(splitToneStyle('friendly+nope')).toEqual({ toneStyle: 'friendly' });
    expect(splitToneStyle(undefined)).toEqual({});
    const source = { toneStyle: 'mentor+hamnida', rawText: '자료' };
    const split = withSentenceEnding(source);
    expect(split).toEqual({ toneStyle: 'mentor', sentenceEnding: 'hamnida', rawText: '자료' });
    expect(source.toneStyle).toBe('mentor+hamnida');
    expect(withSentenceEnding(split)).toBe(split);
  });

  it('글쓰기 입구가 실제로 나눈다', () => {
    const code = readFileSync(new URL('../contentGenerator.ts', import.meta.url), 'utf8');
    expect(code).toMatch(/const prepared = withInstructionTitle\(withSentenceEnding\(source\)\);\s+return museGenerationSignal\.run\(options\.signal, \(\) => generateStructuredContentWithRun\(prepared, options\)\)/u);
    expect(code).toMatch(/finalContract \? `\\n\\n\$\{finalContract\}` : ''\}\$\{endingBlock/u);
  });

  it('고르지 않으면 존댓말이고, 평서체가 저절로 나오는 일은 없다', () => {
    for (const category of ['연예', '스포츠', '패션', '경제', '자동차', '', undefined]) {
      for (const toneStyle of ['friendly', 'professional', 'community_fan', undefined]) expect(resolveSentenceEnding({ toneStyle, category })).not.toBe('da');
    }
    expect(resolveSentenceEnding({ toneStyle: 'friendly', category: '패션' })).toBe('haeyo');
    expect(resolveSentenceEnding({ toneStyle: 'friendly', category: '경제' })).toBe('hamnida');
    expect(resolveSentenceEnding({ toneStyle: 'professional', category: '패션' })).toBe('hamnida');
    expect(resolveSentenceEnding({ chosen: 'da', toneStyle: 'professional', category: '경제' })).toBe('da');
  });
});

describe('새 글쓰기 지시문', () => {
  const make = (mode: typeof MODES[number], toneStyle: string, sentenceEnding?: string, categoryHint = '연예'): string =>
    buildCompactPromptFromSource({ rawText: '자료 '.repeat(100), toneStyle, sentenceEnding, categoryHint, metadata: { keywords: ['찾는 말'] } }, mode, { keyword: '찾는 말' });

  it('고른 말끝만 받는다 (모든 모드 × 네 말끝)', () => {
    const own: Record<SentenceEnding, RegExp> = { mix: /^말끝: ~(?:어요 와 ~습니다|습니다 와 ~(?:어요|는데요)) /u, haeyo: /^말끝: ~어요/u, hamnida: /^말끝: ~습니다/u, da: /^말끝: ~다 로/u };
    for (const mode of MODES) for (const ending of ENDINGS) expect(tailLine(make(mode, 'friendly', ending)), `${mode} ${ending}`).toMatch(own[ending]);
  });

  it('고르지 않으면 어느 글에도 평서체 카드가 나오지 않는다', () => {
    for (const mode of MODES) for (const category of ['연예', '스포츠', '패션', '건강']) expect(tailLine(make(mode, 'friendly', undefined, category))).not.toMatch(/^말끝: ~다 로/u);
  });

  it('사용자정의 모드에서 직접 쓴 지시가 있어도 고른 말끝은 전한다', () => {
    const own = (sentenceEnding?: string): string => buildCompactPromptFromSource({ rawText: '자료 '.repeat(100), customPrompt: '표를 넣어 줘', sentenceEnding }, 'custom', {});
    expect(tailLine(own('da'))).toMatch(/^말끝: ~다 로/u);
    expect(tailLine(own())).toBe('');
  });

  it('말투 설명은 분위기만 말하고 말끝을 정하지 않는다', () => {
    for (const tone of ['mom_cafe', 'professional', 'expert_review', 'formal', 'calm_info', 'community_fan', 'storyteller', 'text_hip', 'sincere_exposure', 'data_verified', 'humorous', 'mentor', 'self_interview']) {
      expect(compactToneLine(tone), tone).not.toMatch(/존댓말|~습니다|~해요|~요\b|반말/u);
    }
  });

  it('업체 글에는 반말 혼잣말 카드가 없다', () => {
    for (const ending of ENDINGS) { expect(endingCards(ending, 'business').length).toBeGreaterThan(0); expect(endingCards(ending, 'business').join(' ')).not.toMatch(/반말|웃긴/u); }
  });
});

describe('사진으로 쓰는 글', () => {
  const payload = (toneStyle: string): unknown => ({ toneStyle, images: ['a', 'b', 'c'].map((imageId) => ({ imageId, mimeType: 'image/png', imageBase64: 'AAAA' })) });

  it('사진 창에서 온 말투도 둘로 나뉘고, 글쓰기에 넘어간다', () => {
    expect(normalizeInferAndWritePayload(payload('friendly+da'))).toMatchObject({ toneStyle: 'friendly', sentenceEnding: 'da' });
    expect(normalizeInferAndWritePayload(payload('friendly'))).not.toHaveProperty('sentenceEnding');
    const read = (file: string): string => readFileSync(new URL(file, import.meta.url), 'utf8');
    expect(read('../main.ts')).toContain('sentenceEnding: normalized.sentenceEnding');
    expect(read('../contentGenerator.ts')).toMatch(/textModel: narrativeTextModel,\s+sentenceEnding: source\.sentenceEnding/u);
    expect(read('../imageNarrative/narrativeBuilder/photoPrompt.ts')).toContain('buildEndingFinalBlock(options.sentenceEnding)');
  });
});

describe('말끝 세기와 편집장', () => {
  it('문장 끝을 읽는다', () => {
    const cases: ReadonlyArray<readonly [string, SentenceEnding | null]> = [
      ['값이 올랐어요', 'haeyo'], ['그래서 샀죠 ㅋㅋ', 'haeyo'], ['값이 올랐습니다.', 'hamnida'], ['얼마일까요?', 'haeyo'], ['맞습니까?', 'hamnida'], ['값이 올랐다', 'da'],
      ['그게 아니다', 'da'], ['값이 오른다..', 'da'], ['그 말에 웃었는데', null], ['"안 간다"', null], ['민망했음', null], ['', null],
    ];
    for (const [line, ending] of cases) expect(endingOf(line), line).toBe(ending);
  });

  it('한 줄에 여러 문장이 있어도 따로 세고, 제목과 표는 세지 않는다', () => {
    const { counts, strays } = countEndings('# 제목이다\n## 소제목이다\n| 값 | 올랐다 |\n값이 올랐어요. 그래도 샀다. 잘 썼어요.', 'haeyo');
    expect(counts).toEqual({ haeyo: 2, hamnida: 0, da: 1 });
    expect(strays).toEqual(['그래도 샀다.']);
  });

  it('말끝이 어긋난 줄을 편집장에게 짚어 준다. 평서체에서는 한 줄도 봐주지 않는다', () => {
    const plain = '값이 올랐다\n그래도 샀다\n잘 썼습니다';
    expect(findEndingHints(plain, 'da')[0]).toContain('잘 썼습니다');
    expect(findEndingHints('값이 올랐다\n그래도 샀다', 'da')).toEqual([]);
    expect(findEndingHints(`${'값이 올랐어요\n그래서 샀죠\n'.repeat(10)}모르겠다`, 'haeyo')).toEqual([]);
    const desk = buildDeskPrompt({ mode: 'homefeed', article: plain, material: '자료', today: '2026년 12월 27일', ending: 'da' });
    expect(desk).toContain('이 글의 말끝은 "~다"인데');
    expect(desk).toContain('새로 쓰거나 고치는 줄의 말끝은 "~다"로 맞춘다');
  });

  it('옛 지시문에는 고른 때에만 맨 끝에 붙는다', () => {
    expect(buildEndingFinalBlock(undefined)).toBe('');
    expect(buildEndingFinalBlock('da')).toContain('평서체');
    expect(buildEndingFinalBlock('hamnida')).toContain('~습니다');
  });
});

describe('화면의 말끝 칸', () => {
  const page = (): Document => {
    const html = readFileSync(new URL('../../public/index.html', import.meta.url), 'utf8');
    const selects = [...html.matchAll(/<select id="(unified-tone-style|continuous-tone-style-select|continuous-modal-tone-style|ma-setting-tone)"[\s\S]*?<\/select>/gu)].map((m) => m[0]);
    expect(selects).toHaveLength(4);
    const doc = new Window().document as unknown as Document;
    doc.body.innerHTML = selects.map((select) => `<div>${select}</div>`).join('');
    return doc;
  };
  const pick = (doc: Document, id: string): HTMLSelectElement => doc.getElementById(id) as HTMLSelectElement;

  it('말투 칸 네 곳 모두에 붙고, 두 번 불러도 하나다', () => {
    const doc = page();
    expect(initSentenceEndingControl(doc)).toBe(4);
    expect(initSentenceEndingControl(doc)).toBe(0);
    expect([...pick(doc, 'unified-tone-style-ending').options].map((option) => option.value)).toEqual(['', ...ENDINGS]);
  });

  it('말투 칸의 값 하나로 읽히고 되돌려진다', () => {
    const doc = page(); initSentenceEndingControl(doc);
    const tone = pick(doc, 'unified-tone-style'); const ending = pick(doc, sentenceEndingSelectId('unified-tone-style'));
    expect(tone.value).toBe('friendly');
    ending.value = 'da';
    expect(tone.value).toBe('friendly+da');
    expect(splitToneStyle(tone.value)).toEqual({ toneStyle: 'friendly', sentenceEnding: 'da' });
    tone.value = 'mentor+hamnida';
    expect([ending.value, tone.selectedIndex >= 0, tone.value]).toEqual(['hamnida', true, 'mentor+hamnida']);
    tone.value = 'professional';
    expect([ending.value, tone.value]).toEqual(['', 'professional']);
  });

  it('말끝만 바꿔도 말투 칸의 변경 알림이 나간다 (본 화면 ↔ 설정 창 맞추기)', () => {
    const doc = page(); initSentenceEndingControl(doc);
    const main = pick(doc, 'continuous-tone-style-select'); const modal = pick(doc, 'continuous-modal-tone-style');
    main.addEventListener('change', () => { modal.value = main.value; });
    const ending = pick(doc, sentenceEndingSelectId(main.id));
    ending.value = 'da';
    ending.dispatchEvent(new (doc.defaultView as Window & typeof globalThis).Event('change'));
    expect(pick(doc, sentenceEndingSelectId(modal.id)).value).toBe('da');
  });

  it('대기열에는 말투 이름과 고른 말끝을 보여 준다', () => {
    expect(toneAndEndingLabel({ friendly: '친근한' }, 'friendly+da', '전문적')).toBe('친근한 · ~다');
    expect(toneAndEndingLabel({ friendly: '친근한' }, 'friendly', '전문적')).toBe('친근한');
    expect(SENTENCE_ENDING_SEPARATOR).toBe(ENDING_SEPARATOR);
    for (const ending of ENDINGS) expect(splitToneAndEnding(`friendly+${ending}`).ending).toBe(ending);
  });
});
