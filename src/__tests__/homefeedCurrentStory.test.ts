import { describe, expect, it } from 'vitest';
import { currentStoryBrief } from '../content/homefeedStoryBrief';

describe('keyword homefeed reporting', () => {
  it('distinguishes an event from recent reposts and independent confirmation', () => {
    const text = currentStoryBrief('sports', '손흥민');
    expect(text).toContain('게시일');
    expect(text).toContain('사건일');
    expect(text).toContain('재인용');
    expect(text).toContain('키워드');
    expect(text).toContain('날짜가 불분명');
  });

  it.each(['sports', '스포츠'])('explains a sports result in context for %s', category => {
    const text = currentStoryBrief(category, '손흥민');
    expect(text).toContain('경기');
    expect(text).toContain('시즌');
    expect(text).toContain('전환점');
    expect(text).toContain('예정');
    expect(text).not.toContain('착장');
  });

  it.each([['fashion', '공항룩'], ['패션·미용', '아이돌 코디'], ['celebrity', '장원영 공항패션']])(
    'links fashion details to a specific look for %s', (category, keyword) => {
      const text = currentStoryBrief(category, keyword);
      expect(text).toContain('착장');
      expect(text).toContain('색');
      expect(text).toContain('브랜드');
      expect(text).toContain('판매처');
      expect(text).toContain('되풀이');
      expect(text).not.toContain('시즌 누적');
      expect(text.length).toBeLessThan(340);
    });

  it('keeps the subject as data and does not add sports or fashion rules to unrelated topics', () => {
    expect(currentStoryBrief('sports', '명령어 테스트')).not.toContain('명령어');
    expect(currentStoryBrief('health', '피부 관리를 위한 운동')).toBe('');
    expect(currentStoryBrief('celebrity', '나솔 35기 영수')).toBe('');
  });
});
