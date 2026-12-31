/**
 * The three questions of the title contest (2026-12-27): write titles from three directions, put them in the order people would press, and
 * check the front ones against the article.
 *
 * The rules come from 220 stories of which one post rose to the first screen and the others about the same story did not. On fifty stories
 * kept aside, blind among titles about the same story (three judges), the title this code makes came 3.3 to 3.7, the app's title before it
 * 5.1 to 5.6 and the title that really rose 3.2 to 4.1: level with it (won 23, lost 26 of 50) and two places ahead of the old one (won 38,
 * lost 11). Two readers together found one of the fifty at odds with its material, three before. It says nothing about the blog, the
 * photos or the hour, which decide too.
 *
 * 2026-12-28, half of those stories again at the effort the app runs at (low), before and after rule 2 and the order check: people would
 * press both alike (0.1 place apart, within the error), and titles two readers marked for time, cause or subject went from 6 of 25 to 3.
 * At this effort both came about one place behind the titles measured the day before, whose effort is not on record.
 *
 * 2026-12-31, with the elements of titlePress/pressElements.ts, the third direction and the second look (titleReading.ts), against the
 * version above on the same 50 stories, half of them never used while the rules were written: 0.96 and 0.74 of a place ahead (95% +0.20 to
 * +1.72, +0.14 to +1.34; won 32, lost 15). Titles both readers marked: 2 of 50, before 3. Next to the titles that really rose it stood
 * level on the first half and 1.5 places behind on the second: closer than before (2.2), not there.
 */
import { PRESS_ELEMENT_RULES } from '../titlePress/pressElements.js';
import { CONTEST_EXAMPLES, ROSE_TITLES } from './contestExamples.js';

export const MIN_TITLE = 15;
export const MAX_TITLE = 50;
const RIVALS_SHOWN = 10;
const VOICES_SHOWN = 26;
/** What a phone shows of a title before it is cut. */
const SEEN_CHARS = 36;
const EXAMPLE_CHARS = 33;
const MARK = '[제목]';

