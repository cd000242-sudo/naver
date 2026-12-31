/**
 * What makes a shopping post read as a machine's, found by code (2026-12-29, owner: "쇼핑커넥트는 글이 좀 ai티가 많이나고").
 *
 * The published boots post was worse than its own draft. The desk had been told to turn relayed words into plain statements and to
 * soften what one buyer said, so "she wanted a second pair, she says" became a fact about a stranger's wishes, every flaw ended in
 * "it may feel ...", and facts came with the place they were read ("the photo on the scale shows 255 g"). A person choosing for a friend
 * says none of that. The same four habits are handed to the desk as lines, and deskPatch.ts refuses changes that add them.
 */

/** Burns, washing and prices keep their careful wording: there a softer or a harder line costs the buyer something. */
const CAREFUL = /뜨거|뜨겁|화상|다칠|다치|위험|세탁|건조기|값|가격|옵션|\d\s*(?:만\s*)?원/u;
/** Someone else's body or wishes told as if the writer knew them: "평소 270인 분도 270이 딱 맞아요", "신은 분은 … 사고 싶어 해요". */
const STRANGER = /평소\s*\d+[^\n]{0,24}(?:분|사람)(?:도|이)(?=\s)|(?<![가-힣])(?:산|사신|신은|신어\s*본|입은|입어\s*본|쓴|써\s*본|단|간|고른|주문한|키운|먹은|바꾼)\s*(?:분|사람)(?:은|이|도)(?=[\s,])/gu;
const RELAYED = /(?:대요|래요|답니다|다네요|다고\s*(?:해요|하네요|합니다))[\s.!~…ㅋㅎ]*$/u;
const SOURCE_TALK = /상품\s*설명|상세\s*(?:페이지|설명|그림|사진)|적혀\s*(?:있|져)|적힌|사진(?:에는|에선|에서는|을\s*보면)|(?:답한|응답한?)\s*(?:비율|사람)|후기(?:에는|에서는|를\s*보면)/u;
/** Weighing the material aloud: "the seller's side says", "opinions differ", "some only wrote what they expect". */
const WEIGHED = /(?:파는|판|산|신어\s*본|써\s*본|일해\s*본)\s*쪽|말이\s*(?:이렇게\s*|좀\s*)?갈(?:려|리|렸)|적은\s*글도|기대(?:만|로)\s*(?:적은|한)|무게를\s*(?:뒀|둬|두)|(?:예|경우|의견|말)도\s*(?:같이\s*|섞여\s*)?있/u;
/** "It may be ..." - not "you can fold it": ability is a fact. */
const HEDGE = /수도\s*있|(?:편할|좋을|보일|느껴질|들릴|딱딱할|피곤할|클|작을|약할|무거울|가벼울|답답할|생길|걸릴|아쉬울|[가-힣]스러울|[가-힣]로울)\s*수\s*있|(?:편|것|쪽)(?:으로|처럼)\s*(?:보여|보입|느껴)/u;
const PRETENDED = /점수를?[^\n]{0,10}(?:줬|주고|줘요|줍니다)|점수(?:예요|입니다)|합격(?:이|입)|제일\s*걸(?:렸|려)|걸(?:리는|린)\s*건|마음이\s*(?:기울|정해)|고민은\s*여기서/u;
/** "51,900 won may not be for both": it answers nothing, and readers took it for hiding the price (2026-12-31). */
const BLURRED_PRICE = /(?:값|가격)(?:은|이|이라고는|이라곤)?\s*(?:아닐\s*(?:수|지)|아닌지)/u;
/** "For this price let it pass": the writer pleading for the seller. */
const EXCUSED = /봐\s*(?:줘|줍|줄\s*(?:만|수)|주(?:자|고|게))|봐준다|눈감아\s*[줄주줘]|애교(?:예|죠|로|라고|입)/u;
/** The writer reporting how the material was handled ("these two cases cannot be used as size advice"): the reader asked nothing of the kind. */
const HANDLED = /(?:말|이야기|얘기)(?:을|를)\s*섞|(?:안내|길이|치수|크기|성질)로\s*(?:옮기기|옮길|옮겨|쓰기)|한데\s*묶으면|붙일\s*(?:말|이야기)(?:은|는)\s*아니|기록만으로|그건\s*[가-힣 ]{1,12}\s(?:이야기|얘기)(?:예요|고요|죠|입니다)/u;
/** The name as the store lists it - a tag in brackets or a model code - where a person would say the short name. */
const STORE_NAME = /\[[^\]\n]{1,14}\]\s*[가-힣A-Z]|(?<![A-Za-z0-9])(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z]{2})[A-Z0-9]{8,}(?![A-Za-z0-9])/u;
/** One buyer's episode, announced as such: the most human part of the post. */
const STORY = /(?:산|사신|쓰는|쓴|입은|신은)\s*(?:분|사람)\s*(?:이야기|얘기)/u;

const SOURCE_TALK_KEPT = 1;
const WEIGHED_KEPT = 2;
const HEDGES_KEPT = 2;
const LINES_SHOWN = 6;

