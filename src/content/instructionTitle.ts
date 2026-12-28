/**
 * The title inside a pasted LEWORD writing guide is the title of this post (2026-12-28, owner approved).
 *
 * The guide says "[제목] <title> - 이 제목으로 씁니다", yet a post written with it in the personal prompt box came back under
 * another title: only the title box and "키워드를 제목으로" fixed one. The guide's title is now fixed the same way at the
 * entrance of the generator, so the writer, the desk edit and the title contest all keep it.
 *
 * What the person set on the screen wins. A guide left over from another story is recognised by its subject and not used.
 */
import { resolveKeywordAsTitleValue, type KeywordTitleSourceLike } from '../contentKeywordTitlePolicy.js';
import { normalizeManualTitleOverride } from '../contentManualTitlePolicy.js';
import { userAuthoredPrompt } from '../contentRequestSections.js';
import { isContentWord } from './searchQueryNarrowing.js';

export interface InstructionTitleSource extends KeywordTitleSourceLike {
  readonly customPrompt?: string;
  readonly rawText?: string;
}

interface GuideTitle { readonly title: string; readonly subject: string }

/** The second line is what makes it a decided title: "직접 지어 주세요" and rules about titles never match. */
const DECIDED = /^\[제목\][^\S\n]*\n+[^\S\n]*([^\n]+?)[^\S\n]*\n+[^\S\n]*-[^\S\n]*이 제목으로 씁니다/gmu;
const TOPIC_BLOCK = /\n\[소재\][^\S\n]*\n([\s\S]*?)(?=\n\[|$)/u;
const squash = (text: string): string => text.replace(/\s+/gu, '').toLowerCase();

function guideTitles(prompt: string): GuideTitle[] {
  const text = prompt.replace(/\r\n?/gu, '\n');
  return [...text.matchAll(DECIDED)].map((match) => {
    const topic = TOPIC_BLOCK.exec(text.slice(match.index))?.[1] ?? '';
    return { title: match[1], subject: squash(`${match[1]} ${topic.replace(/https?:\/\/\S+/gu, ' ')}`) };
  });
}

/** Korean words carry particles, so all but the last letter of a longer word has to appear. */
const sharesWord = (words: string, subject: string): boolean => (words.match(/[0-9a-zA-Z가-힣]{2,}/gu) ?? [])
  .filter(isContentWord)
  .some((word) => subject.includes(squash(word.length > 2 ? word.slice(0, -1) : word)));

export function instructionTitleOf(source: InstructionTitleSource): { readonly title: string; readonly skipped: string } {
  const found = guideTitles(userAuthoredPrompt(source.customPrompt));
  if (found.length === 0) return { title: '', skipped: '' };
  const keywords = source.metadata?.keywords;
  const topic = String((Array.isArray(keywords) ? keywords[0] : keywords) || source.title || '').trim() || String(source.rawText ?? '').slice(0, 1500);
  // A post's own request is appended after the saved prompt, so the last guide on this subject is the one meant.
  const fitting = found.filter((guide) => !topic || sharesWord(topic, guide.subject)).pop();
  return { title: normalizeManualTitleOverride(fitting?.title) ?? '', skipped: fitting ? '' : found[found.length - 1].title };
}

/** The same source object comes back unless a guide's title is taken over. */
export function withInstructionTitle<T extends InstructionTitleSource>(source: T, log: (line: string) => void = console.log): T {
  if (resolveKeywordAsTitleValue(source) || normalizeManualTitleOverride((source as { manualTitleOverride?: unknown }).manualTitleOverride)) return source;
  const { title, skipped } = instructionTitleOf(source);
  if (skipped) log(`[제목] 붙여 넣은 지시문의 제목은 이번 글과 다른 소재라 쓰지 않습니다: "${skipped.slice(0, 40)}"`);
  if (!title) return source;
  log(`[제목] 붙여 넣은 지시문의 제목을 그대로 씁니다: "${title}"`);
  return { ...source, manualTitleOverride: title };
}
