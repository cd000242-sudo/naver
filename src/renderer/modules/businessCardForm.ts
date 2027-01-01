/**
 * 「명함 꾸미기」 in the shop form (2027-01-01): who answers, mail, fax, a face and a logo, where the card stands, and a look at the real card
 * before anything is published. Identifiers start with bizCardForm / BIZ_CARD_FORM_.
 */
import { bizCardPictureFrom } from './businessCardPicture.js';

const BIZ_CARD_FORM_TEXTS = [['bgm-manager', 'manager'], ['bgm-email', 'email'], ['bgm-fax', 'fax']] as const;
const BIZ_CARD_FORM_KINDS = ['face', 'logo'] as const;
type BizCardFormKind = (typeof BIZ_CARD_FORM_KINDS)[number];
type BizCardFormPictures = Partial<Record<BizCardFormKind, string>>;
interface BizCardFormApi {
  loadBusinessCardPictures?: (shop: string) => Promise<BizCardFormPictures>;
  saveBusinessCardPictures?: (shop: string, pictures: BizCardFormPictures) => Promise<{ success: boolean; message?: string }>;
  previewBusinessCard?: (info: unknown, pictures: BizCardFormPictures) => Promise<{ ok: boolean; error?: string; cards?: ReadonlyArray<{ place: 'middle' | 'end'; url: string }> }>;
}
export interface BizCardFormValues { readonly manager: string; readonly email: string; readonly fax: string; readonly cardPlaces: 'both' | 'end' }

let bizCardFormPictures: BizCardFormPictures = {};
/** False while the saved ones are still being read: saving then must not take them away. */
let bizCardFormLoaded = false;
let bizCardFormTurn = 0;

const bizCardFormApi = (): BizCardFormApi => (window as unknown as { api?: BizCardFormApi }).api ?? {};
const bizCardFormField = (id: string): HTMLInputElement | null => document.getElementById(id) as HTMLInputElement | null;

function bizCardFormSay(text: string): void {
  const line = document.getElementById('bgm-card-note');
  if (line) line.textContent = text;
}

function bizCardFormShowPictures(): void {
  for (const kind of BIZ_CARD_FORM_KINDS) {
    const url = bizCardFormPictures[kind] ?? '';
    const shown = document.getElementById(`bgm-card-${kind}-shown`) as HTMLImageElement | null;
    const drop = document.getElementById(`bgm-card-${kind}-drop`);
    if (shown) { shown.hidden = !url; if (url) shown.src = url; else shown.removeAttribute('src'); }
    if (drop) drop.hidden = !url;
  }
}

function bizCardFormClearPreview(): void {
  document.getElementById('bgm-card-preview')?.replaceChildren();
  bizCardFormSay('');
}

/** Called each time the form opens. */
export async function bizCardFormFill(saved: Readonly<Record<string, unknown>>): Promise<void> {
  for (const [id, key] of BIZ_CARD_FORM_TEXTS) { const field = bizCardFormField(id); if (field) field.value = String(saved[key] ?? ''); }
  const place = bizCardFormField(saved.cardPlaces === 'end' ? 'bgm-card-place-end' : 'bgm-card-place-both');
  if (place) place.checked = true;
  bizCardFormClearPreview();
  const turn = ++bizCardFormTurn;
  bizCardFormPictures = {};
  bizCardFormLoaded = false;
  bizCardFormShowPictures();
  const shop = String(saved.name ?? '');
  const found = shop ? await bizCardFormApi().loadBusinessCardPictures?.(shop).catch(() => null) : {};
  if (turn !== bizCardFormTurn || !found) return;
  // A picture picked while the saved ones were on their way wins over them.
  bizCardFormPictures = { ...found, ...bizCardFormPictures };
  bizCardFormLoaded = true;
  bizCardFormShowPictures();
}

export function bizCardFormRead(): BizCardFormValues {
  const text = (id: string): string => bizCardFormField(id)?.value.trim() ?? '';
  return { manager: text('bgm-manager'), email: text('bgm-email'), fax: text('bgm-fax'), cardPlaces: bizCardFormField('bgm-card-place-end')?.checked ? 'end' : 'both' };
}

/** Both kinds are sent, so a shop that changed its name keeps its pictures and a taken-away one goes. */
export async function bizCardFormKeep(shop: string): Promise<void> {
  const pictures = bizCardFormLoaded ? { face: '', logo: '', ...bizCardFormPictures } : bizCardFormPictures;
  const done = await bizCardFormApi().saveBusinessCardPictures?.(shop, pictures).catch((error: Error) => ({ success: false, message: error.message }));
  if (done && !done.success) (window as unknown as { toastManager?: { error?: (text: string) => void } }).toastManager?.error?.(`명함 사진을 저장하지 못했습니다. (${done.message ?? '알 수 없는 오류'})`);
}

async function bizCardFormPick(kind: BizCardFormKind, field: HTMLInputElement): Promise<void> {
  const file = field.files?.[0];
  field.value = '';
  if (!file) return;
  try {
    const url = await bizCardPictureFrom(file);
    bizCardFormPictures = { ...bizCardFormPictures, [kind]: url };
    bizCardFormShowPictures();
    bizCardFormClearPreview();
  } catch (error) { bizCardFormSay((error as Error).message); }
}

async function bizCardFormPreview(button: HTMLButtonElement, readShop: () => Readonly<Record<string, unknown>>): Promise<void> {
  const box = document.getElementById('bgm-card-preview');
  if (!box || button.disabled) return;
  button.disabled = true;
  bizCardFormClearPreview();
  bizCardFormSay('명함을 그리고 있습니다…');
  const answer = await bizCardFormApi().previewBusinessCard?.({ ...readShop(), ...bizCardFormRead() }, bizCardFormPictures).catch((error: Error) => ({ ok: false, error: error.message, cards: undefined }));
  button.disabled = false;
  if (!answer?.ok || !answer.cards) { bizCardFormSay(answer?.error ?? '명함을 그리지 못했습니다.'); return; }
  bizCardFormSay('');
  box.replaceChildren(...answer.cards.map(({ place, url }) => {
    const figure = document.createElement('figure');
    const caption = document.createElement('figcaption');
    const picture = document.createElement('img');
    caption.textContent = place === 'middle' ? '글 가운데' : '글 끝';
    picture.src = url;
    picture.alt = `${caption.textContent}에 들어갈 명함`;
    figure.append(caption, picture);
    return figure;
  }));
}

export function initBizCardForm(readShop: () => Readonly<Record<string, unknown>>): void {
  for (const kind of BIZ_CARD_FORM_KINDS) {
    const field = bizCardFormField(`bgm-card-${kind}`);
    field?.addEventListener('change', () => void bizCardFormPick(kind, field));
    document.getElementById(`bgm-card-${kind}-pick`)?.addEventListener('click', () => field?.click());
    document.getElementById(`bgm-card-${kind}-drop`)?.addEventListener('click', () => {
      bizCardFormPictures = { ...bizCardFormPictures, [kind]: '' };
      bizCardFormShowPictures();
      bizCardFormClearPreview();
    });
  }
  const button = document.getElementById('bgm-card-preview-btn') as HTMLButtonElement | null;
  button?.addEventListener('click', () => void bizCardFormPreview(button, readShop));
}
