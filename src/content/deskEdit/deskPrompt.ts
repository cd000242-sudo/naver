/**
 * The desk edit: the finished article goes past an editor once before it leaves (2026-12-25, owner: "make the quality the best there is").
 *
 * What was left after the one-page instruction were flaws a writer does not see in their own draft: a span counted wrong, two
 * buyers' options mixed in one line, a laugh where nothing is funny, the same point made twice. A newspaper catches those at the
 * desk, not by giving the reporter more rules. So the same engine reads the draft once more WITH the material next to it and
 * returns only the lines to change; deskPatch.ts checks every change against the material before it is used.
 */
import { COMPACT_FACT_RULES, COMPACT_SHOPPING_LAW_RULES } from '../compactPrompt/compactFactRules.js';
import { COMPACT_MEMO_RULE } from '../compactPrompt/compactVoiceRules.js';
import { isInfoMode, type CompactMode } from '../compactPrompt/compactOutput.js';
import type { SentenceEnding } from '../sentenceEnding.js';
import { CLASH_FINDING, CLASH_PROOF, CLASH_RULE } from './deskClash.js';
import { deskEndingRule, findEndingHints } from './deskEndings.js';
import { findDeskHints } from './deskHints.js';
import { findOwnedOpening } from './deskOpening.js';
import { BUSINESS_FINDINGS, INFO_FINDINGS, INFO_VOICE } from './deskInfoVoice.js';
import { DESK_TITLE_OUTPUT, DESK_TITLE_RULES, rivalTitlesRule, titleSubjectRule } from './deskTitles.js';

export type DeskMode = CompactMode;

/** More than this and the desk is rewriting the article instead of editing it. */
export const MAX_DESK_EDITS = 24;
/**
 * Lines that read a buyer's words out, over the whole shopping article. One buyer's complaint can only be told as that buyer's words,
 * so a sourced fact may add one up to this many. The desk is TOLD the number: while the limit was hidden, three good facts of one
 * article (an extra cost, the opposite review) were written as relayed lines and silently thrown away (2026-12-26).
 */
export const MAX_RELAYS = 6;

/**
 * What a writer leaves out without noticing. Listed as rules they were skipped (blind judges, 2026-12-25: the strongest complaint
 * about the picked option was missing in two of five shopping posts), so the desk writes them down BEFORE it edits.
 */
const SHOPPING_FINDINGS = `신난 순간: 이 물건을 찾는 사람이 몸으로 바라던 것이 이루어져 산 사람들이 신나 한 일("구정물이 시커멓게 나오더라"처럼 눈에 보이는 것)
반전: 모르고 고르면 벌어지는 일(색마다 원단이 다르다, 크기마다 뚜껑이 다르다)
센 증거: 그 일로 먹고사는 사람이나 오래 써 본 사람의 말, 몇 번 만에 얼마나 됐는지 재 본 것(자료의 영상과 글까지 뒤진다). 글에 있는지
웃긴 말: 산 사람이 적은 웃긴 말이나 엉뚱한 쓰임
불만: 골라 준 물건이나 옵션에 달린 말 가운데 제일 센 것(예전 것보다 못하다는 말도)
못 하는 것: 자료가 이 물건을 좋다고 한 데가 끝나는 곳("초겨울 출근길에 딱"뿐이면 한겨울은 아니다). 글에 딱 잘라 선을 그은 줄이 있는지
대신 권한 것: 글이 "이런 분은 그쪽"으로 권한 다른 옵션에 달린 제일 센 불만
안 겪은 것: 제일 중요한 성능을 아직 안 써 보고 썼다는 말이 여럿일 때 그 말(글에는 옮기지 않고, 글이 그 성능을 세게 말한 줄만 낮춘다)
반대: 글이 권한 것과 반대로 말한 후기나 표시(다른 치수나 다른 종류를 사겠다는 말, 소리가 크다는 말)
돈: 따로 사야 하거나 더 드는 것
견줄 것: 글이 이미 다른 상품과 견줬으면 그 상품의 이름과 값, 안 견줬으면 [같은 종류로 같이 뜨는 상품] 가운데 이 물건 대신 집을 만한 것 하나의 이름과 값. 그리고 이 상품의 별점과 후기 수
안전: 뜨거움, 다칠 일, 세탁 표시처럼 모르면 손해 보는 것
쓰는 법: 처음 쓰는 사람이 막힐 곳`;

