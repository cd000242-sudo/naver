import { app } from 'electron';
import fs from 'fs/promises';
import path from 'path';
import { randomUUID } from 'crypto';
import type { BlobMeta } from '../main/blobStore/index.js';
import { downloadImageBuffer } from './imageUrlDownload.js';
import { currentImageFrameTarget, type ImageFrameTarget } from './squareImageTarget.js';

export async function ensureDirectory(): Promise<string> {
  // 테스트 환경에서는 환경변수를 사용
  if (process.env.TEST_MODE && process.env.GENERATED_IMAGES_DIR) {
    const baseDir = process.env.GENERATED_IMAGES_DIR;
    await fs.mkdir(baseDir, { recursive: true });
    return baseDir;
  }

  // Electron 환경에서는 app.getPath 사용
  try {
    if (app && typeof app.getPath === 'function') {
      const baseDir = path.join(app.getPath('userData'), 'generated-images');
      await fs.mkdir(baseDir, { recursive: true });
      return baseDir;
    }
  } catch {
    // Electron app이 없는 경우 무시
  }

  // Fallback: 사용자 홈 디렉토리 사용
  const os = await import('os');
  const baseDir = path.join(os.homedir(), '.naver-blog-automation', 'generated-images');
  await fs.mkdir(baseDir, { recursive: true });
  return baseDir;
}

// ✅ 이미지 저장 기본 경로 가져오기 (설정에서 사용자 지정 경로 또는 기본 경로)
export async function getImageSaveBasePath(): Promise<string> {
  // [2026-07-03] 테스트 격리 — TEST_MODE+GENERATED_IMAGES_DIR면 임시 폴더로 쓴다(ensureDirectory와
  //   동일 규약). 이 가드가 없어 writeImageFile 테스트(bytesize-check/dedup/roundtrip-test 등)가
  //   사용자의 실제 ~/Downloads/naver-blog-images에 타임스탬프 더미 폴더를 남기고 있었다.
  if (process.env.TEST_MODE && process.env.GENERATED_IMAGES_DIR) {
    return process.env.GENERATED_IMAGES_DIR;
  }
  try {
    const { loadConfig } = await import('../configManager.js');
    const config = await loadConfig();

    if (config.customImageSavePath && config.customImageSavePath.trim() !== '') {
      // 사용자 지정 경로 사용
      return config.customImageSavePath;
    }
  } catch (error) {
    console.warn('[ImagePath] 설정 로드 실패, 기본 경로 사용:', error);
  }

  // 기본 경로: Downloads/naver-blog-images
  const os = await import('os');
  return path.join(os.homedir(), 'Downloads', 'naver-blog-images');
}

// Return type extended in SPEC-IMAGE-MODEL-001 Phase 2 — blob fields are optional for
// non-fatal dual-write (legacy filePath/previewDataUrl remain for backward compatibility).
/*
 * [2026-09-21 사장님] "이미지 비율은 800x800 이 제일 모바일에서 보기 좋다. 생성할 때 자동으로 맞춰라."
 * AI 생성 엔진은 전부 이 함수로 모인다. 정사각에 가까운 결과(1:1, 4:3, 3:4)는 가운데를 잘라
 * 800x800 으로 맞추고, 16:9·9:16 처럼 사용자가 일부러 고른 넓은 비율은 비율을 지킨 채 너비 800.
 * 수집·다운로드 이미지(뉴스 사진, 상품 사진)는 keepAspect 로 기존 동작(너비 1200, 비율 유지)을 지킨다.
 *
 * [2026-11-17 사장님] 본문 사진 기본 = 세로 3:4 (블로그 글로 만드는 쇼츠가 화면을 채우게). 세로 3:4 는
 * 위 "정사각에 가까운 결과"에서 뺀다 — v2.11.396 은 3:4 로 그리게 해 놓고 여기서 다시 800x800 으로 잘랐다.
 * 쇼츠가 화면을 채우는 조건(가로/세로 < 0.8, LDB CONTAIN_ASPECT)에 드는 세로 사진만 비율을 지키고,
 * 가로 4:3 과 그보다 정사각에 가까운 결과는 지금처럼 800x800 이다. 정사각 강제 호출(홈판 풀오토)은 그대로.
 */
