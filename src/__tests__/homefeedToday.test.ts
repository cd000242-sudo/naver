import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ app: { getPath: () => 'C:/tmp' }, ipcMain: { handle: vi.fn() } }));

import { parseHomefeedToday } from '../analytics/homefeedToday';
import { createHomefeedTodayReader } from '../main/ipc/homefeedTodayHandlers';

/** [2026-12-28] 첫 화면 「오늘의 홈판」 글감 파일 — 받은 것 중 모양이 맞는 것만 쓰고, 못 받으면 전에 받아 둔 것을 쓴다. */
const NOW = Date.parse('2026-12-28T03:00:00Z');
const angle = (over: Record<string, unknown> = {}) => ({ kind: '돈과 값', why: '받을 돈이 덜 알려졌다', titles: ['50억 박동원 보내고 받은 건 5억'], keyword: '박동원 보상선수 1,400만원', photo: '입단식', guide: '[소재]\n박동원 이적\n\n[이 글의 각도]\n- 돈과 값', ...over });
const story = (over: Record<string, unknown> = {}) => ({ id: 'a1', group: '스포츠·게임', field: '스포츠', tier: 0, publishedAt: '2026-12-28T00:00:00Z', signs: ['6곳이 다룸'], words: ['5억'], seen: '박동원이 두산으로 옮겼다', angles: [angle()], ...over });
const file = (...stories: unknown[]) => ({ schemaVersion: 1, generatedAt: '2026-12-28T02:30:00Z', stories });

describe('parseHomefeedToday', () => {
  it('모양이 맞는 글감을 읽고, 키워드 속 쉼표는 칸이 둘로 가르지 않게 뺀다', () => {
    const board = parseHomefeedToday(file(story()), NOW);
    expect(board?.stories[0]).toMatchObject({ group: '스포츠·게임', field: '스포츠', tier: 0, signs: ['6곳이 다룸'] });
    expect(board?.stories[0].angles[0].keyword).toBe('박동원 보상선수 1400만원');
    expect(parseHomefeedToday(file(story({ angles: [angle({ keyword: '서인영, 하객 5명' })] })), NOW)?.stories[0].angles[0].keyword).toBe('서인영 하객 5명');
  });
  it('다른 파일이나 오류 화면은 null, 글감이 없는 날은 빈 목록이다', () => {
    for (const raw of [null, '<html>', { schemaVersion: 2, stories: [] }, { schemaVersion: 1, generatedAt: 'x', stories: [] }]) expect(parseHomefeedToday(raw, NOW)).toBeNull();
    expect(parseHomefeedToday(file(), NOW)?.stories).toEqual([]);
  });
  it('이틀 지난 글감, 같은 글감, 제목이나 지시문이 없는 각도는 버린다', () => {
    const board = parseHomefeedToday(file(
      story(), story(), story({ id: 'old', publishedAt: '2026-12-25T00:00:00Z' }), story({ id: 'bare', angles: [angle({ titles: [] }), angle({ guide: '' })] }),
      story({ id: 'two', angles: [angle({ keyword: '' }), angle({ kind: '다음 일' })] }),
    ), NOW);
    expect(board?.stories.map((item) => item.id)).toEqual(['a1', 'two']);
    expect(board?.stories[1].angles.map((item) => item.kind)).toEqual(['다음 일']);
  });
  it('주소나 꺾쇠가 든 글은 화면에 올리지 않는다', () => {
    const board = parseHomefeedToday(file(story({ angles: [angle({ titles: ['<img src=x>', '맞는 제목 하나'], why: 'https://x.kr 보기' })] })), NOW);
    expect(board?.stories[0].angles[0]).toMatchObject({ titles: ['맞는 제목 하나'], why: '' });
  });
});

describe('createHomefeedTodayReader', () => {
  const source = (over = {}) => ({ now: () => NOW, fetchJson: vi.fn(async (): Promise<unknown> => file(story())), readSaved: vi.fn(async (): Promise<unknown> => null), writeSaved: vi.fn(async () => undefined), ...over });
  it('10분 안에는 다시 받지 않고, 다시 불러오기를 누르면 새로 받는다', async () => {
    const from = source(), read = createHomefeedTodayReader(from);
    expect((await read()).board?.stories).toHaveLength(1);
    await read();
    expect(from.fetchJson).toHaveBeenCalledTimes(1);
    await read(true);
    expect(from.fetchJson).toHaveBeenCalledTimes(2);
    expect(from.writeSaved).toHaveBeenCalledTimes(2);
  });
  it('인터넷이 안 되면 전에 받아 둔 글감을 쓰고 그렇다고 알린다', async () => {
    const read = createHomefeedTodayReader(source({ fetchJson: async () => { throw new Error('timeout'); }, readSaved: async () => file(story()) }));
    expect(await read()).toMatchObject({ success: true, saved: true });
  });
  it('받아 둔 것도 없거나 다 식었으면 실패와 이유를 말한다', async () => {
    const down = { fetchJson: async () => { throw new Error('timeout'); } };
    for (const readSaved of [async () => null, async () => { throw new Error('ENOENT'); }, async () => file(story({ publishedAt: '2026-12-20T00:00:00Z' }))]) {
      const reply = await createHomefeedTodayReader(source({ ...down, readSaved }))();
      expect(reply.success).toBe(false);
      expect(reply.message).toContain('timeout');
    }
  });
  it('저장이 안 되어도 받은 글감은 보여 준다', async () => {
    const read = createHomefeedTodayReader(source({ writeSaved: async () => { throw new Error('disk full'); } }));
    expect((await read()).success).toBe(true);
  });
});
