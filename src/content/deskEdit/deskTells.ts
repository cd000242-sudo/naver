/**
 * The habits a reader takes for a machine, found by code so that they are found whatever engine wrote the article (2026-12-26).
 *
 * The writer is told about them (compactVoiceRules.ts), but a model does not see its own habits: every section of its draft closes on
 * a neat remark and each remark looks good alone. Counting shows it. The desk gets the exact lines, and only these lines may be taken
 * out without a fact behind the change (deskPatch.ts) - "remove what you dislike" once cost the articles every human reaction they had.
 */
import { isWornTitle } from '../compactPrompt/compactTitleShape.js';
import { findHabitHints } from './deskHabits.js';
import type { DeskMode } from './deskPrompt.js';
import { findRepeats, findUnasked } from './deskSpareLines.js';

export interface MachineTells {
  readonly hints: readonly string[];
  /** Lines the desk may simply drop. */
  readonly removable: readonly string[];
}

interface Section { readonly title: string; readonly blocks: readonly (readonly string[])[] }

const TRAIL = /[\s.!?~…ㅋㅎㅠㅜㄷ"”'’)]+$/u;
const LAUGH_END = /[ㅋㅎㅠㅜㄷ]{2,}[\s.!~]*$/u;
/** A remark, not a report: "~네요", "~잖아요", "~같아요". Lines with a number or somebody's words are facts and stay. */
const REMARK_END = /(?:네요|네|죠|잖아요|거예요|거죠|같아요|같네요|같은데요|까요|봐요|봅니다|니까요|줄이야|라니|다니)$/u;
const NOT_A_BUT_B = /\S(?:이|가|은|는|도)?\s*아니라\s+\S|\S보다(?:는)?\s+[^"”\d]{2,40}(?:죠|네요|같아요|봐요|거예요|까요|입니다|이에요|예요)[.~ㅋㅎ\s]*$/u;
const ACTING = /(?:두|세|몇)\s*번\s*(?:이나\s*)?(?:봤|읽었|세어|확인했)|놀랐(?:어요|습니다|네요|거든요)|진짜\?\s*했|눈을\s*의심|응\?\s*싶|멈칫했|(?:한참|잠깐|잠시)(?:을|\s)*멈(?:췄|춰)|(?:저는|나는|처음엔|처음에는?)\s[^"”]{0,40}줄\s*알았/u;
/** Somebody else did it: "the match stopped for a while", "the coach checked twice" are facts. The writer's own "I" and the text itself are not. */
const OTHER_SUBJECT = /(?:^|\s)(?!저는|저도|나는|나도|제가|내가|(?:대목|장면|부분|기사|영상|숫자|사진|문장|글|말|이름|제목)(?:은|는|이|가|도)\s)[가-힣A-Za-z0-9]+(?<!에서|에게|까지|부터|으로|처음에|많|같|굳|깊|높|길|넓)(?:이|가|은|는|도|들)\s/u;
const NOT_YET = /아직\s+[^"”]{0,30}(?:없(?:습니다|어요|고요|네요|는데요)|않았(?:습니다|어요|고요|네요)|모릅니다|몰라요)|따로\s+(?:나온|발표|공개|알려|밝힌|밝혀|정해|언급)[^"”]{0,20}(?:없(?:습니다|어요|고요|네요)|않았(?:습니다|어요|고요|네요))/u;
/** What the reader has to do or by when: it comes back at the end on purpose and is never filler. */
const ACTIONABLE = /신청|접수|마감|기한|까지|지급|납부|예약|문의|조심|주의/u;

/** "기아는 확인해 준 적이 없습니다": ranked homefeed posts carry 0.7 such lines, ours 1.8 (208 posts against 8). */
const UNSETTLED = /확인해\s*준\s*적|확정(?:된|은)?\s*(?:적|것|게)?[이은]?\s*(?:없|아닙니다|아니에요)|발표를?\s*기다려|저절로\s[^"”]{0,20}않|(?:은|는)\s*아직이(?:고|에요|죠)|증거가\s*되는\s*것도\s*아/u;
/** A feeling with no reason ("저는 이 대목이 참 좋습니다"): 0.04 a post among the ranked, 0.25 in ours. */
const BARE_FEELING = /(?:대목|장면|순서|부분|문장|한마디|표정|숫자)(?:이|가|은|는|에|에서|도)?\s*(?:참|자꾸|제일|유독|괜히|묘하게|특히|가장|더|정말)?\s*(?:좋(?:습니다|네요|아요|았)|걸(?:리|렸|려)|와\s*닿|마음에\s*(?:들|남)|기억에\s*남|짠하|찡하|뭉클)/u;

/** A line that ends like a sentence at all: what the share of remarks is counted against. */
const SENTENCE_END = /(?:다|요|죠|네|까|지|음|함|임)$/u;
/** Twelve ranked posts carried 8 remarks in 100 sentences, eight of ours 22. */
const REMARK_SHARE = 0.15;
/** Calendar marks come back in any ending ("on December 6"); that is not a fold. */
const CALENDAR = /(?:년|월|일|시|분|개월)$/u;

const CLOSERS_KEPT = 1;
const NOT_A_BUT_B_KEPT = 1;
const NOT_YET_KEPT = 1;
const LINES_SHOWN = 6;

function readSections(article: string): Section[] {
  return String(article || '').split(/\n(?=## )/).map((part) => {
    const lines = part.split('\n');
    const title = lines[0]?.startsWith('#') ? lines[0].replace(/^#+\s*/, '') : '';
    const text = lines.filter((line) => !line.startsWith('#')).join('\n');
    const blocks = text.split(/\n\s*\n/).map((block) => block.split('\n').map((line) => line.trim()).filter(Boolean)).filter((block) => block.length > 0);
    return { title, blocks };
  });
}

const joined = (block: readonly string[]): string => block.join(' ');
/** No number and nobody's words: taking it out loses no fact. */
const factless = (text: string): boolean => !/["“”\d]/u.test(text) && !ACTIONABLE.test(text);
const numbersIn = (text: string): readonly string[] => text.match(/\d[\d,.]*/gu) ?? [];

/** Pretended surprise is the writer's own; the same words about somebody else report what happened. */
function isActing(line: string): boolean {
  const hit = ACTING.exec(line);
  return Boolean(hit) && !OTHER_SUBJECT.test(line.slice(0, hit?.index ?? 0));
}

/** The remark that closes a section: the whole last block when it is short, otherwise its last line. */
function closerOf(section: Section): string {
  const last = section.blocks[section.blocks.length - 1];
  // A two-line section has no body to close.
  if (!last || section.blocks.flat().length < 4) return '';
  const lines = last.length <= 3 ? last : last.slice(-1);
  const text = joined(lines);
  if (/["“”\d]/u.test(text)) return '';
  return LAUGH_END.test(text) || REMARK_END.test(text.replace(TRAIL, '')) ? lines.join('\n') : '';
}

/** Blocks that are nothing but a remark, when the article is full of them. Remarks with a number or a quotation carry a fact. */
function looseRemarks(blocks: readonly (readonly string[])[]): string[] {
  const sentences = blocks.flat().map((line) => line.replace(TRAIL, '')).filter((line) => SENTENCE_END.test(line));
  const remarks = sentences.filter((line) => REMARK_END.test(line));
  if (sentences.length === 0 || remarks.length / sentences.length <= REMARK_SHARE) return [];
  return blocks.filter((block) => block.length <= 3 && !/["“”\d]/u.test(joined(block)) && (LAUGH_END.test(joined(block)) || REMARK_END.test(joined(block).replace(TRAIL, '')))).map((block) => block.join('\n'));
}

/** Words of the opening that the last lines call up again: a number with its unit, or something somebody said. */
function foldedBack(sections: readonly Section[]): { readonly text: string; readonly spare: boolean } | null {
  const opening = (sections[0]?.blocks ?? []).map(joined).join(' ');
  const lastSection = sections[sections.length - 1];
  const ending = (lastSection?.blocks ?? []).slice(-3);
  if (sections.length < 3 || ending.length === 0) return null;
  const marks = [...opening.matchAll(/["“]([^"“”]{3,30})["”]|(\d[\d,.]*\s*[가-힣%]{1,3})/gu)].map((m) => String(m[1] ?? m[2]).replace(/[\s,.?!]/gu, '')).filter((mark) => mark.length >= 2 && !CALENDAR.test(mark));
  // A deadline or an amount the reader has to act on returns at the end on purpose.
  const hit = ending.find((block) => !ACTIONABLE.test(joined(block)) && marks.some((mark) => joined(block).replace(/[\s,.?!]/gu, '').includes(mark)));
  if (!hit) return null;
  // It may simply be dropped only when every number in it has been told before.
  const told = new Set(sections.flatMap((section) => section.blocks).filter((block) => block !== hit).flatMap((block) => numbersIn(joined(block))));
  return { text: hit.join('\n'), spare: numbersIn(joined(hit)).every((n) => told.has(n)) };
}

const JOSA = /(?:으로|에서|에게|한테|까지|부터|처럼|이랑|이나|보다|은|는|이|가|을|를|의|에|로|와|과|도|만|랑)$/u;
/** Words every article uses anywhere; seeing one of them twice calls nothing back. */
const PLAIN_WORD = /^(?:그것|이것|저것|그때|이때|이번|올해|내년|작년|지난|오늘|어제|내일|사람|사람들|이야기|얘기|생각|마음|정도|자리|때문|하나|우리|본인|아직|진짜|정말|그냥|일단|솔직히|조금|다시|먼저|처음|마지막|다음|그날|요즘|지금|이제|이름|영상|방송|기자|발표|만원|억원|천만원|개정|확정|예정|계획|결정|시행|가격|때는|것은|것도|거기|여기|누가|무엇|어떻게|그래서|그런데|그리고)$/u;

function nounsIn(text: string): Set<string> {
  const words = text.replace(/[^가-힣A-Za-z\s]/gu, ' ').split(/\s+/).map((word) => word.replace(JOSA, ''));
  return new Set(words.filter((word) => word.length >= 2 && !PLAIN_WORD.test(word) && !/(?:다|요|죠|네|까|지|고|서|면|데|게|던|한|할|된|될|인|는)$/u.test(word)));
}

/**
 * The last lines call up a thing from an earlier section to close on a smile (the lettuce, the car for the sister): five of five
 * articles ended that way (2026-12-26). A thing counts when the last section itself never spoke of it before its last block; a name
 * that runs through the article (more than half of the sections) is only its subject.
 */
function callback(sections: readonly Section[]): { readonly text: string; readonly word: string } | null {
  const last = sections[sections.length - 1];
  const ending = last?.blocks[last.blocks.length - 1];
  if (sections.length < 4 || !ending || (last?.blocks.length ?? 0) < 2 || ACTIONABLE.test(joined(ending))) return null;
  const own = nounsIn(`${last?.title ?? ''} ${(last?.blocks ?? []).slice(0, -1).map(joined).join(' ')}`);
  const earlier = sections.slice(0, -1).map((section) => nounsIn(section.blocks.map(joined).join(' ')));
  const word = [...nounsIn(joined(ending))].find((noun) => {
    const seen = earlier.filter((words) => words.has(noun)).length;
    return !own.has(noun) && seen > 0 && seen <= earlier.length / 2;
  });
  return word ? { text: ending.join('\n'), word } : null;
}

const shown = (blocks: readonly string[]): string => blocks.slice(0, LINES_SHOWN).map((block) => `"${block.replace(/\n/g, ' / ').slice(0, 60)}"`).join(', ');

export function findMachineTells(article: string, mode: DeskMode): MachineTells {
  const sections = readSections(article);
  const title = /^#\s+(.+)$/mu.exec(String(article || ''))?.[1] ?? '';
  const blocks = sections.flatMap((section) => section.blocks);
  const closers = sections.map(closerOf).filter(Boolean);
  const contrasts = blocks.filter((block) => NOT_A_BUT_B.test(joined(block)) && !/["“]/u.test(joined(block)));
  const acting = blocks.flatMap((block) => block.filter(isActing));
  const notYet = blocks.filter((block) => NOT_YET.test(joined(block)) || (mode === 'homefeed' && UNSETTLED.test(joined(block))));
  // The last one stays whatever the desk answers: what the reader still has to wait for is told near the end.
  const unsettled = notYet.slice(0, -NOT_YET_KEPT).map((block) => block.join('\n'));
  const bare = blocks.flatMap((block) => block.filter((line) => BARE_FEELING.test(line.replace(/["“][^"”]*["”]/gu, ''))));
  // A shopping post says its point twice on purpose.
  const again = mode === 'homefeed' ? findRepeats(blocks.flat()) : [];
  const unasked = mode === 'homefeed' ? findUnasked(blocks.flat()) : [];
  const folded = foldedBack(sections);
  const called = folded ? null : callback(sections);
  // A shopping post sells with remarks ("~거든요", "~잖아요"); there only the ones that close a section are a habit.
  const loose = (mode === 'homefeed' ? looseRemarks(blocks) : []).filter((block) => !closers.includes(block));
  const hints = [
    closers.length > CLOSERS_KEPT ? `대목을 내 한마디로 닫은 곳이 ${closers.length}군데다. 제일 좋은 하나만 남기고 그 줄들을 뺀다(군더더기). 앞줄의 사실이나 말에서 그냥 끝낸다: ${shown(closers)}` : '',
    loose.length > 0 ? `사실과 떨어져 혼자 선 내 한마디가 많다. 바로 앞 사실을 말하는 문장 안으로 넣어 한 문장으로 잇거나(말맛), 없어도 되면 뺀다(군더더기): ${shown(loose)}` : '',
    folded ? `끝에서 첫머리의 말이나 숫자를 다시 불러 맞췄다. ${folded.spare ? '그 줄을 빼고 앞에서 끝내거나, ' : ''}하던 이야기로 고쳐 끝낸다: ${shown([folded.text])}` : '',
    called ? `마지막 덩어리가 앞 대목에 나온 "${called.word}"을(를) 다시 불러 맞추며 닫는다. 기계 글의 제일 흔한 끝이다. ${factless(called.text) ? '그 줄을 빼고(군더더기) 바로 앞에서 끝내거나, ' : ''}마지막 대목에서 하던 이야기로만 고쳐 끝낸다(처음끝): ${shown([called.text])}` : '',
    ...findHabitHints(article),
    contrasts.length > NOT_A_BUT_B_KEPT ? `"A가 아니라 B", "A보다 B" 꼴이 ${contrasts.length}번 나온다. 하나만 남기고 B 만 바로 말한다: ${shown(contrasts.map((block) => block.join('\n')))}` : '',
    acting.length > 0 ? `놀란 척, 확인한 척, 뒤집으려고 지어낸 오해다. 뺀다(군더더기). 바로 뒷줄이 어색해지면 같이 고친다: ${shown(acting)}` : '',
    bare.length > 0 ? `느꼈다고만 하고 까닭이 없다. 앞뒤 사실로 까닭이 바로 보이게 고치거나 뺀다(군더더기): ${shown(bare)}` : '',
    again.length > 0 ? `앞에서 다 한 말을 다시 한다. 새로 알려 주는 것이 없으면 뺀다(군더더기). 빼서 끊기면 자료에 있는 다른 사실로 바꾼다(알맹이): ${shown(again)}` : '',
    unasked.length > 0 ? `아무도 묻지 않은 것을 해명한다. 모르면 읽는 사람이 손해 보는 것만 두고 뺀다(군더더기): ${shown(unasked)}` : '',
    notYet.length > NOT_YET_KEPT ? `"아직 안 정해졌다"가 ${notYet.length}번 나온다. 끝 쪽의 한 곳만 남긴다: ${shown(notYet.map((block) => block.join('\n')))}` : '',
    isWornTitle(title) ? `제목이 기계가 쓴 꼴이다("…" 뒤에 차분히 뒤집기, "~다니", "~에 생긴 일", "없었다", "~하는 이유"로 끝내기). 글에 있는 그 사람 말 한마디나 제일 눈에 보이는 장면 하나로 열고, 이름이나 물건으로 툭 끝낸다(제목): "${title}"` : '',
  ].filter(Boolean);
  return { hints, removable: [...(closers.length > CLOSERS_KEPT ? closers : []), ...loose, ...[...acting, ...bare].filter(factless), ...(folded?.spare ? [folded.text] : []), ...(called && factless(called.text) ? [called.text] : []), ...unsettled.filter(factless), ...again, ...unasked.filter(factless)] };
}
