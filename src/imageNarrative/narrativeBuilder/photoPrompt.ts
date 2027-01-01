/**
 * What the writer of a photo post is told (2026-12-30).
 *
 * The old request asked for "an exclamation in every section", "smell, sound and temperature", "fill 2,500 characters" and "mix the
 * endings", twice each. That is what the owner read as stiff and machine-made: a caption under a picture, then a feeling nobody had.
 * The rules now live in src/prompts/imageNarrative/ only; this file adds the facts of one post (photos, notes, shop form, ending).
 */
import { access, readFile } from 'fs/promises';
import { join } from 'path';
import { resolveBusinessIndustry } from '../../content/businessIndustryDetector.js';
import type { BusinessInfoPromptInput } from '../../content/businessInfoPromptBlock.js';
import { COMPACT_BUSINESS_LAW, COMPACT_BUSINESS_TITLE } from '../../content/compactPrompt/compactBusinessRules.js';
import { endingCards, endingLine, wordCards, wordLine } from '../../content/compactPrompt/compactEndings.js';
import { buildEndingFinalBlock, resolveSentenceEnding, type SentenceEnding } from '../../content/sentenceEnding.js';
import { formatImageNarrativeContext, hasImageNarrativeContext } from '../context.js';
import { isBusinessMode, stageName } from '../sceneModes.js';
import type { ImageNarrativeContext, InferenceMode, InferenceResponse, NarrativePlan } from '../types.js';
import { jobPlaceBlock, jobPlaceOf, type JobPlace } from '../../content/businessLocal/jobPlace.js';
import { businessFacts } from '../../content/compactPrompt/compactBusinessFacts.js';
import { storyReminder } from '../../content/livedStories/storyBlock.js';
import { closingBlock, inviteOf } from './photoClosing.js';
import { isUnknownPlace, photoNumbers } from './photoPlacement.js';
import { photoStudyBlock, type PhotoStudy } from './photoStudy.js';

const PROMPT_DIRS: readonly string[] = [
  join(__dirname, '..', '..', '..', 'src', 'prompts', 'imageNarrative'),
  // Compiled layout (dist/imageNarrative/narrativeBuilder/).
  join(__dirname, '..', '..', 'prompts', 'imageNarrative'),
];

const MODE_FILES: Partial<Record<InferenceMode, string>> = {
  travel: 'travel.prompt', food: 'food.prompt', lodging: 'lodging.prompt', daily: 'daily.prompt', review: 'review.prompt', cafe: 'food.prompt',
};
const MODE_NAMES: Record<InferenceMode, string> = {
  travel: '여행', food: '맛집', lodging: '숙소', daily: '일상', review: '제품 후기', cafe: '카페', work: '일한 사진(시공·작업)', promo: '업체 홍보물', auto: '사진을 보고 정한다',
};

export interface PhotoPromptOptions {
  readonly targetChars?: number;
  readonly toneStyle?: 'friendly' | 'formal' | 'casual';
  readonly sentenceEnding?: SentenceEnding;
  readonly context?: ImageNarrativeContext;
  /** The saved shop form; read for work and promotional photos only. */
  readonly businessInfo?: BusinessInfoPromptInput;
  /** What customers of this shop look for; work and promotional photos only. */
  readonly study?: PhotoStudy | null;
  /** Photo ids in the order of the screen: the notes say "3번". */
  readonly photoOrder?: readonly string[];
  /** That order is the person's own. */
  readonly keepOrder?: boolean;
  readonly now?: Date;
  readonly random?: () => number;
}

async function promptDir(): Promise<string> {
  for (const dir of PROMPT_DIRS) {
    if (await access(join(dir, 'base.prompt')).then(() => true, () => false)) return dir;
  }
  throw new Error('[NarrativeBuilder] src/prompts/imageNarrative/base.prompt 를 찾지 못했습니다.');
}

export async function loadPhotoRules(mode: InferenceMode): Promise<string> {
  const dir = await promptDir();
  const read = (name: string): Promise<string> => readFile(join(dir, name), 'utf-8');
  if (isBusinessMode(mode)) return [await read('business.prompt'), COMPACT_BUSINESS_LAW, COMPACT_BUSINESS_TITLE].join('\n\n');
  const file = MODE_FILES[mode];
  const [base, own] = await Promise.all([read('base.prompt'), file ? read(file) : Promise.resolve('')]);
  return own ? `${base}\n\n${own}` : base;
}

export const koreanDate = (date: Date): string => `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일`;

