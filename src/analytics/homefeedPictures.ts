// src/analytics/homefeedPictures.ts
// [2026-12-28 owner] "Show pictures with the home-feed topics, in a grid." The topic file carries no picture address, so the app
// looks for a news photo of the topic. This module only reads the news search page and says which article is about the topic.
// A picture of something else is worse than none: an article counts only when its headline names what the topic is about.
import type { HomefeedTodayStory } from './homefeedToday.js';

export interface NewsHit {
  readonly page: string;
  /** The search page's own small square picture (200 px). */
  readonly thumb: string;
  readonly title: string;
  readonly text: string;
  readonly press: string;
  readonly ageDays: number;
}

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const plain = (html: string): string => html
  .replace(/<[^>]*>/g, '')
  .replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (all, dec, hex, name) => {
    const code = dec ? Number(dec) : hex ? parseInt(hex, 16) : 0;
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ENTITIES[String(name || '').toLowerCase()] ?? all;
  })
  .replace(/\s+/g, ' ').trim();

const DAY_MS = 24 * 60 * 60 * 1000;
const UNKNOWN_AGE = 999;
/** "3시간 전" or "2026.12.20". */
function ageOf(text: string, now: number): number {
  const ago = /(\d+)\s*(분|시간|일)\s*전/.exec(text);
  if (ago) return Number(ago[1]) / ({ 분: 1440, 시간: 24, 일: 1 } as Record<string, number>)[ago[2]];
  const date = /(\d{4})\.\s?(\d{1,2})\.\s?(\d{1,2})/.exec(text);
  return date ? Math.max(0, (now - Date.UTC(Number(date[1]), Number(date[2]) - 1, Number(date[3]))) / DAY_MS) : UNKNOWN_AGE;
}

export function newsSearchUrl(keyword: string): string {
  return `https://search.daum.net/search?w=news&q=${encodeURIComponent(keyword)}`;
}

/** Results that have a picture, in the order of the page. */
export function parseNewsHits(html: string, now: number = Date.now()): NewsHit[] {
  return String(html || '').split('<li data-docid=').slice(1).flatMap((part) => {
    const thumb = /id="newsCollImg\d+"[\s\S]*?data-original-src="(https:\/\/[^"]+)"/.exec(part)?.[1];
    const head = /<a[^>]*class="tit_main[^"]*"[^>]*?href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(part);
    if (!thumb || !head) return [];
    const title = plain(head[2]);
    return title ? [{
      page: plain(head[1]), thumb, title, text: plain(/class="desc"[^>]*>([\s\S]*?)<\/a>/.exec(part)?.[1] ?? ''),
      press: plain(/class="tit_item" title="([^"]*)"/.exec(part)?.[1] ?? '').slice(0, 20),
      ageDays: ageOf(/class="txt_docinfo">([^<]*)</.exec(part)?.[1] ?? '', now),
    }] : [];
  });
}

const words = (text: string): string[] => [...new Set(text.toLowerCase().split(/[^0-9a-z가-힣]+/).filter((word) => word.length >= 2))];
/** "송혜교는" in a headline is the "송혜교" of the topic: one trailing particle is allowed. */
const namedIn = (word: string, topic: string): boolean => topic.includes(word) || (word.length >= 3 && topic.includes(word.slice(0, -1)));

const MAX_AGE_DAYS = 14;
/** 74 topics on 2026-12-28: one of the three headlines under this line was another story, none of the 31 between here and 15. */
const MIN_SCORE = 9.2;
/** With this much in common there is no need to try the next search words. */
export const SURE_SCORE = 12;

export interface PickedNews extends NewsHit { readonly score: number }

/** Articles about the topic, closest first. */
export function pickNewsForStory(story: Pick<HomefeedTodayStory, 'seen' | 'words'>, keyword: string, hits: readonly NewsHit[]): PickedNews[] {
  const keys = words(keyword), topic = `${story.seen} ${story.words.join(' ')}`.toLowerCase();
  return hits.flatMap((hit) => {
    const title = hit.title.toLowerCase(), all = `${title} ${hit.text.toLowerCase()}`;
    const inTitle = keys.filter((key) => title.includes(key)).length, inAll = keys.filter((key) => all.includes(key)).length;
    const shared = words(title).filter((word) => namedIn(word, topic)).length;
    if (inTitle < 1 || shared < 1 || inAll < Math.min(2, keys.length) || hit.ageDays > MAX_AGE_DAYS) return [];
    const score = inTitle * 2 + inAll + Math.min(shared, 4) * 3 - hit.ageDays * 0.15;
    return score >= MIN_SCORE ? [{ ...hit, score }] : [];
  }).sort((a, b) => b.score - a.score);
}
