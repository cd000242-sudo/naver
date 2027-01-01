/**
 * A shopping post whose first lines read as the writer's own past (2027-01-01).
 *
 * "전동 보풀제거기로 옷을 정리하다가 구멍이 난 일이 있어요 / 모터까지 망가져서 결국 버렸고요": both lines came from buyers' reviews, but with
 * nobody named the reader takes them for the writer's life, and a post that sells must not claim a life it did not live. One post in 66
 * did it. Only the opening is read: further down the buyers have been introduced already.
 */
const PAST = /(?:[었았했났였겼졌렸됐](?:어요|고요|죠|습니다)|일이\s*있(?:어요|었어요|죠|습니다))[\s.!~…ㅋㅎㅠ]*$/u;
/** Someone is named, or the line is told as relayed: the reader knows whose day it was. */
const OWNER = /분(?:[이은도들의께\s]|$)|사람|대요|래요|적은|적었|이야기|다들|누구|손주/u;
const ENOUGH = 2;

/** `article`: "# title", the opening, then "## heading". */
export function findOwnedOpening(article: string): string[] {
  const opening = String(article || '').split(/^##\s/mu)[0].split('\n').map((line) => line.trim()).filter((line) => line && !/^[#|]/u.test(line));
  const past = opening.filter((line) => PAST.test(line));
  if (past.length < ENOUGH || OWNER.test(opening.join('\n'))) return [];
  return [`첫 대목이 글쓴이가 겪은 일로 읽힌다. 산 분 이야기라고 밝히거나, 누구나 하는 일로 바꿔 지금 하는 말로 적는다("구멍이 나면 결국 버리게 되죠")(처음끝): ${past.slice(0, 4).map((line) => `"${line.slice(0, 44)}"`).join(', ')}`];
}