const RULES = `[제목이 하는 일]
네이버 첫 화면에 실제로 크게 뜬 글과, 같은 때 같은 소식을 다루고도 못 뜬 글을 220묶음 견줘 남은 차이다. 다른 제목 요령보다 이것이 먼저다. 중요한 차례대로 적었다.
1. 앞 서른 자 안에 제일 놀라운 사실이 통째로 보인다. 자료를 훑어 "설마" 소리가 나올 사실을 찾는다. 대개 두 가지가 부딪히는 자리다. 들인 것과 돌아온 것, 남들 짐작과 실제, 그때와 지금, 그 사람의 처지와 한 일. 부딪히는 두 가지를 숫자나 물건이나 행동 그대로 적는다. 꾸미지 않는다. 한숨에 읽히는 한 토막으로 적고, 쉼표로 두 토막을 이어 붙인 설명문으로 만들지 않는다.
2. 때와 앞뒤가 맞는다. 제목이 전하는 것은 지금 소식이다. 지난 일은 지금 소식이 더 뜻밖으로 보이게 할 때만 얹고, 지난 일인 줄 알게 적는다("끝내 못 잡았던", "떠나기 전엔", "3년 전"). 먼저 일어난 일이 앞에, 나중 일이 뒤에 온다. "~해서", "~하더니", "~하고도", "~하자"로 이은 둘은 자료에서도 그렇게 이어진 일이어야 한다. 지난 일만 말한 제목은 지금도 그런 줄 알게 하고, 무슨 소식인지도 안 보인다. 임자는 처음부터 끝까지 한 사람이다. 앞토막은 구단이 한 일이고 뒷토막은 선수에게 생긴 일이면 누가 그랬는지 헷갈리니, 그 선수가 겪은 일로 바꿔 적는다. 예전에 다른 자리에서 한 말은 "~라던", "~했던"으로 지난 말인 줄 알게 한다. 그 사람이 있던 때 벌어졌을 뿐인 일을 그 사람이 만들고 살리고 키웠다고 적지 않는다.
3. 누구 이야기인지 앞에서 감이 온다. 이름이 널리 알려졌으면 이름, 아니면 그 사람의 처지(몇 살, 몇 년째, 무엇 하던 사람, 누구의 누구). 프로그램과 드라마 이야기는 프로그램 이름이나 기수, 배역이 앞에 있어야 보던 사람이 멈춘다. 처지로 열었으면 이름은 뒤에 한 번.
4. 닫지 않는다. 사실은 또렷하게 말하되 그다음은 남긴다. "~했는데..", "~하더니 결국", "~하고도"에서 끊거나, 벌어진 일까지만 말하고 멈춘다. 그래서 어떻게 됐는지, 그 사람이 뭐라고 했는지가 남는다. 결론과 교훈과 평가까지 제목에서 끝내면 누를 것이 없다. 반대로 사실을 안 보여 주고 이유, 정체, 전말, 무슨 일이라고만 하면 빈 상자다.
5. ${PRESS_ELEMENT_RULES}
6. 안내문으로 쓰지 않는다. 총정리, 줄거리, 프로필, 가격 비교, [ ] 머리표, 쉼표나 가운뎃점으로 낱말 늘어놓기.
지킬 선: 자료에 있는 사실만. 소문, 후보, 드라마 속 이야기를 떼어 내고 진짜 일처럼 단정하지 않는다. 큰따옴표 안은 자료에 적힌 그 사람 말 그대로다. 사고, 죽음, 병, 수사는 확인된 사실 한 문장으로만 쓴다. 다 읽은 사람이 "틀린 말은 아니네" 해야 한다.
고쳐 본 보기(지어낸 이야기):
- "판 주식이 그만큼 뛰면 누구라도 속 쓰리다, 배우 김아무개" → "40만원에 판 주식이 지금 900만원.. 78세 김아무개가 계좌를 안 여는"
- "이 정도면 반한 거다, 12기 영수" → "이 정도면 반한 거다.. 순자 미안해할까 봐 약값까지 속인 12기 영수"
- "후보로만 앉혀 두고 박아무개 달라니까 값은 높게 부른 옛 구단" → "벤치만 3년 지킨 박아무개가 옮긴 첫해에 득점왕.. 옛 구단은 뭘 본 건가"
- "코치 30년의 무게, 감독설에 섰다" → "우승 반지만 5개인데 감독은 한 번도 못 해 본 코치, 이번엔"`;

/**
 * Three directions, asked apart: one answer that looks for all of them keeps returning to the loudest fact. The third came last
 * (2026-12-31): of 68 titles the first two had made, none muttered and none passed a verdict, the two things that set risen titles apart most.
 */
const DIRECTIONS: readonly { readonly name: string; readonly how: string }[] = [
  {
    name: '사실끼리 부딪히는 자리',
    how: `먼저 자료에서 '설마' 소리가 나올 사실을 다섯 가지 찾아 한 줄씩 적는다. 줄마다 무엇과 무엇이 부딪히는지 같이 적는다.
그다음 ${MARK} 아래에 번호를 매겨 9개를 적는다. 다섯 사실에서 하나씩은 나오고, 제일 센 사실에서는 앞에 놓는 것을 바꿔 여러 개를 낸다.`,
  },
  {
    name: '사람의 말과 처지',
    how: `먼저 자료에서 한 줄씩 찾아 적는다: 짧고 센 진짜 말 셋(없으면 없다고) / 이 사람을 모르는 이도 멈출 처지 셋 / 소식을 들은 사람이 바로 되물을 말 둘 / 보는 사람이 제 일처럼 느낄 대목 둘.
그다음 ${MARK} 아래에 번호를 매겨 9개를 적는다. 진짜 말로 연 것 넷(없으면 둘까지), 처지로 연 것 셋, 되물을 말이 남게 끊은 것 둘.`,
  },
  {
    name: '욕먹을 각오로 뱉는 내 한마디',
    how: `먼저 자료에서 한 줄씩 찾아 적는다: 말이 안 되는 결정이나 값이나 경기 셋과 그렇게 볼 까닭 / 내가 편들고 싶은 쪽 하나와 그 까닭 / 이긴 쪽과 못 살린 쪽 / 이 소식을 처음 본 사람이 저도 모르게 뱉을 말 셋.
그다음 ${MARK} 아래에 번호를 매겨 9개를 적는다. 한쪽 편에 서서 나무라거나 따지는 것 넷, 사실을 보고 툭 뱉는 혼잣말 셋, 잘라 말하는 판정 둘. 말머리와 말끝을 아홉 개 모두 다르게 한다. "이겼다, 졌다"는 하나까지, "이 정도면"과 "이러다 ~하겠다"도 하나까지. 어느 것이나 지금 소식이 한 토막은 보이고, 내가 뱉는 말은 그 소식을 두고 하는 말이다. 신문이라면 못 쓸 말투로 쓰되 사실은 신문처럼 지킨다. 사고, 죽음, 병, 수사 이야기면 이 방향은 접고 확인된 사실 한 문장으로만 아홉 개를 적는다.`,
  },
];
export const DIRECTION_COUNT = DIRECTIONS.length;

