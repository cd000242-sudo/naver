/**
 * [v2.11.135] 홈판 이슈 스토리 골격 회귀 잠금.
 *
 * 실노출 메이트 글 20편 실측: 홈판 지배종은 "이야기형"(인용 훅 제목,
 * 타임라인 본문, 소제목 0~3, 초단문단)인데 기존 base 골격(실용 정보글,
 * 소제목 3~7)이 이를 억제했다. 이슈형 카테고리(연예·시사)에만 스토리
 * 골격을 마지막에 주입해 오버라이드하고, 실용 카테고리는 기존 유지.
 */
import { describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { buildSystemPrompt, resolveCategory } from '../promptLoader';

const ROOT = path.resolve(__dirname, '..');

describe('issue-story 골격 파일', () => {
  const prompt = fs.readFileSync(path.join(ROOT, 'prompts/homefeed/issue-story.prompt'), 'utf-8');

  it('제목 2공식·도입(base 정본 그대로)·타임라인 본문·마무리 규칙을 담는다', () => {
    expect(prompt).toContain('[ISSUE-STORY]');
    expect(prompt).toContain('인용 훅형');
    expect(prompt).toContain('정체 숨김형');
    // [2026-12-01] 추측 질문형 공식은 뺐다 — 강의: "왜, 누구의, 정체는" 하고 묻는 제목은 만들지 않는다.
    expect(prompt).not.toContain('추측 질문형');
    // [2026-12-01] 강의 1탄 84~86: 뉴스 리드형·"알아볼게요" 예고 도입 유형을 없애고 base [GAMMA-7] 한 가지로 맞췄다.
    expect(prompt).not.toContain('뉴스 리드형');
    expect(prompt).toContain('"최근 ○○가 화제입니다" 같은 뉴스 리드로 열지 않고');
    // [2026-09-17 실측] 같은 사건에서 시간순 정리는 18~20위, 모순 한 지점을 파고든 글이 1위였다.
    // 타임라인은 '각도를 못 고른 경우의 기본값'으로 내려가고 [각도] 선택이 앞에 왔다.
    expect(prompt).toContain('[각도');
    // [2026-12-09 R16] 시간순 기본 전개(배경 → 사건 → 발언 → 반응 → 전망)는 없앴다 — 기사 정리형 줄기의 뿌리였다.
    expect(prompt).not.toContain('기본 전개 순서');
    expect(prompt).toContain('기사 순서(배경 → 사건 → 반응 → 전망)나 시간순으로 채우지 않는다');
    expect(prompt).toContain('소제목은 3~5개'); // [2026-12-09] R16 — 그 전에는 4~6개(지침 v5.2), 예전 0~3개
    expect(prompt).toContain('문단은 2문장 이하'); // [2026-12-01] 코드(홈판 문단 2문장)·실측에 맞춤 — 지침 v5.2 의 3문장 기본을 대체
  });

  it('환각·명예훼손 가드를 골격보다 우선한다고 명시한다', () => {
    expect(prompt).toContain('자료에 실제로 있는 발언·문장만');
    expect(prompt).toContain('단정하거나 암시로 기정사실화하지 않는다');
    expect(prompt).toMatch(/\[SECTION -2\] 충실도.*언제나 이 골격보다 우선/);
  });

  it('정체 숨김 제목은 도입에서 반드시 공개하도록 강제한다 (낚시 금지)', () => {
    expect(prompt).toContain('도입 3~5줄 안에서 주체를 공개한다');
  });
});

describe('라우팅 — 이슈형만 스토리 골격, 실용형은 기존 유지', () => {
  it('homefeed + 연예/시사에는 issue-story가 주입된다', () => {
    expect(buildSystemPrompt('homefeed', 'entertainment')).toContain('[ISSUE-STORY]');
    expect(buildSystemPrompt('homefeed', 'society')).toContain('[ISSUE-STORY]');
  });

  it('homefeed 실용 카테고리(tips/health/general)에는 주입되지 않는다', () => {
    expect(buildSystemPrompt('homefeed', 'tips')).not.toContain('[ISSUE-STORY]');
    expect(buildSystemPrompt('homefeed', 'health')).not.toContain('[ISSUE-STORY]');
    expect(buildSystemPrompt('homefeed', 'general')).not.toContain('[ISSUE-STORY]');
  });

  it('seo/mate 모드는 영향받지 않는다', () => {
    expect(buildSystemPrompt('seo', 'entertainment')).not.toContain('[ISSUE-STORY]');
    expect(buildSystemPrompt('mate', 'entertainment')).not.toContain('[ISSUE-STORY]');
  });

  it('스토리 골격은 base·90+ 계약보다 뒤에 놓여 오버라이드 우선권을 가진다', () => {
    const composed = buildSystemPrompt('homefeed', 'entertainment');
    // [2026-08-05] 배치 2b부터 카테고리 파일이 ★ 선언에서 [ISSUE-STORY]를 참조한다
    // (골격 후행·자기 양보 원용 선언). 첫 매치는 그 참조라서 골격 블록 자체는
    // lastIndexOf 로 찾는다 — 조립본에 참조 1회 + 골격 1회가 실린다.
    const skeletonAt = composed.lastIndexOf('[ISSUE-STORY]');
    expect(skeletonAt).toBeGreaterThan(composed.indexOf('[HOMEFEED BASE PROMPT'));
    expect(skeletonAt).toBeGreaterThan(composed.indexOf('HOMEFEED 90+ QUALITY CONTRACT'));
    // 참조와 골격이 실제로 둘 다 실려 있는지도 확인한다.
    expect(composed.indexOf('[ISSUE-STORY]')).toBeLessThan(skeletonAt);
  });

  it('스포츠/경제 힌트가 이슈형 카테고리로 해석된다', () => {
    expect(resolveCategory('스포츠')).toBe('entertainment');
    expect(resolveCategory('경제')).toBe('society');
    expect(resolveCategory('연예')).toBe('entertainment');
  });
});
