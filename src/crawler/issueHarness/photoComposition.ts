import { hammingDistance } from './candidateFetcher.js';

const FRAMES = [
  'press', 'close-front', 'close-side', 'full-front', 'full-side', 'waist-front',
  'waist-side', 'group', 'wide', 'detail', 'action', 'document', 'collage',
] as const;
export type Composition = typeof FRAMES[number];
export function parseComposition(value: unknown): Composition | undefined {
  return FRAMES.find(frame => frame === value);
}
export const COMPOSITION_RULE =
  '- composition: 통과·출처 표시 후보의 실제 구도. 여러 컷을 합친 이미지는 인물 수와 관계없이 collage, 단체를 한 번에 찍은 사진은 group. 회견장 앞 인터뷰는 각도와 무관하게 press. 단독 인물은 얼굴 close, 상반신 waist, 전신 full 뒤에 정면 -front 또는 옆모습 -side. 나머지는 단체 group, 원경 wide, 세부 detail, 경기·동작 action, 문서 document 중 하나.';

interface Shot {
  dhash?: bigint;
  composition?: Composition;
  evidenceLevel?: string;
  relevanceScore?: number;
  qualityScore?: number;
}
export type FrameHistory = Readonly<{ hashes: readonly bigint[]; frames?: readonly Composition[] }>;
const SOFT_DISTANCE = 15;
function repeated(frame: Shot, history: FrameHistory, chosen: readonly Shot[]): boolean {
  if (frame.composition && (history.frames?.includes(frame.composition) ||
    chosen.some(prior=>prior.composition===frame.composition))) return true;
  const hash=frame.dhash;
  if (hash === undefined) return false;
  return history.hashes.some(prior=>hammingDistance(hash,prior)<=SOFT_DISTANCE)
    || chosen.some(prior=>prior.dhash !== undefined && hammingDistance(hash,prior.dhash)<=SOFT_DISTANCE);
}

// Avoid trading a direct shot or a material quality difference for variety.
function comparable(first: Shot, other: Shot): boolean {
  const near = (best?:number, candidate?:number) => best===undefined
    ? candidate===undefined : candidate!==undefined && candidate>=best-5;
  return first.evidenceLevel===other.evidenceLevel && near(first.relevanceScore,other.relevanceScore)
    && near(first.qualityScore,other.qualityScore);
}

/** Only rerank already accepted, hard-deduplicated photos. No extra downloads or model calls. */
export function diversifyFrames<T extends Shot>(
  ranked: readonly T[], history: FrameHistory = {hashes:[]}, fixed = 0,
): T[] {
  const chosen=ranked.slice(0,fixed);
  const rest=ranked.slice(fixed);
  while(rest.length) {
    const first=rest[0];
    const single = (item: T) => !!item.composition && item.composition !== 'collage' && comparable(first,item);
    const preferSingle = first.composition === 'collage';
    const fresh = preferSingle || repeated(first,history,chosen)
      ? rest.findIndex(item => single(item) && !repeated(item,history,chosen))
      : -1;
    const index = fresh < 0 && preferSingle ? rest.findIndex(single) : fresh;
    chosen.push(...rest.splice(Math.max(index,0),1));
  }
  return chosen;
}