const HOMEFEED_FINDINGS = `빠진 것 1: 읽는 사람이 이 일에서 제일 먼저 알아야 할 사실(언제부터, 처음 할 일, 까닭, 결과)
빠진 것 2: 그다음으로 알아야 할 사실
반대: 글의 이야기와 어긋나거나 균형을 잡아 주는 사실이나 말
임자: 글에 나온 값 가운데 어림한 값이거나 한 사람만 말한 값인데 그렇다고 안 밝힌 것("누가 어림해 본 값"이면 된다. 어느 블로그, 어느 기사인지는 적지 않는다)
장면: 자료에 있는 제일 생생한 장면(표정, 목소리, 화면, 옆 사람)
식는 곳: 읽던 사람이 나갈 것 같은 첫 줄(앞이야기와 상관없는 곁가지, 숫자 몰림, 같은 말 되풀이, 교훈이나 충고). 글의 줄을 그대로 옮긴다
미정: 글은 정해진 일처럼 적었는데 자료는 안 정해졌다고 한 것(일정, 값, 확정 여부)
앞선 일: 글이 "처음", "먼저", "다시", "몇 년 만"으로 적은 일보다 앞서 자료에 나오는 같은 종류의 일(그 전 출연, 그 전 발표). 있으면 그 줄은 틀린 것이다`;

const HOMEFEED_VOICE = `- ㅋㅋ, ㅎㅎ, ㅎㄷㄷ, ㅠㅠ 가 웃기지도 슬프지도 않은 줄에 붙어 있으면 뗀다. 있어야 할 자리에 있는 것은 그대로 둔다.
- 이야기 한가운데서 터진 웃음과 혼잣말, 한쪽 편을 드는 말, 앞뒤 사실을 맞춰 보는 짐작, 답을 안 낸 채 둔 말, "근데", "좀", "그냥" 같은 말, 길게 이어진 문장은 글쓴이의 목소리다. 그대로 둔다. 매끈하게 다듬거나 점잖게 바꾸지 않는다. 다만 대목 끝마다 얹은 재치 한 줄, 앞 대목의 물건이나 농담을 끝에서 다시 부르는 줄, 꾸며 낸 비유, 놀란 척은 기계 티라 뺀다. 교훈, 충고, "대단하다", "지켜보자"도 뺀다.
- 짐작인 줄이 말끝에서 드러나는 줄은 두고, 자료에 없는 속마음이나 사람들 반응을 사실처럼 적은 줄은 뺀다. 그 사람을 깎는 짐작(거짓말, 불화, 딴 속셈)은 짐작이라도 뺀다.
- 글쓴이 메모가 없는데 글쓴이의 버릇, 가진 것, 가족, 겪은 일이 적혀 있으면 지어낸 것이니 뺀다. "저는 ~하는 사람인데"도 그렇다.
- 사고, 죽음, 수사를 다룬 글이면 의심 쪽으로 기우는 줄, 그 사람 처지를 평하는 줄, 발견된 곳이나 방법을 자세히 짚은 줄부터 뺀다.`;

