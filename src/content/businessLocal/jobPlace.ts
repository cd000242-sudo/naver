/**
 * Where the job of a business post was done (2026-12-31, owner: "the title has to say which region, which city, which neighbourhood, in
 * what kind of place").
 *
 * The person wrote "부산 해운대구 아파트" and every title said "부산": the rule asked for one region name. Of the blogs on the first page of
 * NAVER for twelve searches of this kind (90 posts), 94% carried a region in the title, 53% the district or neighbourhood, 48% the kind
 * of place. So the place is read here from what the shop wrote - never guessed - and the title and the tags are both made from it.
 */
import type { BusinessInfoPromptInput } from '../businessInfoPromptBlock.js';
import { visitsCustomers } from '../businessVisit.js';
import { cityOf, cityOfDistrict, DISTRICT_NAMES, isDistrict, isProvince, PLAIN_CITIES } from './koreanDistricts.js';

export interface Place {
  /** "부산", "수원" */
  readonly city: string;
  /** "부산진구", "기장군" */
  readonly gu: string;
  /** "연지동", "정관읍" */
  readonly dong: string;
  /** "아파트", "식당": the kind of place, never the name of a customer's shop. */
  readonly site: string;
  /** Name of the apartment complex, when the person wrote one. */
  readonly complex: string;
}
export interface JobPlace extends Place {
  /** Several service areas and no word on which: the writer takes one. */
  readonly areas: readonly string[];
  readonly nationwide: boolean;
  /** Everything the person wrote about places, for telling a foreign region from an own one. */
  readonly written: string;
  /** The request asks for a title without a region: the post is for people who still work it out alone (customerNeeds/needsRequest.ts). */
  readonly noPlaceTitle?: boolean;
}
export interface PlaceSources {
  readonly info?: BusinessInfoPromptInput | null;
  /** The place box of a photo post. */
  readonly place?: string;
  /** The keyword box, main one first. */
  readonly keyword?: string;
  readonly moreKeywords?: readonly string[];
  /** Notes, memo and request, as written. */
  readonly notes?: string;
}

const NOWHERE: Place = { city: '', gu: '', dong: '', site: '', complex: '' };
const SITES = /오피스텔|아파트|빌라|원룸|투룸|단독주택|전원주택|상가주택|주택|상가|식당|음식점|고깃집|고기집|횟집|국밥집|중국집|치킨집|카페|커피숍|빵집|공장|창고|사무실|사옥|학교|유치원|어린이집|학원|병원|요양원|교회|사찰|펜션|모텔|호텔|찜질방|사우나|목욕탕|헬스장|미용실|마트|편의점|물류센터|지하주차장/u;
/** Eating places are one kind to somebody searching. */
const SITE_NAMES: Readonly<Record<string, string>> = { 음식점: '식당', 고깃집: '식당', 고기집: '식당', 횟집: '식당', 국밥집: '식당', 중국집: '식당', 치킨집: '식당', 커피숍: '카페', 투룸: '원룸', 단독주택: '주택', 전원주택: '주택', 상가주택: '주택' };
const HOMES: ReadonlySet<string> = new Set(['아파트', '오피스텔', '빌라']);
const VILLAGE = /^[가-힣]{1,4}\d{0,2}(?:동|읍|면)$|^[가-힣]{2,4}리$/u;
const NOT_VILLAGES = new Set('자동 전동 이동 작동 수동 운동 냉동 공동 행동 활동 감동 소동 변동 진동 가동 출동 노동 아동 합동 충동 파동 연동 구동 화면 벽면 전면 측면 후면 표면 바닥면 방면 반면 수리 처리 관리 정리 거리 자리 소리 유리 분리'.split(' '));
/** House numbers, streets, floors and dates. */
const NUMBERED = /^[\d-]+(?:동|호|층|번지|번|평|평형)?$|^\d+동\d+호$|(?:로|길)\d*$/u;
const PARTICLE = /(?:에서는|에서|으로|에게|에도|에는|에|의|은|는|이|가|을|를|로|도)$/u;

