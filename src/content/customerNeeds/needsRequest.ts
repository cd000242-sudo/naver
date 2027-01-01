/**
 * What a topic of 「손님이 찾는 글감」 puts into the request box (2027-01-01).
 *
 * Written here and not by the model, so every topic asks the same way and the person can copy the form for an article of their own.
 * [소재] marks it as ours (todayHomeApply.ts), 반드시 / 넣지 않을 are the two headings whose items are checked one by one
 * (contentRequestSections.ts).
 */
export interface NeedsTopic {
  readonly kind: 'help' | 'hire';
  readonly trouble: string;
  readonly who: string;
  readonly fear: string;
  readonly tips: readonly string[];
  readonly shop: string;
  readonly title: string;
}

/** People who still work it out alone do not type a region; one in front makes a helpful post look like an advertisement. */
export const NO_PLACE_LINE = '제목 방향: 지역 이름 없이';
const SAYS_NO_PLACE = /제목[^\n]{0,8}지역(?:\s?(?:이름|명))?(?:은|을|이)?\s?(?:없이|빼|넣지|쓰지)/u;

/** The person, or the topic they picked, wants no region in the title. */
export const wantsNoPlace = (request: string | undefined): boolean => SAYS_NO_PLACE.test(String(request ?? ''));

export function needsRequest({ kind, trouble, who, fear, tips, shop, title }: NeedsTopic): string {
  return [
    '[소재]',
    trouble,
    who && `읽는 사람: ${who}`,
    kind === 'help' ? `${NO_PLACE_LINE}, "${title}"처럼` : `제목 방향: "${title}"처럼`,
    fear && `먼저 풀어 줄 걱정: ${fear}`,
    shop && `업체 이야기는 여기서만: ${shop}. 업체 정보에 적힌 사실로만`,
    '반드시 들어갈 내용:',
    ...tips.map((tip) => `- ${tip}`),
    '넣지 않을 내용: 확인 안 된 값과 법 이야기, 겁주는 말, 다른 업체 흉',
  ].filter(Boolean).join('\n');
}
