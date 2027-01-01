// 「고쳐서 다시 쓰기」: the article is mended against the posts on the first page, with a source for every new line (2026-12-30).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { StructuredContent } from '../contentGenerator';
import type { ProbedPost, SerpProbeReport } from '../analytics/serpProbe';
import { findProbe, findWriting, rememberProbe, rememberWriting } from '../content/rivalRewrite/recentWriting';
import { buildRivalPrompt, copiesRival, parseRivalNotes, readablePosts } from '../content/rivalRewrite/rivalRead';
import { finishedBenchmark, sheetOf } from '../content/rivalRewrite/rivalScore';
import { runRivalRewrite, type RivalRewriteInput } from '../content/rivalRewrite/runRivalRewrite';
import { readRewriteRequest } from '../main/ipc/rivalRewriteHandlers';

const DULL = '겨울이 되면 많은 분들이 전기장판을 꺼내시게 되지요';
const HELD = '저는 침대 끝에 접지 단자부터 물려 두고 켭니다';
const PLAIN = '하루에 여덟 시간쯤 켠다고 치면 한 달 요금이 궁금해집니다';
const content = {
  selectedTitle: '전기장판 전기요금 한 달 얼마나 나올까', introduction: `${DULL}\n${PLAIN}`,
  headings: [
    { title: '전기장판 소비전력 보는 자리', summary: `${HELD}\n소비전력은 제품 뒷면 라벨에 적혀 있습니다\n라벨을 찾았다면 켜 두는 시간을 곱하면 됩니다`, images: ['a.jpg'] },
    { title: '전기장판 요금이 갑자기 뛰는 까닭', summary: '전기장판만 켠다고 요금이 뛰지는 않습니다\n다른 난방 기구를 같이 켜면 누진 구간이 올라갑니다' },
  ],
  conclusion: '오늘 밤 라벨부터 한번 찾아보세요', bodyPlain: '', hashtags: [],
} as unknown as StructuredContent;

const TWO = '하루 8시간씩 30일을 켜면 24kWh를 쓰게 된다';
const ONE = '세탁은 한 달에 한 번 찬물 손빨래가 좋다';
const filler = '전기장판을 고를 때는 크기와 온도 조절 단계를 먼저 살피는 사람이 많다. 침대에 깔 것인지 바닥에 깔 것인지에 따라 알맞은 두께가 달라지고, 조절기를 어느 쪽에 두는지도 잠자리에서는 꽤 중요하다. 겨울마다 새로 사는 대신 보관을 잘하면 여러 해를 쓴다. '.repeat(3);
const post = (title: string, body: string): ProbedPost => ({ item: { title: `<b>${title}</b>`, link: '', description: '', bloggername: '', bloggerlink: '', postdate: '20261201' }, body, bodyLength: body.length, evaluation: null });
const report: SerpProbeReport = {
  keyword: '전기장판 전기요금', mode: 'seo', probedAt: '', itemCount: 4, successCount: 3,
  posts: [post('전기장판 전기요금 계산', `${filler}${TWO}. 100W 제품 기준이다.`), post('전기장판 요금 실제로', `${filler}100W 전기장판은 ${TWO}고 한다.`), post('전기장판 세탁', `${filler}${ONE}.`), post('짧은 글', '짧다')],
  baseline: { avgFinalScore: 70, avgModeScore: 60, avgSafetyScore: 90, avgHumanlikeScore: 60, avgBodyLength: 1500, avgConcreteNumbers: 6, avgDirectExperience: 2, avgAiClicheCount: 1, medianFinalScore: 70 },
};

const block = (why: string, find: string, replace: string, proof = ''): string => `@@ ${why}\n<<<\n${find}\n===\n${replace}\n>>>${proof ? `\n근거: ${proof}` : ''}`;
const NEW_LINE = '100W 전기장판이라면 하루 8시간씩 30일에 24kWh쯤 씁니다';
const NOTES = [
  `빠짐: 한 달에 전기를 얼마나 쓰는지 | 1, 2 | ${TWO} | 전기장판 한 달 전력량`,
  `빠짐: 세탁은 어떻게 하는지 | 3 | ${ONE} | 전기장판 세탁 방법`,
  '빠짐: 지어낸 물음 | 1 | 어느 글에도 없는 문장을 지어냈다 | 없음',
  `나감: ${DULL} | 아는 말`, `붙듦: ${HELD}`,
].join('\n');
const GOES = block('군더더기', DULL, '');
const ANSWERS = block('알맹이', PLAIN, NEW_LINE, '하루 8시간씩 30일을 켜면 24kWh를 쓰게 된다');
const HEADING = block('말맛', '전기장판 소비전력 보는 자리', '소비전력 라벨은 어디에');
const LOSES_HELD = block('말맛', HELD, '접지는 꼭 하세요');

