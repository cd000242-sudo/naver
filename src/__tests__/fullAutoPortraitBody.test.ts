/**
 * v2.11.420 — homefeed full auto: body pictures are portrait 3:4 (800x1067), the thumbnail stays 800x800.
 * Owner decision 2026-11-17 (docs/plan-fullauto-portrait-2026-11-17.md): the LDB short built from a post fills the
 * screen only with portrait pictures; Naver's list crop wants a square thumbnail. Real sharp, real files.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import os from 'os';
import path from 'path';
import fs from 'fs/promises';
import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import {
  currentImageFrameTarget, currentSquareImageTarget, normalizeImageFrameTarget, resolveCallImageFrameTarget,
  runWithImageFrameTarget, runWithSquareImageTarget,
} from '../image/squareImageTarget';
import { FULL_AUTO_HOMEFEED_SECTION_FRAME, describeFullAutoImagePolicy, resolveFullAutoImagePolicy } from '../image/fullAuto/fullAutoImagePolicy';
import { buildFullAutoImageCallOptions } from '../image/fullAuto/fullAutoImageRequest';
import { evaluateFullAutoImageReadiness } from '../image/fullAuto/fullAutoPublishDecision';

function inMemoryBlobStore() {
  let id = 0;
  const store = new Map<string, { bytes: Uint8Array; meta: any }>();
  return {
    write: async (bytes: Uint8Array, meta: { mimeType: string; width: number; height: number }) => {
      const blobId = `PB_${++id}`;
      const full = { blobId, ...meta, byteSize: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), createdAt: Date.now() };
      store.set(blobId, { bytes, meta: full });
      return full;
    },
    read: async (blobId: string) => {
      const entry = store.get(blobId);
      return entry ? { ok: true as const, bytes: entry.bytes, meta: entry.meta } : { ok: false as const, reason: 'missing' as const, placeholder: '' };
    },
    has: async (blobId: string) => store.has(blobId),
    hasMany: async (ids: string[]) => ids.map((blobId) => store.has(blobId)),
    materializeTempFile: async () => null,
  };
}
async function png(width: number, height: number): Promise<Buffer> {
  const sharp = (await import('sharp')).default;
  const base = sharp({ create: { width, height, channels: 3, background: { r: 20, g: 30, b: 40 } } });
  const spot = await sharp({ create: { width: Math.round(height / 3), height: Math.round(height / 3), channels: 3, background: { r: 250, g: 220, b: 40 } } }).png().toBuffer();
  return base.composite([{ input: spot, left: Math.round(width * 0.6), top: Math.round(height / 3) }]).png().toBuffer();
}
async function dims(filePath: string): Promise<{ width: number; height: number }> {
  const sharp = (await import('sharp')).default;
  const meta = await sharp(filePath).metadata();
  return { width: meta.width || 0, height: meta.height || 0 };
}

let tmpDir = '';
beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fullauto-portrait-'));
  process.env.TEST_MODE = 'true';
  process.env.GENERATED_IMAGES_DIR = tmpDir;
  const { _setBlobStoreInstanceForTesting } = await import('../main/blobStore/singleton.js');
  _setBlobStoreInstanceForTesting(inMemoryBlobStore() as any);
});
afterEach(async () => {
  delete process.env.TEST_MODE;
  delete process.env.GENERATED_IMAGES_DIR;
  const { _setBlobStoreInstanceForTesting } = await import('../main/blobStore/singleton.js');
  _setBlobStoreInstanceForTesting(null);
  await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
});

const FRAME = { width: 800, height: 1067 };

describe('정책 — 홈판 풀오토는 썸네일 1:1 · 본문 3:4', () => {
  it('홈판 전략: 썸네일 1:1 · 800, 본문 3:4 · 800x1067', () => {
    const policy = resolveFullAutoImagePolicy();
    expect(policy.thumbnail.ratio).toBe('1:1');
    expect(policy.sections.ratio).toBe('3:4');
    expect(policy.squareSize).toBe(800);
    expect(policy.sectionFrame).toEqual(FRAME);
    expect(FULL_AUTO_HOMEFEED_SECTION_FRAME).toEqual(FRAME);
  });

  it('사용자가 본문 비율을 1:1 로 적어 보내도 홈판 전략은 3:4 다(전략이 정한다)', () => {
    expect(resolveFullAutoImagePolicy({ subheadingImageRatio: '1:1' }).sections.ratio).toBe('3:4');
  });

  it('직접 설정 전략은 사용자 비율 그대로이고 프레임이 없다', () => {
    const custom = resolveFullAutoImagePolicy({ strategy: 'user-settings', thumbnailImageRatio: '16:9', subheadingImageRatio: '4:3' });
    expect(custom.sections.ratio).toBe('4:3');
    expect(custom.sectionFrame).toBeNull();
    expect(custom.squareSize).toBeNull();
  });

  it('요약 문구에 두 크기가 다 나온다', () => {
    const line = describeFullAutoImagePolicy(resolveFullAutoImagePolicy());
    expect(line).toContain('썸네일 800x800');
    expect(line).toContain('본문 800x1067');
  });
});

describe('호출 옵션 — 썸네일 호출과 본문 호출이 다르다', () => {
  const policy = resolveFullAutoImagePolicy();

  it('본문 호출: 3:4 비율과 800x1067 프레임, 정사각 강제 없음', () => {
    const options = buildFullAutoImageCallOptions(policy);
    expect(options.subheadingImageRatio).toBe('3:4');
    expect(options.imageRatio).toBe('3:4');
    expect(options.targetImageFrame).toEqual(FRAME);
    expect(options.targetSquareSize).toBeUndefined();
  });

  it('썸네일 호출: 1:1 비율과 800 정사각, 프레임 없음', () => {
    const options = buildFullAutoImageCallOptions(policy, { thumbnail: true });
    expect(options.thumbnailImageRatio).toBe('1:1');
    expect(options.imageRatio).toBe('1:1');
    expect(options.targetSquareSize).toBe(800);
    expect(options.targetImageFrame).toBeUndefined();
  });

  it('직접 설정 전략은 어느 호출에도 강제 크기가 없다', () => {
    const custom = resolveFullAutoImagePolicy({ strategy: 'user-settings', subheadingImageRatio: '4:3' });
    expect(buildFullAutoImageCallOptions(custom).targetImageFrame).toBeUndefined();
    expect(buildFullAutoImageCallOptions(custom, { thumbnail: true }).targetSquareSize).toBeUndefined();
  });
});

describe('한 호출의 강제 크기 고르기(main)', () => {
  it('본문만 있는 호출은 프레임, 썸네일이 섞이면 정사각', () => {
    const body = [{ heading: 'A', isThumbnail: false }];
    const mixed = [{ heading: '🖼️ 썸네일', isThumbnail: true }, { heading: 'A' }];
    expect(resolveCallImageFrameTarget({ targetImageFrame: FRAME, items: body })).toEqual(FRAME);
    expect(resolveCallImageFrameTarget({ targetImageFrame: FRAME, targetSquareSize: 800, items: mixed })).toEqual({ width: 800, height: 800 });
    expect(resolveCallImageFrameTarget({ targetImageFrame: FRAME, items: mixed })).toBeNull();
    expect(resolveCallImageFrameTarget({ targetSquareSize: 800, items: body })).toEqual({ width: 800, height: 800 });
    expect(resolveCallImageFrameTarget({ items: body })).toBeNull();
  });

  it('제목이 "썸네일"인 항목도 썸네일로 본다(main 의 비율 적용과 같은 기준)', () => {
    expect(resolveCallImageFrameTarget({ targetImageFrame: FRAME, items: [{ heading: '🖼️ 썸네일' }] })).toBeNull();
  });

  it('말이 안 되는 프레임 값은 받지 않는다', () => {
    expect(normalizeImageFrameTarget({ width: 800, height: 1067 })).toEqual(FRAME);
    expect(normalizeImageFrameTarget({ width: 10, height: 1067 })).toBeNull();
    expect(normalizeImageFrameTarget({ width: 800, height: 99999 })).toBeNull();
    expect(normalizeImageFrameTarget({ width: '800', height: 1067 })).toBeNull();
    expect(normalizeImageFrameTarget(null)).toBeNull();
    expect(normalizeImageFrameTarget(800)).toBeNull();
  });
});

describe('저장 — 프레임 안에서는 800x1067, 정사각 안에서는 800x800', () => {
  it('프레임은 그 실행 안에서만 켜진다', async () => {
    expect(currentImageFrameTarget()).toBeNull();
    await runWithImageFrameTarget(FRAME, async () => {
      await Promise.resolve();
      expect(currentImageFrameTarget()).toEqual(FRAME);
      expect(currentSquareImageTarget()).toBeNull();
    });
    await runWithSquareImageTarget(800, async () => {
      expect(currentImageFrameTarget()).toEqual({ width: 800, height: 800 });
      expect(currentSquareImageTarget()).toBe(800);
    });
    expect(currentImageFrameTarget()).toBeNull();
  });

  it.each([[1600, 900], [1254, 1254], [896, 1152], [1024, 1536]])('엔진이 %ix%i 를 내도 본문은 800x1067 로 저장된다', async (width, height) => {
    const { writeImageFile } = await import('../image/imageUtils.js');
    const saved = await runWithImageFrameTarget(FRAME, async () => writeImageFile(await png(width, height), 'png', `body-${width}x${height}`));
    expect(await dims(saved.filePath)).toEqual(FRAME);
    expect(saved.width).toBe(800);
    expect(saved.height).toBe(1067);
  });

  it('썸네일 호출(정사각)은 지금처럼 800x800', async () => {
    const { writeImageFile } = await import('../image/imageUtils.js');
    const saved = await runWithSquareImageTarget(800, async () => writeImageFile(await png(896, 1152), 'png', 'cover'));
    expect(await dims(saved.filePath)).toEqual({ width: 800, height: 800 });
  });

  it('수집한 실제 사진은 프레임 안에서도 자르지 않는다(keepAspect)', async () => {
    const { writeImageFile } = await import('../image/imageUtils.js');
    const photo = await runWithImageFrameTarget(FRAME, async () => writeImageFile(await png(1600, 900), 'png', 'news', undefined, undefined, { keepAspect: true }));
    expect(await dims(photo.filePath)).toEqual({ width: 1200, height: 675 });
  });
});

describe('발행 전 검사 — 본문이 세로여도 통과하고, 썸네일은 여전히 800x800 이어야 한다', () => {
  const policy = resolveFullAutoImagePolicy();
  const slot = (over: Record<string, unknown>) => ({ kind: 'section', heading: 'A', state: 'SUCCESS', filePath: 'a.png', provider: 'nano-banana-2', ...over });
  const cover = (width: number, height: number) => slot({ kind: 'thumbnail', heading: '제목', width, height });

  it('썸네일 800x800 + 본문 800x1067 → 준비 완료', () => {
    const readiness = evaluateFullAutoImageReadiness([cover(800, 800), slot({ width: 800, height: 1067 })] as never, policy);
    expect(readiness.reasons.filter((reason) => reason.includes('크기'))).toEqual([]);
  });

  it('썸네일이 800x1067 이면 막는다', () => {
    const readiness = evaluateFullAutoImageReadiness([cover(800, 1067), slot({ width: 800, height: 1067 })] as never, policy);
    expect(readiness.reasons.join('\n')).toContain('썸네일 크기가 800x1067');
  });
});

describe('배선(소스)', () => {
  const main = readFileSync(path.resolve('src/main.ts'), 'utf8');
  const manager = readFileSync(path.resolve('src/renderer/modules/multiAccountManager.ts'), 'utf8');

  it('main 은 호출마다 고른 강제 크기 안에서 생성한다', () => {
    expect(main).toMatch(/runWithImageFrameTarget\(resolveCallImageFrameTarget\(options as any\), \(\) =>\s*generateImagesRealPhotoFirst\(imageOptions, \{/u);
  });

  it('다계정 풀오토: 한 장씩 호출은 항목이 썸네일인지에 따라 옵션을 고른다', () => {
    expect(manager).toContain('buildFullAutoImageCallOptions(imagePolicy, { thumbnail: item.isThumbnail === true })');
  });
});