const linesOf = (text: string): string[] => String(text || '').split('\n').map((line) => line.trim()).filter((line) => line && !/^[#|]/u.test(line));
const shown = (lines: readonly string[]): string => lines.slice(0, LINES_SHOWN).map((line) => `"${line.slice(0, 44)}"`).join(', ');
const isStranger = (line: string): boolean => (line.match(STRANGER) ?? []).length > 0 && !RELAYED.test(line) && !STORY.test(line);
const isSourceTalk = (line: string): boolean => SOURCE_TALK.test(line) && !CAREFUL.test(line);
const isWeighed = (line: string): boolean => WEIGHED.test(line);
const isStoreName = (line: string): boolean => STORE_NAME.test(line);
const isHandled = (line: string): boolean => HANDLED.test(line);
const isHedge = (line: string): boolean => HEDGE.test(line) && !CAREFUL.test(line);
const count = (text: string, test: (line: string) => boolean): number => linesOf(text).filter(test).length;

/** The article without the block that tells one buyer's episode: its "~대요" is the story's own voice, not a reading of reviews. */
export const withoutStory = (article: string): string => String(article || '').split(/\n\s*\n/u).map((block) => {
  const lines = block.split('\n');
  const from = lines.findIndex((line) => STORY.test(line));
  return from < 0 ? block : lines.filter((line, at) => at < from || !RELAYED.test(line.trim())).join('\n');
}).join('\n\n');

export function findShopTells(article: string): string[] {
  const lines = linesOf(article);
  const strangers = lines.filter(isStranger);
  const sources = lines.filter(isSourceTalk);
  const weighed = lines.filter(isWeighed);
  const hedges = lines.filter(isHedge);
  const pretended = lines.filter((line) => PRETENDED.test(line));
  const blurred = lines.filter((line) => BLURRED_PRICE.test(line));
  const excused = lines.filter((line) => EXCUSED.test(line));
  const handled = lines.filter(isHandled);
  const storeNames = lines.filter(isStoreName);
  return [
    ...(blurred.length > 0 ? [`값을 흐리는 줄이다. 자료에 셈해 둔 두 개 값으로 고치거나 그 줄을 뺀다(군더더기): ${shown(blurred)}`] : []),
    ...(excused.length > 0 ? [`흠을 대신 변명해 주는 줄이다. 그 말을 떼고 흠과 어떻게 하면 되는지만 남긴다(말맛): ${shown(excused)}`] : []),
    ...(storeNames.length > 0 ? [`상품 이름을 가게에 적힌 꼴 그대로 옮긴 줄이다. 괄호 꼬리표와 모델 번호를 떼고 사람이 부르는 짧은 이름으로 고친다(말맛): ${shown(storeNames)}`] : []),
    ...(handled.length > 0 ? [`자료를 어떻게 다뤘는지 말하는 줄이다. 읽는 사람은 알 필요가 없다. 그 말을 떼고, 옵션 이름을 붙인 사실만 남긴다(말맛): ${shown(handled)}`] : []),
    ...(strangers.length > 0 ? [`남의 몸과 마음을 본 것처럼 적은 줄이 ${strangers.length}개다. 물건을 주어로 바꿔 말한다("칼발이든 발볼 넓은 발이든 265면 맞아요")(말맛): ${shown(strangers)}`] : []),
    ...(sources.length > SOURCE_TALK_KEPT ? [`어디에 적혀 있는지 알리는 줄이 ${sources.length}개다. 서로 다른 말을 견주는 곳 하나만 두고, 나머지는 그 말을 떼고 사실만 바로 말한다("한 짝에 260g쯤 해요")(말맛): ${shown(sources)}`] : []),
    ...(weighed.length > WEIGHED_KEPT ? [`자료를 읽은 티가 나는 줄이 ${weighed.length}개다. 후기를 놓고 견주는 말은 제일 중요한 곳 하나만 두고, 나머지는 결론만 물건 이야기로 바로 말한다("폭신한 바닥은 아니에요")(말맛): ${shown(weighed)}`] : []),
    ...(hedges.length > HEDGES_KEPT ? [`흐리는 말이 ${hedges.length}개다. 여럿이 말한 것이면 그냥 그렇다고 하고, 한 사람 말이면 "~대요"로 짧게 말한다("바닥이 좀 딱딱하대요")(말맛): ${shown(hedges)}`] : []),
    ...(pretended.length > 0 ? [`고른 척, 점수 매기는 척하는 줄이다. 그 말은 떼고 물건 이야기만 남긴다(말맛): ${shown(pretended)}`] : []),
  ];
}

/** A vague "it may feel ..." said plainly as one buyer's word: the one case in which a relayed line may be added for its sound. */
export const plainerThan = (find: string, replace: string): boolean => count(replace, isHedge) < count(find, isHedge);

/** Why a change makes a shopping post sound more like a machine, or ''. */
export function shopEditProblem(find: string, replace: string): string {
  if ((STORY.test(find) && !STORY.test(replace)) || count(replace, isStranger) > count(find, isStranger)) return '산 사람 이야기를 남의 속을 아는 말로 바꿈';
  if (count(replace, isSourceTalk) > count(find, isSourceTalk)) return '어디에 적혀 있는지 알리는 줄이 늘어남';
  if (count(replace, isStoreName) > count(find, isStoreName)) return '가게에 적힌 이름을 그대로 넣음';
  return count(replace, isWeighed) > count(find, isWeighed) || count(replace, isHandled) > count(find, isHandled) ? '자료를 읽은 티가 늘어남' : '';
}