type Kind = 'compare' | 'mend' | 'fact' | 'choose';
const kindOf = (prompt: string): Kind => (prompt.includes('글을 고르는 편집자') ? 'compare' : prompt.includes('마지막으로 손보는 사람') ? 'mend' : prompt.includes('사실만 맞춰 보는 사람') ? 'fact' : 'choose');
const pick = (likes: (line: string) => boolean) => (prompt: string): string => [...prompt.matchAll(/〔자리 (\d+)〕\n가: ([\s\S]*?)\n나: ([\s\S]*?)\n〔자리/gu)].map((m) => `자리 ${m[1]}: ${likes(m[2]!) ? '가' : '나'} | 까닭`).join('\n');
const isNew = (line: string): boolean => line.startsWith('(이 줄 없이') || line.includes('24kWh쯤');
const allRight = (prompt: string): string => [...prompt.matchAll(/^자리 (\d+)\n원래:/gmu)].map((m) => `자리 ${m[1]}: 맞음`).join('\n');

function play(answers: Partial<Record<Kind, (prompt: string) => string>> = {}, extra: Partial<RivalRewriteInput> = {}) {
  const asked: Kind[] = []; const prompts: string[] = []; const steps: number[] = []; const logs: string[] = []; const searched: string[] = [];
  const script: Record<Kind, (prompt: string) => string> = { compare: () => NOTES, mend: () => [GOES, ANSWERS, HEADING, LOSES_HELD].join('\n'), fact: allRight, choose: pick(isNew), ...answers };
  const result = runRivalRewrite({
    content, mode: 'seo', keyword: '전기장판 전기요금', report, source: null, today: '2026년 12월 30일', subscription: true,
    ask: async (prompt) => { const kind = kindOf(prompt); asked.push(kind); prompts.push(prompt); return script[kind](prompt); },
    search: async (query) => { searched.push(query); return []; }, onStep: (step) => steps.push(step), log: (line) => logs.push(line), ...extra,
  });
  return { asked, prompts, steps, logs, searched, result };
}
const allText = (next: StructuredContent): string => [next.introduction, ...(next.headings ?? []).map((h) => h.content), next.conclusion].join('\n');