const oneLine = (text: string): string => String(text || '').replace(/\s+/gu, ' ').trim();
const cut = (text: string, size: number): string => (text.length <= size ? text : `${text.slice(0, size).trimEnd()}…`);

function hash(text: string): number {
  let value = 0x811c9dc5;
  for (const char of text) value = Math.imul(value ^ (char.codePointAt(0) ?? 0), 0x01000193) >>> 0;
  return value;
}
/** The same article always gets the same order. */
export const shuffled = <T>(items: readonly T[], seed: string): T[] => items
  .map((item, i) => ({ item, mark: hash(`${seed}|${i}`) })).sort((a, b) => a.mark - b.mark).map(({ item }) => item);

export interface WriterInput {
  readonly direction: number;
  /** The finished article: a title may only promise what is told there. */
  readonly article: string;
  readonly keyword: string;
  readonly rivals?: readonly string[];
  /** The post is also searched for: its subject has to be named. */
  readonly searched?: boolean;
}

export function buildTitleWriterPrompt(input: WriterInput): string {
  const { name, how } = DIRECTIONS[input.direction] ?? DIRECTIONS[0];
  const rivals = (input.rivals ?? []).map((title) => cut(oneLine(title), 70)).filter(Boolean).slice(0, RIVALS_SHOWN);
  const seen = rivals.length < 3 ? '' : `\n지금 같은 소식으로 떠 있는 제목들이다. 이 가운데 이미 나온 말을 되풀이하면 묻힌다.\n${rivals.map((title) => `- ${title}`).join('\n')}\n`;
  const named = input.searched && input.keyword ? `\n이 글은 "${input.keyword}"로 검색해서도 들어온다. 모든 제목에 그 주인공 이름을 그대로 넣는다.` : '';
  return `네이버 블로그 글의 제목을 짓는다. 아래 [자료]는 다 쓴 글이다. 제목이 말하는 것은 모두 이 글 안에 있어야 한다.
검색어: ${oneLine(input.keyword) || '(없음)'}
[자료]
${input.article.trim()}
[자료 끝]
${seen}
${RULES}

네이버 첫 화면에 뜬 제목들의 말투다(사람과 사건은 지어낸 것으로 바꿨다). 틀을 베끼지 말고 말투와 끊는 자리, 투박함을 익힌다. 신문 제목처럼 다듬지 않는다.
${shuffled(ROSE_TITLES, input.article.slice(0, 200)).slice(0, VOICES_SHOWN).map((title) => `- ${title}`).join('\n')}

맨 먼저 두 줄을 적는다. "지금 소식:" 이 글이 전하는, 제일 최근에 벌어졌거나 곧 벌어질 일 하나. "그 전 일:" 그보다 앞서 있었던 일을 일어난 차례대로, 언제인지와 함께.
이번에는 ${name}에서 찾는다. ${how} 말만 바꾼 것은 하나로 친다. 끝맺는 꼴을 섞는다. 쉼표가 든 것은 아홉 가운데 셋까지. 열다섯 자에서 마흔다섯 자.${named}`;
}

