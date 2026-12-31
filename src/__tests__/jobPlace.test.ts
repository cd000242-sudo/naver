import { describe, expect, it } from 'vitest';
import { areaOf, jobPlaceBlock, jobPlaceOf, placeOf } from '../content/businessLocal/jobPlace';

const PLUMBER = { name: '맑은설비', industry: '하수구 설비', phone: '051-000-1234', serviceArea: 'regional' } as const;

describe('where the job was, read from what the shop wrote', () => {
  it('reads city, district, neighbourhood and kind of place out of the place box', () => {
    expect(placeOf('부산 해운대구 우동 아파트', true)).toMatchObject({ city: '부산', gu: '해운대구', dong: '우동', site: '아파트' });
    expect(placeOf('부산진구 연지동 래미안어반파크 아파트 103동 1204호', true)).toEqual({ city: '부산', gu: '부산진구', dong: '연지동', site: '아파트', complex: '래미안어반파크' });
    expect(placeOf('수원시 영통구 매탄동 식당', true)).toMatchObject({ city: '수원', gu: '영통구', dong: '매탄동', site: '식당' });
    expect(placeOf('기장군 정관읍 상가', true)).toMatchObject({ city: '부산', gu: '기장군', dong: '정관읍', site: '상가' });
  });

  it('does not name the shop of a customer', () => {
    expect(placeOf('부산 연제구 연산동 할매돼지국밥 식당', true)).toMatchObject({ dong: '연산동', site: '식당', complex: '' });
  });

  it('takes a glued search word apart', () => {
    expect(placeOf('부산진구하수구막힘', true)).toMatchObject({ city: '부산', gu: '부산진구' });
    expect(placeOf('부산하수구막힘', true)).toMatchObject({ city: '부산', gu: '' });
  });

  it('does not take ordinary words for places', () => {
    for (const said of ['하수구 수리', '구리 배관 교체', '자동문이 이동하다 멈춤', '공주님 방 도배', '전동 블라인드', '싱크대 배수구 역류', '두 번째 화면 정리']) {
      expect(placeOf(said, false), said).toMatchObject({ city: '', gu: '', dong: '' });
    }
    expect(placeOf('이번에 부산 연제구 연산동 식당에 갔는데 바닥까지 넘쳤음', false)).toMatchObject({ city: '부산', gu: '연제구', dong: '연산동', site: '식당' });
  });

  it('the written place comes before the word, the word before the service area', () => {
    const info = { ...PLUMBER, region: '부산, 울산' };
    expect(jobPlaceOf({ info, place: '울산 남구 아파트', keyword: '부산 하수구막힘' })).toMatchObject({ city: '울산', gu: '남구', site: '아파트' });
    expect(jobPlaceOf({ info, keyword: '울산 하수구막힘' })).toMatchObject({ city: '울산', gu: '' });
    expect(jobPlaceOf({ info, keyword: '하수구막힘', notes: '부산 연지동 아파트 8층, 싱크대가 역류함' })).toMatchObject({ city: '부산', dong: '연지동', site: '아파트' });
  });

  it('a neighbourhood named together with the kind of place is enough in the notes', () => {
    expect(jobPlaceOf({ info: { ...PLUMBER, region: '부산' }, keyword: '하수구막힘', notes: '연지동 아파트 8층. 어제 뚫었는데 오늘 또 찼다고 함' })).toMatchObject({ city: '부산', dong: '연지동', site: '아파트' });
  });

  it('one service area is the place, several are left to the writer', () => {
    expect(jobPlaceOf({ info: { ...PLUMBER, region: '부산 부산진구' }, keyword: '하수구막힘' })).toMatchObject({ city: '부산', gu: '부산진구' });
    const several = jobPlaceOf({ info: { ...PLUMBER, region: '부산진구, 연제구, 동래구' }, keyword: '하수구막힘' });
    expect(several).toMatchObject({ city: '부산', gu: '', areas: ['부산진구', '연제구', '동래구'] });
  });

  it('a shop people go to stands where its address is; a visiting one does not work at its office', () => {
    const info = { name: '고운필라테스', industry: '필라테스', address: '대구 수성구 범어동 12-3 2층', region: '대구', serviceArea: 'regional' };
    expect(jobPlaceOf({ info, keyword: '필라테스' })).toMatchObject({ city: '대구', gu: '수성구', dong: '범어동', site: '' });
    expect(jobPlaceOf({ info: { ...PLUMBER, region: '부산', address: '부산 사상구 괘법동 1-2' }, keyword: '하수구막힘' })).toMatchObject({ city: '부산', gu: '', dong: '' });
  });

  it('nationwide: no region, unless the job itself is written down', () => {
    const info = { ...PLUMBER, serviceArea: 'nationwide', region: '부산' };
    expect(jobPlaceOf({ info, keyword: '하수구막힘' })).toMatchObject({ city: '', gu: '', areas: [] });
    expect(jobPlaceOf({ info, keyword: '하수구막힘', place: '광주 북구 용봉동 빌라' })).toMatchObject({ city: '광주', gu: '북구', dong: '용봉동', site: '빌라' });
  });

  it('a district with the city in its name does not repeat the city', () => {
    expect(areaOf({ city: '부산', gu: '부산진구', dong: '연지동', site: '', complex: '' })).toBe('부산진구 연지동');
    expect(areaOf({ city: '부산', gu: '해운대구', dong: '', site: '', complex: '' })).toBe('부산 해운대구');
  });

  it('the writer is told what is known, and that nothing else may be named', () => {
    const block = jobPlaceBlock(jobPlaceOf({ info: { ...PLUMBER, region: '부산' }, place: '부산 해운대구 우동 아파트' }));
    expect(block).toContain('부산 해운대구 우동');
    expect(block).toContain('아파트');
    expect(jobPlaceBlock(jobPlaceOf({ info: { ...PLUMBER, serviceArea: 'nationwide' }, keyword: '하수구막힘' }))).toContain('지역 이름을 넣지 않는다');
  });
});