export const GENERATED_IMAGE_SQUARE_SIZE = 800;
const NEAR_SQUARE_MAX_RATIO = 1.34;
// height / width above this fills the vertical short (the inverse of the 0.8 fill threshold).
const PORTRAIT_KEEP_MIN_RATIO = 1.25;

export interface WriteImageFileOptions {
  /** true 면 자르지 않는다 — 수집/다운로드 이미지 전용. */
  keepAspect?: boolean;
  /** true 면 크기를 전혀 바꾸지 않는다 — 이미 완성된 800×800 썸네일 카드처럼 다시 키우면 글자가 흐려지는 파일 전용. */
  keepSize?: boolean;
  /**
   * [2026-11-07] true saves the bytes exactly as given — no crop, resize or re-encode. Animated GIF only
   * (image/animatedGifSave): sharp would keep the first frame and the animation would be gone.
   */
  preserveBytes?: boolean;
}

function resolveGeneratedImageTarget(
  width: number,
  height: number,
  keepAspect: boolean,
  forcedFrame: ImageFrameTarget | null = null,
): { width: number; height: number; fit: 'cover' | 'inside'; position: 'centre' | 'attention' } {
  if (keepAspect) {
    const targetWidth = 1200;
    return { width: targetWidth, height: Math.round(height * (targetWidth / width)), fit: 'inside', position: 'centre' };
  }
  const ratio = Math.max(width, height) / Math.max(1, Math.min(width, height));
  // [NAVER FULL AUTO] The homefeed strategy asked for N x N on every image of this call — including
  //   engines that ignore the requested ratio (Flow, Dropshot). A wide/tall frame keeps its subject by
  //   cropping on the most salient region instead of the centre.
  // [2026-12-02 v2.11.420] The forced size is a frame: 800x800 for the thumbnail call, 800x1067 for homefeed body calls.
  //   Centre crop when the source is already close to the frame's shape, salient crop otherwise.
  if (forcedFrame) {
    const sourceAspect = width / Math.max(1, height);
    const frameAspect = forcedFrame.width / forcedFrame.height;
    const mismatch = Math.max(sourceAspect, frameAspect) / Math.min(sourceAspect, frameAspect);
    return { width: forcedFrame.width, height: forcedFrame.height, fit: 'cover', position: mismatch <= NEAR_SQUARE_MAX_RATIO ? 'centre' : 'attention' };
  }
  const keptPortrait = height > width && ratio > PORTRAIT_KEEP_MIN_RATIO;
  if (ratio <= NEAR_SQUARE_MAX_RATIO && !keptPortrait) {
    return { width: GENERATED_IMAGE_SQUARE_SIZE, height: GENERATED_IMAGE_SQUARE_SIZE, fit: 'cover', position: 'centre' };
  }
  const targetWidth = GENERATED_IMAGE_SQUARE_SIZE;
  return { width: targetWidth, height: Math.round(height * (targetWidth / width)), fit: 'inside', position: 'centre' };
}

