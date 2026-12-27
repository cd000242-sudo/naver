/**
 * Two lines of one article that cannot both be true (2026-12-27).
 *
 * The desk held every line against the material and passed "she stopped performing there" two screens above "all through the trial
 * there was news of her fan meetings": each line had its source, only the two together were wrong. So the desk also reads the article
 * against itself. The change names the other line of the article as its proof, and it may only take words away: a bridge between two
 * clashing lines is the one place where a model is sure to make a reason up. No imports: deskPrompt.ts and deskPatch.ts both read it.
 */

export const CLASH_FINDING = '앞뒤: 자료를 덮고 글만 처음부터 끝까지 읽었을 때 둘 다 맞을 수는 없는 두 줄(멈췄다고 한 일이 뒤에서는 이어지고 있는 줄, 하나뿐이라고 해 놓고 뒤에서 여럿이 나오는 줄, 앞에서 권한 것과 다른 것을 뒤에서 권하는 줄). 글의 두 줄을 그대로 옮기고 "어긋남"을 붙인다';

export const CLASH_RULE = `- 글 안의 줄끼리도 맞춘다. 뒤의 줄을 읽을 때마다 앞에서 한 말과 같이 맞을 수 있는지 본다. 둘 다 맞을 수는 없으면 너무 넓게 말했거나 틀린 쪽 하나만 고친다(@@ 앞뒤). 부딪히는 말은 통째로 덜어 내고, 남은 말로 줄을 끝낸다. "사실상", "잠정", "거의"를 붙여 무디게만 하면 여전히 어긋난다. 둘을 이어 보려고 자료에 없는 까닭이나 조건을 지어내지 않는다.
- 글쓴이가 알고 맞대어 놓은 줄("다만", "근데", "정작", "~싶다가도")과 마음이 오락가락하는 줄은 어긋난 것이 아니다. 그대로 둔다.`;

export const CLASH_PROOF = '- 어긋난 줄은 그 줄만 고치는 @@ 앞뒤 덩어리로 하나씩 따로 쓴다. 군더더기로 묶어 대목째 빼면 앱이 버려서 어긋난 채로 나간다. 앞줄에서 이어지는 문장이면("망설였다면 / 이걸 담으세요") 빼지 말고 앞에서 한 말에 맞춰 고친다. 근거 자리에 그 줄과 부딪히는 다른 줄을 글에서 그대로 옮긴다. 그 줄이 글에 없거나, 고친 줄이 원래 줄보다 길어지면 앱이 그 고침을 버린다.';

const MIN_PROOF = 6;
/** Room for a changed ending, not for a new clause. */
const MAX_GROWTH = 6;
/** "She stopped performing" → "she practically stopped performing": the two lines still clash, and nobody said "practically". */
const HEDGE = /사실상|잠정|거의|한동안|당분간|웬만|대체로|어느\s*정도|잠시|일단/gu;

/** "If the size kept you waiting," + a removed line: the sentence loses its end. */
const OPEN_CLAUSE = /(?:(?<![장측화표정])면|지만|니까|도록|때문에|느라)[,\s]*$/u;

export const leavesOpenClause = (before: string): boolean => OPEN_CLAUSE.test(before);

/** Texts are compared by their letters only: `letters` is squash() of deskPatch.ts. Returns why the change may not be used, or ''. */
export function clashProblem(edit: { readonly find: string; readonly replace: string; readonly proof: string }, article: string, letters: (text: string) => string): string {
  const line = letters(edit.find);
  const whole = letters(article);
  const others = edit.proof.split(/\s\/\s/u).map(letters);
  if (!others.some((other) => other.length >= MIN_PROOF && !line.includes(other) && !other.includes(line) && whole.includes(other))) return '부딪히는 줄이 글에 없음';
  if (!edit.replace) return edit.find.includes('\n') ? '여러 줄을 한꺼번에 뺌' : '';
  const had = new Set(edit.find.match(HEDGE) ?? []);
  if ((edit.replace.match(HEDGE) ?? []).some((word) => !had.has(word))) return '무디게만 함';
  return letters(edit.replace).length > line.length + MAX_GROWTH ? '덜어 내지 않고 늘림' : '';
}
