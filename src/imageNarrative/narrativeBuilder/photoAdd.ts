/**
 * What is still missing after the polish is added as a sentence of its own (2026-12-30).
 *
 * Asked to "say it in this line", the engine wrote the whole line again, and one old habit left in that line threw the answer away together
 * with the new sentence: the shop's own "방마다 다 미지근하면 보일러 설정부터" and the advice on quotes were missing from two articles of
 * five. A sentence on its own is checked on its own, and nothing that already stands there can be lost.
 */
import { resolveBusinessIndustry } from '../../content/businessIndustryDetector.js';
import type { BusinessInfoPromptInput } from '../../content/businessInfoPromptBlock.js';
import type { ImageNarrativeContext, InferenceMode } from '../types.js';
import { findMissingNotes, findMissingVoice } from './photoNotes.js';
import type { PhotoLine } from './photoTells.js';

export interface MissingSentence {
  readonly key: string;
  readonly want: string;
  /** The customer's first words open the article; everything else follows the line. */
  readonly before?: boolean;
}

export interface MissingInput {
  readonly mode: InferenceMode;
  readonly context?: ImageNarrativeContext;
  readonly businessInfo?: BusinessInfoPromptInput;
}

const MAX_CHARS = 190;
const MONEY = /견적|값|비용|금액/u;
const ASKING = /물어|여쭤|들어\s*(?:보|두)|확인/u;
const PART = /어디까지|추가|더\s*(?:붙|들|나)|부가세|포함|또\s|다시/u;
/** Work that is quoted before it is done; a haircut or a dinner is not. */
const QUOTED_WORK = /견적|시공|공사|수리|설치|교체|철거|방수|도배|누수|인테리어|이사|청소/u;
const numbersOf = (text: string): readonly string[] => (text.match(/\d[\d,.]*/gu) ?? []).map((n) => n.replace(/[,.]+$|,/gu, ''));
const sentencesOf = (text: string): readonly string[] => text.split(/(?<=[.!?])\s+|\n/u);

/** Customers comparing shops picked the one that told them what to ask of a quote (role-played ballots, 2026-12-30). */
export const tellsWhatToAsk = (article: string): boolean => sentencesOf(article).some((line) => MONEY.test(line) && ASKING.test(line) && PART.test(line));

function quoteAdvice(lines: readonly PhotoLine[], { mode, context, businessInfo }: MissingInput): MissingSentence[] {
  const last = lines.filter(({ key }) => /^\d+-\d+$/u.test(key)).pop();
  const industry = resolveBusinessIndustry(businessInfo?.industry, businessInfo?.name, businessInfo?.extra);
  const isQuoted = industry === 'construction' || (industry === 'local' && QUOTED_WORK.test([context?.notes, context?.hardPart, businessInfo?.industry, businessInfo?.extra].join(' ')));
  if (mode !== 'work' || !last || !isQuoted || tellsWhatToAsk(lines.map(({ text }) => text).join('\n'))) return [];
  return [{ key: last.key, want: '견적을 받을 때 어느 업체에나 물어볼 것 두세 가지를 이 일에 맞게 한 문장으로: 어디까지 하는 값인지, 돈이 더 붙는 때는 언제인지, 끝난 뒤 또 그러면 어떻게 해 주는지. "~인지 물어보세요"로 맺는다. 우리가 해 준다는 약속은 하지 않는다' }];
}

export function findMissing(lines: readonly PhotoLine[], input: MissingInput): readonly MissingSentence[] {
  const { context } = input;
  const told = findMissingNotes([context?.notes, context?.hardPart].filter(Boolean).join('\n'), lines);
  const less = findMissingNotes(context?.lessNeeded, lines).map(({ key }) => ({ key, want: `이만큼 안 해도 되는 경우: "${context?.lessNeeded}". 손님이 자기 집을 떠올리게 "~면"으로 말하고, 안 가 본 집이니 잘라 말하지 않는다` }));
  const last = lines.filter(({ key }) => /^\d+-\d+$/u.test(key)).pop();
  const said = new Set(numbersOf(lines.map(({ text }) => text).join('\n')));
  const paid = last && context?.paid && numbersOf(context.paid).some((n) => !said.has(n)) ? [{ key: last.key, want: `이 집에서 든 돈: "${context.paid}"` }] : [];
  const voice = findMissingVoice(context, lines).map(({ key }) => (key === lines[0]?.key
    ? { key, before: true, want: `손님이 처음 한 말을 따옴표에 넣은 한 줄: "${context?.customerSaid}"` }
    : { key, want: `끝나고 손님이 한 말을 따옴표에 넣은 한 줄: "${context?.customerAfter}". 뜻풀이는 하지 않는다` }));
  // The customer's last words come last: nothing useful is said after them.
  return [...told.map(({ key, why }) => ({ key, want: why })), ...less, ...paid, ...quoteAdvice(lines, input), ...voice];
}

