import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { isImageAlreadyUsed, seedThumbnailIdentity } from '../automation/imageIdentity';
import { planImageTextInterleave } from '../automation/imageTextInterleavePlan';
import { normalizePublishImageSequence } from '../image/publishImageSequence';
import { buildPhotoCover, pickCover } from '../imageNarrative/placement/photoCover';
import type { InferenceMode, InferenceResponse } from '../imageNarrative/types';

const photo = (imageId: string, result: Partial<InferenceResponse['result']> = {}): InferenceResponse => ({
  imageId, provider: 'gemini', latencyMs: 1,
  result: { scene_type: 'other', location_hint: '', food_items: [], mood_keywords: [], description_ko: imageId, confidence: 0.9, ...result } as InferenceResponse['result'],
});
const work = (id: string, work_stage: 'before' | 'during' | 'after', work_part = '욕실 바닥'): InferenceResponse => photo(id, { work_stage, work_part });
const pick = (mode: InferenceMode, photos: readonly InferenceResponse[], ...sections: string[][]) => pickCover({ mode, orderedResults: photos }, sections.map((imageRefs) => ({ imageRefs })));
const paint = (width: number, height: number, background: string): Promise<Buffer> => sharp({ create: { width, height, channels: 3, background } }).png().toBuffer();
const colorAt = async (url: string, left: number, top: number): Promise<number[]> =>
  [...await sharp(Buffer.from(url.split(',')[1]!, 'base64')).extract({ left, top, width: 1, height: 1 }).raw().toBuffer()];

describe('사진 글의 대표 사진: 본문 사진을 빼 오지 않고 따로 만든다', () => {
  it('같은 곳의 손대기 전과 끝난 뒤를 짝짓고, 다른 곳끼리는 붙이지 않는다', () => {
    const job = [work('a', 'before'), work('b', 'during'), work('c', 'after', '욕실 바닥 배수구 둘레'), work('d', 'after')];
    expect(pick('work', job, ['a', 'b'], ['c', 'd'])).toEqual({ kind: 'pair', before: 'a', after: 'd' });
    expect(pick('work', [work('a', 'before'), work('b', 'after', '주방')], ['a'], ['b'])).toEqual({ kind: 'single', id: 'b' });
    expect(pick('work', [work('a', 'before', ''), work('b', 'during', ''), work('c', 'after', '')], ['a', 'b', 'c'])).toEqual({ kind: 'single', id: 'c' });
  });

  it('다른 글은 맨 처음 만나는 사진이 아닌 것을 쓴다', () => {
    const trip = ['a', 'b', 'c', 'd'].map((id) => photo(id));
    expect(pick('travel', trip, ['a', 'b'], ['c', 'd'])).toEqual({ kind: 'single', id: 'c' });
    expect(pick('travel', trip, ['a', 'b', 'c', 'd'])).toEqual({ kind: 'single', id: 'b' });
    expect(pick('food', [photo('a'), photo('b'), photo('c', { food_items: ['국밥'] })], ['a', 'b'], ['c'])).toEqual({ kind: 'single', id: 'c' });
    expect(pick('promo', trip, ['b', 'a'], ['c'])).toEqual({ kind: 'single', id: 'b' });
    expect(pick('daily', [photo('a')], ['a'])).toEqual({ kind: 'single', id: 'a' });
    expect(pick('daily', [])).toBeNull();
  });

  it('가로 사진은 위아래로, 세로 사진은 나란히 놓는다. 작업 전이 먼저다', async () => {
    const wide = await buildPhotoCover({ kind: 'pair', before: 'a', after: 'b' }, [{ imageId: 'a', buffer: await paint(400, 300, '#ff0000') }, { imageId: 'b', buffer: await paint(400, 300, '#0000ff') }]);
    expect(wide).toMatch(/^data:image\/jpeg;base64,/u);
    expect((await colorAt(wide!, 700, 200))[0]).toBeGreaterThan(200);
    expect((await colorAt(wide!, 700, 700))[2]).toBeGreaterThan(200);
    const tall = await buildPhotoCover({ kind: 'pair', before: 'a', after: 'b' }, [{ imageId: 'a', buffer: await paint(300, 400, '#ff0000') }, { imageId: 'b', buffer: await paint(300, 400, '#0000ff') }]);
    expect((await colorAt(tall!, 200, 700))[0]).toBeGreaterThan(200);
    expect((await colorAt(tall!, 700, 700))[2]).toBeGreaterThan(200);
  });

  it('읽을 수 없는 사진이면 대표 사진 없이 넘어가고 글은 막지 않는다', async () => {
    expect(await buildPhotoCover({ kind: 'single', id: 'a' }, [{ imageId: 'a', buffer: Buffer.from('not a picture') }])).toBeNull();
    expect(await buildPhotoCover({ kind: 'single', id: 'gone' }, [])).toBeNull();
    expect(await buildPhotoCover(null, [])).toBeNull();
  });

  it('올릴 때 대표 사진은 맨 위에 한 번, 본문 사진은 저마다 제 글 위에 남는다', () => {
    const headings = [{ title: '바닥을 뜯어 보니' }, { title: '방수하고 하루' }];
    const words = ['손대기 전에는 둘레만 뜯으려고 했는데 옆 타일까지 들떠 있었어요.\n\n뜯은 뒤에 보니 방수층이 갈라져 있더라고요.', '두 번 칠하고 하루를 말렸어요. 그 하루는 말리기만 했어요.\n\n타일을 다시 붙이고 나니 3일이 지나 있었어요.'];
    const own = [1, 2, 3, 4].map((n) => { const at = n < 3 ? 0 : 1; const url = `data:image/jpeg;base64,photo${n}`; return { filePath: url, url, previewDataUrl: url, provider: 'narrative', heading: headings[at]!.title, headingIndex: at, originalIndex: at }; });
    const cover = { filePath: 'data:image/jpeg;base64,cover', url: 'data:image/jpeg;base64,cover', previewDataUrl: 'data:image/jpeg;base64,cover', provider: 'narrative', heading: '🖼️ 썸네일', isThumbnail: true };
    const sent = normalizePublishImageSequence({ headings } as never, [cover, ...own] as never, { thumbnailPath: cover.filePath } as never) as any[];
    expect(sent.filter((image) => image.isThumbnail).map((image) => image.filePath)).toEqual([cover.filePath]);
    const used = new Set<string>();
    seedThumbnailIdentity(used, { thumbnailPath: cover.filePath, images: sent } as never);
    const under = headings.map((_, i) => planImageTextInterleave<any>(sent.filter((image) => !image.isThumbnail && image.headingIndex === i && !isImageAlreadyUsed(used, image)), words[i]!)
      .map(({ images, text }) => `${images.map((image: any) => image.filePath.slice(-6)).join('+')}:${text.slice(0, 4)}`));
    expect(under).toEqual([['photo1:손대기 ', 'photo2:뜯은 뒤'], ['photo3:두 번 ', 'photo4:타일을 ']]);
  });
});