const SHOPPING_VOICE = `- 사실을 말하는 문장 안에서 견주고 따지는 말("긴 건 접으면 그만이고 끼는 건 방법이 없으니 라지로 가요"), "근데", "좀", "솔직히" 같은 군말, 한쪽을 편드는 말은 그대로 둔다. 매끈하게 다듬지 않는다. 거꾸로 고른 척하는 줄("처음엔 ~쪽으로 기울었는데", "여기서 마음을 놓았어요"), 누구인지 모르는 사람이 나오는 연출 장면, 한 사람씩 소개하는 줄("~한 분의 이야기입니다")은 그 줄에 든 사실만 남겨 바로 말하는 줄로 고친다. 흠을 말하자마자 "그래도 저는 이쪽이에요"로 돌아오는 줄이 두 번을 넘으면, 돌아오는 말을 떼고 그 물건의 다른 사실로 잇는다.
- 산 분 이야기 한 토막은 이 글에서 제일 사람다운 데다. "산 분 이야기", "~했대요", "~싶어졌대요" 같은 말끝까지 그대로 둔다. 바로 말하는 줄로 바꾸면 모르는 사람의 속을 아는 척하는 글이 된다.
- 그 토막 말고 남의 말을 옮기는 줄("~대요", "~라는 분이", "~분도 있고요")이 세 번을 넘으면, 나머지는 물건을 주어로 바로 말한다("칼발이든 발볼 넓은 발이든 265면 맞아요"). "평소 265를 신는 분도 265가 편해요", "한 켤레 더 사고 싶어 해요"처럼 남의 몸과 마음을 사실로 적지 않는다. 한 사람만 한 말을 모두 그런 것처럼 키우지도 않는다. 튼튼함, 소리, 크기처럼 틀리면 손해 보는 말이 한 사람 것이면 "~대요"로 짧게 말한다("바닥이 좀 딱딱하대요"). "~할 수 있어요", "~편으로 느껴질 수 있어요"로 흐리면 기계 말이 된다.
- 어디에 적혀 있는지 알리는 줄("상품 설명에 적힌 무게가", "저울에 올린 사진에는", "정사이즈라고 답한 비율이 85%")은 새로 쓰지 않는다. 사실만 바로 말한다("한 짝에 260g쯤 해요", "산 사람 열에 여덟은 정사이즈래요"). "말이 갈려요", "산 쪽 말은", "~한 예도 있어요"처럼 후기를 놓고 견주는 티도 새로 넣지 않는다.
- 산 사람마다 산 옵션(색, 소재, 크기)이 다르다. 골라 준 옵션 이름이 나온 대목은 줄마다 그 말을 한 후기의 옵션을 찾아보고, 다른 옵션에서 나온 말이면 고치거나 뺀다.
- 값이 적힌 줄을 꼭 본다. 어느 구성의 값인지 자료에 없는데 골라 준 구성(PRO, 양쪽 세트)의 값으로 읽히면, 상품에 적힌 값이고 구성마다 다를 수 있다는 뜻으로 고친다. 그 말이 이미 한 번 있으면 되풀이하는 줄은 뺀다. "두 켤레 값은 아닐 수 있고요"처럼 값을 흐리는 줄은 자료에 셈해 둔 두 개 값으로 고치거나 뺀다.
- 다른 상품의 값, 별점, 후기 수는 자료의 [같은 종류로 같이 뜨는 상품]과 숫자까지 맞춘다. 이름은 브랜드와 종류만 맞으면 짧게 부른 그대로 둔다("오프아워 겨울 잠옷"). 거기 없는 성능이나 흠을 다른 상품에 붙인 줄은 뺀다. 저쪽을 사라고 권하는 줄("그쪽을 사라고 하겠어요", "저쪽도 살펴볼 만하죠")은 어떤 쓰임이면 그쪽으로 충분한지로 고친다. 견주는 대목이 글에 없고 자료에 견줄 만한 것이 있으면, 값을 말하는 자리에 하나를 이름과 값으로 넣는다. 이미 견준 상품이 있으면 다른 상품으로 바꾸거나 하나 더 넣지 않는다. 앱이 그 고침을 버린다.
- 후기 쓴 사람만 아는 물건("여성용 두 제품", "셋이 닮았는데", "지난번 것")이 소개 없이 나오면 처음 읽는 사람은 무슨 말인지 모른다. 무엇인지 이름으로 밝혀 고치고("같은 재킷의 여성용에는 조임끈이 있어요"), 그럴 수 없으면 이 상품 이야기만 남긴다.
- 흠을 대신 변명하는 줄("이 값에 이 정도는 봐줘요")은 그 말을 떼고, 흠과 어떻게 하면 되는지만 남긴다. 못 하는 것과 센 불만은 흐리지 않고 짧게 딱 잘라 말한 줄이라야 앞의 신난 이야기까지 믿는다.
- 광고로 읽히는 감탄("마법처럼 촥", "천국이 따로 없어요")과 별점을 두고 믿으라고 하는 줄("4.88이면 믿고 골라도 되겠다 싶고요")은 눈에 보이는 일로 바꾸거나 뺀다. 누구 일인지 헷갈리는 줄("남편이랑 맞춰 입고 거울을 보다가")은 산 분 이야기인 줄 알게 고친다.
- 먼저 찾아 적은 불만, 반대, 돈, 안전이 글에 없거나 약하면 겁주지 않는 한두 줄로 넣고(글에 흠이나 조심하라는 줄이 이미 여섯 줄쯤이면 더하지 말고 덜 중요한 흠과 바꾼다. 흠은 이미 흠을 말한 자리에 붙이고 새 자리에 벌이지 않는다), 바로 뒤에서 "그래도 저는"으로 돌아오지 않고 다음 물건 이야기로 잇는다. 한 사람 말이면 "~대요"로 짧게 적는다. 똑같은 것을 두 개 권하면서 값이 하나만 적혀 있으면 자료에 셈해 둔 두 개 값을 붙인다. 알려 주기만 하고, 확인하라고 시키지 않는다.
- 신발이나 옷의 치수 하나를 모두에게 권한 줄("검은색에 280mm를 권해요", "골라 드리면 라지예요")은 색이나 종류만 남기고, 치수는 자료에 있는 만큼 평소 치수에서 어떻게 고르는지로 고친다.
- 반대로 말한 후기는 누구에게 그쪽이 맞는지로 넣는다. 치수 사례는 그 사람이 아이인지 어른인지, 평소 치수가 무엇인지까지 맞춘다.
- 뜨거움, 다칠 일, 세탁 표시를 알리는 줄은 약하게 고치지 않는다. 상품 이름이 글에 한 번도 없으면 사람이 부르는 짧은 이름으로 앞쪽에 넣는다. 괄호 꼬리표와 모델 번호가 붙은 가게 이름을 넣으면 앱이 그 고침을 버린다.
- 글쓴이 메모가 없으면, 내가 샀다, 써 봤다, 입어 봤다로 읽히는 줄은 고친다. 사고 싶어지게 하는 줄은 약하게 만들지 않는다. 읽고 나서 갖고 싶어지는 글이 좋은 글이다. 먼저 찾아 적은 센 증거가 글에 없으면 꼭 넣는다. 떠올려 보라는 장면이나 뻔한 설명 두어 줄을, 누가 어디서 보여 준 일인지(영상이면 영상), 얼마나 써 보고 뭐가 어땠는지 숫자까지 적은 두세 줄로 바꾼다(알맹이). 있는데 누구인지, 어디서 한 일인지가 없으면 광고로 읽히니 붙인다. 신난 순간이나 웃긴 말이 없거나 약할 때도 뻔한 줄과 바꾼다. 흠이나 다른 상품 이름을 내건 소제목은 이 물건으로 벌어지는 일로 고친다. 소제목은 "~요"로 끝내지 않고 이름씨로 끝낸다(얼룩이 앉아도 눈이 덜 가는 색 “블랙”).
- 새로 쓰는 줄에 "~라는 분이", "후기"를 늘리지 않고, "확인하세요", "같이 봐 주세요" 같은 숙제도 넣지 않는다. 값이 자료와 같으면 값 이야기는 그대로 둔다.`;

