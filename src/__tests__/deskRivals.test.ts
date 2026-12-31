// The desk once traded the product in a finished comparison, line by line (2026-12-31): the heading spoke of one, the text of another.
import { describe, expect, it } from 'vitest';
import { applyDeskEdits, createGuardContext, rejectReason, type DeskEdit } from '../content/deskEdit/deskPatch';
import { isPriceGap } from '../content/deskEdit/deskNumbers';
import { readRivals } from '../content/deskEdit/deskRivals';

const MATERIAL = `도씨 커플 겨울 잠옷 세트 23,900원. 카라에 앞섬까지 갖춘 위아래 한 벌이다. 상의 주머니가 있다.

=== 같은 종류로 같이 뜨는 상품 ===
이 상품: 별점 4.88, 후기 23,145개, 무료 배송
더 싼 것
- 폭스클럽 원피스 잠옷 빅사이즈 커플 피치기모 / 17,900원 / 별점 4.82, 후기 3,981개
값이 비슷한 것
- 오프아워 어반루시드 남녀공용 극세사 잠옷 / 24,900원 / 별점 4.89, 후기 316개
- 커플 밀크폼 극세사 잠옷 / 29,900원부터 / 별점 4.85, 후기 1,295개

=== 상세 설명 ===
- 다른 칸의 줄 / 9,900원 / 끝`;
const WEIGHED = '폭스클럽 원피스 잠옷은 17,900원이에요\n도씨가 23,900원이니까 6,000원을 더 내는 셈이죠\n\n허리에 고무줄 닿는 것부터 싫은 분은 싼 원피스 쪽이 나아요\n저는 도씨를 담아요\n상의 주머니에 휴대폰이 들어가거든요';
const PLAIN = '도씨는 한 벌에 23,900원이에요\n카라에 앞섬까지 갖춘 위아래 한 벌이죠\n상의 주머니에 휴대폰이 들어가거든요';
const edit = (over: Partial<DeskEdit>): DeskEdit => ({ why: '사실', find: '', replace: '', proof: '오프아워 어반루시드 남녀공용 극세사 잠옷 / 24,900원', ...over });

describe('the product a post is weighed against', () => {
  it('reads the names and prices of the shelf, and no other part of the material', () => {
    expect(readRivals(MATERIAL)).toEqual([{ maker: '폭스클럽', price: '17900' }, { maker: '오프아워', price: '24900' }, { maker: '', price: '29900' }]);
    expect(readRivals('상품 목록이 없는 자료')).toEqual([]);
  });

  it('is not traded for another one, by name or by price', () => {
    const ctx = createGuardContext('affiliate', MATERIAL, WEIGHED);
    const find = '허리에 고무줄 닿는 것부터 싫은 분은 싼 원피스 쪽이 나아요';
    expect(rejectReason(edit({ find, replace: '꼭 극세사여야 하는 분은 오프아워 쪽이 나아요' }), ctx)).toMatch(/견주던 상품/);
    expect(rejectReason(edit({ find, replace: '꼭 극세사여야 하는 분은 24,900원짜리가 나아요' }), ctx)).toMatch(/견주던 상품/);
    expect(rejectReason(edit({ find, replace: '허리 고무줄이 싫은 분은 폭스클럽 원피스가 나아요', proof: '폭스클럽 원피스 잠옷 빅사이즈' }), ctx)).toBe('');
  });

  it('keeps the heading when the trade under it was refused', () => {
    const ctx = createGuardContext('affiliate', MATERIAL, WEIGHED);
    const article = { title: '커플 겨울 잠옷 두 벌에 47,800원', titleLocked: false, sections: [{ id: 's1', title: '6천 원 싼 원피스 잠옷 옆에 놓아 보면', editable: true, text: WEIGHED }] };
    const out = applyDeskEdits(article, [
      edit({ find: '폭스클럽 원피스 잠옷은 17,900원이에요', replace: '오프아워 극세사 잠옷은 24,900원이에요' }),
      edit({ why: '소제목', find: '6천 원 싼 원피스 잠옷 옆에 놓아 보면', replace: '천 원 비싼 극세사 잠옷 옆에 놓아 보면' }),
    ], ctx);
    expect(out.used).toEqual([]);
    expect(out.headings).toEqual({});
  });

  it('comes in with its price when the post had no comparison yet', () => {
    const ctx = createGuardContext('affiliate', MATERIAL, PLAIN);
    const find = '도씨는 한 벌에 23,900원이에요';
    expect(rejectReason(edit({ find, replace: '오프아워 쪽보다 도씨가 싸요' }), ctx)).toMatch(/값 없이/);
    expect(rejectReason(edit({ find, replace: '도씨는 한 벌에 23,900원이에요\n24,900원인 오프아워보다 1,000원 싸요' }), ctx)).toBe('');
    expect(rejectReason(edit({ find, replace: '도씨는 한 벌에 23,900원이에요\n24,900원인 오프아워보다 3,000원 싸요' }), ctx)).toMatch(/없는 숫자 3000/);
  });

  it('counts a gap only between two prices of the same line', () => {
    expect(isPriceGap('1000', '24,900원과 23,900원이라 1,000원 차이')).toBe(true);
    expect(isPriceGap('1000', '23,900원이라 1,000원 차이')).toBe(false);
  });

  it('lets the number of reviews be said without counting it as reading a review out', () => {
    const ctx = createGuardContext('affiliate', MATERIAL, PLAIN);
    const find = '상의 주머니에 휴대폰이 들어가거든요';
    expect(rejectReason(edit({ why: '말맛', find, replace: '후기는 23,145개, 별점은 4.88이에요', proof: '' }), ctx)).toBe('');
    expect(rejectReason(edit({ why: '말맛', find, replace: '후기에 휴대폰이 들어간다는 말이 있어요', proof: '' }), ctx)).toMatch(/남의 말/);
  });
});