export function buildAddPrompt(lines: readonly PhotoLine[], missing: readonly MissingSentence[], facts: string, ending: string): string {
  return `아래는 업체가 사진과 함께 올릴 블로그 글이다. 빠진 말을 한 문장씩 새로 쓴다. 이미 있는 글은 고치지 않는다. 네가 쓴 문장은 적힌 줄의 ${missing.some(({ before }) => before) ? '앞이나 ' : ''}뒤에 그대로 붙는다.

[쓰는 법]
- 빠진 것마다 한 문장, 길어야 두 문장. 앞 문장에서 이어지는 말로 연다.
- [사실]에 있는 것만 쓴다. 새 숫자, 새 일을 보태지 않는다.
- 손님 옆에서 말하듯 쓴다. "다만"으로 열지 않는다. 말끝은 ${ending} 로 맞춘다.

[글]
${lines.map(({ key, text }) => `<${key}>\n${text}`).join('\n')}

[빠진 것]
${missing.map(({ key, want, before }, index) => `- ${index + 1}: <${key}> ${before ? '앞' : '뒤'}에 붙을 말. ${want}`).join('\n')}

[사실]
${facts}

JSON 하나만 출력한다: {"add":[{"n":1,"text":"문장"}]}`;
}

function readAdded(raw: string): ReadonlyMap<number, string> {
  const body = /\{[\s\S]*\}/u.exec(String(raw || ''))?.[0];
  if (!body) return new Map();
  const { add } = JSON.parse(body) as { add?: unknown };
  return new Map((Array.isArray(add) ? add : []).flatMap((entry: unknown) => {
    const { n, text } = (entry ?? {}) as { n?: unknown; text?: unknown };
    const cleaned = String(text ?? '').replace(/<[^>]*>/gu, '').replace(/\s+/gu, ' ').trim();
    return cleaned && cleaned.length <= MAX_CHARS ? [[Number(n), cleaned] as const] : [];
  }));
}

/** In front of a closing quote: the customer's last words stay the last. */
function behind(line: string, sentence: string): string {
  const said = /(?:^|\s)[^\s.!?][^.!?]*[“"][^”"]+[”"][^.!?”"]*[.!?]?$/u.exec(line);
  return said ? `${line.slice(0, said.index)} ${sentence} ${said[0].trim()}`.trim() : `${line} ${sentence}`;
}

export interface AddInput {
  readonly lines: readonly PhotoLine[];
  readonly missing: readonly MissingSentence[];
  readonly facts: string;
  readonly ending: string;
  readonly ask: (prompt: string) => Promise<string>;
  readonly refuse: (line: PhotoLine) => boolean;
}

/** The lines that got a sentence; a sentence with an unknown number or a machine's habit is left out. */
export async function addMissingSentences({ lines, missing, facts, ending, ask, refuse }: AddInput): Promise<ReadonlyMap<string, string>> {
  if (missing.length === 0) return new Map();
  const added = readAdded(await ask(buildAddPrompt(lines, missing, facts, ending)));
  const known = new Set(numbersOf(facts));
  return missing.reduce<ReadonlyMap<string, string>>((taken, { key, before }, index) => {
    const sentence = added.get(index + 1);
    const line = lines.find((item) => item.key === key);
    if (!sentence || !line || numbersOf(sentence).some((n) => !known.has(n)) || refuse({ key, text: sentence })) return taken;
    const now = taken.get(key) ?? line.text;
    return new Map([...taken, [key, before ? `${sentence}\n${now}` : behind(now, sentence)]]);
  }, new Map());
}