describe('고쳐서 다시 쓰기', () => {
  it('상위 글에만 있던 답을 근거와 함께 넣는다', async () => {
    const { asked, steps, result } = play();
    const { status, content: next, edits, added, rivals } = await result;
    expect(status).toBe('changed');
    expect(allText(next)).toContain(NEW_LINE);
    expect(edits).toEqual([{ old: PLAIN, next: NEW_LINE }]);
    expect(added).toEqual(['한 달에 전기를 얼마나 쓰는지']);
    expect(rivals).toBe(3);
    expect(steps).toEqual([0, 1, 2, 3]);
    expect(asked).toEqual(['compare', 'mend', 'fact', 'choose', 'choose', 'choose']);
  });

  it('검색 글의 뻔한 줄은 조건이 들었을 수 있어 빼지 않고, 홈판 글에서는 뺀다', async () => {
    const { logs, result } = play();
    expect(allText((await result).content)).toContain(DULL);
    expect(logs.join('\n')).toContain('빼기만 함');
    expect(allText((await play({}, { mode: 'homefeed' }).result).content)).not.toContain(DULL);
  });

  it('소제목과 사진, 내 글에만 있는 줄은 건드리지 않는다', async () => {
    const next = (await play().result).content;
    expect((next.headings ?? []).map((h) => h.title)).toEqual((content.headings ?? []).map((h) => h.title));
    expect((next.headings?.[0] as { images?: string[] }).images).toEqual(['a.jpg']);
    expect(allText(next)).toContain(HELD);
    expect(String(content.introduction)).toContain(DULL);
  });

  it('한 편만 말한 답은 따로 찾아보고, 못 찾으면 쓰지 않는다', async () => {
    const { searched, prompts, logs, result } = play();
    await result;
    expect(searched).toEqual(['전기장판 세탁 방법']);
    expect(prompts[1]).not.toContain('세탁은 어떻게 하는지');
    expect(prompts[1]).toContain('한 달에 전기를 얼마나 쓰는지');
    expect(logs.join('\n')).toContain('확인 못 한 1가지는 뺌');
  });

  it('읽는 사람이 원래 줄을 고르면 글은 그대로다', async () => {
    const { result } = play({ choose: pick((line) => !isNew(line)) });
    const { status, content: next, edits } = await result;
    expect(status).toBe('kept');
    expect(next).toBe(content);
    expect(edits).toEqual([]);
  });

  it('자료와 다른 줄은 버리고, 맞춰 보지 못하면 새 사실은 쓰지 않는다', async () => {
    const wrong = await play({ fact: (prompt) => allRight(prompt).replace('자리 1: 맞음', '자리 1: 틀림 | 24kWh가 아니다') }).result;
    expect(allText(wrong.content)).not.toContain('24kWh');
    const unread = await play({ fact: () => { throw new Error('끊김'); } }).result;
    expect(unread.status).toBe('kept');
  });

  it('내 키로 쓰는 엔진에서는 심사 셋을 부르지 않는다', async () => {
    const { asked, result } = play({}, { subscription: false });
    expect((await result).status).toBe('changed');
    expect(asked).toEqual(['compare', 'mend', 'fact']);
  });

  it('멈추면 바로 끝나고, 못 읽은 답은 까닭과 함께 알린다', async () => {
    const controller = new AbortController();
    const { asked, result } = play({ compare: () => { controller.abort(new Error('REWRITE_STOPPED')); return NOTES; } }, { signal: controller.signal });
    await expect(result).rejects.toThrow('REWRITE_STOPPED');
    expect(asked).toEqual(['compare']);
    await expect(play({ compare: () => '잘 모르겠습니다' }).result).rejects.toThrow('답을 읽지 못했습니다');
    await expect(play({}, { report: { ...report, posts: [] } }).result).rejects.toThrow('네이버에서 견줄 글을 찾지 못했습니다');
  });

  it('제목은 바꾸지 않고 권하기만 한다. 글에 없는 숫자가 든 제목은 권하지 않는다', async () => {
    const dull = { ...content, selectedTitle: '겨울밤을 따뜻하게 보내는 이야기' } as StructuredContent;
    const with_ = (title: string) => play({ compare: () => `${NOTES}\n제목: ${title}` }, { content: dull }).result;
    const good = await with_('전기장판 전기요금 한 달 켜면 얼마나 나올까');
    expect(good.titleIdea).toBe('전기장판 전기요금 한 달 켜면 얼마나 나올까');
    expect(good.content.selectedTitle).toBe(dull.selectedTitle);
    expect((await with_('전기장판 전기요금 한 달 9900원에 끝내는 법')).titleIdea).toBe('');
  });
});

describe('상위 글에서 적어 온 것', () => {
  const rivals = readablePosts(report.posts.map((item) => ({ title: item.item.title, body: item.body })));
  it('읽을 수 없는 글은 빼고 제목의 꼬리표를 지운다', () => {
    expect(rivals.map(({ title }) => title)).toEqual(['전기장판 전기요금 계산', '전기장판 요금 실제로', '전기장판 세탁']);
  });
  it('상위 글에 글자 그대로 없는 답과 내 글에 없는 줄은 버린다', () => {
    const notes = parseRivalNotes(`${NOTES}\n나감: 내 글에 없는 줄입니다 | 아는 말`, allText(content) + PLAIN + DULL + HELD, rivals)!;
    expect(notes.gaps.map(({ posts }) => posts)).toEqual([[1, 2], [3]]);
    expect(notes.left).toHaveLength(1);
    expect(notes.held).toEqual([HELD]);
    expect(parseRivalNotes('', '', rivals)).toBeNull();
  });
  it('남의 문장을 그대로 옮긴 줄을 알아본다', () => {
    expect(copiesRival(filler.slice(0, 60), rivals, '')).toBe(true);
    expect(copiesRival(filler.slice(0, 60), rivals, filler)).toBe(false);
    expect(copiesRival(NEW_LINE, rivals, '')).toBe(false);
  });
  it('홈판 글에는 홈판 독자의 기준으로 묻고, 제목이 괜찮으면 제목은 묻지 않는다', () => {
    const base = { keyword: '김두팔', article: '글', rivals, today: '오늘' };
    expect(buildRivalPrompt({ ...base, mode: 'homefeed' })).toContain('이야기가 안 나아가거나');
    expect(buildRivalPrompt({ ...base, mode: 'seo' })).not.toContain('고친 제목');
    expect(buildRivalPrompt({ ...base, mode: 'seo', titleTrouble: '키워드가 없다' })).toContain('제목: 고친 제목');
  });
});