function takenLine(item: InferenceResponse): string {
  const raw = (item as { exif?: { takenAt?: string } }).exif?.takenAt;
  const date = raw ? new Date(raw) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return `\n    [찍은 때] ${koreanDate(date)} ${date.getHours()}시 ${date.getMinutes()}분`;
}

/** One photo as the writer sees it. The mood words of the vision step stay out: they came back in the article as atmosphere. */
export function describePhoto(item: InferenceResponse, number: number | undefined): string {
  const { result } = item;
  const tags = [stageName(result.work_stage), result.work_part ?? ''].filter(Boolean).join(', ');
  const foods = result.food_items.length > 0 ? `\n    [음식] ${result.food_items.join(', ')}` : '';
  const words = result.visible_text ? `\n    [글자] ${result.visible_text}` : '';
  return `- 사진 ${number ?? '?'}${tags ? ` (${tags})` : ''}: ${result.description_ko}${foods}${words}${takenLine(item)}`;
}

function photoList(plan: NarrativePlan, numbers: ReadonlyMap<string, number>, place = '', keepOrder = false): string {
  const line = (id: string): string => {
    const item = plan.orderedResults.find((result) => result.imageId === id);
    return item ? describePhoto(item, numbers.get(id)) : `- 사진 ${numbers.get(id) ?? '?'}: (설명 없음)`;
  };
  const who = keepOrder ? '글쓴이가 정한 차례다. 적힌 차례 그대로 놓는다' : '어디에 놓을지는 네가 정한다';
  if (isBusinessMode(plan.mode)) return `[사진 ${plan.orderedResults.length}장 — ${who}]\n${plan.orderedResults.map((item) => line(item.imageId)).join('\n')}`;
  const groups = plan.sections.map((section, index) => {
    const title = isUnknownPlace(plan, section.imageRefs, place) ? '## 곳을 모르는 사진들 (소제목을 네가 나눈다)' : `## 묶음 ${index + 1} (${section.heading})`;
    return `${title}\n${section.imageRefs.map(line).join('\n')}`;
  });
  return `[사진 — 적힌 순서 그대로]\n${groups.join('\n\n')}`;
}

/** Said last, where it is not forgotten: photos of unknown places are not one place. */
function splitLine(plan: NarrativePlan, numbers: ReadonlyMap<string, number>, place = '', keepOrder = false): string {
  const order = keepOrder ? `[사진 차례]\n사진을 ${plan.orderedResults.map(({ imageId }) => numbers.get(imageId)).join(', ')} 차례로 놓는다. 글쓴이가 정한 차례라 위의 "사진을 놓는 법"보다 앞선다. 이야기를 이 차례에 맞춰 풀고, 어디서 소제목을 나눌지만 네가 정한다.` : '';
  if (isBusinessMode(plan.mode)) return [plan.orderedResults.length < 4 ? '' : `[소제목 나누기]\n사진이 ${plan.orderedResults.length}장이다. 사진이 든 section 을 둘 이상으로 나눈다. 소제목은 그 대목에서 벌어진 일이나 손님이 묻는 말이다.`, order].filter(Boolean).join('\n\n');
  const lost = plan.sections.filter((section) => isUnknownPlace(plan, section.imageRefs, place)).map((section) => section.imageRefs.map((id) => numbers.get(id)).join(', '));
  return lost.length === 0 ? '' : `[소제목 나누기]\n사진 ${lost.join(' / 사진 ')}번은 어디서 찍었는지 모른다. 사진 설명과 재료를 보고 곳이나 하던 일이 바뀌는 자리마다 새 section 을 시작한다. 바다, 온천, 폭포처럼 다른 곳을 한 소제목에 넣지 않는다. 사진 차례는 바꾸지 않는다.`;
}

function voiceOf(info: BusinessInfoPromptInput): string {
  if (info.blogOwner === 'agency') return '대행 블로그. "저희", "제가"를 쓰지 않고, 이 업체가 한 일을 전하는 사람으로 쓴다';
  const industry = resolveBusinessIndustry(info.industry, info.name, info.extra);
  return industry === 'medical' || industry === 'professional' ? '업체 본인이되 차분하게 안내한다. 손님 이야기와 체험담은 쓰지 않는다' : '업체 본인';
}

/**
 * The shop form as facts. The block of the keyword posts (businessInfoPromptBlock.ts) was used here first, and its orders came along: a last
 * heading "문의 시 확인", the shop's name in the title, the regions spread over the text (measured 2026-12-30).
 */
