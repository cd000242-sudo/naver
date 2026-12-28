import type { AnglePack, PackAngle } from './anglePack';

/*
 * Search words for an angle written before the angle pack carried its own (2026-12-28). Measured that day: 296 of 417 angles
 * had none, and the card's own keyword is a cut-off piece of another blog's headline ("연비 14 3에 GV70보다 승차감").
 * The words are taken only from our own titles, and only when the pack's summary or facts use them too.
 */
const PARTICLE = /(?:에게서|에서는|으로는|이라고|라고|에서|까지|부터|에게|한테|보다|처럼|으로|이랑|은|는|이|가|을|를|의|에|도|와|과|만|랑)$/;
const VAGUE = /^(?:이건|저건|그건|이거|이게|그게|누가|누구|어디|얼마|얼마나|언제|다음|이번|지난|진짜|정작|사실|하나|나란히|그대로|같은|다른|오늘|올해|작년|내년|최대|최고|가장|여기|거기|혼자|따로|모두|전부|직접|결국|처음|마지막|사람|모습|사진|이름|이유|정체|대신|나온|했던|있는|없는|입은|신은|가는|받은|받는|받고|입는|빨리|늦게|급한|바로|아직|이미|그냥|함께)$/;
const flat = (text: string) => text.replace(/\s+/g, '').toLowerCase();

function wordsOf(text: string): string[] {
    return (text.normalize('NFKC').match(/[0-9A-Za-z가-힣]+(?:[.,][0-9]+)*[0-9A-Za-z가-힣%]*/g) ?? [])
        .map((word) => (word.length > 2 ? word.replace(PARTICLE, '') : word))
        .filter((word) => word.length >= 2 && !VAGUE.test(word));
}

/** Verbs and adjectives make a poor search word: 입었는데, 나왔다, 비쌌다. */
const ENDING = /(?:다|요|네|죠|데|고|며|면|서|니|나|까|던|된|한|할|했|됐|었|았|린|긴|운)$/;

export function keywordFromPack(pack: AnglePack, angle: PackAngle): string {
    const facts = angle.facts.map((fact) => flat(fact.text));
    const seen = flat(pack.seen);
    const others = pack.angles.filter((item) => item !== angle).flatMap((item) => item.titles).map(flat);
    const scored = [...new Set(angle.titles.flatMap(wordsOf))].map((word, at) => {
        const key = flat(word), hits = facts.filter((fact) => fact.includes(key)).length;
        // A name stands in the summary and in the other angles' titles as well; a detail stands only in this angle's facts.
        const name = (seen.includes(key) ? 3 : 0) + (others.some((title) => title.includes(key)) ? 2 : 0);
        return { word, at, hits, name, score: name + Math.min(hits, 3) - (ENDING.test(word) && !seen.includes(key) ? 3 : 0) };
    }).filter((item) => item.name + item.hits > 0 && item.score > 0);
    const best = [...scored].sort((a, b) => b.score - a.score || a.at - b.at)
        .filter((item, i, list) => !list.slice(0, i).some((kept) => kept.word.startsWith(item.word) || item.word.startsWith(kept.word))).slice(0, 3);
    return best.sort((a, b) => b.name - a.name || a.at - b.at).map((item) => item.word).join(' ');
}
