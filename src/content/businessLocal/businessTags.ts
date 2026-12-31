/**
 * Hashtags of a business post (2026-12-31, owner: "for a blocked drain it has to be #하수구막힘 #싱크대막힘, and strange ones come out").
 *
 * Two things made the strange ones. Nobody told the writer what a tag is, and a tag with a space in it ("아랫집 천장 누수") was cut into
 * words on the way to the publish window. On the first page of NAVER for twelve searches of this kind the posts carry 12 tags on average,
 * and seven of ten hold the name of the job: district + job, neighbourhood + job, the jobs the same customer looks for next, kind of
 * place + job, the shop. The list is put together here from those parts; the writer only names the jobs.
 */
import { toHashtagCandidate } from '../hashtagCandidateFilter.js';
import { resolveHashtagCountRange } from '../hashtagCountPolicy.js';
import type { JobPlace } from './jobPlace.js';
import { DISTRICT_NAMES, PLAIN_CITIES } from './koreanDistricts.js';

/** Told to the writer of a keyword post and of a photo post alike. */
export const BUSINESS_TAG_HINT = '손님이 네이버 검색창에 치는 말만 열 개 안팎, # 없이 띄어쓰기 없이. 이 일의 이름, 같은 손님이 같이 찾는 일의 이름 두세 개(하수구막힘이면 싱크대막힘, 변기막힘), 지역+일 이름, 장소+일 이름, 지금 겪는 증상, 업체 이름. 문장 조각과 어느 글에나 붙는 말(정보, 꿀팁, 추천)은 쓰지 않는다';

export interface BusinessTagInput {
  /** What the writer put into the hashtags field. */
  readonly given: readonly unknown[];
  /** Names of jobs a customer types, without regions; the job of this post first. */
  readonly words: readonly string[];
  readonly place: JobPlace;
  readonly name?: string;
}

const MAX_CHARS = 18;
const LIMIT = { siblings: 3, areas: 3, job: 6 };
/** What stands behind the name of a job in a search: asked about it, not part of it. */
const ASKED = /(?:비용|가격|견적|단가|시간|기간|방법|순서|이유|까닭|원인|업체|전문|추천|잘하는곳|후기|수명|주기)+$/u;
const EMPTY_WORDS = new Set('정보 꿀팁 추천 후기 리뷰 일상 블로그 소통 정리 총정리 방법 비용 가격 견적 업체 전문업체 시공 작업 현장 문의 상담 고객 손님 우리집 아파트 빌라 식당 상가 공장 사무실'.split(' '));
/** Endings of a sentence, not of a name. */
const SPOKEN = /(?:는지|을지|을까|ㄹ까|까요|나요|가요|어요|아요|해요|세요|니다|는데|지만|면서|려고|다가|까닭|이유|것|들|봤던|했던|된곳|던집|던곳)$/u;

/** "걱정될때", "막혔을때" is half a sentence; "묵은때" is what a cleaner takes off. */
const isWhen = (tag: string): boolean => /[가-힣]때$/u.test(tag) && (tag.charCodeAt(tag.length - 2) - 0xac00) % 28 === 8;

const glue = (value: unknown): string => String(value ?? '').replace(/^#+/u, '').replace(/[^\p{L}\p{N}]+/gu, '');
/** "해운대" is what people type for "해운대구"; "동구" has no short form. */
const shortOf = (gu: string): string => (/^[가-힣]{2,}구$/u.test(gu) && gu.length >= 3 ? gu.slice(0, -1) : '');

function ownNames(place: JobPlace): readonly string[] {
  return [place.gu, shortOf(place.gu), place.dong, place.city, ...place.areas.map(glue)].filter((name) => name.length >= 2);
}

/** The bare name of the job: "부산 욕실 방수공사 비용" is asked for the price of "욕실방수공사". */
export function coreJob(word: string, place: JobPlace): string {
  // "아파트 하수구막힘" is the job in an apartment; "원룸이사" is the name of the job.
  const spoken = String(word ?? '').trim().split(/\s+/u);
  const kept = spoken.filter((one, i) => !(place.site && one === place.site && glue(spoken.slice(i + 1).join('')).length >= 3));
  let core = glue(kept.join(''));
  for (let again = true; again;) {
    const name = [...ownNames(place)].sort((a, b) => b.length - a.length).find((one) => core.startsWith(one) && core.length >= one.length + 2);
    again = Boolean(name);
    if (name) core = core.slice(name.length);
  }
  const cut = core.replace(ASKED, '');
  return cut.length >= 3 ? cut : core;
}

/** A region the shop did not write is another shop's customer. */
function isForeign(tag: string, place: JobPlace): boolean {
  const written = glue(place.written);
  const named = DISTRICT_NAMES.find((name) => name.length >= 3 && tag.includes(name)) ?? [...PLAIN_CITIES].find((name) => tag.startsWith(name) && tag.length >= name.length + 2);
  if (!named) return false;
  return (place.nationwide && !place.city) || !(written.includes(named) || (shortOf(named) && written.includes(shortOf(named))) || named === place.city || named === place.gu);
}

function isTag(tag: string, place: JobPlace): boolean {
  if (tag.length < 2 || tag.length > MAX_CHARS || EMPTY_WORDS.has(tag) || SPOKEN.test(tag) || isWhen(tag) || /^\d/u.test(tag)) return false;
  return toHashtagCandidate(tag) === tag && !isForeign(tag, place);
}

export function businessTags({ given, words, place, name }: BusinessTagInput): readonly string[] {
  const jobs = [...new Set(words.map((word) => coreJob(word, place)))].filter((job) => isTag(job, place));
  const shop = glue(name);
  const written = [...new Set(given.map(glue))];
  const main = jobs[0] ?? '';
  const areas = place.areas.length > 0 ? place.areas.map(glue).slice(0, LIMIT.areas) : [place.dong, place.gu, place.dong || place.gu.startsWith(place.city) ? '' : shortOf(place.gu), place.city].filter(Boolean);
  const siblings = jobs.slice(1, 1 + LIMIT.siblings);
  const front = place.gu || areas[0] || '';
  const made = main ? [
    main,
    ...areas.map((area) => `${area}${main}`),
    ...siblings,
    front && siblings[0] ? `${front}${siblings[0]}` : '',
    place.site && !main.includes(place.site) ? `${place.site}${main}` : '',
  ] : [];
  const { max } = resolveHashtagCountRange('business');
  const room = max - (shop ? 1 : 0);
  let named = 0;
  const kept: string[] = [];
  for (const tag of [...made, ...written.filter((one) => one !== shop), ...jobs.slice(1 + LIMIT.siblings)]) {
    if (kept.length >= room || kept.includes(tag) || !isTag(tag, place)) continue;
    // NAVER's spam notice of July 2026 names the same keyword over and over.
    if (main && tag.includes(main) && ++named > LIMIT.job) continue;
    kept.push(tag);
  }
  return shop && shop.length <= MAX_CHARS && kept.length > 0 ? [...kept, shop] : kept;
}
