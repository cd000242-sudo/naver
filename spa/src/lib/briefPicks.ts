import { homeInstruction, type WritingInput } from './homeWriting';
import { demandFloor, distinctBriefs, rankBriefs, type BriefRow } from './topicBriefRanking';
import { normalizeTopicBrief, type TopicBriefView } from './topicBriefsModel';
import { planBrief } from './topicBriefPlan';

/*
 * The top of the news tab (2026-12-24 owner: "improve today's news topics"): only topics whose source was checked,
 * and words people really search for come before words nobody has measured.
 */
interface Round { day?: string; builtAt?: string; briefs?: unknown[] }
export interface BriefSnapshot extends Round { rounds?: Round[] }

/** 31 blog fields are too many buttons. Each goes to one of these. */
export const BRIEF_GROUPS: readonly { name: string; fields: RegExp }[] = [
    { name: '돈 · 제도', fields: /경제|정치|지원금|복지|정책|부동산|금융/ },
    { name: '연예 · 방송', fields: /스타|방송|드라마|영화|음악|만화/ },
    { name: '생활 · 건강', fields: /일상|요리|건강|육아|반려|인테리어|원예|좋은글|패션|미용/ },
    { name: '여행 · 맛집', fields: /여행|맛집/ },
    { name: '차 · IT · 상품', fields: /자동차|IT|상품/ },
    { name: '공연 · 책', fields: /공연|전시|문학|책|미술|사진/ },
    { name: '스포츠 · 취미', fields: /스포츠|게임|취미/ },
    { name: '교육', fields: /교육|어학/ },
];
export const briefGroup = (field: string): string => BRIEF_GROUPS.find(({ fields }) => fields.test(field))?.name ?? '그 밖';

const HOME_KIT: readonly [RegExp, string][] = [
    [/스타|방송/, '연예'], [/드라마|영화|음악|만화|공연|전시|문학|책|미술/, '문화'], [/경제|지원금|금융|복지/, '생활경제'], [/부동산/, '주거'], [/사회|정치|정책/, '사회'],
    [/건강/, '건강'], [/패션|미용/, '패션'], [/여행|맛집/, '여행'], [/자동차/, '자동차'], [/IT/, 'IT'], [/스포츠/, '스포츠'], [/게임/, '게임'],
];
const homeKitOf = (field: string) => HOME_KIT.find(([match]) => match.test(field))?.[1] ?? '생활';

const DAY = 86_400_000;
const kstDay = (ms: number) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);

function recentRounds(data: BriefSnapshot) {
    const rounds = Array.isArray(data.rounds) && data.rounds.length ? data.rounds : [data];
    return rounds.map((round) => {
        const builtAt = String(round?.builtAt || data.builtAt || '');
        const time = Date.parse(builtAt);
        const day = round?.day || (Number.isFinite(time) ? kstDay(time) : '');
        const midnight = Date.parse(`${day}T00:00:00+09:00`);
        return { builtAt, day, midnight, briefs: Array.isArray(round?.briefs) ? round.briefs : [] };
    }).filter(({ day, midnight }) => Number.isFinite(midnight) && kstDay(midnight) === day)
        .sort((a, b) => b.midnight - a.midnight || b.builtAt.localeCompare(a.builtAt));
}

/** Checked topics of the newest day. A thin morning is filled from the day before with topics that do not hang on one day. */
export function pickBriefs(data: BriefSnapshot, enough = 15): { day: string; rows: BriefRow[]; waiting: number } {
    const rounds = recentRounds(data);
    if (!rounds.length) return { day: '', rows: [], waiting: 0 };
    const { day, midnight } = rounds[0];
    const before = kstDay(midnight - DAY);
    // The older archive belongs to the full board. Only these two days can contribute here.
    const all = distinctBriefs(rounds.filter((round) => round.day === day || round.day === before)
        .flatMap(({ day, builtAt, briefs }) => briefs.map((raw) => {
            const brief = normalizeTopicBrief(raw);
            return { key: `${builtAt}-${brief.id}`, day, brief };
        })));
    const today = all.filter((row) => row.day === day);
    const checked = today.filter((row) => row.brief.status === 'supported');
    const spare = checked.length >= enough ? [] : all.filter((row) => row.day === before && row.brief.status === 'supported' && row.brief.timing !== 'NOW');
    const ranked = rankBriefs([...checked, ...spare], { day });
    const searched = (row: BriefRow) => demandFloor(row.brief.core) ?? 0;
    const known = ranked.filter((row) => searched(row) >= 100).sort((a, b) => searched(b) - searched(a));
    return { day, rows: [...known, ...ranked.filter((row) => !known.includes(row))], waiting: today.length - checked.length };
}

export const sourceDay = (brief: TopicBriefView): string => {
    const newest = Math.max(...brief.sources.map((source) => Date.parse(source.publishedAt)).filter(Number.isFinite));
    return Number.isFinite(newest) ? new Date(newest).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric' }) : '';
};

/** The home-feed guide with this topic's own material. The search guide stays copyBriefPlan. */
export function briefHomeGuide(brief: TopicBriefView, title: string): string {
    const plan = planBrief(brief, title);
    const input: WritingInput = {
        category: homeKitOf(brief.field), title, written: true, headline: brief.sources[0]?.title || brief.title, url: brief.sources[0]?.link || '', summary: brief.summary,
        include: brief.answers.map((answer) => answer.answer).filter((answer) => answer !== brief.summary).slice(0, 4), avoid: brief.guide.avoid.slice(0, 4), verify: plan.checks.slice(0, 3),
        terms: [brief.core.keyword, ...plan.related].slice(0, 6), links: brief.sources.slice(1, 4).map((source) => `${source.title} ${source.link}`),
    };
    return homeInstruction(input);
}
