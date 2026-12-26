/**
 * What only the GPT family needs to be told (2026-12-26).
 *
 * The same one-page instruction gave a Claude article of about 1,700 characters and a GPT one of 740 to 1,000: read out like a report,
 * hedged, with empty remarks ("it is quite concrete"). Six wordings were tried on gpt-6.1-terra and sol. A sample article to imitate
 * made it worse (91 of 100 taken for a machine); having it write its thoughts down FIRST, with good and bad ones shown, was the best
 * (84, against 88 for the long instruction). Claude gets none of this: it already writes that way and would only lose room.
 */
const GPT_ENGINES: ReadonlySet<string> = new Set(['openai', 'agent-codex']);

export const COMPACT_GPT_HOMEFEED_NOTE = `[이번 글을 쓰는 순서 — JSON 맨 앞에 "thoughts" 열쇠를 하나 더 두고 거기부터 채운다]
"thoughts": 글을 쓰기 전에 혼자 하는 생각 열 줄. 자료의 사실 두 개를 붙여 놓았을 때 떠오르는 말을 입말 그대로 적는다. 친구가 듣고 "어 그러네" 할 것만 적는다.
좋은 줄(꼴만 본다. 여기 적힌 일은 글에 쓰지 않는다): "안 간다고 세 번이나 말한 사람이 단체 사진마다 맨 앞에 서 있네" / "상금은 부모님 드린다더니 인터뷰 끝나자마자 운동화 값을 물어봤네" / "스무 해 같이 다닌 사람한테 아직도 존댓말을 쓰네, 싸울 때는 어떡하나"
나쁜 줄(쓰지 않는다): "대화가 이어지는 게 재미있다" / "말투가 구체적이라 좋다" / "두 상황이 대비된다" / "마음이 느껴진다" - 사실이 하나뿐이거나 어느 글에나 붙는 말이다.
그다음 본문을 쓴다. 열 줄 가운데 제일 좋은 대여섯 줄만 골라, 그 생각이 나게 한 사실을 말하는 문장 안에 녹인다. 따로 한 줄로 떼어 얹지 않는다.

[본문에서 지킬 것]
- 자료에서 고른 장면은 끝까지 들려준다. 누가 묻고 누가 어떻게 받았는지 주고받은 말을 그대로 살린다. 소제목 네다섯 개, 소제목마다 사실이 대여섯 개. 짧게 간추리지 않는다.
- "~라고 했어요", "~라고 말했다"로 끝나는 줄이 두 번 잇달아 나오지 않게 한다. 말을 문장 가운데 넣고 내 말로 끝낸다.
- 장면을 풀이하지 않는다. "~하는 대목입니다", "~가 들어 있습니다", "~까지 붙였습니다", "대화가 이어졌습니다", "~라는 말이 나온 겁니다"처럼 글이나 대화의 생김새를 설명하는 줄은 쓰지 않는다. 일어난 일을 말한다.
- 한 문장은 스무 자에서 쉰 자로 이어 말한다. 낱말 두세 개마다 줄을 바꾸지 않는다.`;

/**
 * Homefeed only. A shopping note of the same kind was tried (three products, 2026-12-26): the article sounded a little less like a
 * machine but came out a third shorter and made people want the thing less (buy 2.8 against 3.2, trust 2.8 against 4.2), so GPT
 * shopping articles stay on the long instruction.
 */
export function gptEngineNote(mode: string, provider: unknown): string {
  return mode === 'homefeed' && GPT_ENGINES.has(String(provider ?? '')) ? COMPACT_GPT_HOMEFEED_NOTE : '';
}
