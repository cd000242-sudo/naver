// src/crawler/issueHarness/sources/youtubeSceneContact.ts
// Numbered contact sheets of storyboard cells for the picture check: 8 cells a row, 56 a picture (1280x630),
// each cell labelled with its number in a yellow box at the top left.
// 2026-12-02 실측: two such pictures of the 1106 s clip (112 cells) went to the Claude subscription in one call (9 s),
// and the cells it named for each heading were material scenes (bones, skull, 731 unit, serial-killer footage),
// not studio talk.

import sharp from 'sharp';

export const CONTACT_CELL = { width: 160, height: 90 } as const;
const COLUMNS = 8;
export const CELLS_PER_SHEET = 56;

function label(number: number): Buffer {
  return Buffer.from(
    `<svg width="34" height="20" xmlns="http://www.w3.org/2000/svg"><rect width="34" height="20" fill="#ffeb3b"/>`
    + `<text x="17" y="15" font-size="15" font-family="Arial" font-weight="bold" text-anchor="middle" fill="#000">${number}</text></svg>`,
  );
}

async function fitCell(buffer: Buffer): Promise<Buffer> {
  return sharp(buffer).resize(CONTACT_CELL.width, CONTACT_CELL.height, { fit: 'contain', background: '#000' }).toBuffer();
}

/** Cells are numbered 1.. across all pictures, in the given order. */
export async function buildContactSheets(cells: readonly Buffer[], perSheet = CELLS_PER_SHEET): Promise<Buffer[]> {
  const sheets: Buffer[] = [];
  for (let from = 0; from < cells.length; from += perSheet) {
    const slice = cells.slice(from, from + perSheet);
    const layers: sharp.OverlayOptions[] = [];
    for (let i = 0; i < slice.length; i++) {
      const left = (i % COLUMNS) * CONTACT_CELL.width;
      const top = Math.floor(i / COLUMNS) * CONTACT_CELL.height;
      layers.push({ input: await fitCell(slice[i]), left, top }, { input: label(from + i + 1), left, top });
    }
    const rows = Math.ceil(slice.length / COLUMNS);
    const sheet = await sharp({
      create: { width: COLUMNS * CONTACT_CELL.width, height: rows * CONTACT_CELL.height, channels: 3, background: '#000' },
    }).composite(layers).jpeg({ quality: 85 }).toBuffer();
    sheets.push(sheet);
  }
  return sheets;
}
