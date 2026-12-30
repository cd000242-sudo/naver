/**
 * How the sentences of one article end (2026-12-27, owner: "is it plain style by default? let me choose").
 *
 * The one-page instruction used to deal the ending at random, so an entertainment post could come out in 평서체 (~다) without anybody
 * asking for it. The ending is now a choice next to the writing tone. It travels inside `toneStyle` ("friendly+da") from the screen to
 * the writer, because every queue, account setting and resume record already carries that field and a new field gets dropped by the
 * payload whitelists on the way. It is taken apart once, at the entrance of generateStructuredContent.
 *
 * "Automatic" never picks 평서체: of 1,059 homefeed posts that rose, 62 in 100 were polite, and a polite post surprises nobody. Which
 * polite form depends on the field (fashion 해요 81 in 100, society and stocks 습니다 over 해요).
 *
 * 'mix' (2026-12-30) is how one polite post in three really talks: "~어요" and "~습니다" in one mouth. WHO talks like that, and which small
 * endings go with it, is dealt per article (compactPrompt/compactEndings.ts).
 */
export type SentenceEnding = 'haeyo' | 'hamnida' | 'mix' | 'da';
/** What a single sentence can end in. */
export type LineEnding = Exclude<SentenceEnding, 'mix'>;

export const ENDING_SEPARATOR = '+';
const ENDINGS: ReadonlySet<string> = new Set(['haeyo', 'hamnida', 'mix', 'da']);
const NAMES: Readonly<Record<SentenceEnding, string>> = { haeyo: '~해요', hamnida: '~습니다', mix: '~해요, ~습니다', da: '~다' };
const FORMAL_TONES: ReadonlySet<string> = new Set(['professional', 'formal', 'expert_review', 'calm_info']);
const FORMAL_FIELDS = /스포츠|시사|사회|정치|경제|재테크|주식|증권|부동산|금융|법률|세무|정책|지원금|국제|뉴스|비즈니스|society|econom|financ|sport|business/iu;

export const isSentenceEnding = (value: unknown): value is SentenceEnding => typeof value === 'string' && ENDINGS.has(value);

/** "friendly+da" → { toneStyle: 'friendly', sentenceEnding: 'da' }. Anything else comes back as it was. */
export function splitToneStyle(value: unknown): { readonly toneStyle?: string; readonly sentenceEnding?: SentenceEnding } {
  if (typeof value !== 'string' || !value) return {};
  const at = value.indexOf(ENDING_SEPARATOR);
  if (at < 0) return { toneStyle: value };
  const ending = value.slice(at + 1);
  return { toneStyle: value.slice(0, at) || undefined, ...(isSentenceEnding(ending) ? { sentenceEnding: ending } : {}) };
}

/** The source with the two parts in two fields. Idempotent: an ending that is already set is kept. */
export function withSentenceEnding<T extends { readonly toneStyle?: unknown; readonly sentenceEnding?: unknown }>(source: T): T {
  if (typeof source.toneStyle !== 'string' || !source.toneStyle.includes(ENDING_SEPARATOR)) return source;
  const { toneStyle, sentenceEnding } = splitToneStyle(source.toneStyle);
  return { ...source, toneStyle, sentenceEnding: isSentenceEnding(source.sentenceEnding) ? source.sentenceEnding : sentenceEnding };
}

export function resolveSentenceEnding(input: { readonly chosen?: unknown; readonly toneStyle?: unknown; readonly category?: unknown }): SentenceEnding {
  if (isSentenceEnding(input.chosen)) return input.chosen;
  if (typeof input.toneStyle === 'string' && FORMAL_TONES.has(input.toneStyle)) return 'hamnida';
  return FORMAL_FIELDS.test(String(input.category ?? '')) ? 'hamnida' : 'haeyo';
}

export const endingName = (ending: SentenceEnding): string => NAMES[ending];

const LINE_RULE: Readonly<Record<SentenceEnding, string>> = {
  haeyo: '말끝은 앞뒤 줄과 이어지게 ~요 로 끝나는 말(~어요, ~죠, ~는데요, ~고요)로 쓴다. ~습니다, ~다 로 끝내지 않는다',
  hamnida: '말끝은 ~습니다 로 쓴다. 같이 고개를 끄덕일 말만 ~죠 로 둔다',
  mix: '말끝은 앞뒤 줄을 읽고 이어지는 대로 ~어요 나 ~습니다 로 쓴다. ~다 로 끝내지 않는다',
  da: '말끝은 "~다"로 맞춘다',
};
/** For a call that writes a few lines into an article that already has its voice. */
export const endingLineRule = (ending: SentenceEnding): string => LINE_RULE[ending];

const TAIL_MARKS = /[\s.!?~…ㅋㅎㅠㅜㄷ;,^)\]]+$/u;
const HANGUL_BASE = 0xac00;
const BIEUP_FINAL = 17;
const endsInBieup = (char: string | undefined): boolean => {
  const code = (char?.codePointAt(0) ?? 0) - HANGUL_BASE;
  return code >= 0 && code <= 11171 && code % 28 === BIEUP_FINAL;
};

