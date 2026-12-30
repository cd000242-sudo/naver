import { describe, expect, it, vi } from 'vitest';
import type { SearchScreen } from '../crawler/searchScreen/screenTypes';
import { isCrowded, openPage, rankWords, readWords, typedWord, withoutPriceWords, withoutRegion } from '../imageNarrative/narrativeBuilder/photoWord';

const quiet = { log: () => undefined };
const screen = (keyword: string, titles: readonly string[]): SearchScreen => ({ keyword, briefing: [], related: [], posts: titles.map((title, i) => ({ place: 'blog' as const, title, snippet: '', url: `https://blog.naver.com/a/${i}` })) });
const JOBS = ['욕실 방수공사 기간', '욕실 방수공사', '욕실 방수 셀프'];

describe('시공 사진 글: 손님이 칠 말 고르기', () => {
  it('엔진이 고른 말을 종류별로 읽고, 겹치는 말과 너무 짧은 말은 뺀다', () => {
    expect(readWords('```json\n{"jobs": ["욕실 방수공사", "욕실방수공사", "가", "욕실 방수 비용"], "symptoms": ["아랫집 천장 누수", 3]}\n```'))
      .toEqual({ jobs: ['욕실 방수공사', '욕실 방수 비용'], symptoms: ['아랫집 천장 누수'] });
    expect(readWords('모르겠어요')).toEqual({ jobs: [], symptoms: [] });
    expect(typedWord('  욕실   줄눈 ')).toBe('욕실 줄눈');
    expect(withoutRegion('부산 인테리어', '부산')).toBe('부산 인테리어');
    expect(withoutRegion('부산시 욕실 타일', '부산')).toBe('욕실 타일');
  });

  it('값을 적어 주지 않았으면 값을 묻는 말은 고르지 않는다', () => {
    const words = ['난방 배관 청소 비용', '난방 배관 청소'];
    expect(withoutPriceWords(words, '총 2시간 걸림')).toEqual(['난방 배관 청소']);
    expect(withoutPriceWords(words, '한 줄에 15만 원')).toEqual(words);
    expect(withoutPriceWords(['욕실 방수 비용'], '')).toEqual(['욕실 방수 비용']);
  });

  it('검색광고 열쇠가 있으면 한 달에 많이 찾는 말이 먼저다', async () => {
    const counts: Record<string, number | null> = { '욕실 방수공사 기간': 20, '욕실 방수공사': 880, '욕실 방수 셀프': null };
    const isTyped = vi.fn(async () => true);
    expect(await rankWords(JOBS, { ...quiet, monthlyOf: async (word) => counts[word] ?? null, isTyped })).toEqual(['욕실 방수공사', '욕실 방수공사 기간', '욕실 방수 셀프']);
    expect(isTyped).not.toHaveBeenCalled();
  });

  it('열쇠가 없거나 검색량을 못 받으면 자동완성에 뜨는 말이 먼저고, 그것도 모르면 고른 차례 그대로다', async () => {
    const isTyped = async (word: string): Promise<boolean> => word === '욕실 방수 셀프';
    const expected = ['욕실 방수 셀프', '욕실 방수공사 기간', '욕실 방수공사'];
    expect(await rankWords(JOBS, { ...quiet, isTyped })).toEqual(expected);
    expect(await rankWords(JOBS, { ...quiet, isTyped, monthlyOf: async () => { throw new Error('막힘'); } })).toEqual(expected);
    expect(await rankWords(JOBS, { ...quiet, isTyped: async () => { throw new Error('막힘'); } })).toEqual(JOBS);
    expect(await rankWords(JOBS, quiet)).toEqual(JOBS);
  });

  it('첫 화면이 같은 제목으로 차 있으면 다음 말로 넘어가고, 화면은 두 번까지만 연다', async () => {
    const full = ['부산 욕실 방수공사 후기', '욕실방수공사 잘하는 곳', '욕실 방수공사 비용'];
    expect(isCrowded('욕실 방수공사', screen('', full))).toBe(true);
    expect(isCrowded('욕실 방수공사', screen('', [...full, '줄눈이 까매지는 까닭']))).toBe(false);
    expect(isCrowded('욕실 방수공사', screen('', []))).toBe(true);
    const readScreen = vi.fn(async (word: string) => screen(word, word === '욕실 방수공사' ? full : ['타일 이야기', '방수 이야기', '욕실 이야기']));
    expect((await openPage(['욕실 방수공사', '욕실 방수 셀프'], { ...quiet, readScreen }))?.word).toBe('욕실 방수 셀프');
    readScreen.mockClear();
    const crowded = vi.fn(async (word: string) => screen(word, full.map((title) => `${title} ${word}`)));
    expect((await openPage(JOBS, { ...quiet, readScreen: crowded }))?.word).toBe(JOBS[0]);
    expect(crowded).toHaveBeenCalledTimes(2);
    expect(await openPage(JOBS, { ...quiet, readScreen: async () => null })).toBeNull();
  });
});
