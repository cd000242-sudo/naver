/**
 * SPEC-BLUEPRINT-2026 — prompt for the 설계도 call. Pure function; no network.
 *
 * The prompt is deliberately short. It asks for ingredients, not prose, and it insists that every
 * quote and snippet be copied verbatim from the material — the parser drops anything that is not.
 */
import { BLUEPRINT_LIMITS } from './blueprintSchema';
import { HOMEFEED_OPENING_SCENE_RULE } from '../homefeedR16Rules';

export interface BlueprintPromptInput {
  readonly keyword: string;
  /** 'homefeed' | 'seo' | 'custom' | 'mate' | 'business' — affects the reader-situation framing only. */
  readonly mode: string;
  readonly material: string;
  /** Optional cap on how much material to include (chars). */
  readonly materialMaxChars?: number;
  /**
   * [2026-09-05] User-confirmed title (keyword-as-title / manual override). When set, the angle
   * must be the question THIS title promises to answer — the model must not invent a new angle
   * from the keyword, or the body ends up answering a different question than the locked title.
   */
  readonly confirmedTitle?: string;
  readonly subjectHint?: string;
}

// [2026-10-13 심층 리서치 A1] 30,000 → 45,000 — materialBudget.blueprintMaxChars 와 같다.
const DEFAULT_MATERIAL_MAX_CHARS = 45_000;

function modeFraming(mode: string): string {
  if (mode === 'homefeed') {
    // [2026-12-09 R16] The first sentence of a homefeed post is the title's scene, not the reader's mood: the old wording
    // ("헷갈리는 것, 막힌 것") is where every saved post's "…헷갈리기 쉽다" opening came from.
    return `독자는 검색하지 않고 피드에서 이 글을 만난다. readerSituation 은 도입 첫 문장이 될 장면이다 — 자료에 실제로 있는 사건·숫자·당사자의 실제 발언 가운데 이 글의 제목이 앞세울 한 가지와, 그것이 나온 상황. 독자가 헷갈리는지·궁금해하는지 같은 독자의 기분은 적지 않는다. "피드에서 ○○를 보고"처럼 글을 만난 경로도 적지 않는다. (${HOMEFEED_OPENING_SCENE_RULE})`;
  }
  return '독자는 이 키워드를 검색해서 들어온다. readerSituation 은 그 검색을 하게 만든 상황(무엇을 몰라서, 무엇을 정하려고)이어야 한다.';
}

/**
 * Per-mode skeleton axes.
 *
 * One axis set used to reach all five modes: 정의·조건·절차·비용·비교·예외·확인처. Those are
 * information-lookup axes, and the 설계도 runs BEFORE the body call, so its skeleton wins on
 * ordering. Homefeed carries its own role list in prompts/homefeed/base.prompt and only three of
 * the seven overlapped (조건·예외·비교). The four that did not (정의·절차·비용·확인처) pull a feed
 * article toward a lookup article.
 * [2026-12-09 R16] Homefeed no longer asks for roles at all: each heading candidate carries one reversal or new fact,
 * in an order that follows the strongest scene, not the article's own order.
 *
 * Only homefeed branches here. business (PASTOR-5) and mate (정의/판단기준/단계/비교표) carry their
 * own body contracts and have the same mismatch, but that is unmeasured — they keep the default
 * until there is evidence rather than being changed blind.
 */
function skeletonShape(mode: string): string {
  const L = BLUEPRINT_LIMITS;
  if (mode === 'homefeed') {
    return `소제목 후보 3~5개(각 15~${L.headingMaxChars}자, 그 대목의 반전이나 새 사실이 담긴 문장 한 줄. "3년의 공백" 같은 명사 딱지·목차 라벨은 쓰지 않는다)`;
  }
  return `소제목 후보 ${L.skeletonMin}~${L.skeletonMax}개(각 ${L.headingMaxChars}자 이내, 명사구 또는 짧은 질문형)`;
}

function skeletonAxes(mode: string): string {
  if (mode === 'homefeed') {
    return '반전 또는 새 사실을 하나씩 맡는다. 기사 순서나 시간순이 아니라 가장 센 장면에서 시작해 한 줄기로 이어지게 늘어놓는다. 정의나 용어 설명으로 한 칸을 쓰지 않는다.';
  }
  return '질의 축(정의·조건·절차·비용·비교·예외·확인처)을 하나씩 맡는다.';
}

