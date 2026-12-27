/**
 * Six more titles once the article is finished, and one of the seven is taken (2026-12-26, owner: "look at many possibilities and find the
 * gap by itself").
 *
 * The writer names its article before writing it, from three candidates. Read blind among 36 ranked titles, the quoted ones passed for a
 * person's (4 of 10 machine-made against 3 for the ranked) while the other shapes did not (6 to 7), and one title promised what the article
 * told only at its end. The desk has the whole article and the material in front of it, so the choice is made there, inside the same call.
 * Nothing is trusted: the new title goes through the desk's own guard (numbers, quotations, length) and otherwise the old one stays.
 */
import { HOMEFEED_TITLE_HOOK_RULES } from '../homefeedTitleHookRules.js';
import { isWornTitle } from '../compactPrompt/compactTitleShape.js';
import { squash, type DeskEdit } from './deskPatch.js';

const TITLES_ASKED = 6;
const MAX_TITLE = 50;
const OTHERS_SHOWN = 3;
const HEAD = '[새 제목]';
const PICKED = '[고른 순서]';
/** "왜 …까" about a small prop, a sentence that explains the article: what readers called machine-made first. */
const RIDDLE = /왜\s+.{2,40}(?:을까|ㄹ까|일까|할까|했을까|갔을까|볼까)\??$/u;

/**
 * What makes a hand stop, looked for before any title is written (2026-12-27). Titles built from the loudest quotation told the whole story
 * inside the quotation marks, or showed a scene only a fan could place. An early count that this step moved the title from 5.7th to 4.0th
 * is not evidence: the reader used for it could not tell risen titles from the others. Measured later on fifty stories with readers that
 * can, the title chosen here came 5.1 to 5.6, and the contest that follows on the measured engines 3.3 to 3.7 (titleContest/).
 */
const HOOKS = `먼저 이 소식에서 손가락이 멈출 고리를 찾아 "${HEAD}" 바로 아래에 "- "로 적는다. 자료나 글에 그대로 있는 것만, 없는 고리는 건너뛴다.
- 내 처지: 보는 사람은 마흔에서 예순이 많다. 제 일처럼 겹쳐 볼 것. 주인공의 나이, 몸과 체력, 버는 돈과 나갈 돈, 부부, 부모와 자식, 언제까지 일하나.
- 옛 얼굴: 그 사람 하면 모두가 아는 유행어, 노래, 배역, 옛날 일.
- 큰일: 이 소식에서 제일 큰 사실 하나. 이게 안 보이면 무슨 소식인지 몰라 지나친다.
- 남은 물음: 소식을 들은 사람이 바로 되묻는 것("그래서 뭐라고 했는데", "그럼 언제까지"). 글 앞쪽에 답이 있는 것만.
- 센 말: 목소리가 들리는 짧은 한마디. 다 듣고 나면 더 볼 것이 없는 말은 아니다.`;

export const DESK_TITLE_RULES = `[제목 — 고칠 곳을 다 적은 뒤 맨 끝에]
${HOOKS}
그다음 다 쓴 글을 보고 새 제목 ${TITLES_ASKED}개를 적는다. 지금 제목은 글을 쓰기 전에 지은 것이다. ${TITLES_ASKED}개는 저마다 다른 고리에서 나온다. 셋은 큰일에 다른 고리 하나를 얹는다. 글에 사람이 한 말이 있으면 둘이나 셋은 그 말을 큰따옴표로 연다. 짧고 세고 그 사람 목소리가 들리는 말을 고른다("있어, 왜?"). 광고 문구, 공지, 회사가 낸 자료의 문장, 정치인이나 기관이 회의에서 밝힌 입장은 사람이 한 말이 아니다. 하나는 하다 만 말처럼 ".."로 끊고, 하나는 벌어진 일을 그대로 말한 뒤 괄호로 짧은 한마디를 붙인다. 돈이나 제도 이야기면 따옴표로 열지 않고 여섯 개 모두 읽는 사람 주머니에서 벌어질 일(얼마가 붙나, 언제부터 바뀌나, 내 것이 어떻게 되나)을 말한다.
${HOMEFEED_TITLE_HOOK_RULES}
고르는 법: 지금 제목까지 일곱 개를 놓고, 밤에 누워 휴대폰을 넘기는 사람이 되어 누를 순서대로 세운다. 누구 이야기인지 바로 알고, 어긋나는 것이 한눈에 보이고(개그맨인데 주식이 449억), 글 첫머리에서 바로 그 이야기가 시작되는 것이 앞이다. 제목이 부른 장면이 글 중간을 지나서야 나오면 뽑지 않는다. 작은 소품 하나를 집어 "왜 ~까"로 묻는 것, 사실을 한 줄에 눌러 담은 설명문, 광고처럼 읽히는 것, 글 끝에 가서야 답이 나오는 것은 뒤로 보낸다. 제목 안에서 이야기가 다 끝나 눌러 볼 것이 안 남은 제목, 그 사람 팬이 아니면 무슨 일인지 모를 장면만 있는 제목도 뒤다. 정치인이나 기관의 입장을 따옴표로 연 것은 지금 제목이라도 맨 뒤다. 제목으로 읽어서는 내 이야기인 줄 모른다. 사고, 죽음, 수사를 다룬 글이면 확인된 사실 한 문장으로 된 것이 맨 앞이다.`;

