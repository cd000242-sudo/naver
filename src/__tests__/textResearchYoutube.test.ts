import { beforeEach, describe, expect, it, vi } from 'vitest';

import { parseLegacyMaterialBundle } from '../content/sourceDocument';
import { appendTranscripts } from '../crawler/textResearch/transcriptMaterial';
import { clearTranscriptCache, collectYoutubeTranscripts } from '../crawler/textResearch/youtubeTranscript';
import {
  cleanTranscript, MAX_TRANSCRIPT_CHARS, pickTranscriptVideos,
} from '../crawler/textResearch/youtubeTranscriptPick';

const video = (videoId: string, title: string, extra: object = {}) => ({
  videoId, title, channelName: '채널', verified: true, durationSec: 300, publishedText: '2주 전', ...extra,
});
const LINES = Array.from({ length: 30 }, (_, i) => `0:099초허경환이 결혼 이야기를 직접 했습니다 ${i}`);
const silent = (): void => {};

beforeEach(() => clearTranscriptCache());

describe('pickTranscriptVideos', () => {
  it('keeps on-topic clips of a usable length from verified channels, recent ones first', () => {
    const picked = pickTranscriptVideos([
      video('a', '허경환 결혼 임신 소식', { publishedText: '3년 전' }),
      video('b', '박민수 결혼 임신 발표'),
      video('c', '허경환 결혼 쇼츠', { durationSec: 12 }),
      video('d', '허경환 결혼 전체 방송', { durationSec: 3000 }),
      video('e', '허경환 결혼 고백', { publishedText: '3일 전' }),
      video('f', '허경환 결혼 사건수첩', { verified: false, publishedText: '1일 전' }),
    ], '허경환 결혼 임신');
    // 'a' is three years old and a current one exists, so it is left out.
    expect(picked.map((v) => v.videoId)).toEqual(['e']);
  });
});

describe('cleanTranscript', () => {
  it('drops the glued time stamps and caps the length', () => {
    expect(cleanTranscript(['0:099초안녕하세요', '1:051분 5초반갑습니다 [음악]'])).toBe('안녕하세요 반갑습니다');
    expect(cleanTranscript(['가나다 '.repeat(3000)]).length).toBeLessThanOrEqual(MAX_TRANSCRIPT_CHARS);
  });
});

describe('collectYoutubeTranscripts', () => {
  const videos = ['v1', 'v2', 'v3', 'v4'].map((id) => video(id, `허경환 결혼 ${id}`));

  it('returns two labelled documents, closes the browser and remembers them', async () => {
    const close = vi.fn(async () => {});
    const search = vi.fn(async () => videos);
    const deps = { search, openBrowser: async () => ({ read: async (id: string) => (id === 'v1' ? [] : LINES), close }) };
    const docs = await collectYoutubeTranscripts('허경환 결혼', { deps, logger: silent });
    expect(docs).toHaveLength(2);
    expect(docs[0].body).toContain('자동으로 받아 적은 말');
    expect(docs[0].body).not.toContain('0:09');
    expect(docs[0].title).toContain('유튜브 영상에서 말한 내용 · 채널 · 2주 전');
    expect(close).toHaveBeenCalledTimes(1);
    await collectYoutubeTranscripts('허경환 결혼', { deps, logger: silent });
    expect(search).toHaveBeenCalledTimes(1);
  });

  it('gives up at the deadline and still closes the browser', async () => {
    const close = vi.fn(async () => {});
    const deps = { search: async () => videos, openBrowser: async () => ({ read: () => new Promise<string[]>(() => {}), close }) };
    const started = Date.now();
    await expect(collectYoutubeTranscripts('허경환 결혼', { deps, deadlineAt: Date.now() + 80, logger: silent })).resolves.toEqual([]);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(close).toHaveBeenCalled();
  });

  it('never throws', async () => {
    const deps = { search: async () => { throw new Error('HTTP 429'); }, openBrowser: async () => { throw new Error('no'); } };
    await expect(collectYoutubeTranscripts('허경환 결혼', { deps, logger: silent })).resolves.toEqual([]);
  });
});

describe('appendTranscripts', () => {
  it('continues the numbering so the bundle parser reads them as documents', async () => {
    const deps = { search: async () => [video('v1', '[단독] 허경환 결혼')], openBrowser: async () => ({ read: async () => LINES, close: async () => {} }) };
    const docs = await collectYoutubeTranscripts('허경환 결혼', { deps, logger: silent });
    const merged = appendTranscripts({ text: '[자료 1 — 기사]\n본문', count: 1, urls: ['u'], documents: [] }, docs);
    const parsed = parseLegacyMaterialBundle(merged.text);
    expect(parsed?.documents).toHaveLength(2);
    expect(merged.count).toBe(2);
  });
});
