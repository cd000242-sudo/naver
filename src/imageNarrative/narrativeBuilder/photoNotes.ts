/**
 * What the words under a shop's photos have to carry (2026-12-30).
 *
 * "방수 두번 칠하고 하루 말림" stood in the notes, the rules said "leave out nothing", and the article left it out all the same; a customer's
 * question had its answer in the request and was met with a caption of the picture. Code looks for four things: something the shop
 * went through that nobody is told, a question left without its answer, a line that only repeats what the camera saw, and one that repeats
 * the sentence of the post the answer was found in.
 */
import { squash } from '../../content/deskEdit/deskPatch.js';
import type { ImageNarrativeContext } from '../types.js';
import type { CustomerQuestion } from './photoStudy.js';
import type { PhotoLine, PhotoTell } from './photoTells.js';

/** A wish about the writing, not something that happened. */
const WISH = /(?:주세요|주십시오|줘요?|바랍니다|바람|부탁(?:드려요|드립니다|해요?)?|말\s*것|넣기|빼기)\s*$/u;
const TOLD = 0.5;
const ANSWERED = 0.4;
const CAPTION = 0.7;
const COPIED = 0.7;
/** Every answer pushed in afterwards cuts the story in two (measured 2026-12-30), so only the strongest one is. */
const ANSWERS_ADDED = 1;

const COUNTS: Readonly<Record<string, string>> = { 한: '1', 두: '2', 세: '3', 네: '4', 다섯: '5', 여섯: '6', 이틀: '2일', 사흘: '3일', 나흘: '4일' };
/** "두 시간" is the "2시간" of the notes: read as missing, it was said twice (2026-12-30). */
const inDigits = (text: string): string => text.replace(/(?<![가-힣])(한|두|세|네|다섯|여섯)\s*(?=시간|번|장|군데|곳|줄|달|주(?![가-힣]))|(?<![가-힣])(이틀|사흘|나흘)/gu, (hit, count: string | undefined, days: string | undefined) => COUNTS[count ?? days ?? ''] ?? hit);

/** Beginnings of the words: Korean endings change ("말림", "말렸어요"), the first two syllables mostly stay. */
const stemsOf = (text: string): readonly string[] => [...new Set(inDigits(text).replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/u).filter((word) => word.length >= 2).map((word) => /^\d+[가-힣]?/u.exec(word)?.[0] ?? word.slice(0, 2)))];
const shareOf = (stems: readonly string[], text: string): number => { const said = squash(inDigits(text)); return stems.length === 0 ? 0 : stems.filter((stem) => said.includes(stem)).length / stems.length; };
const bodyOf = (lines: readonly PhotoLine[]): readonly PhotoLine[] => lines.filter(({ key }) => /^\d+-\d+$/u.test(key));
/** The line that already talks about it most; of two, the later: notes tell the work after the damage. */
const homeOf = (stems: readonly string[], body: readonly PhotoLine[]): PhotoLine => body.reduce((best, next) => (shareOf(stems, next.text) >= shareOf(stems, best.text) ? next : best));

export function findMissingNotes(notes: string | undefined, lines: readonly PhotoLine[]): PhotoTell[] {
  const body = bodyOf(lines);
  if (body.length === 0) return [];
  const article = lines.map(({ text }) => text).join('\n');
  return String(notes ?? '').split(/[.!?\n]+/u).map((part) => part.trim()).flatMap((note) => {
    const stems = stemsOf(note);
    if (stems.length < 2 || WISH.test(note) || shareOf(stems, article) >= TOLD) return [];
    return [{ key: homeOf(stems, body).key, grow: true, why: `글쓴이가 겪었다고 적어 준 일이 글에 빠졌다: "${note}". 이 줄에서 우리가 한 일로 이어 말한다` }];
  });
}

/** Everything the shop wrote about this job, one thing a line. */
export const toldBy = (context: ImageNarrativeContext | undefined): string => [context?.customerSaid, context?.notes, context?.hardPart, context?.customerAfter, context?.lessNeeded, context?.paid].filter(Boolean).join('\n');

