/** 「명함 꾸미기」 in the shop form (2027-01-01): the face and the logo of a shop, and the card exactly as an article would carry it. */
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { app, ipcMain } from 'electron';
import { businessCardOf, type BusinessCardPictures, type CardPlace } from '../../image/businessCard.js';
import { createBusinessCardPictures } from '../services/businessCardPictures.js';

interface PreviewCard { readonly place: CardPlace; readonly url: string }
type PreviewAnswer = { readonly ok: true; readonly cards: readonly PreviewCard[] } | { readonly ok: false; readonly error: string };

const picturesOf = (value: unknown): BusinessCardPictures => {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  return { ...(typeof raw.face === 'string' ? { face: raw.face } : {}), ...(typeof raw.logo === 'string' ? { logo: raw.logo } : {}) };
};

export function registerBusinessCardHandlers(): void {
  const store = createBusinessCardPictures(() => app.getPath('userData'));
  ipcMain.handle('business-card:pictures', (_event, shop?: unknown): Promise<BusinessCardPictures> => store.load(typeof shop === 'string' ? shop : ''));
  ipcMain.handle('business-card:savePictures', async (_event, shop?: unknown, pictures?: unknown): Promise<{ success: boolean; message?: string }> => {
    try {
      await store.save(typeof shop === 'string' ? shop : '', picturesOf(pictures));
      return { success: true };
    } catch (error) {
      console.error('[업체 명함] 사진 저장 실패:', (error as Error).message);
      return { success: false, message: (error as Error).message };
    }
  });
  ipcMain.handle('business-card:preview', async (_event, info?: unknown, pictures?: unknown): Promise<PreviewAnswer> => {
    const card = businessCardOf(info);
    if (!card) return { ok: false, error: '전화번호나 카카오톡을 먼저 적어 주세요.' };
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'bln-card-'));
    try {
      const { generateBusinessCardImage } = await import('../../image/tableImageGenerator.js');
      const places: readonly CardPlace[] = (info as { cardPlaces?: unknown }).cardPlaces === 'end' ? ['end'] : ['middle', 'end'];
      const cards: PreviewCard[] = [];
      for (const place of places) {
        const file = await generateBusinessCardImage(card, place, picturesOf(pictures), folder);
        cards.push({ place, url: `data:image/png;base64,${(await fs.readFile(file)).toString('base64')}` });
      }
      return { ok: true, cards };
    } catch (error) {
      console.error('[업체 명함] 미리보기 실패:', (error as Error).message);
      return { ok: false, error: '명함을 그리지 못했습니다. 잠시 뒤 다시 눌러 주세요.' };
    } finally {
      await fs.rm(folder, { recursive: true, force: true }).catch(() => undefined);
    }
  });
}
