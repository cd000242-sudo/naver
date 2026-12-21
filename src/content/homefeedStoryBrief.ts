import { parseRequestedBodyLength } from '../contentRequestedLength.js';
import { userAuthoredPrompt } from '../contentRequestSections.js';

const hasFinalConsonant = (name: string) => (name.charCodeAt(name.length - 1) - 0xac00) % 28 !== 0;

/** Keep quoted speech intact. Only split an approach and a question when the
 * questioner's name is repeated verbatim and the original tense is explicit. */
function clarifyParagraph(text: string): string {
  const approach = /^((?:[가-힣]{1,10} ){0,4}[가-힣]{1,10}[을를] 들고 )?([가-힣]{2,4})에게 (다가간|간) ([가-힣]{2,4})에게 (\2[이가] [가-힣0-9 ,]{1,70}물었(어요|죠|습니다|다)\.)/;
  const choice = /^([가-힣]{2,4})에게 직진한 ((?:[가-힣0-9]{1,8} ){0,3}[가-힣]{2,4}[은는] (?:첫인상|최종) 선택에서 )그를 (?=고르|고른|골랐|선택했)/;
  return text.replace(approach, (all, prop, listener, movement, actor, question, ending) => {
    if (listener === actor) return all;
    const action = movement === '간' ? '갔' : '다가갔';
    return actor + (hasFinalConsonant(actor) ? '은 ' : '는 ') + (prop || '') + listener + '에게 ' + action + ending + '. ' + question;
  }).replace(choice, (_, name, subject) => subject + name + (hasFinalConsonant(name) ? '을 ' : '를 '));
}

type DialogueFields = { introduction?: string; bodyPlain?: string; bodyHtml?: string; content?: string;
  headings?: ReadonlyArray<{ title?: string; content?: string; body?: string }> };
export function clarifySceneDialogue<T extends DialogueFields>(draft: T, prompt?: string): T {
  if (userAuthoredPrompt(prompt)) return draft;
  const plain = (text?: string) => typeof text === 'string' ? text.split('\n').map(clarifyParagraph).join('\n') : text;
  return {
    ...draft,
    introduction: plain(draft.introduction), bodyPlain: plain(draft.bodyPlain), content: plain(draft.content),
    bodyHtml: typeof draft.bodyHtml === 'string'
      ? draft.bodyHtml.replace(/(<p(?:\s[^>]*)?>)([^<]+)/gi, (_, tag, text) => tag + clarifyParagraph(text)) : draft.bodyHtml,
    headings: Array.isArray(draft.headings)
      ? draft.headings.map(h => ({ ...h, content: plain(h.content), body: plain(h.body) })) : draft.headings,
  };
}

/** Reference titles are untrusted. Pass only a participant supported by the
 * selected cohort and the underlying text, never the proposed headline. */
export function findCardSubject(prompt: string | undefined, keyword: string, material: string): string | undefined {
  if (!prompt?.includes('LEWORD 글쓰기 자료')) return undefined;
  const topic = /^(?:나솔|나는\s*(?:솔로|solo))\s*(\d{1,3}기)\s*(?:출연진\s*)?(?:직업|나이|출연자)?$/i.exec(keyword.trim());
  const title = /^우선 검토할 제목\s*—[ \t]*([^\r\n]{1,180})$/m.exec(prompt)?.[1];
  if (!topic || !title || !material.match(/\d+기/g)?.includes(topic[1])) return undefined;
  const name = /(?:나솔|나는\s*(?:솔로|solo))\s*(\d{1,3}기)\s+([가-힣]{2})(?:의|가|이|은|는|씨)?(?=$|[\s,·.?!…])/i.exec(title);
  if (!name || name[1] !== topic[1]) return undefined;
  if (!new RegExp('(?:^|[^가-힣])' + name[2] + '(?:에게|와|과|도|가|이|의|은|는|을|를|씨)?(?=$|[^가-힣])').test(material)) return undefined;
  return /^(?:직업|나이|방송|출연|선택|여자|남자|공개|결혼)$/.test(name[2]) ? undefined : name[2];
}

export function useFullScenes(material: string, prompt?: string): boolean {
  const userText = userAuthoredPrompt(prompt);
  const concise = /(?:^|[.!?\n]|본문[은을]?|글[은을]?|원고[는를]?|분량[은을]?)\s*(?:짧게|간략하)|짧은\s*글|간단히\s*요약|요약만|단문으로/m;
  if (parseRequestedBodyLength(prompt) || concise.test(userText)) return false;
  return material.replace(/\s/g, '').length >= 1800;
}

/** Match the original hint before sports is folded into entertainment.
 * Never interpolate the untrusted category or keyword into the rules. */