/** Ending of one line; null when it does not end a sentence, or when the last words are somebody else's (a quotation). */
export function endingOf(line: string): LineEnding | null {
  const text = line.trim().replace(TAIL_MARKS, '');
  if (!text || /["”'’]$/u.test(text)) return null;
  if (/니(?:다|까)$/u.test(text)) return endsInBieup(text.at(-3)) ? 'hamnida' : text.endsWith('다') ? 'da' : null;
  if (/[요죠]$/u.test(text)) return 'haeyo';
  return text.endsWith('다') ? 'da' : null;
}

const bodyLines = (article: string): string[] => String(article || '').split('\n').map((line) => line.trim()).filter((line) => line && !/^[#|]/u.test(line));
/** One line can hold several sentences (posts people search for): each of them counts. */
const sentencesOf = (line: string): string[] => line.split(/(?<=[.!?])\s+/u).filter(Boolean);

export interface EndingCount { readonly counts: Readonly<Record<LineEnding, number>>; readonly total: number; readonly strays: readonly string[] }

/** How many sentences end which way, and the ones that do not follow `ending`. */
export function countEndings(article: string, ending: SentenceEnding): EndingCount {
  const seen = bodyLines(article).flatMap(sentencesOf).flatMap((sentence) => {
    const found = endingOf(sentence);
    return found ? [{ sentence, found }] : [];
  });
  const count = (kind: LineEnding): number => seen.filter(({ found }) => found === kind).length;
  return {
    counts: { haeyo: count('haeyo'), hamnida: count('hamnida'), da: count('da') },
    total: seen.length,
    strays: seen.filter(({ found }) => (ending === 'mix' ? found === 'da' : found !== ending)).map(({ sentence }) => sentence),
  };
}

/** From here on the other polite form is a way of talking, not a slip: a real "~요" post carries 8 lines in 100 of "~습니다". */
const MIXED_FROM = 0.15;
const PLAIN_FROM = 0.6;

/**
 * The ending the later passes hold a finished article to. A choice is a choice; when nobody chose, the article itself says who is talking,
 * otherwise the desk would file a mixed voice down to one ending again.
 */
export function endingToKeep(input: { readonly chosen?: unknown; readonly article: string; readonly toneStyle?: unknown; readonly category?: unknown }): SentenceEnding {
  if (isSentenceEnding(input.chosen)) return input.chosen;
  const { counts: { haeyo, hamnida, da }, total } = countEndings(input.article, 'mix');
  if (total === 0) return resolveSentenceEnding(input);
  if (da / total >= PLAIN_FROM) return 'da';
  const polite = haeyo + hamnida;
  if (polite > 0 && Math.min(haeyo, hamnida) / polite >= MIXED_FROM) return 'mix';
  return hamnida > haeyo ? 'hamnida' : 'haeyo';
}

const FINAL_RULE: Readonly<Record<SentenceEnding, string>> = {
  haeyo: '본문은 ~요 로 끝나는 말로 쓴다. 바탕은 ~어요 이고, 당연한 말은 ~죠, 다음 말을 깔 때는 ~는데요, 덧붙일 때는 ~고요, 정말 궁금할 때는 ~까요? 가 제자리에서 나온다. ~습니다, ~다 로 끝내지 않는다.',
  hamnida: '본문의 문장을 ~습니다, ~입니다 로 끝낸다. 같이 고개를 끄덕일 말은 ~죠, 정말 궁금한 말은 ~까요? 가 가끔 나온다. ~해요, ~다 로 끝내지 않는다.',
  mix: '본문은 한 사람이 말하듯 ~어요 와 ~습니다 를 섞어 쓴다. 값, 날짜, 결과처럼 딱 잘라 말하는 줄은 ~습니다, 풀어서 말하거나 말을 건네는 줄은 ~어요 이고, 다들 아는 것을 꺼낼 때는 ~잖아요, 당연한 말은 ~죠 가 나온다. 줄마다 번갈아 쓰지 않는다. ~다 로 끝내지 않는다.',
  da: '본문의 문장을 평서체(~다, ~했다, ~이다, ~한다)로 끝낸다. ~요, ~습니다 로 끝내지 않는다. 신문 기사 말투(~로 알려졌다, ~라고 밝혔다)나 ~하였다 는 쓰지 않고, 혼자 적듯이 편하게 쓴다.',
};

/** Last block of the long instruction: it stands after every older rule that asks for a mixture or for polite endings only. */
export function buildEndingFinalBlock(chosen: unknown): string {
  if (!isSentenceEnding(chosen)) return '';
  return `[말끝 — 사용자가 고른 것. 위에 적힌 말끝·어미 규칙보다 먼저]
- ${FINAL_RULE[chosen]}
- 위 규칙과 보기에 나온 말끝은 뜻만 따르고, 실제 말끝은 이것으로 맞춘다. 어미를 골고루 돌려 쓰라는 말은 이 글에 적용하지 않는다. 같은 말끝이 너덧 줄 이어지면 두 줄을 한 문장으로 잇는다.
- 따옴표 안의 말, 제목, 법으로 정해진 안내 문구는 그대로 둔다.`;
}
