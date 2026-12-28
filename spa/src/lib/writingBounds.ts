/*
 * Lines both copied guides share (2026-12-28, owner approved). Five real posts were written from the home guide: every one
 * kept the title and the shape, but links stayed in the body, the leftover list turned into a work report ("the page would
 * not open"), and scenes and hours nobody had seen were made up.
 */
/** For the body rules. */
export const BODY_BOUNDS: readonly string[] = [
    '본문에는 인터넷 주소와 링크, [1] 같은 출처 번호를 넣지 않습니다. 어디에서 나온 말인지는 사람이나 기관 이름으로 적습니다.',
    '직접 보지 못한 사진, 영상, 현장의 모습은 자료에 글로 적힌 것만 씁니다. 자세, 손의 위치, 표정, 머리 모양, 배경을 본 것처럼 덧그리지 않습니다. 적힌 것이 한 줄뿐이면 한 줄만 씁니다.',
    "'몇 시간 전', '방금', '어젯밤' 같은 때도 짐작하지 않고 자료에 적힌 날짜와 시각으로만 씁니다.",
];
/** The leftover list in the output shape. */
export const LEFTOVER_FORM = '[확인할 것] 글에 쓰려다 확인하지 못한 사실이 있을 때만 한 줄에 하나씩. 검색이 안 됐다거나 원문을 열지 못했다는 작업 이야기는 적지 않습니다. 없으면 이 칸을 통째로 뺍니다.';
/** For the self-check at the end. */
export const BOUND_CHECKS: readonly string[] = [
    '본문에 인터넷 주소나 링크가 남아 있는가. 있으면 지운다',
    "자료에 없는 장면이나 '몇 시간 전' 같은 때를 쓴 곳이 있는가. 있으면 지운다",
];
