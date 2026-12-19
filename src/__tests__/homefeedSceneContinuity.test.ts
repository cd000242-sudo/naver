import { describe, expect, it } from 'vitest';
import { buildBlueprintPrompt } from '../content/blueprint/buildBlueprintPrompt';
import { HOMEFEED_R16_BODY_FINAL_BLOCK } from '../content/homefeedR16Rules';
import { sampleVoiceProfile } from '../contentVoiceProfile';
import { renderBlueprintMaterial } from '../content/blueprint/renderBlueprintMaterial';
import { buildContentJsonOutputFormat } from '../contentJsonPromptFormat';
import { applyKeywordPrefixToTitle } from '../contentKeywordPrefix';

const input = {
  mode: 'homefeed', keyword: '나솔 35기 직업',
  material: '영수는 변리사다. 영수는 정숙을 골랐고, 세 표를 받은 정숙은 영식을 골랐다.',
};

describe('홈판 인물 기사 구성과 문장 반복 방지', () => {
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