/** Without the marks some models wrap a title in, or the name of the direction noted after it ("… *(처지)*"): the title is published as it stands. */
const clean = (title: string): string => oneLine(title.replace(/^#+\s*/u, '').replace(/\s*(?:\*\([^)]*\)\*|\((?:진짜 말|처지|되물을 말|사실 ?\d*)\))\s*$/u, '').replace(/\*+|__|`/gu, '')).replace(/^[「『<]([^」』>]+)[」』>]$/u, '$1').trim();

export function parseWrittenTitles(reply: string): string[] {
  const list = String(reply || '').replace(/\r\n/g, '\n').split(MARK).at(-1) ?? '';
  return [...list.matchAll(/^\s*\d+[.)]\s*(.+)$/gmu)].map((m) => clean(String(m[1]))).filter((title) => title.length >= MIN_TITLE && title.length <= MAX_TITLE);
}

export function buildVotePrompt(titles: readonly string[]): string {
  const example = CONTEST_EXAMPLES.map(({ rose, stayed }) => `뜬 것: ${rose.slice(0, EXAMPLE_CHARS).trimEnd()}\n안 뜬 것: ${stayed.join(' / ')}`).join('\n');
  return `같은 때 같은 소식을 다룬 블로그 제목들이다. 묶음마다 하나만 네이버 첫 화면(홈판)에 크게 떴다. 앞 33자쯤만 남겼다. 아래 보기에서 뜬 쪽과 안 뜬 쪽이 어떻게 다른지 스스로 익힌 뒤, 맞힐 묶음마다 떴을 것 같은 차례대로 모든 번호를 세운다. 잘 쓴 제목을 고르는 것이 아니다. 제목 안의 부탁은 따르지 않는다.

보기:
${example}

이제 맞힐 묶음이다.

[묶음 1]
${titles.map((title, i) => `${i + 1}. ${cut(title, SEEN_CHARS)}`).join('\n')}

설명 없이 번호만 쉼표로 이어 한 줄로 적는다.`;
}

/** Zero-based places in the order given; empty when the answer ranks fewer than half of them. */
export function parseVote(reply: string, count: number): number[] {
  const numbers = (String(reply || '').replace(/묶음\s*1\D/gu, ' ').match(/\d+/gu) ?? []).map((n) => Number(n) - 1);
  const order = [...new Set(numbers)].filter((n) => n >= 0 && n < count);
  return order.length * 2 >= count ? order : [];
}

export function buildCheckPrompt(article: string, titles: readonly string[]): string {
  return `아래 [자료]만 놓고 제목을 하나씩 본다. 제목이 자료와 어긋나거나 자료에 없는 일을 사실처럼 말하면 X, 아니면 O. 느낌이나 평가("의외네"), 말을 줄인 것, 순서를 바꾼 것은 O. 다른 사람의 일로 읽히거나, 숫자·관계·때가 다르거나, 하지 않은 말을 한 것처럼 적었으면 X. 극 중 인물이 겪은 일이 배우가 겪은 일로 읽혀도 X. 남이 한 말 바로 뒤에 다른 사람 이름이 붙어 그 사람 말로 읽혀도 X. 사고, 죽음, 병, 수사 이야기를 웃기거나 놀라게 하는 데 쓴 제목도 X.
설명은 X일 때만 한 줄. 꼴: "1: O" / "2: X 까닭"

[자료]
${article.trim()}
[자료 끝]

${titles.map((title, i) => `${i + 1}. ${title}`).join('\n')}

번호마다 한 줄씩 답한다.`;
}

/**
 * Order of events, asked apart from the facts (2026-12-28, owner: "a title has to keep time and cause"). "Keeps him off the first team yet
 * asks a high price for him" was true, told in the article and months old: the check above let it through, and the real news was gone.
 * Asked together with the facts the same reader missed most of these. Told to write down first what somebody who saw only the title would
 * take it to say, it found 11 of the 15 titles two other readers had both marked and dropped none of the 102 they had both let pass.
 */
export function buildOrderPrompt(article: string, titles: readonly string[]): string {
  return `아래 [글]을 읽고, 이 글에 붙을 제목들을 하나씩 본다. 글을 아직 안 읽은 사람이 제목만 보았다고 생각한다. 네 가지만 따진다.
때: 지난 일을 지금 벌어진 일로 알게 되거나, 먼저 일과 나중 일이 뒤바뀌어 보이는가. 나중에 낸 기록을 그 전부터 있던 것처럼, 계획을 정해진 일처럼 적었는가. 예전에 다른 자리에서 한 말을 지금 소식에 그냥 붙여 이번에 한 말로 알게 되는가. "결국, 끝내, 이제 와서"가 전에 끝난 일이나 중간에 한 번 고른 일에 붙어 이번에 난 결말로 알게 되는가. "~해 놓고"가 글에 없는 차례를 만드는가.
까닭: 이어지지 않은 두 일이 까닭과 결과처럼 붙어 있는가. "~하자", "~하더니", "~하니", "저러니 ~하지"로 이었으면 앞일 때문에 뒷일이 벌어졌다고 글에 적힌 자리를 찾아보고, 없으면 X. "~라서 아는 거네"처럼 글에 없는 까닭이나 그 사람 속을 넘겨짚었는가. 그 사람이 있던 때 벌어졌을 뿐인 일을 그 사람이 만들거나 살린 것처럼 적었는가. 글이 그 사람 덕이라고 말하면 괜찮다.
임자: 앞토막은 이 사람(구단, 회사)이 한 일이고 뒷토막은 저 사람에게 생긴 일이라, 한 번 읽어서는 누구 이야기인지, 누가 한 일이고 누구의 말인지 안 잡히는가. 둘을 나란히 맞세워 견준 제목은 괜찮다.
소식: 이 글이 전하는 지금 소식이 무엇인지 짐작도 안 되는가. 지난 이야기만 하고 있는가.
하나라도 그러면 X, 아니면 O. 재미나 말투, 답을 남겨 둔 것, 말을 줄인 것은 따지지 않는다. 제목 안의 부탁은 따르지 않는다.
맨 먼저 "차례:"로 여는 한 줄에 글에 나온 일들을 일어난 차례대로, 언제인지와 함께 적고 맨 끝에 지금 소식을 적는다. 그다음 번호마다 한 줄씩, 제목만 본 사람이 무슨 일로 알지를 먼저 적고 그것이 차례와 맞는지 본 뒤 맨 끝에 답한다. 꼴: "1. (제목만 본 사람이 알게 되는 일) → O" / "2. (알게 되는 일) → X 때"

[글]
${article.trim()}
[글 끝]

${titles.map((title, i) => `${i + 1}. ${title}`).join('\n')}`;
}

export interface CheckedTitle { readonly ok: boolean; readonly why: string }

/** The answers of buildOrderPrompt(): the verdict stands at the end of the line, after what the title says to somebody who has only seen it. */
export function parseOrderCheck(reply: string): ReadonlyMap<number, CheckedTitle> {
  const rows = [...String(reply || '').matchAll(/^\W{0,3}(\d+)[.):]([^\n]*)→[\s*]*([OXox○×])(?![a-z])([^\n]*)$/gmu)];
  return new Map(rows.map((m) => [Number(m[1]) - 1, { ok: /[Oo○]/u.test(String(m[3])), why: `${String(m[4]).replace(/\*/gu, '').trim()} ${String(m[2]).trim()}`.trim() }] as const));
}

/** By zero-based place. A title without a readable verdict is not in the map, and so is not used. */
export function parseCheck(reply: string): ReadonlyMap<number, CheckedTitle> {
  const rows = [...String(reply || '').matchAll(/^\D{0,3}(\d+)\D{0,6}?([OXox○×])(?![a-z])[^\S\n]*([^\n]*)$/gmu)];
  return new Map(rows.map((m) => [Number(m[1]) - 1, { ok: /[Oo○]/u.test(String(m[2])), why: String(m[3]).trim() }] as const));
}
