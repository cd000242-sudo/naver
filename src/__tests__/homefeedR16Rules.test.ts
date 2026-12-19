/**
 * [2026-12-09] Homefeed body rules from the owner's R16 prompt: opening on the title's scene, sentence headings, one
 * thread, optional opinion and closing question, polite blog voice, no tables. A same-material comparison showed the
 * app's posts doing the opposite on every one of these, so each rule is locked here at the place it was found.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { buildFullPrompt, loadPromptFile } from '../promptLoader';
import {
  HOMEFEED_PLAIN_REGISTER_ENABLED, resolveHomefeedPlainKind,
} from '../content/homefeedPlainRegister';
import {
  HOMEFEED_R16_BODY_FINAL_BLOCK, adaptClaimDisciplineForHomefeed,
} from '../content/homefeedR16Rules';
import {
  READER_STATE_OPENING_ISSUE, findIntroOpeningIssues,
} from '../content/homefeedIntroOpening';
import { buildBlueprintPrompt } from '../content/blueprint/buildBlueprintPrompt';
import { renderBlueprintMaterial } from '../content/blueprint/renderBlueprintMaterial';
import { selectHeadingRepairTargets, sentenceStyleAllowance } from '../content/headingStyleRepair';
import { resolveHeadingCountRange } from '../content/headingCountPolicy';

const readSrc = (relative: string): string => readFileSync(new URL(`../${relative}`, import.meta.url), 'utf8');

describe('R16 — plain register is off for homefeed', () => {
  it('no homefeed topic resolves to a plain kind, so every caller takes the polite path', () => {
    expect(HOMEFEED_PLAIN_REGISTER_ENABLED).toBe(false);
    for (const hint of ['연예', '스포츠', 'IT', '자동차', '건강', '']) {
      expect(resolveHomefeedPlainKind('homefeed', hint === '' ? 'general' : 'entertainment', hint)).toBeNull();
    }
  });

  it.each(['연예', '스포츠', 'IT', '자동차'])('the %s prompt keeps the polite voice and carries no plain-register block', (hint) => {
    const prompt = buildFullPrompt('homefeed', hint, false, 'community_fan');
    expect(prompt).not.toContain('[말투 최종 규칙 — 평서체');
    expect(prompt).not.toContain('평서체 주제');
    expect(prompt).toContain('기본은 낮은 존댓말');
  });
});

describe('R16 — final body block', () => {
  const prompt = buildFullPrompt('homefeed', '스포츠', false, 'friendly');

  it('closes the homefeed system prompt, after the topic craft block', () => {
    const at = prompt.lastIndexOf('[홈판 본문 최종 규칙');
    expect(at).toBeGreaterThan(prompt.indexOf('[주제 장치 — 스포츠'));
    expect(prompt.slice(at)).toContain(HOMEFEED_R16_BODY_FINAL_BLOCK);
  });

  it('states every R16 rule once', () => {
    for (const text of [
      '첫 문장은 제목이 앞세운 장면', '헷갈리기 쉽다', '도입 끝에서 풀고', '소제목: 3~5개', '명사 딱지',
      '앞에서 나온 장면·말을 뒤에서 한 번 다시 불러온다', '작성자 의견은 선택', '마지막 장면이나 결과',
      '친근한 존댓말', '표·목록·체크리스트는 쓰지 않는다', '기사에 따르면',
    ]) expect(HOMEFEED_R16_BODY_FINAL_BLOCK).toContain(text);
  });

  it('keeps the fact line: nothing is invented to fill a device', () => {
    expect(HOMEFEED_R16_BODY_FINAL_BLOCK).toContain('재료에 없는 사실·숫자·발언·체험을 만들지 않는다');
  });

  it('is only added for homefeed', () => {
    for (const mode of ['seo', 'mate', 'business', 'custom'] as const) {
      expect(buildFullPrompt(mode, '스포츠', false, 'friendly')).not.toContain('[홈판 본문 최종 규칙');
    }
  });
});

describe('R16 — no older line left that says the opposite', () => {
  const prompt = buildFullPrompt('homefeed', '연예', false, 'community_fan');

  it.each([
    '소제목은 4~6개를 기본으로 하고 10자 이내를 권장한다',
    '모바일 한 줄 안에서 읽히게 10자 이내로 쓴다',
    '독자가 실제로 겪는 상황이나 헷갈리는 지점',
    '비교 거리(전후·두 사람·원인과 대응)가 자료에 있으면 2열 표 1개',
    '비교할 거리(전후 · 두 사람 · 원인과 대응 등)가 자료에 있으면 2열 표 1개로 정리한다',
    '기본 전개 순서: 배경(인물·맥락)',
    '뉴스체(~습니다)와 수다체 중 주제에 맞는 하나를 골라',
    '[IC-4] 작성자 개인 의견을 넣지 않는다',
    '마지막 문단은 **핵심 숫자와 현재 진행 상태만 2~4문장**',
    '소제목마다 관찰 → 오해/반응 → 내 판단 순서로 풀고',
    '소제목 사이에 상황 → 갈림길 → 판단의 진행감',
  ])('the entertainment homefeed prompt no longer contains: %s', (line) => {
    expect(prompt).not.toContain(line);
  });

  it('keeps natural storytelling through the entertainment prompt, tone and agent review', () => {
    for (const layer of [prompt, readSrc('agentCli/agenticEnvelope.ts'), readSrc('contentJsonPromptFormat.ts')]) {
      expect(layer).not.toMatch(/질문 하한|최소 두 번 직접 쓴다|둘 중 하나를 고르게 하는 질문|작성자 의견 문단이? (?:1개|한 소제목)|개인적으로는 ~라고 봅니다/);
    }
    expect(prompt).toContain('[IC-8] 마지막 장면이나 결과');
    expect(prompt).toContain('[IC-4] 작성자 의견은 선택');
    expect(prompt).toContain('같은 발언을 요약한 뒤 다시 인용하지 않는다');
    expect(prompt).toContain('누가 누구를 선택했는지');
    expect(prompt).toContain('검증 과정은 본문에 쓰지 않는다');
    expect(prompt).toContain('제목은 한 장면에 집중한다');
    expect(prompt).not.toContain('질문형 + 짧은 판단형');
  });

  it('the homefeed heading spec asks for a sentence with a reversal or a new fact', () => {
    const spec = loadPromptFile('shared/headings-homefeed.prompt');
    expect(spec).toContain('반전·새 사실이 담긴 읽히는 한 줄');
    expect(spec).toContain('소제목 개수는 정보량에 맞춘다(3~5개)');
    expect(spec).not.toContain('10자 이내');
  });
});

describe('R16 — the shared claim-discipline file is adapted for homefeed only', () => {
  const original = loadPromptFile('shared/issue-claim-discipline.prompt');

  it('swaps IC-4 and IC-8 and leaves every other rule byte for byte', () => {
    const adapted = adaptClaimDisciplineForHomefeed(original);
    expect(adapted).not.toBe(original);
    for (const keep of ['[IC-1]', '[IC-2]', '[IC-3]', '[IC-5]', '[IC-6]', '[IC-7]']) {
      const block = (text: string): string => text.slice(text.indexOf(keep), text.indexOf('\n\n', text.indexOf(keep)));
      expect(block(adapted)).toBe(block(original));
    }
    expect(adapted).toContain('피해, 사망, 질병, 미성년자 소재는 의견 문단을 쓰지 않고');
  });

  it('reports a block it cannot find instead of throwing', () => {
    const missed: string[] = [];
    expect(adaptClaimDisciplineForHomefeed('아무 규칙도 없는 글', (marker) => missed.push(marker))).toBe('아무 규칙도 없는 글');
    expect(missed).toEqual(['[IC-4]', '[IC-8]']);
  });

  it('seo and mate keep the original text', () => {
    expect(buildFullPrompt('seo', '연예', false, 'friendly')).toContain('[IC-4] 작성자 개인 의견을 넣지 않는다');
  });
});

describe('R16 — the opening is the title\'s scene, not the reader\'s mood', () => {
  it.each([
    '가인이 유튜브에 나온 건 봤는데, 이게 정식 복귀인지 헷갈리기 쉽다. 기사 제목마다 숫자가 다르니 더 그렇다.',
    '김도영이 MVP를 또 받았다는 소식은 봤어도, 어떤 기록인지는 흐릿할 수 있다.',
    '내년 코인 과세가 되는 건지 미뤄지는 건지 갈피가 안 잡히죠. 이번에는 입장이 나왔습니다.',
    '처음 보면 누가 먼저 말을 바꿨는지 헷갈립니다.',
  ])('flags a reader-state first sentence: %s', (intro) => {
    expect(findIntroOpeningIssues(intro)).toContain(READER_STATE_OPENING_ISSUE);
  });

  it.each([
    '지난 11월 25일, 브아걸 가인은 짙은 스모키 화장을 하고 첫 촬영장에 들어섰습니다. 사람들이 알아보지 못할까 봐서였다고 해요.',
    '시행까지 두 달도 안 남은 시점에, 여당 대표가 코인 세금을 또 미루자고 정부에 공식 제안했습니다. 왜 굳이 이런 말을 했을까요?',
    '"갈피를 잡을 수 없었다"고 가인은 말했습니다. 그 한마디가 이번 복귀의 출발점이었어요.',
    'MVP, 홈런상, 장타율상, 수비상까지 트로피를 4개나 받았습니다. 그런데 가장 만족한 상은 따로 있었어요.',
  ])('passes a scene first sentence: %s', (intro) => {
    expect(findIntroOpeningIssues(intro)).not.toContain(READER_STATE_OPENING_ISSUE);
  });

  it('looks at the first sentence only', () => {
    expect(findIntroOpeningIssues('곽빈은 평균자책점 2.24로 1위였다. 처음엔 헷갈렸어요.')).toEqual([]);
  });
});

describe('R16 — the design call asks for a scene and sentence headings', () => {
  const prompt = buildBlueprintPrompt({ keyword: '가인 복귀', mode: 'homefeed', material: '자료'.repeat(200) });

  it('readerSituation is the opening scene, never the reader\'s confusion', () => {
    expect(prompt).toContain('도입 첫 문장이 될 장면');
    expect(prompt).toContain('독자의 기분은 적지 않는다');
    expect(prompt).not.toContain('헷갈리는 것, 막힌 것, 결정 못 한 것');
  });

  it('skeleton candidates are 3~5 sentences carrying a reversal or a new fact', () => {
    expect(prompt).toContain('소제목 후보 3~5개');
    expect(prompt).toContain('반전이나 새 사실이 담긴 문장 한 줄');
    expect(prompt).not.toContain('명사구 또는 짧은 질문형');
  });

  it('other modes keep the noun-phrase wording', () => {
    const seo = buildBlueprintPrompt({ keyword: '가인 복귀', mode: 'seo', material: '자료'.repeat(200) });
    expect(seo).toContain('명사구 또는 짧은 질문형');
  });

  it('the rendered block labels the scene and the heading candidates for homefeed only', () => {
    const blueprint = {
      angle: '질문', readerSituation: '11월 25일 스모키 화장을 한 가인', skeleton: ['소제목 하나', '소제목 둘', '소제목 셋'],
      quotes: [], facts: [], offTopic: [],
    } as never;
    const homefeed = renderBlueprintMaterial(blueprint, { mode: 'homefeed' });
    expect(homefeed).toContain('도입 첫 장면(도입부 첫 문장은 이 장면의 사건·숫자·발언으로 시작한다');
    expect(homefeed).toContain('각각 다른 반전·새 사실');
    const seo = renderBlueprintMaterial(blueprint, { mode: 'seo' });
    expect(seo).toContain('독자 상황(도입부 첫 문장은 이 장면에서 시작한다)');
  });
});

describe('R16 — homefeed headings are not rewritten into noun phrases', () => {
  const sentences = [
    { title: '2년 전에는 MVP를 받고도 실책 30개를 남겼습니다' },
    { title: '이승엽보다 19일 빨랐지만 소감은 달랐습니다' },
    { title: '그런데 내년에는 가장 어려운 자리로 갑니다' },
    { title: '이 상이야말로 욕심이 없었다고 했습니다' },
  ];

  it('keeps every sentence-style homefeed heading, including one that starts with a demonstrative', () => {
    expect(sentenceStyleAllowance('homefeed', 4)).toBe(4);
    expect(selectHeadingRepairTargets(sentences, 'homefeed')).toEqual([]);
  });

  it('still repairs a clipped fragment, and search modes are unchanged', () => {
    expect(selectHeadingRepairTargets([{ title: '의 출발점' }, ...sentences], 'homefeed')).toEqual([0]);
    expect(selectHeadingRepairTargets(sentences, 'seo').length).toBeGreaterThan(0);
  });

  it('the finalize step passes the homefeed flag so the log does not call it a contract violation', () => {
    expect(readSrc('contentGenerator.ts')).toContain("truncateHeadingTitles(finalContent, 60, { allowSentenceStyle: source.contentMode === 'homefeed' })");
  });
});

describe('R16 — heading count and the structure hints', () => {
  it('homefeed is 3~5 (issue-story too); fashion stays 3~4', () => {
    expect(resolveHeadingCountRange('homefeed')).toMatchObject({ min: 3, max: 5 });
    expect(resolveHeadingCountRange('homefeed', { issueStory: true })).toMatchObject({ min: 3, max: 5 });
    expect(resolveHeadingCountRange('homefeed', { fashion: true })).toMatchObject({ min: 3, max: 4 });
  });

  it('no structure hint puts an opinion into every heading', () => {
    const source = readSrc('promptLoader.ts');
    expect(source).not.toContain('독자 반응을 먼저 짚고 사실과 해석으로 이어감');
    expect(source).not.toContain('솔직한 의견에서 출발해 사실과 반응으로 정리');
    expect(source).not.toMatch(/fifoVariation:.*(작성자 의견 문단|질문으로 닫는다)/);
  });
});