export async function writeImageFile(
  buffer: Buffer,
  extension: string,
  heading?: string,
  postTitle?: string,
  postId?: string,
  options: WriteImageFileOptions = {},
): Promise<{
  filePath: string;
  previewDataUrl: string;
  savedToLocal?: string;
  blobId?: string;
  mimeType?: string;
  width?: number;
  height?: number;
  byteSize?: number;
  sha256?: string;
  createdAt?: number;
}> {
  // Captured from sharp.metadata() for blob store meta — set inside the sharp block below.
  let imgWidth = 0;
  let imgHeight = 0;

  // ✅ [2026-03-09 FIX] 깨진/빈 이미지 파일 저장 방지 — 버퍼 유효성 검증
  if (!buffer || buffer.length === 0) {
    throw new Error('❌ 이미지 데이터가 비어있습니다. 이미지 생성에 실패했을 수 있습니다.');
  }

  // 최소 크기 검증 (정상 이미지는 최소 1KB 이상)
  const MIN_IMAGE_SIZE = 1024; // 1KB
  if (buffer.length < MIN_IMAGE_SIZE) {
    throw new Error(`❌ 이미지 데이터가 너무 작습니다 (${buffer.length}바이트). 깨진 이미지일 수 있습니다.`);
  }

  // 매직 바이트 검증 (PNG: 89 50 4E 47, JPEG: FF D8 FF, WebP: 52 49 46 46)
  const isPNG = buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47;
  const isJPEG = buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF;
  const isWebP = buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46;

  if (!isPNG && !isJPEG && !isWebP) {
    // ✅ [깨진 이미지/더미 폴더 fix] 매직 바이트가 불명이면 sharp로 실제 이미지인지 검증한다.
    //   sharp도 디코딩 못 하면 에러 응답/손상 데이터이므로 저장을 "거부"한다 — 폴더 mkdir 이전에
    //   throw하므로 깨진 파일도, 빈 타임스탬프 폴더도 생기지 않는다.
    try {
      const sharpProbe = await import('sharp');
      const sharpProbeFn = (sharpProbe as any).default || sharpProbe;
      const probeMeta = await sharpProbeFn(buffer).metadata();
      if (!probeMeta || !probeMeta.width || !probeMeta.height) {
        throw new Error('no image dimensions');
      }
      console.warn(`[ImageGenerator] ⚠️ 매직 바이트 불명이나 sharp 검증 통과 (${probeMeta.format}, ${probeMeta.width}x${probeMeta.height}) — 저장 진행`);
    } catch {
      throw new Error(`❌ 유효한 이미지가 아닙니다 (매직 바이트 불명 + sharp 디코딩 실패, 크기 ${buffer.length}B). 깨진 이미지 저장을 거부합니다.`);
    }
  } else {
    console.log(`[ImageGenerator] ✅ 이미지 포맷 검증 통과: ${isPNG ? 'PNG' : isJPEG ? 'JPEG' : 'WebP'} (${Math.round(buffer.length / 1024)}KB)`);
  }

  // ✅ 이미지 리사이징 (일관된 크기로 조정)
  let processedBuffer = buffer;
  try {
    const sharpModule = await import('sharp');
    const sharp = sharpModule.default || sharpModule;
    const image = sharp(buffer);
    const metadata = await image.metadata();
    // Capture dimensions for blob store meta (outer scope).
    imgWidth = metadata.width ?? 0;
    imgHeight = metadata.height ?? 0;

    const target = resolveGeneratedImageTarget(
      metadata.width || GENERATED_IMAGE_SQUARE_SIZE,
      metadata.height || GENERATED_IMAGE_SQUARE_SIZE,
      options.keepAspect === true,
      options.keepAspect === true ? null : currentImageFrameTarget(),
    );
    const targetWidth = options.keepSize === true ? (metadata.width || 0) : target.width;
    const targetHeight = options.keepSize === true ? (metadata.height || 0) : target.height;

    // 이미지가 목표 크기와 다르면 리사이징 (정사각 목표는 높이도 봐야 한다 — 800x1200 이 그냥 지나가면 안 된다)
    if (options.preserveBytes !== true && metadata.width && (metadata.width !== targetWidth || (metadata.height || 0) !== targetHeight)) {
      const processedImage = image.resize(targetWidth, targetHeight, {
        fit: target.fit, // cover: 가운데 잘라 정사각 / inside: 비율 유지
        position: target.position === 'attention' ? sharp.strategy.attention : 'centre',
        withoutEnlargement: false, // 작은 이미지도 확대 허용
      });

      // JPEG 품질 설정 (85% - 좋은 품질과 파일 크기 균형)
      if (extension === 'jpg' || extension === 'jpeg') {
        processedBuffer = await processedImage.jpeg({ quality: 85, mozjpeg: true }).toBuffer();
      } else if (extension === 'png') {
        processedBuffer = await processedImage.png({ quality: 90, compressionLevel: 9 }).toBuffer();
      } else if (extension === 'webp') {
        processedBuffer = await processedImage.webp({ quality: 85 }).toBuffer();
      } else {
        // 기타 형식은 리사이징만
        processedBuffer = await processedImage.toBuffer();
      }

      console.log(`[ImageGenerator] 이미지 리사이징: ${metadata.width}x${metadata.height} → ${targetWidth}x${targetHeight}`);
      // [NAVER FULL AUTO] The blob meta (and so GeneratedImage.width/height) must describe the bytes that
      //   are saved, not the engine's original frame — the 800x800 publish check reads it.
      const processedMeta = await sharp(processedBuffer).metadata();
      imgWidth = processedMeta.width ?? targetWidth;
      imgHeight = processedMeta.height ?? targetHeight;
    }
  } catch (resizeError) {
    // 리사이징 실패 시 원본 사용
    console.warn('[ImageGenerator] 이미지 리사이징 실패, 원본 사용:', (resizeError as Error).message);
    processedBuffer = buffer;
  }

  const dir = await ensureDirectory();
  const fileName = `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID()}.${extension}`;
  const filePath = path.join(dir, fileName);
  await fs.writeFile(filePath, processedBuffer);

  // ✅ 사용자 접근 가능한 로컬 위치에도 저장 (글 ID별 폴더 구조)
  // ✅ [v2.8.9] 폴더 생성 100% 보장 — basePath 잘못된 경로면 Downloads 폴백 후 재시도
  let savedToLocal: string | undefined;
  const os = await import('os');
  const fallbackBasePath = path.join(os.homedir(), 'Downloads', 'naver-blog-images');

  const buildSubFolder = (): string => {
    if (postTitle && postTitle.trim()) {
      return postTitle
        .replace(/[<>:"/\\|?*,;#&=+%!'(){}\[\]~]/g, '_')
        .replace(/\s+/g, '_')
        .replace(/\.+$/, '')
        .replace(/_+$/, '')
        .substring(0, 100)
        .trim() || 'untitled';
    }
    if (postId) {
      return postId
        .replace(/[<>:"/\\|?*]/g, '_')
        .replace(/\s+/g, '_')
        .substring(0, 100)
        .trim() || 'untitled';
    }
    const now = new Date();
    return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
  };

  const subFolder = buildSubFolder();
  const safeHeading = heading
    ? heading.replace(/[<>:"/\\|?*,;#&=+%!'(){}\[\]~]/g, '_').replace(/_+/g, '_').replace(/\.+$/, '').replace(/_+$/, '').substring(0, 50).trim() || 'image'
    : 'image';
  const timestamp = Date.now();
  const localFileName = `${safeHeading}-${timestamp}.${extension}`;

  const tryWriteToBase = async (basePath: string): Promise<string> => {
    const blogImagesPath = path.join(basePath, subFolder);
    await fs.mkdir(blogImagesPath, { recursive: true });
    const localFilePath = path.join(blogImagesPath, localFileName);
    await fs.writeFile(localFilePath, processedBuffer);
    return localFilePath;
  };

  try {
    const basePath = await getImageSaveBasePath();
    try {
      savedToLocal = await tryWriteToBase(basePath);
      console.log(`[ImageGenerator] ✅ 이미지 로컬 저장: ${savedToLocal} (글 ID: ${postId || '없음'})`);
    } catch (primaryErr: any) {
      // ✅ basePath가 잘못된 경로(권한/드라이브 부재 등) → Downloads 폴백 재시도
      console.warn(`[ImageGenerator] ⚠️ basePath 저장 실패 (${basePath}) → Downloads 폴백: ${primaryErr?.message}`);
      savedToLocal = await tryWriteToBase(fallbackBasePath);
      console.log(`[ImageGenerator] ✅ 폴백 경로 저장: ${savedToLocal}`);
    }
  } catch (error: any) {
    // 두 경로 모두 실패 시 warn (앱 종료는 안 함, 메인 저장 dir는 이미 성공)
    console.warn('[ImageGenerator] ⚠️ 다운로드 폴더 저장 최종 실패:', error?.message);
  }

  const previewDataUrl = `data:image/${extension === 'jpg' ? 'jpeg' : extension};base64,${processedBuffer.toString('base64')}`;

  // SPEC-IMAGE-MODEL-001 Phase 2 — dual write to blob store.
  // Failure is non-fatal: legacy filePath/savedToLocal/previewDataUrl remain valid.
  // Blob fields are returned as undefined if the write fails.
  let blobFields: Partial<BlobMeta> = {};
  try {
    const { getBlobStoreInstance } = await import('../main/blobStore/singleton.js');
    const mimeType =
      extension === 'jpg' || extension === 'jpeg' ? 'image/jpeg'
      : extension === 'png' ? 'image/png'
      : extension === 'webp' ? 'image/webp'
      : extension === 'gif' ? 'image/gif'
      : 'application/octet-stream';

    const blobMeta = await getBlobStoreInstance().write(
      new Uint8Array(processedBuffer),
      { mimeType, width: imgWidth, height: imgHeight },
    );
    blobFields = {
      blobId: blobMeta.blobId,
      mimeType: blobMeta.mimeType,
      width: blobMeta.width,
      height: blobMeta.height,
      byteSize: blobMeta.byteSize,
      sha256: blobMeta.sha256,
      createdAt: blobMeta.createdAt,
    };
  } catch (blobErr) {
    console.warn('[writeImageFile] blob store write failed (non-fatal):', (blobErr as Error).message);
  }

  return { filePath, previewDataUrl, savedToLocal, ...blobFields };
}

/**
 * 이미지 프롬프트를 안전하게 변환하는 함수
 * 콘텐츠 정책 위배 키워드를 제거하거나 안전한 표현으로 변환
 */
export function sanitizeImagePrompt(prompt: string): string {
  if (!prompt) return '';
  let sanitized = String(prompt).trim();

  // 위험한 키워드와 안전한 대체 표현 매핑 (한국어만 — 이미지 생성 API 콘텐츠 정책 회피용)
  const dangerousKeywords: Record<string, string> = {
    // 건강/의료 관련 - 중립적 표현으로 변경
    '멍투성이': '일상적인 생활',
    '멍': '일상적인 모습',
    '아픈': '건강 관리',
    '병원': '일상적인 공간',
    '의료': '일상적인 활동',
    '부상': '일상적인 모습',
    '다쳤': '일상적인 생활',
    '상처': '일상적인 모습',

    // 부정적 감정 - 긍정적 표현으로 변경
    '힘든': '노력하는',
    '고통': '성장하는',
    '스트레스': '관리하는',
    '피로': '회복하는',
    '우울': '긍정적인',

    // 폭력 관련 - 중립적 표현으로 변경
    '폭력': '일상적인',
    '싸움': '소통하는',
    '갈등': '협력하는',
  };

  // 위험한 키워드 찾아서 대체
  for (const [dangerous, safe] of Object.entries(dangerousKeywords)) {
    if (sanitized.includes(dangerous)) {
      sanitized = sanitized.replace(new RegExp(dangerous, 'gi'), safe);
    }
  }

  // ✅ [2026-03-24] 영어 키워드 치환 삭제 — AI가 정확히 번역한 의미를 훼손하지 않음
  // 이전: disease→wellness, medical→everyday 등으로 프롬프트 의미가 완전히 변질됨
  // 예: "skin disease prevention" → "skin wellness prevention" (의미 훼손)
  // 이제: AI 프롬프트 지시문 강화로 처음부터 깨끗한 프롬프트 생성 (promptTranslation.ts)

  // ✅ [2026-03-24] "Professional, safe, positive" 접두사 삭제
  // Imagen 3.5가 프롬프트 내 텍스트를 이미지에 렌더링하므로, 불필요한 영어 텍스트 접두사 제거

  return sanitized.trim();
}

/**
 * 이미지 URL을 다운로드하고 저장하는 함수
 */
export async function downloadAndSaveImage(
  imageUrl: string,
  heading: string,
  postTitle?: string,
  postId?: string
): Promise<{ filePath: string; previewDataUrl: string; savedToLocal?: string }> {
  try {
    // [2026-09-21] 리다이렉트(302)·핫링크 차단·HTML 응답을 한 곳에서 처리한다 (imageUrlDownload).
    const { buffer } = await downloadImageBuffer(imageUrl, { timeoutMs: 30000 });

    // 파일 확장자 추출
    const urlPath = new URL(imageUrl).pathname;
    let ext = path.extname(urlPath).toLowerCase() || '.jpg';
    const validExt = ['.jpg', '.jpeg', '.png', '.gif', '.webp'].includes(ext) ? ext : '.jpg'; // .jfif 등 JPEG 별칭은 .jpg 로

    // GIF는 PNG로 변환 (리사이징을 위해)
    if (ext === '.gif') {
      ext = '.png';
    }

    // 이미지 저장 (리사이징 포함)
    const { filePath, previewDataUrl, savedToLocal } = await writeImageFile(
      buffer,
      validExt.slice(1), // 확장자에서 점 제거
      heading,
      postTitle,
      postId,
      { keepAspect: true }, // 다운로드 이미지는 자르지 않는다
    );

    return { filePath, previewDataUrl, savedToLocal };
  } catch (error) {
    console.error('[ImageGenerator] 이미지 다운로드 및 저장 실패:', error);
    throw error;
  }
}

/**
 * ✅ [2026-01-24] 유사 이미지 필터링 함수
 * - perceptual hash (aHash) 기반으로 스티커/워터마크가 붙은 같은 이미지도 중복으로 감지
 * - 수집된 이미지 목록에서 유사한 이미지를 필터링하여 고유한 이미지만 반환
 */
export async function filterSimilarImages(
  imageUrls: string[],
  similarityThreshold: number = 10  // Hamming distance 임계값 (낮을수록 엄격)
): Promise<string[]> {
  if (!imageUrls || imageUrls.length <= 1) return imageUrls;

  const axios = (await import('axios')).default;
  const sharp = (await import('sharp')).default;

  // aHash 계산 함수 (8x8 = 64bit)
  async function computeAHash(buffer: Buffer): Promise<bigint | null> {
    try {
      const pixels = await sharp(buffer)
        .resize(8, 8, { fit: 'fill' })
        .grayscale()
        .raw()
        .toBuffer();

      if (!pixels || pixels.length < 64) return null;

      let sum = 0;
      for (let i = 0; i < 64; i++) sum += pixels[i];
      const avg = sum / 64;

      let bits = 0n;
      for (let i = 0; i < 64; i++) {
        if (pixels[i] > avg) {
          bits |= 1n << BigInt(63 - i);
        }
      }
      return bits;
    } catch {
      return null;
    }
  }

  // Hamming distance 계산
  function hammingDistance(a: bigint, b: bigint): number {
    let v = a ^ b;
    let count = 0;
    while (v) {
      count += Number(v & 1n);
      v >>= 1n;
    }
    return count;
  }

  console.log(`[ImageFilter] 🔍 ${imageUrls.length}개 이미지 유사도 검사 시작...`);

  const uniqueImages: { url: string; hash: bigint }[] = [];
  const skippedUrls: string[] = [];

  for (const item of imageUrls) {
    // ✅ [2026-02-01] 객체 배열도 처리 (item이 객체일 수 있음)
    let url: string;
    if (typeof item === 'string') {
      url = item;
    } else if (item && typeof item === 'object') {
      // 객체인 경우 url, thumbnailUrl, src 등에서 URL 추출
      url = (item as any).url || (item as any).thumbnailUrl || (item as any).src || '';
    } else {
      continue;
    }

    // URL 유효성 검사
    if (!url || typeof url !== 'string' || !url.startsWith('http')) {
      console.warn(`[ImageFilter] ⚠️ 유효하지 않은 URL 형식, 스킵: ${JSON.stringify(item).substring(0, 80)}...`);
      continue;
    }

    try {
      // 이미지 다운로드 (타임아웃 5초)
      const response = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: 5000,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
      });

      const buffer = Buffer.from(response.data);
      const hash = await computeAHash(buffer);

      if (!hash) {
        // 해시 계산 실패 시 포함 (무시하지 않음)
        uniqueImages.push({ url, hash: 0n });
        continue;
      }

      // 기존 이미지들과 유사도 비교
      let isDuplicate = false;
      for (const existing of uniqueImages) {
        if (existing.hash === 0n) continue; // 해시 없는 이미지는 비교 건너뜀

        const distance = hammingDistance(hash, existing.hash);
        if (distance <= similarityThreshold) {
          isDuplicate = true;
          skippedUrls.push(url);
          console.log(`[ImageFilter] ⚠️ 유사 이미지 감지 (distance=${distance}): ${url.substring(0, 60)}...`);
          break;
        }
      }

      if (!isDuplicate) {
        uniqueImages.push({ url, hash });
      }
    } catch (error) {
      // 다운로드 실패 시 포함 (유사도 검사 불가)
      console.warn(`[ImageFilter] ⚠️ 이미지 다운로드 실패, 포함: ${(error as Error).message}`);
      uniqueImages.push({ url, hash: 0n });
    }
  }

  const result = uniqueImages.map(item => item.url);
  console.log(`[ImageFilter] ✅ 유사 이미지 필터링 완료: ${imageUrls.length}개 → ${result.length}개 (${skippedUrls.length}개 제거)`);

  return result;
}
