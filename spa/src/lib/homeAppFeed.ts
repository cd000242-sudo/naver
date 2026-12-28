import { attachPacks, type AnglePack, type PackAngle } from './anglePack';
import { keywordFromPack } from './homeAppKeyword';
import { publishableTitles } from './homeAppTitles';
import { benchmarkView, normalizeBenchmarkBoard, type BenchmarkCandidate } from './homefeedBenchmarkModel.mjs';
import { flowOf } from './homeFront';
import { kitFor } from './homeKits';
import { dropMisfits } from './homeTitleFit.mjs';
import { isGrave } from './homeWriting';

/*
 * Today's home-feed topics for the Better Life Naver app (2026-12-28 owner: "show the home-feed topics by category instead
 * of the calendar, split into angles, and fill the keyword, the instruction and the category when one is picked").
 *
 * Built once per deploy (scripts/build-homefeed-app.mjs) into /data/homefeed-app.json. The writing guide is made here, so
 * a better guide reaches every installed app without a new version. Other blogs' headlines and addresses are never put in:
 * a story carries only our own titles, angles and one-line facts. No line promises exposure; the order uses measured signs.
 */
export interface AppAngle { kind: string; why: string; titles: string[]; keyword: string; photo: string; guide: string }
export interface AppStory { id: string; group: string; field: string; tier: number; publishedAt: string; signs: string[]; words: string[]; seen: string; angles: AppAngle[] }
export interface AppFeed { schemaVersion: 1; generatedAt: string; stories: AppStory[] }

/** The app's request box takes 2,000 characters; the app adds the chosen title in front (about 120). */
export const GUIDE_LIMIT = 1700;
const FRESH_MS = 48 * 3600_000, NEW_MS = 24 * 3600_000, AHEAD_MS = 5 * 60_000;

/** Tabs of the app's first screen, in this order. */
export const APP_GROUPS: readonly (readonly [string, readonly string[]])[] = [
    ['연예·방송', ['연예', '나는 솔로', '문화']], ['패션·뷰티', ['패션', '뷰티']], ['스포츠·게임', ['스포츠', '게임']],
    ['경제·부동산', ['생활경제', '주거']], ['생활·여행', ['생활', '여행']], ['자동차·IT', ['자동차', 'IT']],
    ['건강', ['건강']], ['사회·이슈', ['사회', '이슈', '기타']],
];
const groupOf = (topic: string) => APP_GROUPS.find(([, topics]) => topics.includes(topic))?.[0] ?? '사회·이슈';

/** The app's own category name (its list uses the NAVER blog topics) when the pack does not name one. */
const FIELDS: Readonly<Partial<Record<string, string>>> = {
    '연예': '스타·연예인', '나는 솔로': '방송', '패션': '패션·미용', '뷰티': '패션·미용', '스포츠': '스포츠', '게임': '게임',
    '생활경제': '비즈니스·경제', '주거': '부동산', '생활': '생활 꿀팁', '여행': '국내여행', '자동차': '자동차', 'IT': 'IT·컴퓨터',
    '건강': '건강·의학', '사회': '사회·정치', '이슈': '사회·정치', '문화': '공연·전시',
};
const fieldOf = (topic: string, pack: AnglePack) => pack.topic || FIELDS[topic] || '';

/** What was measured about the story, in plain words. Never a score. */
function signsOf(card: BenchmarkCandidate): string[] {
    const why = card.why.join('\n'), places = Number(/(\d+)개 채널에서/.exec(why)?.[1] ?? 0);
    return [
        places >= 2 ? `${places}곳이 다룸` : '',
        /공개 반응이 이전 수집보다 늘었/.test(why) ? '반응이 늘고 있음' : '',
        /홈판 상위 \d+회/.test(why) ? '홈판에 자주 오르는 블로그가 다룸' : '',
    ].filter(Boolean);
}

const bullets = (items: readonly string[]) => items.map((item) => `- ${item}`).join('\n');
const FROM_BLOG = /blog\.naver\.com/;

/** News first. What was only read on a blog is named as such once, so the writer checks it before using it. */
function factLines(facts: PackAngle['facts']): string {
    const news = facts.filter((fact) => !FROM_BLOG.test(fact.url)), blog = facts.filter((fact) => FROM_BLOG.test(fact.url));
    return [
        news.length ? bullets(news.map((fact) => fact.text)) : '',
        blog.length ? `아래는 블로그에서 본 말입니다. 기사나 공식 자료와 어긋나면 뺍니다.\n${bullets(blog.map((fact) => fact.text))}` : '',
    ].filter(Boolean).join('\n');
}

