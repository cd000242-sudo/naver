import { describe, expect, it } from 'vitest';
import { pickSceneCaptureQuery } from '../crawler/issueHarness/sources/youtubeSceneDocument.js';

const base = { heading: '신곡 발표', koreanQuery: '아이유 굿 걸 레시피', focusedQuery: '아이유 공연' };

describe('document-only sections do not launch a YouTube capture', () => {
  it.each([
    '아이유의 굿 걸 레시피 작사·작곡 크레디트', '소속사 공지',
    '아이유의 공연과 정규 6집 일정 조정을 알린 공지', '콘서트 일정표 원문',
    '정규 6집 공식 트랙리스트', '방송 일정 변경 공지문', '팬들에게 남긴 자필 편지 원본',
    '해당 경기의 공식 출전 명단 원문', '앨범 수록곡 작사 및 작곡진이 표시된 트랙 리스트',
  ])('skips %s even with a broad performance query', sceneNeed => {
    expect(pickSceneCaptureQuery({...base, sceneNeed})).toBe('');
  });
  it.each([
    '아이유가 콘서트에서 자필 편지를 읽는 장면', '소속사 공지에 관해 인터뷰하는 모습',
    '경기 중계에서 선발 명단을 소개하는 장면', '방송에서 공지문을 설명하는 모습',
    '가수가 신곡을 부르는 공연 장면', '뮤직비디오 티저 영상', '트랙리스트 공개 티저',
    '손흥민이 득점한 뒤 동료들과 환호', '투수 교체 중계 화면', '공연 취소 후 복귀 무대',
  ])('preserves real footage for %s', sceneNeed => {
    expect(pickSceneCaptureQuery({...base, sceneNeed, heading:'소속사 공지'})).toBe(base.koreanQuery);
  });
  it('uses a specific written request when a scene is missing, leaving ambiguous queries unchanged', () => {
    expect(pickSceneCaptureQuery({...base, focusedQuery:'소속사 공식 입장문'})).toBe('');
    expect(pickSceneCaptureQuery(base)).toBe(base.koreanQuery);
    expect(pickSceneCaptureQuery({...base, heading:'경기 중계', koreanQuery:'스포츠 공지'})).toBe('스포츠 공지');
  });
});

it('recognizes English words with spaces',()=>{
  expect(pickSceneCaptureQuery({...base,sceneNeed:'IU official tracklist'})).toBe('');
});

describe('album reporting without a planned scene', () => {
  it.each([
    ['타이틀곡은 해외 작곡진과 함께 만들었어요', '아이유 Good girl recipe 작업'],
    ['피처링 없이 부르고 작곡에는 동료들이 참여해요', '아이유 스테레오 클럽'],
    ['귀 상태를 고려해 앨범 일정도 조정했어요', '아이유 공연'],
    ['공연 일정 변경 소식', '아이유 콘서트'],
    ['새 음반의 제작진', '가수 신보'],
    ['제휘와 공동 작곡', '신곡 작업'],
    ['누가 참여했을까', '신곡 피처링 명단'],
    ['누가 만들었을까', '아이유 해외 작곡진'],
  ])('skips unrelated clips for %s', (heading, koreanQuery) => {
    expect(pickSceneCaptureQuery({heading, koreanQuery, sceneNeed:' '})).toBe('');
  });
  it.each([
    ['호숫가 사진에 이어 앨범 발매가 예정됐어요','아이유 낚싯대'],
    ['작곡진과 함께한 공연','아이유 신곡'],
    ['피처링 가수와의 첫 무대','아이유 신곡'],
    ['피처링은 누구일까','신곡 뮤직비디오 티저'],
    ['경기 일정 변경','선수 득점 하이라이트'],
    ['앨범 제작진','프로듀서 인터뷰'],
    ['피처링 가수','녹음실 메이킹'],
    ['🖼️ 썸네일','신곡 피처링 명단'],
  ])('keeps footage for %s', (heading, koreanQuery) => {
    expect(pickSceneCaptureQuery({heading, koreanQuery})).toBe(koreanQuery);
  });
  it('lets a concrete scene override a credit heading and query', () => {
    expect(pickSceneCaptureQuery({...base,heading:'피처링 명단',sceneNeed:'아이유가 호숫가에서 낚싯대를 던지는 뒷모습'})).toBe(base.koreanQuery);
  });
});

it.each(['피처링 가수가 깜짝 등장했어요','피처링 가수와 합동 공연','피처링 파트를 열창하는 가수'])('keeps live guest footage: %s',heading=>{
  const query={...base,heading,focusedQuery:'게스트',koreanQuery:'가수와 게스트'};
  expect(pickSceneCaptureQuery(query)).toBe(query.koreanQuery);
});

describe('specific credit and schedule scenes', () => {
  it.each([
    '아이유 정규 6집에서 타이틀곡과 수록곡의 참여진을 보여주는 자료',
    '해외 작곡진과 작사진 이름이 담긴 앨범 속지',
    '새 앨범 발매일 변경을 안내한 이미지',
    '방콕 콘서트 일정 조정 내역',
  ])('uses still sources for %s', sceneNeed => {
    expect(pickSceneCaptureQuery({...base, heading:'타이틀곡은 해외 작곡진과 함께 만들었어요', sceneNeed})).toBe('');
  });

  it.each([
    '피처링 가수와의 첫 무대', '해외 작곡진과 함께한 공연',
    '새 앨범 참여진의 녹음실 메이킹', '공연 일정 조정을 설명하는 기자회견',
    '피처링 참여 가수의 방송 장면', '싱글 크레디트가 뜨는 MV 엔딩',
    '피처링 가수의 뮤직비디오', '앨범 제작진 인터뷰',
    '트랙리스트 공개 기념 합동 공연', '피처링 가수의 안무 연습 장면',
  ])('keeps concrete footage for %s', sceneNeed => {
    expect(pickSceneCaptureQuery({...base, sceneNeed})).toBe(base.koreanQuery);
  });
});
