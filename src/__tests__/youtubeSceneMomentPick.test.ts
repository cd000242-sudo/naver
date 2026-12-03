/**
 * Choosing capture moments from the storyboard: one picture-check call per clip gets, per heading, the storyboard
 * cells where the heading's content is on screen; anything wrong (no storyboard, engine error, slow engine, unreadable
 * answer) gives null so the source keeps its even grid. Network- and engine-free.
 */
import { describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import {
  buildMomentPickPrompt, parseMomentPicks, pickSceneMoments, type StoryCell,
} from '../crawler/issueHarness/sources/youtubeSceneMomentPick';
import { buildContactSheets } from '../crawler/issueHarness/sources/youtubeSceneContact';
import type { YoutubeSearchVideo } from '../crawler/issueHarness/sources/youtubeSceneSearch';

const video: YoutubeSearchVideo = {
  videoId: 'n4YjKF44tBU', title: '서울에서 발견된 28구의 백골 사체', channelName: '달리 [SBS DALI]', verified: true, durationSec: 1106,
};
const headings = [
  { heading: '유해가 발견된 곳은 어디?', query: 'q1', body: '연건동 철거 현장 방공호' },
  { heading: '해부 실습 판단의 근거', query: 'q2', body: '국과수 감식 두개골 절단면' },
  { heading: '유해 처리와 남은 의문', query: 'q3' },
];

let cellJpeg: Buffer;
async function cells(count: number): Promise<StoryCell[]> {
  cellJpeg ??= await sharp({ create: { width: 160, height: 90, channels: 3, background: { r: 30, g: 60, b: 90 } } }).jpeg().toBuffer();
  return Array.from({ length: count }, (_, i) => ({ buffer: cellJpeg, second: i * 10 }));
}

describe('parseMomentPicks', () => {
  it('reads cell numbers per heading, at most three, in range, no repeats', () => {
    const text = '```json\n{"1":[25,5,25,15,9],"2":[0,200,64],"3":[]}\n```\n해상도가 낮아 대략 골랐습니다.';
    expect(parseMomentPicks(text, 3, 112)).toEqual([[25, 5, 15], [64], []]);
  });
  it('gives empty lists for headings the answer leaves out, null for an unreadable answer', () => {
    expect(parseMomentPicks('{"2":[3]}', 3, 10)).toEqual([[], [3], []]);
    expect(parseMomentPicks('맞는 장면이 없습니다', 3, 10)).toBeNull();
    expect(parseMomentPicks('{"1": "다섯"}', 1, 10)).toEqual([[]]);
  });
});

describe('buildMomentPickPrompt', () => {
  it('numbers the headings, names the clip and tells studio talk apart from the content', () => {
    const prompt = buildMomentPickPrompt({ video, headings, subject: '대학로 백골 28구', programName: '당신이 혹하는 사이' });
    expect(prompt).toContain('1. 유해가 발견된 곳은 어디? — 연건동 철거 현장 방공호');
    expect(prompt).toContain('3. 유해 처리와 남은 의문');
    expect(prompt).toContain('서울에서 발견된 28구의 백골 사체');
    expect(prompt).toContain('당신이 혹하는 사이');
    expect(prompt).toMatch(/스튜디오/);
    expect(prompt).toMatch(/JSON/);
  });
});

describe('buildContactSheets', () => {
  it('lays the cells out 8 wide, 56 per picture', async () => {
    const sheets = await buildContactSheets((await cells(60)).map((c) => c.buffer));
    expect(sheets).toHaveLength(2);
    const [a, b] = await Promise.all(sheets.map((s) => sharp(s).metadata()));
    expect([a.width, a.height]).toEqual([1280, 630]);
    expect([b.width, b.height]).toEqual([1280, 90]);
  });
});

describe('pickSceneMoments', () => {
  it('asks once with the contact sheets and turns the picked cells into seconds', async () => {
    const judge = vi.fn(async () => '{"1":[26,6],"2":[65],"3":[]}');
    const picked = await pickSceneMoments({ video, headings }, { fetchCells: async () => cells(112), judge });
    expect(judge).toHaveBeenCalledTimes(1);
    expect(judge.mock.calls[0][0]).toHaveLength(2);
    expect(picked).toEqual([[250, 50], [640], []]);
  });

  it('never picks the first 5 or the last 10 seconds of the clip', async () => {
    const judge = vi.fn(async () => '{"1":[1,2,111],"2":[112],"3":[]}');
    const picked = await pickSceneMoments({ video, headings }, { fetchCells: async () => cells(112), judge });
    expect(picked).toEqual([[10], [], []]);
  });

  it('shows at most 168 cells, evenly spread, and maps the shown numbers back', async () => {
    const judge = vi.fn(async () => '{"1":[2],"2":[],"3":[]}');
    const long = { ...video, durationSec: 4000 };
    const picked = await pickSceneMoments({ video: long, headings }, { fetchCells: async () => cells(336), judge });
    expect(judge.mock.calls[0][0]).toHaveLength(3);
    expect(picked).toEqual([[20], [], []]);
  });

  it('gives null without a storyboard, on an engine error, an unreadable answer or a slow engine', async () => {
    const fail = vi.fn(async () => { throw new Error('limit'); });
    expect(await pickSceneMoments({ video, headings }, { fetchCells: async () => null, judge: fail })).toBeNull();
    expect(fail).not.toHaveBeenCalled();
    expect(await pickSceneMoments({ video, headings }, { fetchCells: async () => cells(20), judge: fail })).toBeNull();
    expect(await pickSceneMoments({ video, headings }, { fetchCells: async () => cells(20), judge: async () => '모름' })).toBeNull();
    const slow = (): Promise<string> => new Promise((resolve) => setTimeout(() => resolve('{"1":[3]}'), 200));
    expect(await pickSceneMoments({ video, headings }, { fetchCells: async () => cells(20), judge: slow }, 20)).toBeNull();
    expect(await pickSceneMoments({ video, headings: [] }, { fetchCells: async () => cells(20), judge: fail })).toBeNull();
  });

  it('stops when the run is cancelled', async () => {
    const abort = new AbortController();
    const judge = vi.fn(() => { abort.abort(); return new Promise<string>(() => undefined); });
    expect(await pickSceneMoments({ video, headings, signal: abort.signal }, { fetchCells: async () => cells(20), judge })).toBeNull();
  });
});
