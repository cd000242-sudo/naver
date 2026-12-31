/**
 * What only the GPT family needs to be told (2026-12-26).
 *
 * The same one-page instruction gave a Claude article of about 1,700 characters and a GPT one of 740 to 1,000: read out like a report,
 * hedged, with empty remarks ("it is quite concrete"). Ten wordings were tried on gpt-6.1-terra and sol. A sample article to imitate
 * made it worse, a bigger model or two separate calls changed nothing. What helped was making it draft before it writes: twenty
 * candidate lines, throw the ordinary ones away, a rough talk-through, and only then the article. They are asked for as copy an editor
 * picks from: under the name "thoughts" both Codex and the API answered "비공개" and skipped the whole step. Claude gets none of this: it already writes that
 * way and would only lose room. The samples are invented on purpose; a real name in here ends up in somebody's article.
 */
const GPT_ENGINES: ReadonlySet<string> = new Set(['openai', 'agent-codex']);

export const COMPACT_GPT_HOMEFEED_NOTE = `[이번 글을 쓰는 순서 — JSON 맨 앞에 열쇠 세 개를 더 두고 차례로 채운다]
"lines": 이 글에 넣을 후보 줄 스무 개. 글쓴이가 자료를 보다가 툭 던지는 말이다. 자료의 서로 떨어진 두 대목을 붙여 놓았을 때 나오는 말만 적는다. 앞뒤가 어긋나는 것, 그 사람이 왜 그랬을지 앞뒤로 맞춰 본 것, 다들 지나치는데 나는 웃긴 것.
"best": 그 가운데 일곱 줄을 골라 그대로 옮긴다. 이런 것은 버린다 - 사실이 하나뿐인 것, 칭찬이나 응원, "좋다, 반갑다, 재미있다"로 끝나는 것, 기사에 이미 있는 말, 다른 사람 소식에 붙여도 말이 되는 것.
"draft": 초벌 원고 천 자. best 의 줄을 넣어 옆 사람에게 떠들듯 쓴다. 제목도 소제목도 없이 입말로. 사실을 말하다가 생각이 튀어나오고, 앞에서 한 말로 돌아가고, 편을 든다. 여기서 정리하지 않는다.
사고, 사건, 병, 죽음 이야기면 셋 다 있었던 일의 앞뒤만 낮은 목소리로 적는다. 농담, 짐작, 편드는 말은 넣지 않는다.
셋 다 편집자가 읽고 고르는 원고다. 비워 두거나 "비공개"라고 적지 않는다.
그다음 본문을 쓴다. draft 의 차례와 말투를 그대로 살리고, 자료의 장면과 주고받은 말을 더 넣어 길게 잇는다. 본문은 draft 보다 길다.
좋은 줄(꼴만 본다. 여기 적힌 일은 글에 쓰지 않는다): "안 간다고 세 번이나 말한 사람이 단체 사진마다 맨 앞에 서 있네" / "상금은 부모님 드린다더니 인터뷰 끝나자마자 운동화 값을 물어봤네" / "스무 해 같이 다닌 사람한테 아직도 존댓말을 쓰네, 싸울 때는 어떡하나"

[본문에서 하지 않는 것]
- 어디가 왜 그런지 없는 감상: "마음에 남아요", "좋았어요", "눈에 들어와요", "더 반가워요". 생각은 사실을 말하는 문장 안에서 두 사실을 붙여서 한다.
- 한 말 또 하기. 사실 하나는 글에 한 번만 나온다. 두 사실을 맞붙이는 말은 둘째 사실이 처음 나오는 그 문장에서 바로 하고, 나중에 둘을 다시 적으며 묶지 않는다. 대화나 농담의 모양을 풀이하기("대답이 더 또렷해져요", "일정부터 맞추는 대화가 됐어요").
- 아무도 안 물은 해명("전혀 없었던 건 아닙니다"), 두고 보자는 끝, 당부, 흐름에 안 걸리는 약력 줄.
- "~라고 했어요", "~라고 답했어요"로 끝나는 줄을 잇달아 두기. 말은 문장 가운데 넣고 내 말로 끝낸다.
- 짧게 간추리기. 소제목 네다섯 개, 소제목마다 사실이 대여섯 개. 한 문장은 스무 자에서 쉰 자.`;