/** A stranger's words do what the shop's own cannot, and they are the first thing a writer drops. */
export function findMissingVoice(context: ImageNarrativeContext | undefined, lines: readonly PhotoLine[]): PhotoTell[] {
  const body = bodyOf(lines);
  const article = lines.map(({ text }) => text).join('\n');
  const isMissing = (said: string | undefined): said is string => { const stems = stemsOf(said ?? ''); return stems.length > 0 && shareOf(stems, article) < TOLD; };
  const [first, last] = [lines[0]?.key, body[body.length - 1]?.key];
  return [
    ...(first && isMissing(context?.customerSaid) ? [{ key: first, grow: true, why: `손님이 처음 한 말이 빠졌다: "${context?.customerSaid}". 이 말을 따옴표로 두고 연다` }] : []),
    ...(last && isMissing(context?.customerAfter) ? [{ key: last, grow: true, why: `끝나고 손님이 한 말이 빠졌다: "${context?.customerAfter}". 하던 이야기 끝에 따옴표로 붙이고 뜻풀이는 하지 않는다` }] : []),
  ];
}

export function findOpenQuestions(questions: readonly CustomerQuestion[], lines: readonly PhotoLine[]): PhotoTell[] {
  const body = bodyOf(lines);
  if (body.length === 0) return [];
  const article = lines.map(({ text }) => text).join('\n');
  return questions.flatMap(({ question, kind, common }) => {
    const [answer] = common;
    // The looked-up answer about a price only lists what it depends on; photoAdd.ts asks for what to ask of a quote.
    if (kind === 'quote' || !answer || common.some((said) => shareOf(stemsOf(said), article) >= ANSWERED)) return [];
    return [{ key: homeOf(stemsOf(`${question} ${answer}`), body).key, grow: true, why: `손님 물음에 답이 없다: ${question} 이 줄에서 방금 한 이야기에 이어 한 문장으로 답한다. 쓸 답: "${answer}" 그대로 옮기지 않고 손님이 집에서 볼 것으로 푼다. "다만"으로 시작하지 않는다` }];
  }).slice(0, ANSWERS_ADDED);
}

const sentencesOf = (text: string): readonly string[] => text.split(/(?<=[.!?])\s+|\n/u).map((part) => part.trim()).filter(Boolean);

/** Another blogger's sentence with a new ending. */
export function findBorrowed(questions: readonly CustomerQuestion[], lines: readonly PhotoLine[]): PhotoTell[] {
  const answers = questions.flatMap(({ common }) => common);
  return lines.flatMap(({ key, text }) => {
    const same = sentencesOf(text).find((sentence) => { const stems = stemsOf(sentence); return stems.length >= 5 && answers.some((answer) => shareOf(stems, answer) >= COPIED); });
    return same ? [{ key, why: `다른 글의 문장을 끝만 바꿔 옮겼다 ("${same.slice(0, 40)}"). 뜻만 남기고, 손님 집에서 어떻게 되는지로 우리 말로 짧게 다시 말한다` }] : [];
  });
}

const PLAINLY_SEEN = /보(?:여요|입니다|이네요|이죠|였어요|였습니다)[.!]?$|(?:흩어져|놓여|드러나|깔려|칠해져|덮여)\s*있(?:어요|습니다|네요|었어요|었습니다)[.!]?$/u;

/** The line without its sentences that only describe the picture; the line itself when nothing else would remain. */
export function withoutCaptions({ key, text }: PhotoLine, seen: ReadonlyMap<string, string>, notes: string | undefined): string {
  if (!seen.has(key)) return text;
  const kept = text.split('\n').map((row) => sentencesOf(row).filter((sentence) => !(PLAINLY_SEEN.test(sentence) && shareOf(stemsOf(sentence), String(notes ?? '')) < TOLD)).join(' ')).filter(Boolean);
  return kept.length > 0 ? kept.join('\n') : text;
}

/** `seen`: what the camera saw in the photo above each line. */
export function findCaptions(lines: readonly PhotoLine[], seen: ReadonlyMap<string, string>, notes: string | undefined): PhotoTell[] {
  return lines.flatMap(({ key, text }) => {
    const description = seen.get(key);
    const copied = description ? sentencesOf(text).find((sentence) => { const stems = stemsOf(sentence); return stems.length >= 4 && shareOf(stems, description) >= CAPTION && shareOf(stems, String(notes ?? '')) < TOLD; }) : undefined;
    return copied ? [{ key, grow: true, why: `손님도 보고 있는 사진을 말로 옮겼다 ("${copied.trim().slice(0, 40)}"). 거기서 무엇이 문제였는지나 왜 그렇게 했는지 가운데 [사실]에 있는 것 하나로 짧게 바꾼다` }] : [];
  });
}
