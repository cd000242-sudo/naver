import { describe, expect, it } from 'vitest';
import { optimizeContentForNaver } from '../contentOptimizer.js';

/**
 * [2026-09-22 attribution/후처리 원칙] LOW_QUALITY_2025 는 한때 /[A-Z]{5,}/, /\d+%\s*할인/,
 * /무료\s*배송/, /최저가\s*보장/ 를 스팸으로 간주해 지웠다 — 이는 실제 모델명(NVIDIA, GEFORCE)과
 * 진짜 할인율/배송 정보를 파괴했다. 이 패턴들을 제거했으므로 아래 텍스트는 그대로 살아남아야 한다.
 */
describe('optimizeContentForNaver — low-quality pattern narrowing', () => {
  it('preserves real model names and discount/shipping facts', () => {
    const body = 'NVIDIA GEFORCE RTX 4070을 30% 할인된 가격에 구매했습니다. 무료 배송도 함께 왔고 최저가 보장 조건까지 확인했습니다.';
    const out = String(optimizeContentForNaver(body, 'professional', true, { skipDictInjection: true }));

    expect(out).toContain('NVIDIA');
    expect(out).toContain('GEFORCE');
    expect(out).toContain('30% 할인');
    expect(out).toContain('무료 배송');
    expect(out).toContain('최저가 보장');
  });

  it('still removes spam repetition and decorative clutter', () => {
    const body = '정말정말정말정말 좋아요..... ★★★★★ 완전 최고입니다.';
    const out = String(optimizeContentForNaver(body, 'professional', true, { skipDictInjection: true }));

    expect(out).not.toMatch(/★{3,}/);
  });

  // [2026-12-25] Measured on 128 real runs: the model wrote a stiff synonym once, the app added 27 more.
  it('never swaps plain spoken words for stiff synonyms', () => {
    const body = '이런 말은 좋은 뜻이에요. 많은 사람이 그런 줄 알았죠. 괜찮은 선택이에요.';
    const runs = Array.from({ length: 60 }, () => String(optimizeContentForNaver(body, 'friendly', true, { skipDictInjection: true })));

    expect(new Set(runs)).toEqual(new Set([body]));
  });

  it('does not cut words out of the middle of a sentence', () => {
    const body = '선착순 마감이 아니라 기간 안에만 내면 돼요. 이번 색은 한정 수량이라 다시 안 나와요. 기적의 역전승이었죠.';

    expect(optimizeContentForNaver(body, 'friendly', true, { skipDictInjection: true })).toBe(body);
  });

  it('keeps an excited quote as it was said but trims a wall of marks', () => {
    expect(optimizeContentForNaver('"오일이 콸콸!!!"', 'friendly', true, { skipDictInjection: true })).toBe('"오일이 콸콸!!!"');
    expect(optimizeContentForNaver('대박이에요!!!!!!', 'friendly', true, { skipDictInjection: true })).toBe('대박이에요!!!');
  });

  // Every one of the 7 hits in 134 real runs broke a good sentence; one of them erased a stated amount.
  it.each([
    '여러분은 어떻게 생각하시나요?',
    '1년 더 남았다는 사실 알고 계셨나요?',
    '핑크뮬리만 있는 곳이 아니라는 점도 참고하세요.',
    '7억~8억 원 이상을 언급했습니다. 차용증에 관한 내용이었습니다.',
    '지금까지 쌓은 순위를 지킬지는 단지가 어디냐에 달렸어요. 결과는 최고였습니다.',
    '진짜 진짜 맛있었어요.',
  ])('keeps a sentence whole: %s', (body) => {
    expect(optimizeContentForNaver(body, 'friendly', true, { skipDictInjection: true })).toBe(body);
  });

  it('drops a sign-off as a whole sentence, never half of it', () => {
    const body = '색은 네 가지예요.\n\n이 글이 도움이 되었으면 좋겠습니다. 끝까지 읽어 주셔서 감사합니다.';

    expect(optimizeContentForNaver(body, 'friendly', true, { skipDictInjection: true })).toBe('색은 네 가지예요.');
  });
});
