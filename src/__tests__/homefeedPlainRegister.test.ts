import { describe, expect, it } from 'vitest';
import { buildFullPrompt, resolveHomefeedPlainRegister } from '../promptLoader';
import { HOMEFEED_PLAIN_REGISTER_ENABLED, resolveHomefeedPlainKind } from '../content/homefeedPlainRegister';
import { buildVoiceProfileBlock, sampleVoiceProfile } from '../contentVoiceProfile';
import { assessQuality90Gate, toPlainRegisterDirective } from '../content/quality90Gate';
import { ENDING_VARIETY_SUGGESTION } from '../content/evaluators/humanlikeEval';

// [2026-11-16] Homefeed guide v5.2 wrote broadcast / celebrity / sports / IT·car posts in plain endings ("~다").
// [2026-12-09] Switched off for the owner's R16 prompt: every homefeed topic is a friendly polite blog voice. The module stays
// behind HOMEFEED_PLAIN_REGISTER_ENABLED so every caller keeps working; the helpers below are tested with the option passed
// in directly (plainRegister: true), which does not depend on the switch.
describe('homefeed plain register - switched off', () => {
  it('is disabled', () => {
    expect(HOMEFEED_PLAIN_REGISTER_ENABLED).toBe(false);
  });

  it.each(['연예', '드라마', '스포츠', 'IT', '자동차', '건강', '패션', '리빙', '사회', '경제', '', undefined])('homefeed %s is never plain', (hint) => {
    expect(resolveHomefeedPlainRegister('homefeed', hint)).toBeNull();
  });

  it.each(['seo', 'affiliate', 'business', 'custom'] as const)('%s mode never switches, even for 연예', (mode) => {
    expect(resolveHomefeedPlainRegister(mode, '연예')).toBeNull();
    expect(resolveHomefeedPlainRegister(mode, '자동차')).toBeNull();
  });

  it('cars (which resolve to the life category) are not plain either', () => {
    expect(resolveHomefeedPlainKind('homefeed', 'life', '자동차')).toBeNull();
    expect(resolveHomefeedPlainKind('homefeed', 'entertainment', '연예')).toBeNull();
  });
});

describe('homefeed plain register - prompt', () => {
  it.each(['연예', '스포츠', 'IT', '자동차'])('the %s prompt keeps the polite register and carries no plain-register block', (hint) => {
    const prompt = buildFullPrompt('homefeed', hint, false, 'community_fan');
    expect(prompt).not.toContain('[말투 최종 규칙 — 평서체');
    expect(prompt).not.toContain('평서체 주제');
    expect(prompt).not.toContain('카톡으로 썰 풀듯');
    expect(prompt).toContain('모든 글톤은 존댓말 기반이다');
    expect(prompt).toContain('기본은 낮은 존댓말');
    expect(prompt).not.toMatch(/자주 쓰는 어미 후보: [^\n]*~했다/);
  });

  it('applies the same way without a tone style (intro rewrite path)', () => {
    const noTone = buildFullPrompt('homefeed', '연예');
    expect(noTone).not.toContain('[말투 최종 규칙 — 평서체');
    expect(noTone).toContain('기본은 낮은 존댓말');
  });

  it('closes with the R16 body rules instead', () => {
    expect(buildFullPrompt('homefeed', '스포츠', false, 'friendly')).toContain('[홈판 본문 최종 규칙');
  });

  it('other modes are untouched', () => {
    const seo = buildFullPrompt('seo', '연예', false, 'friendly');
    expect(seo).not.toContain('평서체 주제');
    expect(seo).not.toContain('[말투 최종 규칙 — 평서체');
  });
});

describe('homefeed plain register - voice profile', () => {
  const profile = sampleVoiceProfile(() => 0.5);

  it('replaces the polite ending ratio line for plain posts only', () => {
    const plainBlock = buildVoiceProfileBlock(profile, { plainRegister: true });
    expect(plainBlock).toContain('평서체(~했다/~였다/~보인다/~싶다)가 기본');
    expect(plainBlock).not.toContain('해요체가 기본');
    expect(plainBlock).not.toContain('즐겨 쓰는 구어 종결');
    for (const ending of profile.signatureEndings) expect(plainBlock).not.toContain(ending);
    expect(buildVoiceProfileBlock(profile)).toContain('해요체가 기본');
  });
});

describe('homefeed plain register - regeneration directive', () => {
  const failing = () => ({
    mode: 'homefeed' as const,
    modeScore: { score: 60, details: {}, issues: [], suggestions: [] },
    humanlikeScore: { score: 55, details: {}, issues: ['어미 다양성 30%'], suggestions: [ENDING_VARIETY_SUGGESTION] },
    safetyScore: { score: 95, details: {}, issues: [], suggestions: [] },
    finalScore: 62,
    decision: 'retry' as const,
    retryDirective: null,
  });

  it('never pushes a plain-register post back toward polite endings', () => {
    const { directive } = assessQuality90Gate(failing() as never, 'homefeed', { plainRegister: true });
    expect(directive).toContain('존댓말로 바꾸지 않는다');
    expect(directive).toContain('평서체 안에서 어미를 다양하게');
    expect(directive).not.toContain('딱딱한 ~다 종결을 줄이고');
    expect(directive).not.toContain('~요/~네요/~답니다');
  });

  it('keeps the existing directive for polite posts', () => {
    const { directive } = assessQuality90Gate(failing() as never, 'homefeed');
    expect(directive).toContain('딱딱한 ~다 종결을 줄이고');
    expect(directive).toContain('~요/~네요/~답니다');
  });
});

describe('homefeed plain register - evaluator retry directive', () => {
  it('swaps the polite-ending advice inside an evaluator retry directive too', () => {
    const evaluatorDirective = `[Quality Gate — 재생성 지시 (homefeed 모드)]\n구체 개선 지시:\n  → ${ENDING_VARIETY_SUGGESTION}`;
    expect(toPlainRegisterDirective(evaluatorDirective)).not.toContain('~요/~네요/~답니다');
    expect(toPlainRegisterDirective(evaluatorDirective)).toContain('평서체 안에서 어미를 다양하게');
    const { directive } = assessQuality90Gate({
      mode: 'homefeed',
      modeScore: { score: 60, details: {}, issues: [], suggestions: [] },
      humanlikeScore: { score: 55, details: {}, issues: [], suggestions: [] },
      safetyScore: { score: 95, details: {}, issues: [], suggestions: [] },
      finalScore: 62,
      decision: 'retry',
      retryDirective: evaluatorDirective,
    } as never, 'homefeed', { plainRegister: true });
    expect(directive).not.toContain('~요/~네요/~답니다');
  });
});
