// [2026-11-04 사장님 "코덱스 이미지는 병렬로 한번에 생성가능한가요?"] Codex 구독 이미지(codex-image)도 젠스파크처럼
//   소제목 항목을 먼저 모두 만들어 한 번에 요청한다. main 이 한 세션 한 장씩 4개를 동시에 돌린다(codexImageGenerator.test.ts).
//   받은 칸은 그대로 쓰고, 못 받은 칸만 지금처럼 1장씩 만든다(엔진을 바꾸지 않는다).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (rel: string): string => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

describe('이미지 관리 탭 AI 이미지 생성 (headingImageGen) — codex-image 한 번에 요청', () => {
  const tab = read('renderer/modules/headingImageGen.ts');
  const start = tab.indexOf('let gsTabPrefetched');
  const batchAnchor = 'const gsTabItems = gsPrefetchBatchProvider(imageSource) && !isShoppingConnectForCurrentPost()';
  const callBlock = tab.slice(tab.indexOf(batchAnchor), tab.indexOf('const results: Array<any | null> = [];', start));

  it('엔진 판정은 한 번에 요청하는 엔진 목록(젠스파크·codex-image)을 쓰고, 쇼핑커넥트는 제외한다', () => {
    expect(tab).toContain(batchAnchor);
    expect(tab).toMatch(/import \{[^}]*gsPrefetchBatchProvider[^}]*\} from '\.\.\/\.\.\/image\/fullAuto\/gensparkBodyPrefetch\.js'/);
    expect(tab).not.toMatch(/imageSource === 'genspark' && filteredHeadings\.length/);
  });

  // [2026-11-04] 사장님: 풀오토는 썸네일에 글자가 들어가는데 이미지 관리 탭은 안 들어간다. 썸네일 칸이 본문과 함께
  //   한 번에 나가 글자 없는 일반 이미지가 됐다(썸네일 디렉터는 한 장짜리 호출에만 붙는다). 풀오토와 같은 규칙으로 뺀다.
  it('썸네일 칸은 한 번에 요청에서 빠지고(풀오토와 같은 gsPrefetchBodyIndexes) 1장씩 경로가 만든다', () => {
    expect(callBlock).toMatch(/isThumbnail: gsTabTitle\.includes\('🖼️ 썸네일'\) \|\| gsTabTitle\.includes\('📌 썸네일'\),/);
    expect(callBlock).toContain('const gsTabBodyIndexes = gsPrefetchBodyIndexes(imageSource, gsTabItems);');
    expect(callBlock).toContain('const gsTabBatch = gsTabBodyIndexes.map((i: number) => gsTabItems[i]);');
    expect(callBlock).not.toMatch(/isThumbnail: false,/);
  });

  it('소제목 항목을 먼저 모두 만들어 generateImagesWithCostSafety 를 한 번만 부른다(일부 결과 허용)', () => {
    expect(callBlock.match(/generateImagesWithCostSafety\(/g)).toHaveLength(1);
    expect(callBlock).toMatch(/provider: imageSource,\s*items: gsTabBatch,/);
    expect(callBlock).toMatch(/allowPartialResults: true,/);
    // Same item shape the single path builds: heading, prompt, englishPrompt, no text, reference image.
    expect(callBlock).toMatch(/heading: heading\.title,\s*prompt: heading\.prompt,\s*englishPrompt: heading\.prompt,\s*isThumbnail: [^,]+,\s*allowText: false,/);
    expect(callBlock).toMatch(/\.\.\.resolveReferenceImageForHeading\(gsTabTitle\.trim\(\)\)/);
  });

  it('받은 이미지는 위치가 아니라 소제목 이름으로 칸에 맞춘다 (본문 칸만)', () => {
    expect(callBlock).toMatch(/gsTabPrefetched = gsPrefetchMatchImages\(gsTabItems, gsTabBodyIndexes, /);
  });

  it('진행 로그는 엔진 이름을 gsPrefetchLabel 로 쓴다 (codex-image 를 "젠스파크"라고 부르지 않는다)', () => {
    expect(callBlock).toMatch(/\$\{gsPrefetchLabel\(imageSource\)\}: 소제목 이미지/);
    expect(callBlock).not.toMatch(/`[^`]*젠스파크/);
  });

  it('요청이 통째로 실패해도 멈추지 않고, 못 받은 칸은 1장씩 만든다', () => {
    expect(callBlock).toMatch(/catch \(gsTabError\) \{[\s\S]*1장씩 만듭니다/);
    expect(callBlock).toContain('if (generationStopIsEngineLevelError(gsTabError, imageSource)) throw gsTabError;');
    expect(callBlock.replace('throw gsTabError;', '')).not.toMatch(/throw /);
  });

  it('받은 칸은 엔진 분기보다 먼저 쓰고, codex-image 1장 경로는 그대로 남아 있다', () => {
    expect(tab).toMatch(/const gsTabReady = gsTabPrefetched\.get\(i\);\s*if \(gsTabReady\) \{[\s\S]*?\} else if \(isShoppingConnectForCurrentPost\(\)\) \{/);
    const one = tab.slice(
      tab.indexOf('const generateOne = async (heading: any, i: number)', start),
      tab.indexOf(batchAnchor, start),
    );
    expect(one).toMatch(/imageSource === 'dropshot' \|\| imageSource === 'genspark' \|\| imageSource === 'codex-image'/);
    // The single path still sends exactly one item per call.
    const branch = one.slice(one.indexOf("imageSource === 'codex-image'"));
    expect(branch).toMatch(/items: \[\{\s*heading: headingForImage,[\s\S]*?\}\],\s*postTitle: blogTitle,/);
  });

  it('요청은 소제목 반복문보다 앞에서 한 번 끝난다', () => {
    expect(tab.indexOf('items: gsTabBatch')).toBeLessThan(tab.indexOf('const result = await generateOne(filteredHeadings[i], i);'));
  });
});

describe('반자동·풀오토 소제목 이미지 (fullAutoFlow.generateAIImagesForHeadings) — codex-image 한 번에 요청', () => {
  const flow = read('renderer/modules/fullAutoFlow.ts');
  const fn = flow.slice(flow.indexOf('async function generateAIImagesForHeadings'), flow.indexOf('const PUBLISH_AUTOMATION_TIMEOUT_MS'));
  const prefetch = fn.slice(fn.indexOf('let prebuiltItems = [];'), fn.indexOf('const results = [];'));

  it('엔진 판정은 한 번에 요청하는 엔진 목록을 쓰고, 항목은 모두 먼저 만든다', () => {
    expect(prefetch).toMatch(/if \(gsPrefetchBatchProvider\(imageSource\) && headings\.length >= 2 && !isFullAutoStopRequested\(\)\) \{/);
    expect(prefetch).toMatch(/prebuiltItems\.push\(await buildBodyImageItem\(headings\[i\], i\)\)/);
    expect(flow).toMatch(/import \{[^}]*gsPrefetchBatchProvider[^}]*\} from '\.\.\/\.\.\/image\/fullAuto\/gensparkBodyPrefetch\.js'/);
    expect(prefetch).not.toMatch(/imageSource === 'genspark'/);
  });

  it('한 번의 호출에 모든 항목을 싣고(일부 결과 허용), 소제목 이름으로 칸에 맞춘다', () => {
    expect(prefetch.match(/generateImagesWithCostSafety\(/g)).toHaveLength(1);
    expect(prefetch).toMatch(/provider: imageSource,[\s\S]*?items: prebuiltItems,[\s\S]*?allowPartialResults: true,/);
    expect(prefetch).toMatch(/gsSemiPrefetched = gsPrefetchMatchImages\(prebuiltItems, prebuiltItems\.map\(\(_item, i\) => i\), /);
  });

  it('항목 모양은 1장 경로와 같다 (buildBodyImageItem 하나를 두 경로가 함께 쓴다 — 비율·참조 이미지 포함)', () => {
    const build = fn.slice(fn.indexOf('const buildBodyImageItem = async (heading, i) => {'), fn.indexOf('let gsSemiPrefetched'));
    expect(build).toMatch(/isThumbnail: false,\s*allowText: false,/);
    expect(build).toMatch(/imageRatio: globalSettings\.subheadingRatio \|\| imageRatio,/);
    expect(build).toMatch(/\.\.\.ref,/);
    expect(fn).toMatch(/const imageItem = prebuiltItem \|\| await buildBodyImageItem\(heading, i\);/);
  });

  it('진행 로그는 엔진 이름을 gsPrefetchLabel 로 쓴다', () => {
    expect(prefetch).toMatch(/\$\{gsPrefetchLabel\(imageSource\)\}: 소제목 이미지/);
    expect(prefetch).not.toMatch(/`[^`]*젠스파크/);
  });

  it('요청이 실패하거나 못 받은 칸이 있으면 그 칸만 지금처럼 1장씩 만든다 (다른 엔진으로 바꾸지 않는다)', () => {
    expect(prefetch).toMatch(/catch \(gsSemiError\) \{[\s\S]*1장씩 만듭니다/);
    const one = fn.slice(fn.indexOf('const generateOne = async (heading, i, prebuiltItem = null) => {'));
    expect(one.indexOf('gsSemiPrefetched.get(i)')).toBeGreaterThan(0);
    expect(one.indexOf('gsSemiPrefetched.get(i)')).toBeLessThan(one.indexOf('items: [imageItem]'));
    expect(one).toMatch(/provider: imageSource,\s*imageModel,\s*items: \[imageItem\],/);
    expect(fn).toMatch(/generateOne\(headings\[i\], i, prebuiltItems\[i\] \|\| null\)/);
  });
});

describe('발행 자동화 (multiAccountManager.generateImagesForAutomation) — codex-image 도 같은 한 번에 요청', () => {
  const mam = read('renderer/modules/multiAccountManager.ts');
  const fnStart = mam.indexOf('const shoppingBatchPlan = isShoppingConnect');
  const loopStart = mam.indexOf('for (let itemIndex = 0; itemIndex < itemsForGeneration.length; itemIndex++) {', fnStart);
  const block = mam.slice(mam.indexOf('const gsPrefetchIndexes', fnStart), loopStart);

  it('본문 항목만 한 번에 요청한다 (썸네일은 연출 때문에 루프에서 따로)', () => {
    expect(block).toMatch(/gsPrefetchBodyIndexes\(provider, itemsForGeneration\)/);
    expect(block).toMatch(/items: gsPrefetchItems,/);
    expect(block).toMatch(/allowPartialResults: true,/);
    expect(block).not.toMatch(/thumbnailDirector/);
    expect(block).toMatch(/gsPrefetched = gsPrefetchMatchImages\(itemsForGeneration, gsPrefetchIndexes,/);
  });

  it('진행 로그는 엔진 이름을 gsPrefetchLabel 로 쓴다', () => {
    expect(block).toMatch(/\$\{gsPrefetchLabel\(provider\)\}: 소제목 이미지/);
    expect(block).not.toMatch(/`[^`]*젠스파크/);
    expect(mam).toMatch(/import \{[^}]*gsPrefetchLabel[^}]*\} from '\.\.\/\.\.\/image\/fullAuto\/gensparkBodyPrefetch\.js'/);
  });

  it('못 받은 칸은 루프에서 1장씩 만든다', () => {
    expect(block).toMatch(/catch \(gsPrefetchError\) \{[\s\S]*1장씩 만듭니다/);
    const loopHead = mam.slice(loopStart, mam.indexOf('for (let attempt = 1; attempt <= MAX_RETRIES', loopStart));
    expect(loopHead).toMatch(/const gsReady = gsPrefetched\.get\(itemIndex\);\s*if \(gsReady\) \{[\s\S]*continue;/);
  });
});

describe('전체 흐름 풀오토 (fullAutoFlow 본문 이미지) — 이미 한 번에 보낸다', () => {
  it('모든 본문 항목을 한 호출로 보내므로 main 의 동시 실행이 그대로 쓰인다', () => {
    const flow = read('renderer/modules/fullAutoFlow.ts');
    expect(flow).toMatch(/items: fullAutoBodyItems,/);
  });
});
