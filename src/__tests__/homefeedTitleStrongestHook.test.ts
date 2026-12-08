import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';

// 2026-12-08: the model's own first title dropped the strongest number / quote of the source (가인: "세상 돌아가는 것도 몰라" · 7년,
// 김예건: 18세 · 입단 10경기 만에). The title block now tells it to lead with the strongest fact that is already in the material.
const base = readFileSync(new URL('../prompts/homefeed/base.prompt', import.meta.url), 'utf8');
const titleBlock = base.slice(base.indexOf('[TITLE]'), base.indexOf('[STRUCTURE]'));

describe('homefeed base.prompt — lead with the strongest fact already in the material', () => {
  it('asks for the strongest number or quoted statement near the front of the title', () => {
    expect(titleBlock).toMatch(/가장 센 하나를 제목 앞쪽에 둔다/);
    expect(titleBlock).toMatch(/나이[^\n]*기간[^\n]*금액[^\n]*순위/);
    expect(titleBlock).toMatch(/당사자[^\n]*따옴표 발언/);
  });

  it('never allows inventing it: no source, no use', () => {
    expect(titleBlock).toContain('원문에 없으면 쓰지 않는다');
  });

  // [2026-12-08] The homefeed body call asks for five candidates now (was three).
  it('wants at least one of the five candidates to be written this way', () => {
    expect(titleBlock).toMatch(/후보 5개 중 하나 이상/);
  });

  it('shows the strong number and hands only "why / how" to the body, without deleting numbers to hide the answer', () => {
    expect(titleBlock).toMatch(/왜 · 어떻게[^\n]*본문/);
    expect(titleBlock).toMatch(/숫자를 지우지 않는다/);
  });

  it('keeps the safety rules next to it: no invented numbers or reactions, no unconfirmed private life', () => {
    expect(titleBlock).toMatch(/숫자·기간·직접 경험·인용·타인 반응은 입력 근거가 있을 때만/);
    expect(titleBlock).toMatch(/질문형 제목은 쓰지 않는다/);
  });
});
