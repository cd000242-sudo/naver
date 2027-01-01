/**
 * Makes a picked picture ready for the shop's card (2027-01-01): small, and either a photo with a background of its own (JPEG) or a cut-out
 * (PNG). A dark cut-out would vanish on the dark card, so it is laid on white first. Identifiers start with bizCardPicture / BIZ_CARD_PICTURE_.
 */
const BIZ_CARD_PICTURE_MAX = 640;
/** Below this average brightness (0-255) a cut-out cannot be read on the card. */
const BIZ_CARD_PICTURE_DARK = 110;
const BIZ_CARD_PICTURE_PAD = 0.1;

export type BizCardPictureKind = 'photo' | 'cutout' | 'dark-cutout';

/** From RGBA bytes: is anything see-through, and how bright is the rest? */
export function bizCardPictureKind(pixels: ArrayLike<number>): BizCardPictureKind {
  let clear = 0;
  let solid = 0;
  let light = 0;
  for (let at = 0; at + 3 < pixels.length; at += 4) {
    if (pixels[at + 3]! < 200) { clear += 1; continue; }
    solid += 1;
    light += 0.299 * pixels[at]! + 0.587 * pixels[at + 1]! + 0.114 * pixels[at + 2]!;
  }
  // A few soft pixels at the rim do not make a cut-out.
  if (clear < (clear + solid) * 0.01) return 'photo';
  return solid > 0 && light / solid < BIZ_CARD_PICTURE_DARK ? 'dark-cutout' : 'cutout';
}

function bizCardPictureCanvas(image: HTMLImageElement, pad: number): HTMLCanvasElement {
  const scale = Math.min(1, BIZ_CARD_PICTURE_MAX / Math.max(image.naturalWidth, image.naturalHeight));
  const [width, height] = [Math.max(1, Math.round(image.naturalWidth * scale)), Math.max(1, Math.round(image.naturalHeight * scale))];
  const edge = Math.round(Math.max(width, height) * pad);
  const canvas = document.createElement('canvas');
  canvas.width = width + edge * 2;
  canvas.height = height + edge * 2;
  const brush = canvas.getContext('2d');
  if (!brush) throw new Error('사진을 읽지 못했습니다.');
  if (pad > 0) { brush.fillStyle = '#fff'; brush.fillRect(0, 0, canvas.width, canvas.height); }
  brush.drawImage(image, edge, edge, width, height);
  return canvas;
}

export async function bizCardPictureFrom(file: Blob): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => { throw new Error('열 수 없는 사진입니다. JPG나 PNG 사진을 골라 주세요.'); });
    const plain = bizCardPictureCanvas(image, 0);
    const kind = bizCardPictureKind(plain.getContext('2d')!.getImageData(0, 0, plain.width, plain.height).data);
    if (kind === 'cutout') return plain.toDataURL('image/png');
    return (kind === 'photo' ? plain : bizCardPictureCanvas(image, BIZ_CARD_PICTURE_PAD)).toDataURL('image/jpeg', 0.9);
  } finally {
    URL.revokeObjectURL(url);
  }
}
