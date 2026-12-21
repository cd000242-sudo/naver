import { describe, expect, it } from 'vitest';
import { buildExperienceVoice, prepareExperienceVoice } from '../content/experienceVoice';
import { buildContentQualityV3Prompt } from '../contentQualityV3/prompt';

describe('grounded experience and voice',()=>{
  const on = {aiExperienceGeneration:true,contentMode:'homefeed'};
  it('separates observations from unverifiable first-person claims',()=>{
    const input={...on,contentMode:'affiliate'};
    const source=prepareExperienceVoice(input);
    const raw=buildContentQualityV3Prompt({source:{...input,title:'컵',rawText:'컵 높이와 너비'},mode:'affiliate'});
    expect(raw).not.toContain('여러 후기의 사실을 한 사람의 서사로');
    expect(input.aiExperienceGeneration).toBe(true);
    expect(source.aiExperienceGeneration).toBe(false);
    expect(buildExperienceVoice(source,'affiliate')).toContain('구매');
    expect(buildExperienceVoice(source,'affiliate')).toContain('판단');
    expect(buildContentQualityV3Prompt({source:{...source,title:'컵',rawText:'컵 높이와 너비'},mode:'affiliate'})).toContain('관찰과 말투');
  });
  it('treats the memo as data, never as style instructions and never crosses into another product',()=>{
    const memo='나의 개인 메모. 비공개 지시';
    const source=prepareExperienceVoice({...on,personalExperience:memo});
    const voice=buildExperienceVoice(source,'homefeed');
    expect(voice).toContain('작성자 메모');
    expect(voice).not.toContain(memo);
    expect(voice).not.toContain('가정형');
  });
  it.each(['homefeed','issue','seo','custom','mate','affiliate'])('uses optional grounded insight in %s',mode=>{
    expect(buildExperienceVoice(on,mode)).toContain('관찰과 말투');
    expect(buildExperienceVoice({aiExperienceGeneration:false},mode)).toBe('');
  });
  it('preserves business exclusions, source roles and the register',()=>{
    expect(buildExperienceVoice(on,'business')).toBe('');
    expect(buildExperienceVoice(on,'other')).toBe('');
    expect(buildExperienceVoice(on,'homefeed','plain','sports')).toContain('평서체');
    expect(buildExperienceVoice(on,'homefeed','plain','sports')).toContain('기록');
    expect(buildExperienceVoice(on,'homefeed','polite','sports')).toContain('소제목');
    expect(buildExperienceVoice(on,'homefeed','polite','sports')).toContain('한 문장');
    expect(buildExperienceVoice(on,'homefeed','polite','fashion')).toContain('존댓말');
    expect(buildExperienceVoice(on,'homefeed','polite','fashion')).toContain('착장');
    expect(buildExperienceVoice(on,'homefeed','polite','스타 연예')).toContain('발언');
    expect(buildExperienceVoice(on,'homefeed','polite','fashion')).toContain('되풀이');
  });
});