function shopBlock(plan: NarrativePlan, info: BusinessInfoPromptInput | undefined): string {
  if (!isBusinessMode(plan.mode)) return '';
  const facts = businessFacts(info);
  if (!info || !facts) return '[업체 정보]\n적어 준 것이 없다. 업체 이름, 전화, 주소, 지역은 사진 속 [글자]나 재료에 있을 때만 쓴다. 비어 있다는 말도 하지 않는다. 글 시점은 업체 본인이다.';
  return [
    facts,
    `글 시점: ${voiceOf(info)}`,
    info.serviceArea === 'nationwide' && '서비스 지역: 전국',
    info.promoTarget === 'product' && '홍보하는 것: 업체가 파는 상품. 업체는 물어볼 곳으로 짧게 나온다',
    info.promoAngle && `이번 글에서 힘줄 것: ${info.promoAngle}`,
  ].filter(Boolean).join('\n');
}

/** Where the job was, read from the place box, the search word, the notes and the shop form - in that order. */
export const photoJobPlace = (options: Pick<PhotoPromptOptions, 'context' | 'businessInfo' | 'study'>): JobPlace =>
  jobPlaceOf({ info: options.businessInfo, place: options.context?.place, keyword: options.study?.word, notes: options.context?.notes });

/** Said last: the customer's own words are what a writer drops first. */
function voiceLine(context: ImageNarrativeContext | undefined): string {
  const { customerSaid, customerAfter } = context ?? {};
  const rows = [customerSaid && `- 도입 첫 줄에 따옴표로: ${customerSaid}`, customerAfter && `- 끝난 뒤 이야기의 마지막에 따옴표로: ${customerAfter}`].filter(Boolean);
  return rows.length > 0 ? `[빠지면 안 되는 손님의 말]\n${rows.join('\n')}` : '';
}

export function buildPhotoPrompt(plan: NarrativePlan, options: PhotoPromptOptions = {}): string {
  const business = isBusinessMode(plan.mode);
  const ending = resolveSentenceEnding({ chosen: options.sentenceEnding, toneStyle: options.toneStyle });
  const place = business ? 'business' : 'photo';
  const pick = (cards: readonly string[]): string => cards[Math.floor((options.random ?? Math.random)() * cards.length)] ?? cards[0] ?? '';
  const card = pick(endingCards(ending, place, Boolean(options.sentenceEnding)));
  const noNotes = !business && !hasImageNarrativeContext(options.context);
  const given = [options.context?.notes, businessFacts(options.businessInfo), ...plan.orderedResults.map(({ result }) => result.visible_text)].filter(Boolean).join('\n');
  const facts = [
    '[이번 글]',
    `- 종류: ${MODE_NAMES[plan.mode]}`,
    `- 오늘: ${koreanDate(options.now ?? new Date())}`,
    `- ${endingLine(ending, card)}`,
    `- ${wordLine(pick(wordCards(place)))}`,
    options.toneStyle === 'casual' ? '- 고른 말투: 편하게. 친한 사람에게 말하듯 쓴다.' : '',
    business && options.study?.questions.length ? '- 길이: 우리가 한 일에 손님 물음의 답까지 이어 말하니 사진마다 세 문장에서 여섯 문장이 된다. 그래도 없는 일을 지어 채우지는 않는다.' : options.targetChars ? `- 길이: 사진마다 두세 문장으로 풀면 대개 맞는다. 많아야 ${options.targetChars}자 안팎. 없는 일을 지어 채우지는 않는다.` : '',
    noNotes ? '- 글쓴이가 적어 준 재료가 없다. 겪은 일(맛, 기다림, 같이 간 사람, 가게 된 까닭)은 하나도 짓지 않고 눈으로 확인되는 것만 짧게 말한다.' : '',
  ].filter(Boolean).join('\n');
  return [
    facts,
    formatImageNarrativeContext(options.context),
    shopBlock(plan, options.businessInfo),
    business ? jobPlaceBlock(photoJobPlace(options)) : '',
    photoList(plan, photoNumbers(plan, options.photoOrder), options.context?.place, options.keepOrder),
    business ? photoStudyBlock(options.study) : '',
    business ? closingBlock(given, inviteOf(options.businessInfo, given, plan.mode === 'work')) : '',
    business ? voiceLine(options.context) : '',
    business ? storyReminder(options.study?.stories) : '',
    splitLine(plan, photoNumbers(plan, options.photoOrder), options.context?.place, options.keepOrder),
    buildEndingFinalBlock(options.sentenceEnding),
    'JSON 하나만 출력한다.',
  ].filter(Boolean).join('\n\n');
}
