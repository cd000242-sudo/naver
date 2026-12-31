/**
 * How the titles of ONE article are built, dealt per article (2026-12-26).
 *
 * The title rules say what a title carries; a writer who reads them still fills one favourite shape. Counted on 475 ranked homefeed titles
 * somebody's words in quotes stand in six of ten, so the quote card is dealt whenever the material holds a direct quotation - unless
 * the recent titles are already full of them. The other cards go round. Read blind, the shapes people wanted to press were a quotation, a
 * muttered line and a scene; calling out "~분들" and strings of search words came last and are not dealt. A card that asked back in
 * surprise ("~다고요?") was dealt for one round: it came out in three titles of eight and stands in one of 1,059 ranked ones. What they do
 * instead is break off with ".." (half of them) and add a remark in brackets (one in seventeen).
 *
 * 2026-12-31: against rivals of the same story (titlePress/pressElements.ts) a muttered line stood 2.8 times as often in the title that
 * rose, taking a side 2, a verdict 1.8, somebody's circumstances for the name 2, while plainly describing what was worn or held stood less
 * often. One of the first four is now in every hand, and the plain picture is dealt only as two things that do not fit.
 */
const QUOTE = '그 사람이 한 말을 큰따옴표로 먼저 던지고, 뒤에 누가 누구에게 언제 한 말인지 붙인다. 이름이나 물건으로 끝난다';
const HEARD = '옆에 있던 사람이나 상대가 한 말을 큰따옴표로 먼저 던지고, 뒤에 그 말을 들은 사람을 붙인다';
/** One of these is in every hand. */
const VOICE: readonly string[] = [
  '따옴표 없이 내 혼잣말을 툭 뱉고(~했네, ~할 듯, ~겠다) 누구 이야기인지 뒤에 붙인다',
  '한쪽 편에 서서 그 결정이나 값을 나무란다. 까닭은 본문에 있다',
  '살렸는지 망쳤는지 재지 않고 잘라 말한다',
  '이름 자리에 그 사람의 처지를 넣어 부른다(몇 살, 무엇 하던, 누구의 누구)',
];
const PLAIN: readonly string[] = [
  '무슨 일인지 짧게 던지고 말끝을 툭 끊는다(~했네, ~인데.., ~함). 서른 자 안쪽',
  '벌어진 일 하나를 그대로 말하고 사람이나 물건 이름으로 끝낸다',
  '하다 만 말처럼 앞말을 ".."로 끊고, 사람이나 물건 이름으로 이어 끝낸다',
  '벌어진 일을 있는 그대로 말하고, 끝에 괄호로 짧은 한마디를 덧붙인다(내 혼잣말이나 방송 이름)',
  '안 어울리는 두 가지가 한 사람, 한 자리에 있는 것을 본 대로 말한다',
];
const DEAL = 3;
/** Above this share of quoted titles among the recent ones, the next article starts from another shape. */
const QUOTE_CROWDED = 0.7;
const SPOKEN = /["“][^"”\n]{6,80}["”]/u;

/** Shapes that give a title away as written by a machine. The desk is shown the title when one of these is in it. */
const WORN_TITLE = /…\s*(?:정작|그런데|하지만)|(?:에|에게)\s*(?:생긴|벌어진)\s*일$|벌어진\s*일$|따로\s*있었다$|(?:은|는|도|이|가)\s*(?:없다|없었다|없었습니다)$|다시\s*보니$|다니$|의\s*정체$|(?:는|한)\s*(?:진짜\s*)?이유$|총정리$|[다라]고요\?$|[다라]는데\?$/u;
export const isWornTitle = (title: string): boolean => WORN_TITLE.test(String(title || '').trim());

function hash(text: string): number {
  let value = 0x811c9dc5;
  for (const char of text) value = Math.imul(value ^ (char.codePointAt(0) ?? 0), 0x01000193) >>> 0;
  return value;
}

/** Titles of the "- title / opening" lines the recent-post block is made of. */
function recentTitles(recentBlock: string): string[] {
  return recentBlock.split('\n').filter((line) => line.startsWith('- ')).map((line) => line.slice(2).split(' / ')[0]);
}

export function buildTitleShapeBlock(seed: string, material: string, recentBlock = '', batchTitles: readonly string[] = []): string {
  const titles = [...recentTitles(recentBlock), ...batchTitles];
  const crowded = titles.length >= 3 && titles.filter((title) => /["“”]/u.test(title)).length / titles.length >= QUOTE_CROWDED;
  const order = (cards: readonly string[]): string[] => cards.map((card) => ({ card, mark: hash(`${seed}|t|${card}`) })).sort((a, b) => a.mark - b.mark).map(({ card }) => card);
  const spoken = SPOKEN.test(material);
  const voice = order(VOICE)[0];
  const cards = (spoken && !crowded ? [QUOTE, voice, ...order([HEARD, ...PLAIN])] : [voice, ...order(PLAIN)]).slice(0, DEAL);
  return `[이번 글의 제목 꼴 — 후보 하나에 하나씩]
${cards.map((card, index) => `${'①②③'[index]} ${card}`).join('\n')}
고르는 잣대: 읽자마자 장면이나 목소리가 떠오르는가, 한 번에 알아듣는가. 사고, 죽음, 수사 이야기면 이 꼴 대신 확인된 사실을 담은 평범한 한 문장으로 쓴다.`;
}
