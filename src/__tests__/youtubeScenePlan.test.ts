import { describe, expect, it } from 'vitest';
import { createShotPlanner, sceneSourcePlan } from '../crawler/issueHarness/sources/youtubeScenePlan.js';
import type { YoutubeSearchVideo } from '../crawler/issueHarness/sources/youtubeSceneSearch.js';
import type { IssueQueryPlan } from '../crawler/issueHarness/types.js';

const video: YoutubeSearchVideo = { videoId: 'abcdefghijk', title: '캠핑', channelName: '공식', verified: true, durationSec: 300 };

describe('scene plan preserves the heading-specific storyboard decision', () => {
  it('does not replace an explicit no-match decision with arbitrary grid captures', () => {
    expect(createShotPlanner().plan([video], 3, () => [])).toEqual([]);
  });
  it('does not invent new scenes after all approved moments were already used', () => {
    const planner = createShotPlanner();
    expect(planner.plan([video], 3, () => [50])).toEqual([{ video, second: 50, picked: true }]);
    expect(planner.plan([video], 3, () => [50])).toEqual([]);
  });
  it('keeps the fallback for a video that was not inspected', () => {
    const shots = createShotPlanner().plan([video], 2, () => undefined);
    expect(shots).toHaveLength(2);
    expect(shots.every(shot => !shot.picked)).toBe(true);
    expect(new Set(shots.map(shot => shot.second)).size).toBe(2);
  });
  it('bounds the request and never recaptures an approved moment through a later grid fallback', () => {
    const planner = createShotPlanner();
    const grid = createShotPlanner().plan([video], 99, () => undefined);
    expect(planner.plan([video], 1, () => [grid[0].second, grid[1].second])).toHaveLength(1);
    const rest = planner.plan([video], 99, () => undefined);
    expect(rest).toHaveLength(grid.length - 1);
    expect(rest.map(shot => shot.second)).not.toContain(grid[0].second);
    expect(planner.plan([video], 1, () => undefined)).toEqual([]);
  });
  it('matches paragraph context by heading even when a plan reorders or omits headings', () => {
    const plan = { mainSubject: '가인', programName: '캠핑', querySets: [
      { heading: ' 무대 일정 ', koreanQuery: '가인 무대' },
      { heading: '없는 소제목', koreanQuery: '가인' },
      { heading: '캠핑장에서 한 말', koreanQuery: '가인 캠핑' },
    ] } as IssueQueryPlan;
    expect(sceneSourcePlan(plan, [
      { title: '캠핑장에서 한 말', body: '캠핑 중 멤버들과 대화하고 포옹했다.' },
      { title: '무대 일정', body: '공식 무대 일정은 발표되지 않았다.' },
    ]).headings.map(heading => heading.body)).toEqual([
      '공식 무대 일정은 발표되지 않았다.', undefined, '캠핑 중 멤버들과 대화하고 포옹했다.',
    ]);
  });
});