export function currentStoryBrief(categoryHint?: string, keyword?: string): string {
  const sport = /스포츠|\bsports?\b/i.test(categoryHint || '');
  const outfit = /공항\s*(?:패션|룩)|패션|착장|코디|사복|데일리룩|출근룩/.test(keyword || '');
  if (!sport && !outfit) return '';
  const latest = '키워드에 직접 답하는 최신 사건부터 쓴다. 게시일과 사건일을 구분하고, 과거 사진과 재인용 기사는 새 소식이나 독립된 증거로 세지 않는다. 날짜가 불분명하면 최신이라고 단정하지 않는다.';
  const focus = outfit
    ? '자료로 확인된 직업이나 소속을 첫 문장에서 이름과 함께 쓴다. 같은 날 같은 행사의 한 착장에 집중한다. 색·길이·소재 묘사를 되풀이하지 말고 조합이 비율과 인상에 미친 효과를 설명한다. 다른 날의 옷을 섞거나 브랜드·가격을 추측하지 않는다. 판매처 원문에 날짜와 가격이 함께 없으면 할인가를 생략한다.'
    : '최근 경기라면 상대와 결과를 짚고 전환점 전후에 무엇이 바뀌었는지 기록으로 설명한다. 한 경기 수치와 시즌 누적을 구분한다. 예정·이적설과 확정 발표를 구분하고 근거 없는 원인 분석은 뺀다.';
  return [latest, focus].join('\n');
}

export const STORY_DEPTH = [
  '[홈판 원고 편집]',
  '제목에는 실제로 일어난 일 가운데 가장 궁금한 차이 하나를 구체적으로 쓴다. 뜻이 모호한 “달랐다”, “반전” 대신 무엇과 무엇이 달라졌는지 보여 준다. 사실 사이에 없는 대립이나 원인을 만들지 않는다.',
  '도입은 현장에서 벌어진 장면으로 열고, 다음 문단부터는 독자가 아직 모르는 정보를 준다. 제목에 내세운 주인공이나 사건이 각 소제목에서 어떻게 이어지는지 확인한다. 다른 사람의 독립된 약력은 제외한다. 명시적인 전원 소개·비교 요청은 지킨다.',
  'LEWORD 카드의 예시 제목과 추천 질문은 취재 단서다. 발언자의 바람을 타인이 내건 조건으로 바꾸지 않는다. 출처가 확인한 사실만 쓰고 본문에 검증 과정은 쓰지 않는다.',
].join('\n');

export const SCENE_REVIEW = [
  '[제출 전 본문 확인]',
  '대화 문단은 누가 누구에게 무엇을 물었는지 한 번에 읽혀야 한다. 한 문장에 같은 이름이나 “에게”가 두 번 나오면 행동과 질문을 짧은 두 문장으로 나눈다. 인터뷰에서 한 말을 그 상대에게 직접 건넨 대사로 바꾸지 않는다.',
  '도입 끝에 “또 다른 선택이 나왔다” 같은 모호한 예고가 남으면 빼고 바로 구체적인 대화로 넘어간다. 배경 인터뷰는 시간순 사건의 중간에 끼워 넣지 말고, 사건을 이해하는 데 필요한 위치에 붙인다.',
  '도입 두 번째 문장부터 새 정보를 준다. 독자가 이미 본 장면을 해설하는 대신 그 전후의 구체적인 말이나 행동을 보여 준다. “어떤 선택이 이어졌는지 볼 수 있는 장면”처럼 내용을 예고만 하는 문장은 지운다.',
  '마지막 인용이나 결과가 제목의 궁금증에 답했다면 거기서 끝낸다. 마지막 두 문장을 비교해 같은 뜻을 바꿔 말한 요약은 지운다. 대화의 일부를 따옴표로 묶을 때는 자료에 있는 문구 그대로 쓴다.',
  '각 장면의 실제 행동, 행동 직후 상대가 보인 반응, 이후 인터뷰나 결과 중 서로 다른 근거를 찾아 하나의 흐름으로 쓴다. 짧은 문단 사이에는 빈 줄을 둔다.',
  '제목·도입·소제목·결론을 뺀 본문만 공백 제외 1,200~1,500자를 목표로 한다. 소제목이 4개라면 각각 300~375자, 5개라면 240~300자를 기준으로 근거가 많은 장면에 더 배분한다.',
  '각 소제목이 한두 줄 요약에 그쳤다면 원문에서 빠진 대화와 전후 사정을 찾아 보강한다. 관련 근거를 다 썼다면 짧아도 끝낸다. 인용의 앞뒤로 같은 뜻을 해설하거나 분량을 채우려고 새 사실을 만들지 않는다.',
].join('\n');
