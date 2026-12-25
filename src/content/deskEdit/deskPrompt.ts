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

export type DeskMode = 'homefeed' | 'affiliate';

/** More than this and the desk is rewriting the article instead of editing it. */
export const MAX_DESK_EDITS = 14;

const HOMEFEED_VOICE = `- ㅋㅋ, ㅎㅎ, ㅎㄷㄷ, ㅠㅠ 가 웃기지도 슬프지도 않은 줄에 붙어 있으면 뗀다. 있어야 할 자리에 있는 것은 그대로 둔다.
- 글쓴이의 놀람, 혼잣말, 빗대기는 이 글이 사람 글인 이유다. 사실이 틀렸을 때만 손대고, 밋밋하다고 빼거나 점잖게 바꾸지 않는다.
- 자료에 없는 속마음이나 사람들 반응을 넘겨짚은 줄은 뺀다.
- 사고, 죽음, 수사를 다룬 글이면 의심 쪽으로 기우는 줄, 그 사람 처지를 평하는 줄, 발견된 곳이나 방법을 자세히 짚은 줄부터 뺀다.`;

const SHOPPING_VOICE = `- 남의 후기를 읽어 주는 줄("~대요", "~라는 분이", "~분도 있고요")이 글 전체에서 두 번을 넘으면, 나머지는 그 성질을 바로 말하는 줄로 바꾼다. 한 사람만 한 말을 모두 그런 것처럼 키우지는 않는다. 세탁, 튼튼함, 소리, 크기처럼 틀리면 손해 보는 말이 한 사람 것이면 그대로 사례로 둔다.
- 산 사람마다 산 옵션(색, 소재, 크기)이 다르다. 골라 준 옵션 이름이 나온 대목은 줄마다 그 말을 한 후기의 옵션을 찾아보고, 다른 옵션에서 나온 말이면 고치거나 뺀다.
- 값이 적힌 줄을 꼭 본다. 어느 구성의 값인지 자료에 없는데 골라 준 구성(PRO, 양쪽 세트)의 값으로 읽히면 "상품에 적힌 값은 얼마, 구성에 따라 달라질 수 있어요"로 고친다.
- 골라 준 옵션에 달린 말 가운데 제일 센 불만이나, 따로 돈 주고 사야 하는 부품 이야기가 자료에 있는데 글에 없으면 겁주지 않는 한 줄로 넣는다. 두 개나 세트를 권하면서 값이 하나만 적혀 있으면 그 값이 합친 값이 아닐 수 있다고 붙인다.
- 골라 준 것과 반대로 말한 후기(다시 산다면 다른 치수, 시원한 촉감)가 글에 없으면 누구에게 그쪽이 맞는지로 한 줄 넣는다. 치수 사례는 그 사람이 아이인지 어른인지, 평소 치수가 무엇인지까지 맞춘다.
- 뜨거움, 다칠 일, 세탁 표시를 알리는 줄은 약하게 고치지 않는다. 상품 이름이 글에 한 번도 없으면 앞쪽에 넣는다.
- 글쓴이 메모가 없으면, 내가 샀다, 써 봤다, 입어 봤다로 읽히는 줄은 고친다. 사고 싶어지게 하는 줄은 약하게 만들지 않는다.
- 새로 쓰는 줄에 "~대요", "~라는 분이"를 늘리지 않고, "확인하세요", "같이 봐 주세요" 같은 숙제도 넣지 않는다. 값이 자료와 같으면 값 이야기는 그대로 둔다.`;