const words = (text: string): string[] => text.split(/[\s,/·、()[\]~]+/u).map((word) => word.replace(/^["'“‘#]+|["'”’.!?:]+$/gu, '')).filter(Boolean);
const bare = (word: string): string => (isDistrict(word) || VILLAGE.test(word) ? word : word.replace(PARTICLE, ''));

/** "부산진구하수구막힘": the search word as people type it. */
function gluedArea(word: string): { readonly city: string; readonly gu: string } {
  const gu = DISTRICT_NAMES.filter((name) => name.length >= 3 && word.startsWith(name) && word.length > name.length + 1).sort((a, b) => b.length - a.length)[0] ?? '';
  const city = gu ? '' : [...PLAIN_CITIES].find((name) => word.startsWith(name) && word.length >= name.length + 3) ?? '';
  return { city, gu };
}

/** @param sure The text is about a place or a search word; free notes have to name a listed place first. */
export function placeOf(text: string, sure: boolean): Place {
  const all = words(String(text ?? ''));
  let place = NOWHERE;
  const rest: string[] = [];
  let behindArea = false;
  for (const [i, raw] of all.entries()) {
    const word = bare(raw);
    const city = place.city ? '' : cityOf(word, sure);
    if (city) { place = { ...place, city }; behindArea = true; continue; }
    if (isProvince(word)) { behindArea = true; continue; }
    if (!place.gu && isDistrict(word)) { place = { ...place, gu: word }; behindArea = true; continue; }
    if (!place.dong && VILLAGE.test(word) && !NOT_VILLAGES.has(word) && (behindArea || SITES.test(all[i + 1] ?? '') || (sure && /(?:동|읍|면)$/u.test(word)))) { place = { ...place, dong: word }; behindArea = true; continue; }
    behindArea = false;
    const site = SITES.exec(raw)?.[0] ?? '';
    if (site && !place.site) {
      place = { ...place, site: SITE_NAMES[site] ?? site };
      const before = raw.slice(0, raw.indexOf(site));
      if (sure && before.length >= 2 && HOMES.has(place.site)) rest.push(before);
      continue;
    }
    if (sure && !place.gu && !place.city) {
      const glued = gluedArea(raw);
      if (glued.city || glued.gu) { place = { ...place, ...glued }; continue; }
    }
    if (!NUMBERED.test(raw)) rest.push(raw);
  }
  if (place.gu && !place.city) place = { ...place, city: cityOfDistrict(place.gu, String(text ?? '')) };
  const complex = HOMES.has(place.site) ? rest.join(' ').trim() : '';
  return { ...place, complex: complex.length >= 2 && complex.length <= 14 ? complex : '' };
}

const isPlace = (place: Place): boolean => Boolean(place.city || place.gu || place.dong);
const splitAreas = (region: string | undefined): string[] => String(region ?? '').split(/[,/·、]+/u).map((one) => one.replace(/\s+/gu, ' ').trim()).filter(Boolean);

/** "부산 해운대구 우동"; the city goes when the district says it already. */
export const areaOf = ({ city, gu, dong }: Place): string => [gu.startsWith(city) ? '' : city, gu, dong].filter(Boolean).join(' ');

export function jobPlaceOf(sources: PlaceSources): JobPlace {
  const { info } = sources;
  const nationwide = info?.serviceArea === 'nationwide';
  const boxes = [sources.place, sources.keyword, ...(sources.moreKeywords ?? [])].map((text) => String(text ?? '').trim());
  const region = nationwide ? '' : String(info?.region ?? '');
  const comes = visitsCustomers(info, Boolean(sources.place));
  const written = [...boxes, sources.notes, region, nationwide ? '' : info?.address].filter(Boolean).join(' ');
  // Free notes name an apartment here and a shop there; the kind of place is taken from them only together with where it is.
  const told = [...boxes.map((text, i) => ({ ...placeOf(text, true), ...(i === 0 ? {} : { complex: '' }) })), { ...placeOf(String(sources.notes ?? ''), false), complex: '' }];
  const areas = splitAreas(region);
  const own = [
    ...(!comes ? [{ ...placeOf(String(info?.address ?? ''), true), site: '', complex: '' }] : []),
    ...(areas.length === 1 ? [{ ...placeOf(areas[0]!, true), site: '', complex: '' }] : []),
  ];
  const found = [...told, ...own].find(isPlace);
  const site = comes ? told.find((place, i) => place.site && (i < boxes.length || isPlace(place)))?.site ?? '' : '';
  if (found) {
    const inside = told.concat(own).filter((other) => isPlace(other) && (!found.city || !other.city || other.city === found.city) && (!found.gu || !other.gu || other.gu === found.gu));
    const pick = (key: 'city' | 'gu' | 'dong'): string => found[key] || (inside.find((other) => other[key])?.[key] ?? '');
    const gu = pick('gu');
    const city = pick('city') || cityOfDistrict(gu, written) || cityFrom(areas);
    return { ...found, city, gu, dong: pick('dong'), site, areas: [], nationwide, written };
  }
  return { ...NOWHERE, city: areas.length > 1 ? cityFrom(areas) : '', site, areas, nationwide, written };
}

/** The one city all service areas lie in. */
function cityFrom(areas: readonly string[]): string {
  const cities = new Set(areas.map((area) => placeOf(area, true).city));
  return cities.size === 1 ? [...cities][0]! : '';
}

/** What the writer is told: these names and no others. */
export function jobPlaceBlock(place: JobPlace): string {
  const area = areaOf(place);
  const rows = [
    area ? `곳: ${area}` : place.areas.length > 0 ? `곳: ${place.areas.join(', ')} 가운데 하나를 골라 제목에 쓴다(직전 글과 다른 곳). 여러 곳을 늘어놓지 않는다` : '',
    place.site && `장소: ${place.site}${place.complex ? `(${place.complex})` : ''}`,
    !area && place.areas.length === 0 && (place.nationwide ? '곳: 전국. 제목과 해시태그에 지역 이름을 넣지 않는다' : '곳: 적어 준 것이 없다. 지역 이름을 짐작해 넣지 않는다'),
    (area || place.areas.length > 0) && !place.site && '장소: 적어 준 것이 없다. 다녀온 현장처럼 아파트나 식당을 지어내지 않는다',
    place.noPlaceTitle && '제목: 이 글은 아직 혼자 알아보는 사람이 읽는다. 그 사람은 지역을 치지 않는다. 제목과 첫머리에 지역 이름을 넣지 않고, 제목 규칙에서 곳과 장소는 건너뛰어 겪는 일의 이름을 맨 앞에 둔다. 지역은 연락 대목에서만 말한다',
  ].filter(Boolean);
  return `[이 글의 곳 — 여기 적힌 이름만 쓴다]\n${rows.join('\n')}`;
}
