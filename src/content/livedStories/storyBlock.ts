/** The stories as the writer reads them, and how they may be told (2026-12-30; where they come from: livedStories.ts). */
import type { LivedStory } from './livedStories.js';

/** `search`: a post found by typing a word. The reader came for the way to do it, so the answer goes first and the scene is short. */
export type StoryPlace = 'shop' | 'shopping' | 'feed' | 'search';

export const STORY_HEAD = '[같은 일을 겪는 사람들이 실제로 쓴 말]';

/** Every piece as plain facts: the desk that checks each line against the material has to find them there. */
export const storyFacts = (stories: readonly LivedStory[] | null | undefined): string => (stories ?? []).map(({ tried, stuck, felt, said }, i) => [
  `${i + 1}.${tried.length > 0 ? ` 해 본 것: ${tried.join(' → ')}` : ''}`,
  stuck && `   안 된 데: ${stuck}`,
  felt && `   그때 마음: ${felt}`,
  said && `   그 사람 말: "${said}"`,
].filter(Boolean).join('\n')).join('\n');

export const storyMaterial = (stories: readonly LivedStory[] | null | undefined): string =>
  (stories?.length ? `${STORY_HEAD} 글쓴이가 겪은 일이 아니다.\n${storyFacts(stories)}` : '');

const CRAMMED = '  나쁨: "락스를 나흘 써도 안 지워져 답답하다는 분도 있었어요" (다 눌러 담아서 아무도 자기 일로 읽지 않는다)';
const OPENING = '처음엔 락스부터 붓죠. 하룻밤 자고 보면 하얘요. 다 됐다 싶은데 며칠 지나면 그 자리가 또 까매요.';

const SCENE = `- 도입이나 문제를 꺼내는 첫 대목에서 제일 뼈아픈 사연 하나를 장면으로 푼다. 네 문장에서 여섯 문장이고, 한 문장에 일이 하나씩만 일어난다. 차례: 처음에 해 본 것 → 이제 됐나 싶던 때 → 도로 그대로인 것을 본 때 → 그래서 또 해 본 것 → 도저히 안 되겠다 싶던 마음. 적혀 있지 않은 칸은 건너뛴다.
${CRAMMED}
  좋음: "${OPENING} 그때부터는 솔을 들고 쪼그려 앉아요. 그래도 그대로면, 이건 내가 할 일이 아니구나 싶어지죠."`;

/** Six sentences at the head of a how-to section were "somebody else's trouble" to all three readers, and were cut (measured 2026-12-30). */
const SHORT_SCENE = `- 묻는 말에 답부터 한다. 그다음 남들이 하는 대로 하면 왜 안 되는지 말하는 자리에서 사연 하나를 서너 문장으로 보여 준다. 한 문장에 일이 하나씩이다. 차례: 해 본 것 → 됐나 싶었는데 도로 그대로인 것 → 바로 이어서 그래서 이렇게 한다. 장면이 뒤에 오는 방법의 까닭이 되게 붙인다. 방법을 찾아온 사람은 남의 이야기가 길면 나간다.
${CRAMMED}
  좋음: "${OPENING} 그래서 붓기 전에 할 일이 하나 더 있어요."`;

const ON_TO_THE_WAY = '왜 안 됐는지를 자료로 풀어 주고, 그래서 무엇을 다르게 하면 되는지로 간다. 이미 해 본 것을 또 하라고 하지 않는다.';

const NEXT: Record<StoryPlace, string> = {
  shop: '그 자리에서 우리가 현장에서 본 까닭으로 풀어 준다. 읽는 사람이 "내가 해 본 게 왜 안 됐는지 이제 알겠다" 하면 전화한다. 우리 손님이 그랬다고는 하지 않는다.',
  shopping: '이 물건이 없애 주는 불편만 고른다. 못 없애는 불편(잠옷 글에 자다가 땀 나는 이야기)이면 버리고, 산 사람들이 신나 한 일로 연다. 그 불편을 이 물건의 무엇이 없애 주는지로 바로 잇는다. 사고 나면 달라지는 장면은 여기서 나온 불편을 뒤집은 것이라야 갖고 싶어진다. 이 물건을 산 사람이 그랬다고는 하지 않는다.',
  feed: ON_TO_THE_WAY,
  search: `${ON_TO_THE_WAY} 이 글의 방법과 이어지지 않는 사연은 쓰지 않는다.`,
};

/** `inMaterial`: the stories stand in the collected text already and are only pointed at. */
export function buildStoryBlock(stories: readonly LivedStory[] | null | undefined, place: StoryPlace, { hasMemo = false, inMaterial = false } = {}): string {
  if (!stories?.length) return '';
  return `${inMaterial ? `[겪은 사람들 — 자료 맨 끝의 ${STORY_HEAD}을 쓰는 법]` : `[겪은 사람들 — 같은 일로 속을 끓이는 사람들이 실제로 쓴 말이다]\n${storyFacts(stories)}`}
이 글이 남들 글과 갈리는 자리가 여기다. 읽는 사람도 여기까지는 다 해 봤다.
${place === 'search' ? SHORT_SCENE : SCENE}
- 사연을 고를 때는 눈에 보이는 대목이 든 것이 먼저다: 그 일 때문에 못 하게 된 것, 하게 된 짓, 무엇 같다고 빗댄 말. '그때 마음'과 '그 사람 말' 칸에 있다. 그 대목이 장면에서 제일 오래 남는 문장이 되게 하고, "알아보게 되죠", "찾게 되죠"로 뭉뚱그리지 않는다.
- "불편하죠", "스트레스예요", "답답하죠", "고민이 많으시죠"처럼 마음에 이름표만 붙이지 않는다. 그 마음이 들 때 하는 짓을 말한다.
- 겪는 사람의 일로 말한다. 위의 좋음처럼 누구나의 일로 말하는 것이 먼저이고, 꼭 들려주고 싶은 말이 있을 때만 따옴표로 옮긴다("이렇게 적은 분이 있었어요. '…'"). 따옴표 안에는 '그 사람 말'을 글자 그대로만 넣는다.
- ${hasMemo ? '글쓴이 메모에 있는 일은 "저는"으로 말하고 그것이 먼저다. 그 사연은 메모와 겹치는 데서 "나만 그런 게 아니더라"로 붙인다. ' : ''}그 일을 글쓴이가 겪었다고 하지 않는다("저도 해 봤는데", "우리 집은", "제가 써 보니"). 겪지 않은 일을 겪었다고 하면 믿고 돈을 쓰는 사람을 속이는 것이다.
- ${NEXT[place]}
- 사연은 글 전체에 둘까지, 서로 다른 자리에 쓴다. 적혀 있지 않은 횟수나 날짜는 보태지 않는다. 어디에 올라온 글인지는 말하지 않는다.`;
}

/** Said last for a photo post: a scene asked for only in the middle came back as one sentence (measured 2026-12-30). */
export const storyReminder = (stories: readonly LivedStory[] | null | undefined): string => (stories?.length
  ? '[도입에 꼭 들어갈 장면]\n손님이 처음 한 말이나 우리를 부른 까닭 바로 다음에, [겪은 사람들]의 사연 하나를 네 문장에서 여섯 문장짜리 장면으로 푼다. 못 하게 된 것이나 하게 된 짓이 눈에 보이는 사연을 고르고, 그 대목을 꼭 넣는다. 이 일을 겪으면 누구나 하는 일로 말하고, 한 문장에 일 하나씩이다. 이 장면이 든 만큼 도입은 길어도 된다. 이 손님이나 우리가 그랬다고는 하지 않는다.' : '');