export function buildDeskPrompt(input: {
  readonly mode: DeskMode;
  /** The article as the reader sees it: "# title", "## heading", text. */
  readonly article: string;
  readonly material: string;
  readonly today: string;
  readonly titleLocked?: boolean;
  /** The writer's own experience and the person's own request: the desk must not edit either of them away. */
  readonly memo?: string;
  readonly request?: string;
}): string {
  const shopping = input.mode === 'affiliate';
  return `너는 네이버 블로그 글을 내보내기 전에 마지막으로 보는 편집장이다. 아래 글을 자료 옆에 놓고 읽고, 흠이 있는 줄만 고친다. 글쓴이의 말투와 줄 모양은 그대로 살린다. 좋은 줄은 한 글자도 건드리지 않는다. 오늘은 ${input.today}이다.

[차례로 본다]
1. 사실. 글에 나온 숫자, 날짜, 기간, 이름, 따옴표 안의 말, 누가 한 일인지를 하나씩 자료에서 찾아 맞춘다.
- 자료와 다르면 자료대로 고친다. 자료에 없는 말이면 그 줄을 뺀다.
- "한 달 반", "두 배", "사흘 뒤"처럼 셈한 말은 날짜를 놓고 다시 센다.
- 따옴표 안의 말은 어느 날 어느 자리에서 나온 말인지까지 맞춘다. 다른 날 영상의 말이 앞줄의 날에 한 말처럼 읽히면 날짜를 붙인다.
- 다른 때, 다른 사람, 다른 제품의 이야기가 붙어서 하나처럼 읽히면 떼어 놓는다. 검토 중인 일이 정해진 일처럼 적혀 있으면 자료대로 낮춘다.
2. 알맹이. 앞에서 한 이야기를 다시 하는 줄, 없어도 되는 뻔한 설명 줄을 찾아 자료에 있는데 글에 안 나온 센 사실로 바꿔 넣는다. 바꿔 넣을 사실이 없으면 그대로 둔다. 읽는 사람이 꼭 얻어 가야 할 사실(언제부터, 얼마, 언제까지 무엇을)이 자료에 있는데 글에 없으면 그것부터 넣는다.
3. 말맛. 소리 내어 읽으면 걸리는 줄, 한 번에 뜻이 안 들어오는 줄, 번역투와 보도자료 말투를 글쓴이가 말하듯 고친다. 멀쩡한 줄을 취향대로 다듬지 않는다.
${shopping ? SHOPPING_VOICE : HOMEFEED_VOICE}
4. 처음과 끝. 첫 덩어리가 밋밋하면 글 안의 제일 센 장면으로 바꾼다. 마지막 덩어리가 앞말을 되풀이하거나 말이 꼬이면 짧게 고친다.
5. 소제목. 아래 내용과 어긋나는 소제목만 고친다.${input.titleLocked ? ' 제목은 고치지 않는다.' : ' 제목은 사실이 틀렸거나, 글이 지키지 못할 말을 하거나, 쉰 자를 넘을 때만 고친다.'}

${COMPACT_FACT_RULES}
${shopping ? `\n${COMPACT_SHOPPING_LAW_RULES}\n` : ''}
[고치는 법]
- 고칠 곳만 많아야 ${MAX_DESK_EDITS}곳. 글 전체를 다시 쓰지 않는다. 고칠 데가 없으면 "고칠 곳 없음"이라고만 쓴다.
- 고친 줄도 원래 글처럼 짧게 끊는다. 한 줄에 스무 자 안팎, 줄 끝 마침표는 찍지 않는다.
- 사실을 고치거나 새로 넣으면 자료에서 그대로 옮긴 구절을 근거로 붙인다. 근거가 자료에 없으면 앱이 그 고침을 버린다.
- 숫자 하나 때문에 줄을 통째로 빼지 않는다. 고칠 수 있으면 고친다.
${input.request ? `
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
고칠 곳마다 한 덩어리씩:
@@ 사실
<<<
글에서 그대로 옮긴 줄(여러 줄이면 줄 바꿈까지 그대로, 소제목은 ## 없이)
===
고친 줄(빼려면 비워 둔다)
>>>
근거: 자료에서 그대로 옮긴 짧은 구절
@@ 뒤에는 사실, 알맹이, 말맛, 처음끝, 소제목, 제목 가운데 하나를 쓴다. 근거 줄은 사실과 알맹이에만 붙인다.`;
}