/** One angle as the app's request box takes it. The app's own writing rules stay in charge of tone, length and shape. */
export function appGuide(topic: string, pack: AnglePack, angle: PackAngle): string {
    const kit = kitFor(topic), flow = flowOf(angle.kind) ?? kit.flow;
    const make = (facts: PackAngle['facts']) => [
        `[소재]\n${pack.seen}`,
        `[이 글의 각도]\n${bullets([
            `${angle.kind}: ${angle.why}`,
            '위 소재는 이미 다 나온 이야기입니다. 꼭 필요하면 한두 문장으로만 짚습니다.',
            '이 각도 하나로만 씁니다. 다른 재미있는 이야기가 나와도 넣지 않습니다.',
        ])}`,
        `[찾아 둔 사실]\n${factLines(facts)}`,
        `[본문 차례]\n${flow.map((step, i) => `${i + 1}) ${step}`).join('\n')}\n- 이 소재에 맞지 않는 칸은 빼거나 바꿉니다.`,
        `[넣지 않을 것]\n${bullets([...pack.avoid, kit.care, '자료에 없는 장면, 때, 마음, 까닭'])}`,
        `[사진]\n${bullets([
            `첫 사진: ${angle.photo || kit.photo}`,
            '소제목마다 사진이 들어갈 자리에 [사진: 어떤 장면인지]를 하나씩 적습니다. 장면은 서로 달라야 합니다.',
        ])}`,
    ].join('\n\n');
    let facts = angle.facts;
    while (make(facts).length > GUIDE_LIMIT && facts.length > 3) facts = facts.slice(0, -1);
    return make(facts).slice(0, GUIDE_LIMIT);
}

function storyOf(card: BenchmarkCandidate, now: number): AppStory | null {
    const pack = card.anglePack, published = Date.parse(card.publishedAt ?? '');
    if (!pack || card.status === 'stale' || !(now - published <= FRESH_MS) || published - now > AHEAD_MS) return null;
    // One click publishes, so a death, a crime or a trial is left to someone who reads the sources first.
    if (isGrave({ headline: `${card.title} ${card.keyword}`, title: card.homeTitles.join(' '), summary: `${card.summary} ${pack.seen}` })) return null;
    const angles = pack.angles.map((angle) => ({
        kind: angle.kind, why: angle.why, titles: publishableTitles(angle), photo: angle.photo,
        keyword: angle.keyword || angle.search || keywordFromPack(pack, angle), guide: appGuide(card.category, pack, angle),
    })).filter((angle) => angle.keyword && angle.titles.length > 0);
    if (!angles.length) return null;
    return {
        id: card.id, group: groupOf(card.category), field: fieldOf(card.category, pack),
        tier: card.recommended && now - published <= NEW_MS ? 0 : card.recommended ? 1 : 2,
        publishedAt: new Date(published).toISOString(), signs: signsOf(card), words: pack.hooks.map((hook) => hook.word).slice(0, 3), seen: pack.seen, angles,
    };
}

/** Two cards about one event can carry the same title. The first one keeps it. */
function withoutTwins(stories: readonly AppStory[]): AppStory[] {
    const taken = new Set<string>();
    return stories.filter((story) => {
        const titles = story.angles.flatMap((angle) => angle.titles);
        if (titles.some((title) => taken.has(title))) return false;
        titles.forEach((title) => taken.add(title));
        return true;
    });
}

/** What was not picked by the board stands in a tab only when the tab would be nearly empty without it. */
const FILL = 5;
function fillThinTabs(stories: readonly AppStory[]): AppStory[] {
    const count = new Map<string, number>();
    return stories.filter((story) => {
        const have = count.get(story.group) ?? 0;
        if (story.tier === 2 && have >= FILL) return false;
        count.set(story.group, have + 1);
        return true;
    });
}

/** `board` and `packs` are the two public files as they are. Throws when the board is not a board. */
export function buildAppFeed(board: unknown, packs: unknown, now: number): AppFeed {
    const joined = benchmarkView(attachPacks(dropMisfits(normalizeBenchmarkBoard(board)), packs), now);
    const stories = joined.candidates.map((card) => storyOf(card, now)).filter((story): story is AppStory => story !== null);
    stories.sort((a, b) => a.tier - b.tier || b.publishedAt.localeCompare(a.publishedAt));
    return { schemaVersion: 1, generatedAt: new Date(now).toISOString(), stories: fillThinTabs(withoutTwins(stories)) };
}
