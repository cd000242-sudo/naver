/**
 * One more call for the lines that read as a machine's, and only for those (2026-12-30).
 *
 * The whole article is shown, the flagged lines come back, and code decides whether each answer is taken: no number that nobody gave,
 * no answer that grew into a new story, none that carries the same habit again. Whatever goes wrong here, the article that was already
 * written stays as it was.
 */
import { findEchoes, findPhotoTells, type PhotoLine, type PhotoTell } from './photoTells.js';

export interface PhotoMendInput {
  readonly lines: readonly PhotoLine[];
  readonly tells: readonly PhotoTell[];
  /** Notes, photo descriptions, printed words and shop form: everything that may be said. */
  readonly facts: string;
  /** How the new line ends, as a whole sentence (endingLineRule). */
  readonly ending: string;
  readonly business: boolean;
  readonly ask: (prompt: string) => Promise<string>;
  /** An answer that must not be taken whatever else is right with it. */
  readonly refuse?: (line: PhotoLine) => boolean;
}

const GROWTH = 1.5;
const SHORT_LINE = 160;
/** Room for a line that has to say something it did not say before. */
const GROWN_LINE = 420;
const MIN_CHARS = 6;
const numbersOf = (text: string): readonly string[] => (text.match(/\d[\d,.]*/gu) ?? []).map((n) => n.replace(/[,.]+$|,/gu, ''));

export function buildMendPrompt(input: PhotoMendInput): string {
  const why = new Map(input.tells.map((tell) => [tell.key, tell.why]));
  return `아래는 사진과 함께 올라갈 블로그 글이다. 표시된 줄만 고친다. 나머지 줄은 흐름을 보라고 함께 둔 것이다.

[고치는 법]
- 쓸 수 있는 사실은 [사실]에 있는 것뿐이다. 새 숫자, 새 일, 새 느낌을 보태지 않는다.
- 이유에 적힌 버릇을 없애고 앞뒤 줄과 이어지는 말로 다시 쓴다. 새로 할 말이 없으면 그 사진에서 눈에 띄는 것 하나만 짧게 말한다.
- [글]의 다른 줄에 이미 나온 일은 다시 쓰지 않는다.
- ${input.ending}. 빈 줄은 넣지 않는다.

[글]
${input.lines.map(({ key, text }) => `<${key}>${why.has(key) ? ' ★고칠 줄' : ''}\n${text}`).join('\n')}

[고칠 줄과 이유]
${input.tells.map((tell) => `- ${tell.key}: ${tell.why}`).join('\n')}

[사실]
${input.facts}

JSON 하나만 출력한다: {"lines":[{"id":"${input.tells[0]?.key ?? '1-1'}","text":"고친 글"}]}`;
}

function readAnswer(raw: string): ReadonlyMap<string, string> {
  const body = /\{[\s\S]*\}/u.exec(String(raw || ''))?.[0];
  if (!body) return new Map();
  const parsed = JSON.parse(body) as { lines?: unknown };
  const list = Array.isArray(parsed.lines) ? parsed.lines : [];
  return new Map(list.flatMap((entry: unknown) => {
    const { id, text } = (entry ?? {}) as { id?: unknown; text?: unknown };
    const cleaned = String(text ?? '').replace(/<[^>]*>/gu, '').replace(/\n\s*\n+/gu, '\n').trim();
    return cleaned ? [[String(id ?? '').replace(/[<>\s]/gu, ''), cleaned] as const] : [];
  }));
}

function isTaken(before: string, after: string, input: PhotoMendInput, key: string): boolean {
  const grows = input.tells.some((tell) => tell.key === key && tell.grow);
  if (after.length < MIN_CHARS || after.length > Math.max(grows ? GROWN_LINE : SHORT_LINE, before.length * GROWTH)) return false;
  const known = new Set([...numbersOf(before), ...numbersOf(input.facts)]);
  if (numbersOf(after).some((n) => !known.has(n)) || input.refuse?.({ key, text: after })) return false;
  return findPhotoTells([{ key, text: after }], input.facts, input.business).length === 0;
}

/** The lines that were really replaced; empty when nothing was flagged or nothing passed. */
export async function mendPhotoLines(input: PhotoMendInput): Promise<ReadonlyMap<string, string>> {
  if (input.tells.length === 0) return new Map();
  const answer = readAnswer(await input.ask(buildMendPrompt(input)));
  const flagged = new Set(input.tells.map(({ key }) => key));
  return input.lines.reduce<ReadonlyMap<string, string>>((taken, { key, text }) => {
    const next = answer.get(key);
    if (!flagged.has(key) || !next || next === text || !isTaken(text, next, input, key)) return taken;
    // A repair that borrows another line's story is worse than what it replaces (measured 2026-12-30).
    const others = input.lines.filter((line) => line.key !== key).map((line) => ({ key: line.key, text: taken.get(line.key) ?? line.text }));
    const echoes = findEchoes([...others, { key, text: next }], input.facts).some((tell) => tell.key === key);
    return echoes ? taken : new Map([...taken, [key, next]]);
  }, new Map());
}