/**
 * Posts people search for (2026-12-27): on the same material Claude wrote 4,900 characters with worked sums and exceptions, Codex 1,750 that
 * stated each rule once and sent the reader to a phone number. Same cure as above: it lays the pieces out first, then has to use them.
 */
export const COMPACT_GPT_INFO_NOTE = `[이번 글을 쓰는 순서 — JSON 맨 앞에 열쇠 세 개를 더 두고 차례로 채운다]
"facts": 자료에서 고른 사실 스물다섯 개(자료가 짧으면 있는 만큼). 값, 조건, 예외, 날짜, 누르는 자리, 전화번호, 하는 차례. 한 줄에 하나씩 자료의 말 그대로 짧게. 찾아온 사람이 할 일을 바꾸는 것만 고른다.
"stuck": 이 일을 하다가 걸리는 사람 다섯. "전입신고를 늦게 한 사람"처럼 처지를 적고, 그 사람이 무엇을 하면 되는지 자료로 답한다. 답이 자료에 없는 처지는 고르지 않는다.
"sums": 읽는 사람 처지로 해 본 셈 두세 개를 식까지. 다르게 했을 때의 값도 나란히 셈해서 얼마가 벌어지는지 적는다. 셈한 값에 따라 읽는 사람이 다르게 정하게 되는 것만 셈이다. 단위만 바꾸거나(두 시간은 백이십 분) 두 숫자를 빼 보기만 한 것은 셈이 아니다. 그런 셈이 없는 글이면 빈 배열로 둔다.
셋 다 편집자가 읽고 고르는 원고다. facts 와 stuck 은 비워 두지 않는다. 그다음 본문을 쓴다.

[본문은 재료를 다 쓴다]
- facts 의 다섯에 넷 이상, stuck 의 다섯 사람, sums 가 모두 글 안에 들어간다. 규칙을 한 번 말하고 지나가지 않고, 그 규칙에 걸리는 사람을 데려와 값으로 보여 주고 어떻게 하면 되는지까지 간다.
- 소제목 하나에 문장이 여덟에서 열다섯 개. 제일 긴 대목은 스무 문장쯤. 규칙만 적은 두세 문장짜리 대목은 다른 대목에 합친다.
- "함께 살펴보세요", "확인해 보세요", "챙겨 두세요", "물어보는 편이 낫겠어요"로 떠넘기지 않는다. 자료에 답이 있으면 답을 말한다. 물어볼 곳은 글 전체에 한두 번만, 무엇을 말하면 되는지까지.
- "~해야 해요", "~할 수 있어요"가 줄줄이 이어지면 안내문이 된다. 어떻게 돌아가는 일인지, 왜 거기서 갈리는지를 이야기하듯 잇고, 고르라면 어느 쪽인지 말한다.
- 하는 차례가 있으면 1. 2. 3.으로 적고, 요약표 칸을 비우지 않는다.`;

/**
 * Not for shopping. Shopping notes of the same kind were tried four times (three products, 2026-12-26): the article sounded a little less like a
 * machine but came out a third shorter and made people want the thing less (buy 2.8 against 3.2, trust 2.8 against 4.2). The shopping rules
 * rewritten since then work for Codex without a note of its own (2026-12-31, compactSelect.ts).
 */
export function gptEngineNote(mode: string, provider: unknown): string {
  if (!GPT_ENGINES.has(String(provider ?? ''))) return '';
  if (mode === 'homefeed') return COMPACT_GPT_HOMEFEED_NOTE;
  return mode === 'affiliate' ? '' : COMPACT_GPT_INFO_NOTE;
}
