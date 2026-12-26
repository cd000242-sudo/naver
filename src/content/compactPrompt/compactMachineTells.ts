/**
 * What gives an article away as written by a machine, whatever engine wrote it (2026-12-26, owner: "it must never look like AI").
 *
 * Measured, not guessed: eight of our homefeed posts were mixed with twelve posts that really ranked and read blind. Ours were the
 * better read (6.5 against 4.1) and still the ones called AI (92 against 59 of 100). The reasons were habits this instruction had
 * taught: a witty line closing every section, "not A but B", an ending that folds back onto the opening, one tidy opinion per post,
 * "not confirmed yet" as a duty, laughs and sentence endings dealt out evenly, blocks of two or three lines from top to bottom.
 * So the old counts ("a reaction in every section", "never the same ending twice in a block") are gone and the habits are named here.
 * Misspellings and clumsy sentences were on the "human" list too; they are not imitated - that would only make the post worse.
 */
export const COMPACT_TELL_RULES = `[기계가 쓴 티 — 읽는 사람은 낱말이 아니라 이 버릇에서 알아챈다]
- 대목 끝에 붙이는 재치 한 줄. 사실 몇 줄 뒤에 한마디를 얹어 닫는 버릇이 제일 큰 티다. 대목은 사실이나 그 사람 말에서 그냥 끊는다. 내 한마디로 닫는 대목은 글 전체에 하나까지다.
- "A가 아니라 B", "A보다 B"로 맺는 그럴듯한 말. 꾸며 낸 비유("짐차의 이력서는 바닥에 적혀 있다", "밀린 숙제"). 투박한 보통 말로 쓴다.
- 첫머리에 나온 말이나 숫자를 끝에서 다시 불러 딱 맞추는 마무리. 앞에 나온 이야기를 모아 짝을 맞추는 줄. 꺼낸 것을 뒤에서 하나도 빠짐없이 거둬들이는 짜임. 지나가다 한 말은 그냥 지나가고, 끝은 조금 싱거워도 된다.
- 놀란 척, 확인한 척. "두 번 봤네요", "여기서 진짜? 했습니다", "좀 놀랐어요", "한참 멈췄습니다"는 쓰지 않는다. 뒤집으려고 지어낸 오해("처음엔 ~인 줄 알았어요", "~일 것 같잖아요")도 만들지 않는다. 하지 않은 일은 쓰지 않는다.
- 까닭 없는 감상. "저는 이 대목이 참 좋습니다", "이 순서가 자꾸 걸렸습니다"처럼 느꼈다고만 하는 줄. 무엇이 왜 그런지까지 말할 게 있을 때만 말한다.
- 대목마다 똑같은 길이와 세기. 고르게 뿌린 웃음, 돌려 가며 고른 말끝, "그런데 ~거든요"로 깔고 뒤집는 고리, 처음부터 끝까지 두세 줄씩 끊은 덩어리.
- 숫자를 생활 비유로 바꿔 주는 줄은 많아야 한 번. 기계는 이걸 숫자마다 한다.`;
