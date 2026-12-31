import { describe, expect, it } from 'vitest';
import { carriesWords, placeTitle } from '../content/businessLocal/businessTitle';
import { jobPlaceOf } from '../content/businessLocal/jobPlace';
import { COMPACT_BUSINESS_TITLE } from '../content/compactPrompt/compactBusinessRules';

const INFO = { name: '맑은설비', industry: '하수구 설비', region: '부산', serviceArea: 'regional' } as const;
const at = (place: string) => jobPlaceOf({ info: INFO, place });

describe('the title of a business post says where', () => {
  it('puts the district, the neighbourhood and the kind of place in when the writer stopped at the city', () => {
    expect(placeTitle('부산 욕실 방수공사, 아랫집 천장까지 젖은 까닭', at('부산 해운대구 아파트'))).toBe('부산 해운대구 아파트 욕실 방수공사, 아랫집 천장까지 젖은 까닭');
    expect(placeTitle('부산 하수구막힘, 뚫어도 사흘 만에 또 찬 집', at('부산진구 연지동 식당'))).toBe('부산진구 연지동 식당 하수구막힘, 뚫어도 사흘 만에 또 찬 집');
  });

  it('adds the neighbourhood behind the district that is there already', () => {
    expect(placeTitle('부산진구 하수구막힘, 뚫어도 또 차는 이유', at('부산진구 연지동'))).toBe('부산진구 연지동 하수구막힘, 뚫어도 또 차는 이유');
  });

  it('puts the place in front when the title names none', () => {
    expect(placeTitle('싱크대 물이 거꾸로 올라올 때 먼저 잠글 것', at('부산 연제구 연산동'))).toBe('부산 연제구 연산동 싱크대 물이 거꾸로 올라올 때 먼저 잠글 것');
  });

  it('leaves a title alone that says it already, wherever it stands', () => {
    for (const title of ['부산 해운대구 우동 아파트 욕실 방수공사, 사흘 걸린 까닭', '욕실 방수공사 사흘 걸린 부산 해운대구 우동 아파트']) expect(placeTitle(title, at('부산 해운대구 우동 아파트'))).toBe(title);
    expect(placeTitle('연지동아파트 하수구막힘, 또 찬 집', at('부산진구 연지동 아파트'))).toBe('부산진구 연지동아파트 하수구막힘, 또 찬 집');
  });

  it('does not make the title longer than the search page shows: the kind of place goes first', () => {
    const long = '부산 욕실 방수공사, 아랫집에서 두 번이나 올라온 뒤에야 바닥을 다 걷어낸 집 이야기';
    const made = placeTitle(long, at('부산 해운대구 우동 아파트'));
    expect(made).not.toContain('아파트 욕실');
    expect(made.length).toBeLessThanOrEqual(long.length + 9);
  });

  it('knows nothing, says nothing', () => {
    const title = '하수구막힘, 뚫어도 또 차는 이유';
    expect(placeTitle(title, jobPlaceOf({ info: { ...INFO, serviceArea: 'nationwide' }, keyword: '하수구막힘' }))).toBe(title);
  });

  it('several districts of one city: the city is as much as is known', () => {
    const place = jobPlaceOf({ info: { ...INFO, region: '부산진구, 연제구' }, keyword: '하수구막힘' });
    expect(placeTitle('하수구막힘, 뚫어도 또 차는 이유', place)).toBe('부산 하수구막힘, 뚫어도 또 차는 이유');
  });

  it('the search word counts as said with other spacing', () => {
    expect(carriesWords('부산진구 연지동 욕실 방수공사, 사흘', '부산 욕실방수공사')).toBe(true);
    expect(carriesWords('부산진구 연지동 욕실 방수공사, 사흘', '하수구막힘')).toBe(false);
  });

  it('the rule asks for all of it and makes nothing up', () => {
    for (const must of ['시', '구', '동', '장소', '[이 글의 곳]', '지어내지']) expect(COMPACT_BUSINESS_TITLE, must).toContain(must);
    expect(COMPACT_BUSINESS_TITLE).not.toContain('지역 이름 하나');
  });
});