describe('무엇으로 쓴 글인지 기억하기', () => {
  const source = { mode: 'seo', material: '자료', memo: '', request: '' };
  it('제목을 바꿔도 소제목으로, 소제목을 바꿔도 제목으로 찾는다', () => {
    rememberWriting(content, source);
    expect(findWriting({ ...content, selectedTitle: '다른 제목' })).toBe(source);
    expect(findWriting({ selectedTitle: content.selectedTitle, headings: [{ title: '바꾼 소제목' }] })).toBe(source);
    expect(findWriting({ selectedTitle: '처음 보는 글', headings: [] })).toBeNull();
  });
  it('읽어 둔 첫 화면은 한 시간만 쓰고, 채점표가 다르면 새로 읽는다', () => {
    rememberProbe(report, 1000);
    expect(findProbe('전기장판  전기요금', 'seo', 2000)).toBe(report);
    expect(findProbe('전기장판 전기요금', 'homefeed', 2000)).toBeNull();
    expect(findProbe('전기장판 전기요금', 'seo', 1000 + 61 * 60_000)).toBeNull();
    expect([sheetOf('homefeed'), sheetOf('mate'), sheetOf('custom')]).toEqual(['homefeed', 'seo', 'seo']);
  });
  it('카드의 점수는 다 쓴 글로 다시 매긴다', () => {
    const marked = finishedBenchmark(content, report);
    expect(marked.ourFinalScore).toBeGreaterThan(0);
    expect(marked.serpAvgFinalScore).toBe(70);
  });
});

describe('단추가 끝까지 이어져 있다', () => {
  const read = (file: string): string => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  it('화면이 보낸 글만 받고, 키워드가 없거나 짧으면 까닭을 말한다', () => {
    const long = { ...content, headings: [{ title: '소제목', content: filler }] };
    const request = readRewriteRequest({ keyword: ' 전기장판 ', mode: '이상한 값', generator: 'agent-codex', content: { ...long, images: ['x'] } });
    expect(request).toMatchObject({ keyword: '전기장판', mode: 'seo', generator: 'agent-codex' });
    expect(readRewriteRequest({ content: long })).toContain('키워드');
    expect(readRewriteRequest({ keyword: '전기장판', content: {} })).toContain('짧습니다');
    expect(readRewriteRequest(null)).toContain('키워드');
  });
  it('처리기 · 통로 · 화면 묶음 · 모양이 모두 등록돼 있다', () => {
    for (const file of ['main.ts', 'main/ipc/index.ts']) expect(read(file)).toContain('registerRivalRewriteHandlers();');
    for (const channel of ['serp:rewrite', 'serp:rewriteStop', 'serp:rewriteStep']) expect(read('preload.ts')).toContain(`'${channel}'`);
    expect(read('../scripts/copy-static.mjs')).toContain("'serpRewrite.js'");
    expect(read('../public/index.html')).toContain('serp-rewrite.css');
    expect(read('renderer/renderer.ts').match(/bindSerpRewriteButton\(/gu)).toHaveLength(3);
  });
  it('고친 글이 저장이나 발행을 스스로 시작하지 않는다', () => {
    const screen = read('renderer/modules/serpRewrite.ts');
    expect(screen).not.toMatch(/runAutomation|startAutomation|publish\(/u);
  });
});
