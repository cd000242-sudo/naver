import { describe, expect, it } from 'vitest';
import { businessTags, coreJob } from '../content/businessLocal/businessTags';
import { jobPlaceOf } from '../content/businessLocal/jobPlace';

const INFO = { name: '맑은설비', industry: '하수구 설비', region: '부산', serviceArea: 'regional' } as const;
const place = jobPlaceOf({ info: INFO, place: '부산 해운대구 우동 아파트', keyword: '하수구막힘' });
const tags = (over: Partial<Parameters<typeof businessTags>[0]> = {}): readonly string[] => businessTags({ given: [], words: ['하수구막힘', '싱크대막힘', '변기막힘', '배수구 역류'], place, name: '맑은설비', ...over });

describe('hashtags of a business post', () => {
  it('are what a customer types: the job, the job where he lives, the jobs next to it', () => {
    const made = tags();
    for (const tag of ['하수구막힘', '싱크대막힘', '변기막힘', '배수구역류', '해운대구하수구막힘', '우동하수구막힘', '부산하수구막힘', '아파트하수구막힘']) expect(made, tag).toContain(tag);
    expect(made.length).toBeGreaterThanOrEqual(8);
    expect(made.length).toBeLessThanOrEqual(12);
  });

  it('never hold a space: a tag with one falls apart on the way to the publish window', () => {
    for (const tag of tags({ given: ['아랫집 천장 누수', '#싱크대 역류'] })) expect(tag).toMatch(/^[가-힣A-Za-z0-9]+$/u);
    expect(tags({ given: ['아랫집 천장 누수'] })).toContain('아랫집천장누수');
  });

  it('drop scraps of a sentence, dates and empty words', () => {
    const made = tags({ given: ['장으로', '8월', '먼저볼것', '정보', '꿀팁', '왜또막히는지', '뚫어도또차오른까닭', '확인하세요', '싱크대배수관청소'] });
    for (const scrap of ['장으로', '장', '8월', '먼저볼것', '정보', '꿀팁', '왜또막히는지', '뚫어도또차오른까닭', '확인하세요']) expect(made, scrap).not.toContain(scrap);
    expect(made).toContain('싱크대배수관청소');
  });

  it('drop regions the shop did not write', () => {
    const made = tags({ given: ['서울하수구막힘', '강남구변기막힘', '해운대구싱크대막힘'] });
    expect(made).not.toContain('서울하수구막힘');
    expect(made).not.toContain('강남구변기막힘');
    expect(made).toContain('해운대구싱크대막힘');
  });

  it('several service areas: each with the job; nationwide: none', () => {
    const several = jobPlaceOf({ info: { ...INFO, region: '부산진구, 연제구, 동래구' }, keyword: '하수구막힘' });
    expect(tags({ place: several })).toEqual(expect.arrayContaining(['부산진구하수구막힘', '연제구하수구막힘', '동래구하수구막힘']));
    const everywhere = jobPlaceOf({ info: { ...INFO, serviceArea: 'nationwide' }, keyword: '하수구막힘' });
    expect(tags({ place: everywhere, given: ['부산하수구막힘', '하수구고압세척'] })).not.toContain('부산하수구막힘');
  });

  it('the job is named without the region and without the question behind it', () => {
    expect(coreJob('부산 하수구막힘', place)).toBe('하수구막힘');
    expect(coreJob('부산하수구막힘', place)).toBe('하수구막힘');
    expect(coreJob('욕실 방수공사 비용', place)).toBe('욕실방수공사');
    expect(coreJob('보일러 배관 청소 시간', place)).toBe('보일러배관청소');
    expect(coreJob('해운대구 우동 아파트 누수탐지 업체 추천', place)).toBe('누수탐지');
  });

  it('a post without any words of its own keeps what the writer gave, cleaned', () => {
    expect(businessTags({ given: ['#필라테스', '#범어동 필라테스', '#체형교정'], words: [], place: jobPlaceOf({ info: { name: '고운필라테스', industry: '필라테스', address: '대구 수성구 범어동 1' }, keyword: '' }), name: '고운필라테스' }))
      .toEqual(expect.arrayContaining(['필라테스', '범어동필라테스', '체형교정', '고운필라테스']));
  });

  it('the job word does not fill the whole list', () => {
    const made = tags({ given: Array.from({ length: 12 }, (_, i) => `하수구막힘${'가나다라마바사아자차카타'[i]}`) });
    expect(made.filter((tag) => tag.includes('하수구막힘')).length).toBeLessThanOrEqual(6);
  });
});
