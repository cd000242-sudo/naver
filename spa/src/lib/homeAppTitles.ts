import type { PackAngle } from './anglePack';

/*
 * One press in the app publishes a title as it stands (2026-12-28). On the LEWORD page a person reads a title first, so these
 * two kinds may stand there but not in the app: a title that claims a visit, a meal or a purchase the publisher never made,
 * and one that rests on a number a single blogger guessed. Measured that day: 3 of 538 titles.
 */
const QUOTED = /[“"‘'][^”"’']*[”"’']/g;
const LIVED = [
    /(?:^|[\s,.…])(?:나는|내가|저는|제가)\s.*(?:봤|갔|먹|마셨|샀|썼|탔|신었|발랐)/,
    /(?:마셨|먹었|발랐|다녀왔|먹어 ?봤|가 ?봤|써 ?봤|신어 ?봤|타 ?봤)더니/,
];
const GUESS = /글쓴이|작성자|블로거|듯했다|듯하다/;
const numbersIn = (text: string) => text.match(/\d+(?:[.,]\d+)*/g) ?? [];

export function publishableTitles(angle: PackAngle): string[] {
    const guessed = angle.facts.filter((fact) => GUESS.test(fact.text)).flatMap((fact) => numbersIn(fact.text));
    const known = new Set(angle.facts.filter((fact) => !GUESS.test(fact.text)).flatMap((fact) => numbersIn(fact.text)));
    return angle.titles.filter((title) => {
        const bare = title.replace(QUOTED, ' ');
        return !LIVED.some((pattern) => pattern.test(bare)) && !numbersIn(title).some((n) => guessed.includes(n) && !known.has(n));
    });
}
