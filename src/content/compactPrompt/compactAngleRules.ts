/**
 * Finding the gap before writing (2026-12-26, owner: "compare with the posts that really appeared, look at many cases, find the gap").
 *
 * Where the list of directions comes from: 1,090 posts that drew the most main-page visitors over 90 days, and 401 entertainment posts
 * of that ranking against 411 of the owner's own. 57% of the ranked ones were led by something you can SEE or by two things side by
 * side, 3% by "someone said"; the owner's were 11% and 31%. A wedding kept coming back for twelve days because each post looked at it
 * from another side (family, shoes, dress, cost). So the writer walks through the sides, strikes out the ones already taken
 * (compactUsedAngles.ts) and keeps the strongest one the material can carry. No post is promised a place by this.
 */
export const COMPACT_ANGLE_RULES = `[각도 찾기 — 쓰기 전에 먼저]
같은 소식을 이미 여럿이 올렸다. 같은 쪽에서 또 쓰면 아무도 안 누른다. 자료를 아래 갈래에 하나씩 대 본다.
- 보이는 것: 옷, 얼굴, 표정, 사진 한 장, 화면에 잡힌 물건, 크기
- 나란히 놓기: 그때와 지금, 이 사람과 저 사람, 이 값과 저 값
- 옆 사람: 가족, 동료, 상대편, 말리던 사람이 본 같은 일
- 한마디: 그 사람이 했는데 남들이 지나친 말
- 앞선 날: 뜨기 전, 쉬던 때, 떨어지던 날
- 내 일: 그래서 나한테 얼마, 언제
- 다른 까닭: 흔히들 하는 말 말고, 자료에 적힌 진짜 까닭
- 남은 것: 아직 안 정해진 하나와 그날
- 편들 거리: 말이 안 되는 결정이나 값, 그렇게 볼 까닭
갈래마다 두 가지를 따진다. 받쳐 줄 사실이 자료에 있는가. [남들이 이미 쓴 제목]에 벌써 나왔는가. 안 나온 갈래 가운데 자료가 제일 세게 받치고 제일 누르고 싶은 것을 이 글의 각도로 잡고, 글 전체를 그쪽에서 쓴다. 남들이 안 쓴 까닭이 시시해서라면 버린다. 갈래가 다 나왔으면 이미 나온 사실 둘을 이어 아무도 안 한 말 하나를 찾는다.
제목 후보 셋은 서로 다른 갈래에서 나온다. 사고, 죽음, 수사 이야기에는 이 찾기를 쓰지 않는다.`;

/** The angle notes come first in the answer, so the choice is made before the title is written, and the log shows how it was made. */
export const ANGLE_FIELD = `
  "angles": [{"from": "갈래 이름", "fact": "받쳐 줄 자료의 사실 한 줄", "used": "나옴 또는 안 나옴"}],`;
export const ANGLE_FIELD_RULE = `
- angles 를 맨 먼저 쓴다. 자료가 받쳐 주는 갈래만 세 개에서 다섯 개, 한 줄씩 짧게. selectedTitle 은 그 가운데 고른 갈래에서 나온다.`;

export interface AngleNote { readonly from: string; readonly fact: string; readonly used: string }

/** The writer's notes, for the log only. Never throws; anything unreadable is simply not listed. */
function readAngleNotes(answer: unknown): AngleNote[] {
  const list = (answer as { readonly angles?: unknown } | null | undefined)?.angles;
  const text = (value: unknown, max: number): string => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');
  return (Array.isArray(list) ? list : [])
    .map((entry) => ({ from: text(entry?.from, 16), fact: text(entry?.fact, 80), used: text(entry?.used, 12) }))
    .filter((note) => note.from && note.fact)
    .slice(0, 8);
}

/** The same for posts people search for: which gap is filled where (compactInfoRules.GAP_FIELD). */
function readGapNotes(answer: unknown): string[] {
  const list = (answer as { readonly gaps?: unknown } | null | undefined)?.gaps;
  const text = (value: unknown, max: number): string => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');
  return (Array.isArray(list) ? list : [])
    .map((entry) => ({ question: text(entry?.question, 80), answer: text(entry?.answer, 100) }))
    .filter((note) => note.question && note.answer)
    .slice(0, 5)
    .map((note) => `${note.question} → ${note.answer}`);
}

/** Business posts: what holds the customer back, and what answers it (compactBusinessRules.CUSTOMER_FIELD). */
function readCustomerNotes(answer: unknown): string[] {
  const customer = (answer as { readonly customer?: { readonly now?: unknown; readonly wants?: unknown; readonly doubts?: unknown } } | null | undefined)?.customer;
  const text = (value: unknown, max: number): string => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');
  const doubts = (Array.isArray(customer?.doubts) ? customer.doubts : [])
    .map((entry) => ({ doubt: text(entry?.doubt, 80), answer: text(entry?.answer, 100) }))
    .filter((note) => note.doubt && note.answer)
    .slice(0, 5);
  return [text(customer?.now, 80), text(customer?.wants, 80)].filter(Boolean).map((line) => `손님: ${line}`).concat(doubts.map((note) => `${note.doubt} → ${note.answer}`));
}

/** Notes are not part of the article: they go to the log and leave the object the publisher reads. */
export function takeAngleNotes<T>(article: T): { readonly article: T; readonly notes: readonly string[] } {
  const angles = readAngleNotes(article).map((note) => `${note.from} — ${note.fact}${note.used ? ` (${note.used})` : ''}`);
  const notes = [...angles, ...readGapNotes(article), ...readCustomerNotes(article)];
  if (!article || typeof article !== 'object' || !('angles' in article || 'gaps' in article || 'customer' in article)) return { article, notes };
  const { angles: _angles, gaps: _gaps, customer: _customer, ...rest } = article as T & { readonly angles?: unknown; readonly gaps?: unknown; readonly customer?: unknown };
  return { article: rest as T, notes };
}
