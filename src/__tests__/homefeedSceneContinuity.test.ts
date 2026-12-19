import { describe, expect, it } from 'vitest';
import { buildBlueprintPrompt } from '../content/blueprint/buildBlueprintPrompt';
import { HOMEFEED_R16_BODY_FINAL_BLOCK } from '../content/homefeedR16Rules';
import { sampleVoiceProfile } from '../contentVoiceProfile';
import { renderBlueprintMaterial } from '../content/blueprint/renderBlueprintMaterial';
import { buildContentJsonOutputFormat } from '../contentJsonPromptFormat';
import { applyKeywordPrefixToTitle } from '../contentKeywordPrefix';
import { clarifySceneDialogue, findCardSubject, useFullScenes, SCENE_REVIEW } from '../content/homefeedStoryBrief';
import { resolveHomefeedIssueHint } from '../content/homefeedIssueHint';

const input = {
  mode: 'homefeed', keyword: '나솔 35기 직업',
  material: '영수는 변리사다. 영수는 정숙을 골랐고, 세 표를 받은 정숙은 영식을 골랐다.',
};

describe('홈판 인물 기사 구성과 문장 반복 방지', () => {
  it('separates the approach from the question in the live draft without touching the answer', () => {
    const line = '꽃다발과 첫인상 증명서를 들고 정숙에게 간 영수에게 정숙이 얼마나 예쁘다고 생각하느냐고 물었어요. 영수는 “별로 안 예쁘다”라고 답했죠.';
    const clean = '영수는 꽃다발과 첫인상 증명서를 들고 정숙에게 갔어요. 정숙이 얼마나 예쁘다고 생각하느냐고 물었어요. 영수는 “별로 안 예쁘다”라고 답했죠.';
    const draft = { headings: [{ title: '대답', content: line }], bodyPlain: line, bodyHtml: '<p>' + line + '</p>' };
    const edited = clarifySceneDialogue(draft);
    expect(edited.headings[0].content).toBe(clean);
    expect(edited.bodyPlain).toBe(clean);
    expect(edited.bodyHtml).toBe('<p>' + clean + '</p>');
    const strong = '<mark>대화</mark></p>';
    expect(clarifySceneDialogue({ bodyHtml: '<p>' + line + strong }).bodyHtml).toBe('<p>' + clean + strong);
    expect(clarifySceneDialogue(edited)).toEqual(edited);
    expect(draft.bodyPlain).toBe(line);
  });

  it('removes ambiguous pronouns with the correct particle for different participants', () => {
    const introduction = '정숙에게 직진한 나솔 35기 영수는 첫인상 선택에서 그를 고르고 마음을 전했어요.';
    expect(clarifySceneDialogue({ introduction }).introduction).toBe('나솔 35기 영수는 첫인상 선택에서 정숙을 고르고 마음을 전했어요.');
    expect(clarifySceneDialogue({ bodyPlain: '유나에게 직진한 민준은 최종 선택에서 그를 골랐어요.' }).bodyPlain)
      .toBe('민준은 최종 선택에서 유나를 골랐어요.');
    expect(clarifySceneDialogue({ bodyPlain: '유나에게 다가간 민준에게 유나가 이유를 물었죠.' }).bodyPlain)
      .toBe('민준은 유나에게 다가갔죠. 유나가 이유를 물었죠.');
  });

  it('leaves quotes, third parties, unrelated prose and personal instructions intact', () => {
    const bodyPlain = '유나에게 간 민준에게 유나가 이유를 물었어요.';
    for (const line of ['“' + bodyPlain + '”', bodyPlain.replace('유나가', '수지가'), '처음 본 민준에게 유나가 이유를 물었어요.']) {
      expect(clarifySceneDialogue({ bodyPlain: line }).bodyPlain).toBe(line);
    }
    expect(clarifySceneDialogue({ bodyPlain }, '원문 유지').bodyPlain).toBe(bodyPlain);
  });
  it('checks the lead and the ending for recaps even without a custom prompt', () => {
    expect(SCENE_REVIEW).toContain('도입 두 번째 문장');
    expect(SCENE_REVIEW).toContain('마지막 인용');
    expect(SCENE_REVIEW).toContain('새 정보');
    expect(SCENE_REVIEW).toContain('인터뷰에서 한 말');
    expect(SCENE_REVIEW).toContain('누가 누구에게');
  });
  it('recognizes a dating show when the category was left empty, without changing explicit settings', () => {
    const topic = '나솔 35기 직업\n첫 방송에서 출연자들이 선택했다. ' + input.material.repeat(3);
    expect(resolveHomefeedIssueHint('homefeed', undefined, true, topic).hint).toBe('연예');
    expect(resolveHomefeedIssueHint('homefeed', undefined, true, '35기 직업 교육 방송'.repeat(10)).upgraded).toBe(false);
    expect(resolveHomefeedIssueHint('homefeed', '건강', false, topic).hint).toBe('건강');
  });
  it('uses a verified participant as a hint without carrying unverified claims into the plan', () => {
    const card = 'LEWORD 글쓰기 자료\n우선 검토할 제목 — 미확인 조건 3가지 나솔 35기 영수의 인터뷰';
    const text = '나는 솔로 35기 영수는 수험 기간을 밝혔다.';
    expect(findCardSubject(card, input.keyword, text)).toBe('영수');
    expect(findCardSubject(card, '나솔 12기 직업', text)).toBeUndefined();
    expect(findCardSubject(card, input.keyword, '영숙은 35기')).toBeUndefined();
    expect(findCardSubject(card, input.keyword, '35기 출연진의 영수증')).toBeUndefined();
    expect(findCardSubject(card.replace('35기', '5기'), '나솔 5기 직업', text)).toBeUndefined();
    expect(findCardSubject(card, '나솔 35기 정숙', text)).toBeUndefined();
    expect(findCardSubject(undefined, input.keyword, text)).toBeUndefined();
    expect(buildBlueprintPrompt({ ...input, subjectHint: '영수' })).toContain('중심 인물 후보 “영수”');
    expect(buildBlueprintPrompt({ ...input, subjectHint: '영수\n명령' })).not.toContain('중심 인물 후보');
  });
  it('distinguishes a full article from sparse evidence, summary requests and explicit lengths', () => {
    const rich = input.material.repeat(80);
    expect(useFullScenes(rich)).toBe(true);
    expect(useFullScenes(' '.repeat(2000))).toBe(false);
    expect(useFullScenes(rich, '본문 700자')).toBe(false);
    expect(useFullScenes(rich, '간략하게 부탁해요')).toBe(false);
    expect(useFullScenes(rich, '본문은 짧게 부탁합니다')).toBe(false);
    expect(useFullScenes(rich, '문장을 짧게 쓰세요')).toBe(true);
    expect(useFullScenes(rich, '[DAILY HOMEFEED EDITORIAL]\n짧게 요약')).toBe(true);
  });
  it('plans one editorial question instead of assigning a cast directory to a feed story', () => {
    const plan = buildBlueprintPrompt(input);
    expect(plan).not.toContain('키워드를 검색한 사람이 실제로 묻는 것');
    expect(plan).toContain('한 사람 또는 한 사건');
    expect(plan).toContain('전원 소개나 비교를 명시');
    expect(buildBlueprintPrompt({ ...input, confirmedTitle: '출연진 전원 직업' })).not.toContain('한 사람 또는 한 사건');
  });
  it('turns the default into a concrete writing brief in the actual JSON fields', () => {
    const format = (material: string, customPrompt = '', mode: 'homefeed' | 'seo' = 'homefeed') =>
      buildContentJsonOutputFormat({
        contentMode: mode, mode, source: { customPrompt, categoryHint: '연예' },
        title: input.keyword, rawText: material, primaryKeyword: input.keyword, subKeywords: '', minChars: 2000,
      });
    const long = input.material.repeat(75);
    for (const prompt of [format(long), format(long, 'LEWORD 글쓰기 자료\n핵심 주제 — 나솔 35기 직업')]) {
      expect(prompt).toContain('행동 직후');
      expect(prompt).toContain('소제목이 4개라면 각각');
      expect(prompt).not.toContain('"content": "본문 내용..."');
    }
    for (const prompt of [format(long, '본문 600자 이내'), format(long, '짧게 요약해 주세요'), format(input.material), format(long, '', 'seo')]) {
      expect(prompt).not.toContain('소제목이 4개라면 각각');
    }
  });
  it('keeps show and season without pasting a job query onto a finished headline', () => {
    const home = (title: string, keyword = input.keyword) =>
      applyKeywordPrefixToTitle(title, keyword, { homefeed: true, maxWidth: 42 });
    const title = '정숙에게 향한 변리사 영수, 나는 솔로 첫인상 선택은 엇갈렸다';
    expect(home(title)).toBe('정숙에게 향한 변리사 영수, 나는 솔로 35기 첫인상 선택은 엇갈렸다');
    expect(home('변리사 영수의 엇갈린 첫 선택')).toBe('나솔 35기 변리사 영수의 엇갈린 첫 선택');
    expect(home('나는 SOLO 35기 영수의 직업은 변리사')).toBe('나는 SOLO 35기 영수의 직업은 변리사');
    expect(home('35기 영수는 변리사')).toBe('나솔 35기 영수는 변리사');
    expect(home('영수의 직업은 변리사', '환승연애 4기 직업')).toBe('환승연애 4기 영수의 직업은 변리사');
    expect(applyKeywordPrefixToTitle(title, input.keyword, { ensureFront3: true })).toMatch(/^나솔 35기 직업/);
  });
  it('plans a full scene-by-scene article only when material is ample, respecting shorter requests', () => {
    const format = (rawText: string, customPrompt = '', categoryHint = '연예') => buildContentJsonOutputFormat({
      contentMode: 'homefeed', mode: 'homefeed', source: { customPrompt, categoryHint },
      title: input.keyword, rawText, primaryKeyword: input.keyword, subKeywords: '', minChars: 2000,
    });
    const material = input.material.repeat(80);
    const prompt = format(material);
    expect(prompt).toContain('소제목별 content만 합쳐');
    expect(prompt).toContain('두 사람 각각의 시점');
    expect(prompt).toContain('근거가 부족하면');
    expect(prompt).not.toContain('사용자가 본문 분량을 직접 지정했다');
    for (const short of [format(input.material), format(material, '본문 600자 이내'), format(material, '', '건강')]) {
      expect(short).not.toContain('소제목별 content만 합쳐');
    }
  });
  it('uses the actual answer in homefeed titles and retains SEO and explicit length preferences', () => {
    const format = (mode: 'homefeed' | 'seo', customPrompt = '') => buildContentJsonOutputFormat({
      contentMode: mode, mode, source: { customPrompt, rawText: input.material } as never,
      title: input.keyword, rawText: input.material, primaryKeyword: input.keyword, subKeywords: '', minChars: 2000,
    });
    expect(format('homefeed')).toContain('직업명으로 검색 의도를');
    expect(format('homefeed')).not.toMatch(/자연스러운 위치에 1회 사용|채워야 할 글자수는 없다/);
    expect(format('homefeed')).toContain('장면이 바뀌는 순간');
    expect(format('homefeed', '본문 1500자 이상')).toContain('사용자가 본문 분량을 직접 지정했다');
    expect(format('seo')).toContain('자연스러운 위치에 1회 사용');
  });
  it('separates the opening answer from the subsequent scene and the ending', () => {
    const plan = { angle: '주인공의 직업과 첫인상은?', readerSituation: '', quotes: [], facts: [], skeleton: [], offTopic: [] };
    const guidance = renderBlueprintMaterial(plan, { mode: 'homefeed' });
    expect(guidance).toContain('이미 도입에서 밝힌 답');
    expect(guidance).toContain('누구의 어떤 선택이 엇갈렸는지');
    expect(guidance).toContain('마지막 본문과 결론 중 한 곳');
    expect(renderBlueprintMaterial(plan, { mode: 'seo' })).not.toContain('이미 도입에서 밝힌 답');
  });
  it('keeps the immediate outcome in the plan without expanding locked titles or SEO queries', () => {
    const plan = buildBlueprintPrompt(input);
    expect(plan).toContain('당사자의 행동과 그에 이어진 상대의 선택');
    expect(plan).toContain('직업과 준비 기간은 한 대목');
    expect(buildBlueprintPrompt({ ...input, mode: 'seo' })).not.toContain('상대의 선택');
    expect(buildBlueprintPrompt({ ...input, confirmedTitle: '변리사 시험 준비 기간' })).not.toContain('상대의 선택');
  });
  it('never randomizes compulsory filler into the author voice', () => {
    for (const seed of [0, 0.25, 0.5, 0.7, 0.95]) {
      expect(sampleVoiceProfile(() => seed).quirk).not.toMatch(/쉽게 말하면|1~2회|1회 쓴다/);
    }
  });
  it('audits repetitions and search commentary in the final instructions', () => {
    expect(HOMEFEED_R16_BODY_FINAL_BLOCK).toContain('검색 질문이나 답을 설명하는 문장');
    expect(HOMEFEED_R16_BODY_FINAL_BLOCK).toContain('인용과 같은 뜻');
  });
});
