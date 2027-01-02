/** SPEC-BLUEPRINT-2026 Phase 3 — god file 배선 계약(소스 텍스트 핀). */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const source = fs.readFileSync(path.resolve(__dirname, '../contentGenerator.ts'), 'utf8');

describe('설계도 필드 바인딩 배선', () => {
  it('도입부 패치는 설계도 readerSituation 을 받는다', () => {
    expect(source).toContain('readerSituation: string = \'\',');
    // [2026-12-01 v2.11.414] The situation is a reference, not the first sentence: copying it produced one stock opening.
    expect(source).toContain('- 참고할 도입 첫 장면(설계도 — 문구를 그대로 옮기지 않는다): ${readerSituation}');
    expect(source).toMatch(/introIssues,\s*blueprintReaderSituation,\s*\);/);
  });

  it('인용 삽입 보정은 본문 직접 인용 0 + 설계도 인용 존재 + 유료 보정 허용일 때만, 고른 엔진 라우트로 간다', () => {
    expect(source).toContain('if (allowPaidPostGenerationRepair && blueprintRoute && blueprintQuoteItems.length > 0');
    expect(source).toContain('if (countDirectQuotes(bodyForQuotes) === 0) {');
    expect(source).toContain('{ complete: blueprintRoute.callModel, log: (message) => console.log(message) }');
    expect(source).toContain('[Blueprint] 바인딩: 도입부 패치 ${blueprintIntroPatched} · 인용 삽입 ${blueprintQuoteInserted}');
  });
});

describe('설계도 질문(angle) 보존 — 2026-09-06 R1 계측', () => {
  it('설계도의 질문을 생성 결과에 __blueprintAngle 로 남겨 결론과 대조할 수 있게 한다', () => {
    expect(source).toContain("let blueprintAngle = '';");
    expect(source).toContain('blueprintAngle = blueprintRun.result.blueprint.angle;');
    expect(source).toMatch(/if \(blueprintAngle\) \(parsed as any\)\.__blueprintAngle = blueprintAngle;/);
  });
});

describe('구독 엔진 설계도 예산', () => {
  it('구독 CLI 는 5분, API 는 45초 — 라벨이 아니라 subscription 플래그로 가른다', () => {
    expect(source).toContain('timeoutMs: route.subscription ? 300_000 : 45_000');
    expect(source).toContain('...(route.subscription ? { timeoutMs: 300_000 } : {})');
    expect(source).not.toContain("blueprintRoute.engine.startsWith('agent-')");
  });
});
