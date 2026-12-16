// Measured 2026-12-16 on a live collect: the plan named the subject "group + person" ("브라운아이드걸스 가인").
// Broadcast clip titles carry only the person's name, so every official clip failed the title check and all six
// headings logged "방송사 공식 영상 없음". The plan prompt now asks for the name alone.
import { describe, expect, it } from 'vitest';
import { buildFanoutPrompt } from '../crawler/issueHarness/queryFanout';
import { pickSceneVideos } from '../crawler/issueHarness/sources/youtubeScenePick';
import type { YoutubeSearchVideo } from '../crawler/issueHarness/sources/youtubeSceneSearch';

const clip = (videoId: string, title: string): YoutubeSearchVideo => ({
  videoId,
  title,
  channelName: 'MBCkpop',
  verified: true,
  durationSec: 200,
});

describe('issue plan subject name', () => {
  it('asks the plan for the name alone, without a group or a job title', () => {
    const prompt = buildFanoutPrompt('제목', [{ title: '소제목', body: '본문' }]);
    const subjectRule = prompt.slice(prompt.indexOf('- mainSubject:'), prompt.indexOf('- romanizedSubject:'));
    expect(subjectRule).toContain('이름 하나만');
    expect(subjectRule).toContain('소속 그룹·팀·직함을 앞에 붙이지 않습니다');
  });

  it('shows why: a clip titled with the name alone is picked only for a one-name subject', () => {
    const videos = [clip('a1', '조권 & 가인 - 우리 사랑하게 됐어요, Music Core')];
    const query = '가인 조권 듀엣';
    const byName = pickSceneVideos(videos, { subject: '가인', query, limit: 3 });
    const byGroupAndName = pickSceneVideos(videos, { subject: '브라운아이드걸스 가인', query, limit: 3 });
    // Guard against a fixture that fails the official-channel check for both subjects.
    expect(byName.map((video) => video.videoId)).toEqual(['a1']);
    expect(byGroupAndName).toEqual([]);
  });
});