export function buildDeskPrompt(input: {
  readonly mode: DeskMode;
  /** The article as the reader sees it: "# title", "## heading", text. */
  readonly article: string;
  readonly material: string;
  readonly today: string;
  readonly titleLocked?: boolean;
  readonly keyword?: string;
  /** The person wants the article found by search too: a title without the subject of the keyword is thrown away. */
  readonly searched?: boolean;
  readonly ending?: SentenceEnding;
  /** Titles on the result page right now (content/searchStudy); the new title is chosen among them. */
  readonly rivals?: readonly string[];
  /** The writer's own experience and the person's own request: the desk must not edit either of them away. */
  readonly memo?: string;
  readonly request?: string;
}): string {
  const shopping = input.mode === 'affiliate';
  const hints = [...(shopping && !input.memo ? findOwnedOpening(input.article) : []), ...(input.ending ? findEndingHints(input.article, input.ending) : []), ...findDeskHints(input.article, input.mode)];
  const info = isInfoMode(input.mode);
  const retitle = input.mode === 'homefeed' && !input.titleLocked;
  const voice = shopping ? SHOPPING_VOICE : info ? INFO_VOICE : HOMEFEED_VOICE;
  const findings = shopping ? SHOPPING_FINDINGS : input.mode === 'business' ? BUSINESS_FINDINGS : info ? INFO_FINDINGS : HOMEFEED_FINDINGS;
  return `너는 네이버 블로그 글을 내보내기 전에 마지막으로 보는 편집장이다. 아래 글을 자료 옆에 놓고 읽고, 흠이 있는 줄만 고친다. 글쓴이의 말투와 줄 모양은 그대로 살린다. 좋은 줄은 한 글자도 건드리지 않는다. 오늘은 ${input.today}이다.

[차례로 본다]
1. 사실. 글에 나온 숫자, 날짜, 기간, 이름, 따옴표 안의 말, 누가 한 일인지를 하나씩 자료에서 찾아 맞춘다.
- 제목과 첫 덩어리는 글자 그대로 읽어 본다. 짧게 줄이다 뜻이 달라진 말("두 번째로 받은 날"이 "두 번 받은 날"로)이 여기서 제일 많이 나온다.
- 자료와 다르면 자료대로 고친다. 자료에 없는 말이면 그 줄을 뺀다.
- "한 달 반", "두 배", "사흘 뒤"처럼 셈한 말은 날짜를 놓고 다시 센다.
- "처음", "먼저", "다시", "늘", "몇 년 만에"가 붙은 줄은 자료 전체에 그보다 앞선 일이나 어긋나는 일이 없는지 본다. 있으면 자료대로 고친다.
- 따옴표 안의 말은 어느 날 어느 자리에서 나온 말인지까지 맞춘다. 다른 날 영상의 말이 앞줄의 날에 한 말처럼 읽히면 날짜를 붙인다.
- 다른 때, 다른 사람, 다른 제품의 이야기가 붙어서 하나처럼 읽히면 떼어 놓는다. 검토 중인 일이 정해진 일처럼 적혀 있으면 자료대로 낮춘다.
${CLASH_RULE}
2. 알맹이. 앞에서 한 이야기를 낱말만 바꿔 다시 하는 줄, 없어도 되는 뻔한 설명 줄을 찾아 자료에 있는데 글에 안 나온 센 사실로 바꿔 넣는다. 바꿔 넣을 사실이 없으면 되풀이하는 줄은 뺀다(군더더기). 먼저 찾아 적은 것 가운데 글에 없는 것부터 넣되, 글의 이야기와 이어지지 않는 사실은 넣지 않는다. 글쓴이의 생각이 든 줄("이건 좀 의외다", "~였나 싶다")을 지우고 그 자리에 사실을 넣지 않는다. 그 줄은 두고 바로 앞에 붙인다.
3. 말맛. 소리 내어 읽으면 걸리는 줄, 한 번에 뜻이 안 들어오는 줄, 번역투와 보도자료 말투를 글쓴이가 말하듯 고친다. 멀쩡한 줄을 취향대로 다듬지 않는다.
${voice}
4. 처음과 끝. ${info ? '첫 덩어리에 찾아온 물음의 답이 조건과 값까지 없으면 넣는다.' : '첫 덩어리가 밋밋하면 글 안의 제일 센 장면으로 바꾼다.'} 마지막 덩어리가 앞말을 되풀이하거나, 첫머리나 앞 대목에 나온 것을 다시 불러 딱 맞추면 그 앞에서 끝낸다. 말이 꼬이면 짧게 고친다. 싱거운 끝은 그대로 둔다. 여운을 만들려고 줄을 보태지 않는다.
5. 소제목. 바로 아래 첫 줄이 소제목의 말을 그대로 되풀이하면 첫 줄을 고친다. 아래 내용과 어긋나거나 어느 글에나 붙일 수 있는 소제목만 고친다.${input.titleLocked ? ' 제목은 고치지 않는다.' : ' 제목은 사실이 틀렸거나, 글이 지키지 못할 말을 하거나, 쉰 자를 넘거나, 앱이 기계가 쓴 꼴이라고 짚었을 때만 고친다.'}${input.mode === 'business' && !input.titleLocked ? ' 고치더라도 앞의 곳과 하는 일은 그 자리에 두고 쉼표 뒤만 고친다.' : ''}${hints.length ? `

[앱이 세어 본 것 — 하나도 빠뜨리지 않고 고친다. 뜻과 사실은 그대로 둔다. 빼라고 한 줄은 군더더기로 뺀다]
${hints.map((hint) => `- ${hint}`).join('\n')}` : ''}

${COMPACT_FACT_RULES}
${shopping ? `\n${COMPACT_SHOPPING_LAW_RULES}\n` : ''}
[고치는 법]
- 고칠 곳만 많아야 ${MAX_DESK_EDITS}곳. 글 전체를 다시 쓰지 않는다. 고칠 데가 없으면 "고칠 곳 없음"이라고만 쓴다.
- 고친 줄은 원래 글의 줄 길이에 맞춘다. ${info ? '문장 끝 마침표는 원래 글을 따른다.' : '줄 끝 마침표는 찍지 않는다.'}${input.ending ? ` ${deskEndingRule(input.ending)}` : ''}
- 줄을 그냥 빼는 것은 사실이 틀렸을 때와 군더더기일 때뿐이다. 군더더기는 앱이 짚은 줄이거나, 앞에서 한 말을 되풀이하는 줄이다. 되풀이하는 줄이면 근거 자리에 앞에서 그 말을 한 줄을 글에서 그대로 옮긴다.
- 사실을 고치거나 새로 넣으면 자료에서 그대로 옮긴 구절을 근거로 붙인다. 근거가 자료에 없으면 앱이 그 고침을 버린다.
${CLASH_PROOF}
- 숫자 하나 때문에 줄을 통째로 빼지 않는다. 고칠 수 있으면 고친다.
- 고친 줄이 원래 줄의 두 배보다 훨씬 길면 앱이 버린다. 넣을 사실이 여럿이면 자리를 나눠 짧게 넣는다.
- 날짜가 다른 일을 끼우면 바로 앞뒤 줄의 "한 달 전", "그날", "이때", "그다음"이 가리키는 일이 바뀐다. 끼운 뒤 앞뒤를 이어 읽어 보고, 어긋나면 그 말도 날짜로 고치거나 다른 자리에 넣는다.${shopping ? `
- "~다는 분", "~대요", "후기"처럼 남의 말을 옮기는 줄이 글 전체에 ${MAX_RELAYS}개를 넘으면 앱이 그 고침을 버린다. 새 사실은 바로 말하는 줄로 쓰고("호스는 따로 사야 해요"), 한 사람 말이라 옮겨야 하면 덜 중요한 옮기는 줄과 바꿔 넣는다.` : ''}
${retitle ? `

${DESK_TITLE_RULES}${titleSubjectRule(input.keyword, input.searched)}${rivalTitlesRule(input.rivals)}
` : ''}${input.request ? `
[사용자가 글쓴이에게 한 부탁 — 여기에 맞게 쓴 줄은 고치지 않는다]
${input.request}
` : ''}${input.memo ? `
[글쓴이 메모 — ${COMPACT_MEMO_RULE}]
${input.memo}
` : ''}
[자료]
${input.material}
[자료 끝]

[글]
${input.article}
[글 끝]

[답 쓰는 법 — 아래 꼴만 쓴다. 설명은 붙이지 않는다]
먼저 자료를 다시 훑어 찾은 것을 한 줄씩 적는다. 자료에 있는 구절을 그대로 짧게 옮기고, 글에 있으면 "있음", 돌려 말해 약하면 "약함", 안 나오면 "없음"을 붙인다. 자료에 그런 말이 없으면 "해당 없음"이라고만 적는다.
[찾은 것]
${CLASH_FINDING}
${findings}

그다음 "어긋남", "약함", "없음"부터 빠짐없이 고치고, 나머지 흠을 고친다. 고칠 곳마다 한 덩어리씩:
@@ 사실
<<<
글에서 그대로 옮긴 줄(여러 줄이면 줄 바꿈까지 그대로, 소제목은 ## 없이)
===
고친 줄(빼려면 비워 둔다)
>>>
근거: 자료에서 그대로 옮긴 짧은 구절
@@ 뒤에는 사실, 앞뒤, 알맹이, 군더더기, 말맛, 처음끝, 소제목, 제목 가운데 하나를 쓴다. 근거 줄은 사실, 앞뒤, 알맹이, 되풀이하는 군더더기에만 붙인다.${retitle ? `\n${DESK_TITLE_OUTPUT}` : ''}`;
}
