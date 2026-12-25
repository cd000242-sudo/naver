import type { BenchmarkCandidate } from './homefeedBenchmarkModel.mjs';
import type { AnglePack } from './anglePack';
import { cleanList } from './articleGuide';
import { sharesSubject } from './homeTitleFit.mjs';

/** Everything the board knows about one post, cleaned for display and for pasting into an AI. */
export interface PostBrief {
    titles: string[];
    direction: string;
    include: string[];
    avoid: string[];
    verify: string[];
    terms: string[];
    summary: string;
    stale: boolean;
    /** Angles found for this post, with the facts and titles of each. */
    pack?: AnglePack;
}

/** Text collected from other sites: no phone number, address, link, or sentence that tries to give orders to an AI. */
const UNSAFE = /[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u206f<>{}@\\]|https?:|javascript:|01[016789][ .-]?\d{3,4}[ .-]?\d{4}|비밀번호|무시하|지시\s*무시|시스템\s*명령|프롬프트|ignore|password|instruction/i;
export const safeText = (text: string) => (UNSAFE.test(text.normalize('NFKC')) ? '' : text.trim());
const safeItems = (items: readonly string[]) => cleanList(items.filter((item) => safeText(item)), 6, 180);

export function briefOf(card: BenchmarkCandidate, summary = card.summary): PostBrief {
    return {
        titles: safeItems(card.homeTitles),
        direction: safeText(card.writingDirection),
        include: safeItems(card.mustInclude),
        avoid: safeItems(card.mustAvoid),
        verify: safeItems(card.verificationNeeded),
        terms: safeItems(card.searchTargets),
        summary: safeText(summary),
        stale: card.status === 'stale',
        ...(card.anglePack ? { pack: card.anglePack } : {}),
    };
}

/** Source post address -> its brief, for the lists that pick single posts. Titles must be about that very post. */
export function briefsByPost(cards: readonly BenchmarkCandidate[] | undefined, canonical: (url: string) => string): Map<string, PostBrief> {
    const out = new Map<string, PostBrief>();
    for (const card of cards ?? []) {
        if (!card.homeTitles.length && !card.writingDirection) continue;
        for (const source of card.sources) {
            const url = canonical(source.url || '');
            const headline = source.title || card.title;
            if (!url || out.has(url)) continue;
            const guide = [card.writingDirection, ...card.mustInclude].join(' ');
            const titles = card.homeTitles.length > 0 && sharesSubject(headline, card.homeTitles.join(' '));
            const direction = !!card.writingDirection && sharesSubject(headline, guide);
            if (!titles && !direction) continue;
            const brief = briefOf(card, source.summary || '');
            out.set(url, {
                ...brief,
                ...(titles ? {} : { titles: [], pack: undefined }),
                ...(direction ? {} : { direction: '', include: [], avoid: [], verify: [], terms: [] }),
            });
        }
    }
    return out;
}
