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