export function buildBlueprintPrompt(input: BlueprintPromptInput): string {
  const keyword = String(input.keyword || '').trim();
  const confirmedTitle = String(input.confirmedTitle || '').trim();
  const max = Math.max(1_000, Math.floor(input.materialMaxChars ?? DEFAULT_MATERIAL_MAX_CHARS));
  const material = String(input.material || '').slice(0, max);
  const L = BLUEPRINT_LIMITS;
  const subject = confirmedTitle
    ? `확정 제목 "${confirmedTitle}"`
    : `키워드 "${keyword}"`;
  const angleRule = confirmedTitle
    ? `- angle: 확정 제목이 독자에게 답하겠다고 약속한 질문 하나(${L.angleMaxChars}자 이내). 제목과 다른 각도를 새로 만들지 않는다.`
    : input.mode === 'homefeed'
      ? `- angle: 한 사람 또는 한 사건을 따라가며 마지막에 답할 질문 하나(${L.angleMaxChars}자 이내). 키워드에 답하는 구체적인 사례를 고른다. 별개의 질문을 '그리고'로 묶지 않는다. 전원 소개나 비교를 명시한 경우에만 전체 대상을 다룬다.`
    : `- angle: 이 글이 답할 질문 하나(${L.angleMaxChars}자 이내). 키워드를 검색한 사람이 실제로 묻는 것.`;
  const formNote = input.mode === 'homefeed' ? ' 작성자 의견 문단과 끝 질문은 글의 형식이므로 제외 주제로 적지 않는다.' : '';
  const scenePlan = input.mode === 'homefeed' && !confirmedTitle
    ? [
      ...(input.subjectHint && /^[가-힣]{2}$/.test(input.subjectHint) && material.includes(input.subjectHint)
        ? [`- 중심 인물 후보 “${input.subjectHint}”의 확인된 장면을 우선 검토한다. 이 인물을 언급한 참고 제목은 사실의 근거가 아니다.`] : []),
      '- 인물 기사라면 인물 소개로 끝내지 않는다. 본인의 말이나 선택, 상대의 실제 반응과 그 뒤의 변화까지 연결되는 사례를 고른다. 이 장면에 개입하지 않은 인물의 별도 프로필은 빼고, 마지막에 쓸 새로운 사실도 facts에 확보한다. 자료에 없는 뒷이야기는 만들지 않는다.',
      '- 인물·방송 기사라면 키워드는 주인공을 찾는 단서다. 직업과 준비 기간은 한 대목에 묶고, 본인이 밝힌 말과 같은 회차에서 실제로 한 행동을 이어서 배치한다.',
      '- 당사자의 행동과 그에 이어진 상대의 선택·결과는 한 장면이다. 누가 누구를 택했는지, 몇 표를 받았는지와 엇갈린 결과까지 자료에 있으면 facts와 skeleton에 담는다. 검색어와 표현이 다르다는 이유로 이 장면을 offTopic에 넣지 않는다. 다른 회차나 무관한 인물은 섞지 않는다.',
    ] : [];
  const offTopicRule = confirmedTitle
    ? `- offTopic: 자료에 있지만 확정 제목의 질문에 답하지 않아 본문에서 빼야 할 주제를 최대 ${L.offTopicMax}개(각 한 줄). 관련 단어가 같아도 질문에 답하지 않으면 여기에 적는다.${formNote} 없으면 빈 배열.`
    : `- offTopic: 자료에 있지만 이 키워드의 질문과 무관해 본문에서 빼야 할 주제를 최대 ${L.offTopicMax}개(각 한 줄).${formNote} 없으면 빈 배열.`;
  return [
    `아래 [자료]를 읽고, ${subject} 로 쓸 블로그 글의 설계도를 JSON 하나로만 출력한다. 설명·마크다운·코드펜스 금지.`,
    '',
    '[규칙]',
    angleRule,
    `- readerSituation: 독자의 구체 상황 1문장(${L.readerSituationMaxChars}자 이내). ${modeFraming(input.mode)}`,
    `- quotes: 자료 안에 있는 당사자 발언을 최대 ${L.quotesMax}개. text 는 자료 원문을 한 글자도 바꾸지 않고 그대로 옮긴다(따옴표는 뺀다). speaker 는 자료가 밝힌 발언자, 없으면 빈 문자열. 발언이 없으면 빈 배열.`,
    `- facts: 이 글에 쓸 핵심 사실 최대 ${L.factsMax}개. claim 은 짧게 정리한 사실, snippet 은 그 사실이 적힌 자료 원문 발췌(${L.snippetMinChars}~${L.snippetMaxChars}자, 그대로 복사). 수치·날짜·금액은 snippet 에 있는 것만.`,
    `- skeleton: ${skeletonShape(input.mode)}. 서로 다른 ${skeletonAxes(input.mode)}`,
    offTopicRule,
    ...scenePlan,
    // [SPEC-EVENT-RETRIEVAL-2026] 자료가 여러 사건을 담고 있을 때 어느 것이 중심인지 모델만 안다.
    //   판정은 코드가 하되(eventCohesion), 누가·언제인지는 여기서 받는다.
    `- centralEvent: 이 자료들이 말하는 **중심 사건 하나**의 서명. people 은 그 사건의 등장 인물 최대 ${L.centralPeopleMax}명, dates 는 사건 날짜 최대 ${L.centralDatesMax}개, eventType 은 무슨 일이었는지 한 마디(${L.centralEventTypeMaxChars}자 이내). 자료에 여러 사건이 섞여 있으면 **키워드의 질문에 답하는 사건**을 고른다. 자료에 있는 이름·날짜만 적는다.`,
    '- 자료에 없는 사실·수치·발언을 만들지 않는다. 모르면 비운다.',
    '',
    '[출력 형식]',
    '{"angle":"…","readerSituation":"…","quotes":[{"text":"…","speaker":"…"}],"facts":[{"claim":"…","snippet":"…"}],"skeleton":["…"],"offTopic":["…"],"centralEvent":{"people":["…"],"dates":["…"],"eventType":"…"}}',
    '',
    '[자료]',
    material,
  ].join('\n');
}
