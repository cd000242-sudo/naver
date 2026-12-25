import { describe, expect, it } from 'vitest';

import { auditAffiliateAuthenticity, buildAffiliateAuthenticityContract } from '../content/affiliateAuthenticity';
import { findOwnUseClaims } from '../content/affiliatePickerVoice';
import { buildFullPrompt } from '../promptLoader';

// 2026-12-25 owner: people click but do not buy. The author picks for the reader ("제가 골라 드릴게요") and,
// without a memo, never says they bought, wore or used the product.
describe('findOwnUseClaims', () => {
  it('finds a claim of having bought, worn or used the product', () => {
    for (const claim of [
      '제가 입어 보니 바지가 길었어요.', '저는 두 벌 샀어요.', '저희 집도 주문했어요.',
      '직접 써보니 소음이 적었어요.', '받아보니 색이 차분해요.', '제가 써 봤는데 괜찮았어요.',
    ]) expect(findOwnUseClaims(claim), claim).toHaveLength(1);
  });

  it('lets the picker judge, speak to the reader and be honest about not having used it', () => {
    for (const fine of [
      '저라면 M을 골라요.', '제가 볼 때 이 잠옷은 바지 길이에서 갈려요.', '제가 입어 본 건 아니에요.',
      '사 두면 겨울 내내 입어요.', '입어 보시고 크면 한 치수 줄이세요.', '산 분들이 공통으로 짚은 건 길이예요.',
      '제가 골라 드릴게요.', '써 본 분들은 소리가 작다고 해요.',
    ]) expect(findOwnUseClaims(fine), fine).toEqual([]);
  });
});

describe('the audit asks for a rewrite, it does not block', () => {
  const body = '저는 두 벌 샀어요. 입어 보니 바지가 길게 나왔어요. 키가 작으면 한 치수 줄이세요. 다만 색은 화면보다 진해요.';
  it('flags own-use claims without a memo', () => {
    const report = auditAffiliateAuthenticity({ body, evidenceMode: 'review_synthesis', aiExperienceOptIn: true });
    expect(report.issues.map((issue) => issue.code)).toContain('CLAIMED_OWN_USE');
    expect(report.hardFail).toBe(false);
  });

  it('leaves the author’s real memo alone', () => {
    const report = auditAffiliateAuthenticity({ body, evidenceMode: 'first_party', aiExperienceOptIn: true });
    expect(report.issues.map((issue) => issue.code)).not.toContain('CLAIMED_OWN_USE');
    const contract = buildAffiliateAuthenticityContract({
      productReviews: ['바지가 길어요'], aiExperienceGeneration: true, personalExperience: '두 달째 매일 밤 입고 있습니다. 바지가 길어서 접어 입어요.',
    } as never);
    expect(contract).not.toContain('PICKER');
  });
});

it('the product block no longer tells the engine that buyers’ facts are its own memories', () => {
  const block = (aiExperienceGeneration: boolean) => buildFullPrompt('affiliate', undefined, false, 'friendly', {
    name: '도씨 커플 잠옷', reviews: ['바지가 길게 나왔어요'], aiExperienceGeneration,
  } as never);
  expect(block(true)).toContain('독자 대신 골라 준다');
  expect(block(true)).not.toContain('전부 내가 겪은 일이다');
  expect(block(false)).toContain('실제 구매자 리뷰');
});