/** The title has to say whose story it is; for a post that is also searched for, the name itself. */
export function titleSubjectRule(keyword = '', searched = false): string {
  const word = keyword.replace(/\s+/gu, ' ').trim().slice(0, 40);
  if (!word) return '';
  return searched
    ? `\n이 글은 "${word}"로 검색해서도 들어온다. 여섯 개 모두 그 주인공 이름을 그대로 넣는다. 빠지면 앱이 버린다. 검색어를 통째로 앞에 붙이지는 않는다.`
    : `\n이 글은 "${word}" 이야기다. 그 말이나 사람들이 그걸 부르는 말이 제목에 보여야 누구 이야기인지 안다. 검색어를 통째로 앞에 붙이지는 않는다.`;
}

const RIVALS_SHOWN = 10;

/** What the reader sees next to this title. Choosing without it, the desk took the odd scene over the one people press (2026-12-27). */
export function rivalTitlesRule(rivals: readonly string[] = []): string {
  const titles = rivals.map((title) => title.replace(/\s+/gu, ' ').trim().slice(0, 70)).filter(Boolean).slice(0, RIVALS_SHOWN);
  if (titles.length < 3) return '';
  return `\n지금 이 소식으로 떠 있는 제목들이다. 네 제목은 이 사이에 섞여 뜬다.\n${titles.map((title) => `- ${title}`).join('\n')}\n고를 때는 이 목록 한가운데에 후보를 하나씩 끼워 넣고, 남의 것보다 먼저 손이 가는지 본다. 앞에 세울 것은 두 가지가 다 있는 제목이다. 무슨 일인지 바로 알게 하는 제일 큰 사실(이름과 그 일, 큰 숫자), 그리고 저 제목들에는 없는 말 한마디나 장면. 큰 사실이 빠지면 무슨 소식인지 몰라 지나치고, 저들과 같은 말뿐이면 이미 본 글이다. 답을 감추고 묻기만 하는 제목("~은 언제?", "~은 누구?")은 낚시로 보여 뒤로 보낸다.`;
}

export const DESK_TITLE_OUTPUT = `
마지막에 제목을 적는다:
${HEAD}
- 고리 이름: 자료에서 찾은 것(찾은 만큼 한 줄씩)
1. 새 제목
2. 새 제목
(${TITLES_ASKED}번까지)
${PICKED} 제일 누를 것부터 번호 세 개. 지금 제목은 0번
근거: 맨 앞에 세운 제목의 사실이나 말이 적힌 자료 구절 그대로`;

interface TitleAnswer { readonly titles: readonly string[]; readonly order: readonly number[]; readonly proof: string }

export function parseDeskTitles(reply: string): TitleAnswer | null {
  const [, rest] = String(reply || '').replace(/\r\n/g, '\n').split(HEAD);
  if (!rest) return null;
  const [list, tail = ''] = rest.split(PICKED);
  const titles = list.split('\n').map((line) => /^\s*\d+[.)]\s*(.+)$/u.exec(line)?.[1]?.trim() ?? '').filter(Boolean);
  const order = [...(tail.split('\n')[0].match(/\d+/g) ?? [])].map(Number).filter((n) => n >= 0 && n <= titles.length);
  return titles.length > 0 && order.length > 0 ? { titles, order, proof: /근거\s*[:：]\s*([^\n]+)/u.exec(tail)?.[1]?.trim() ?? '' } : null;
}

/** Without the marks some models wrap a title in (**…**, `…`, 「…」): the title is published as it stands. */
const clean = (title: string): string => title.replace(/^#+\s*/u, '').replace(/\*\*|__|`/gu, '').replace(/\s+/gu, ' ').trim().replace(/^[「『<]([^」』>]+)[」』>]$/u, '$1').trim();
const fits = (title: string): boolean => title.length >= 15 && title.length <= MAX_TITLE && !isWornTitle(title) && !RIDDLE.test(title);
const asEdit = (title: string, current: string): DeskEdit => ({ why: '제목', find: current, replace: title, proof: '' });

/** "여러 경우의 수" in the log: what was weighed and which numbers came first (0 = the title the article already had). */
export function describeDeskTitles(reply: string): string {
  const answer = parseDeskTitles(reply);
  return answer ? `${answer.titles.map((title, i) => `${i + 1}. ${clean(title)}`).join(' / ')} → 고른 순서 ${answer.order.slice(0, 3).join(', ')}` : '';
}

/** The next best titles, for the row of title buttons on the result screen: the person may still swap with one click. */
export function otherDeskTitles(reply: string, current: string, picked: string, holds: (edit: DeskEdit) => boolean): string[] {
  const answer = parseDeskTitles(reply);
  if (!answer) return [];
  const ranked = [...answer.order.filter((n) => n > 0).map((n) => answer.titles[n - 1]), ...answer.titles].map(clean);
  const taken = new Set([squash(current), squash(picked)]);
  return [...new Set(ranked)].filter((title) => !taken.has(squash(title)) && fits(title) && holds(asEdit(title, current))).slice(0, OTHERS_SHOWN);
}

/** The first title of the desk's order that holds, as a change to the current one; null keeps the current title. */
export function pickDeskTitle(reply: string, current: string, holds: (edit: DeskEdit) => boolean): DeskEdit | null {
  const answer = parseDeskTitles(reply);
  if (!answer) return null;
  for (const [place, number] of answer.order.entries()) {
    if (number === 0) return null;
    const title = clean(answer.titles[number - 1]);
    if (squash(title) === squash(current)) return null;
    if (!fits(title)) continue;
    const plain = asEdit(title, current);
    // With words of the material behind it the change also updates the session's title record (deskHarmony.ts).
    const sourced: DeskEdit = { ...plain, why: '사실', proof: place === 0 ? answer.proof : '' };
    if (holds(sourced)) return sourced;
    if (holds(plain)) return plain;
  }
  return null;
}
