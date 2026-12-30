// src/renderer/modules/sentenceEndingControl.ts
// [2026-12-27 owner] "Is it plain style by default? Let me choose." A 말끝 (sentence ending) choice under every writing-tone drop-down.
// Tone and ending are one answer to the rest of the app: the tone select's `value` reads "friendly+da" and takes the same back. Some
// twenty places read or restore that value (queues, account settings, resume records, sync between the page and its dialog); a second
// field would have to survive each of them, and fields added that way have been dropped silently before. The writer takes the two
// apart once (content/sentenceEnding.ts). No module imports here: this file is inlined into one shared scope.

export const SENTENCE_ENDING_SEPARATOR = '+';
const SENTENCE_ENDING_TONE_SELECTS = ['unified-tone-style', 'continuous-tone-style-select', 'continuous-modal-tone-style', 'ma-setting-tone'] as const;
const SENTENCE_ENDING_CHOICES: ReadonlyArray<readonly [value: string, label: string]> = [
  ['', '알아서 — 글마다 다른 한 사람의 존댓말'],
  ['mix', '섞어서 — ~했어요 · ~습니다 · ~잖아요?'],
  ['haeyo', '~해요 — 말하듯 편하게'],
  ['hamnida', '~습니다 — 차분하고 반듯하게'],
  ['da', '~다 (평서체) — 혼자 적듯이'],
];
const SENTENCE_ENDING_SHORT: Readonly<Record<string, string>> = { mix: '섞어서', haeyo: '~해요', hamnida: '~습니다', da: '~다' };

export const sentenceEndingSelectId = (toneSelectId: string): string => `${toneSelectId}-ending`;

export function splitToneAndEnding(value: unknown): { readonly tone: string; readonly ending: string } {
  const text = typeof value === 'string' ? value : '';
  const at = text.indexOf(SENTENCE_ENDING_SEPARATOR);
  if (at < 0) return { tone: text, ending: '' };
  const ending = text.slice(at + 1);
  return { tone: text.slice(0, at), ending: ending in SENTENCE_ENDING_SHORT ? ending : '' };
}

/** What a queue row shows: the name of the tone, and the ending when one was picked. */
export function toneAndEndingLabel(names: Readonly<Record<string, string>>, value: unknown, fallback: string): string {
  const { tone, ending } = splitToneAndEnding(value);
  const name = names[tone] || fallback;
  return ending ? `${name} · ${SENTENCE_ENDING_SHORT[ending]}` : name;
}

function buildSentenceEndingRow(doc: Document, tone: HTMLSelectElement): { readonly row: HTMLElement; readonly select: HTMLSelectElement } {
  const row = doc.createElement('div');
  row.style.marginTop = '0.6rem';
  const label = doc.createElement('label');
  label.htmlFor = sentenceEndingSelectId(tone.id);
  label.textContent = '말끝';
  label.style.cssText = 'display: block; margin-bottom: 0.35rem; font-size: 0.85rem; font-weight: 600; color: var(--text-strong);';
  const select = doc.createElement('select');
  select.id = sentenceEndingSelectId(tone.id);
  select.style.cssText = 'width: 100%; padding: 0.6rem; border-radius: 8px; border: 1px solid var(--border-medium); background: var(--bg-primary); color: var(--text-strong); font-size: 0.9rem; cursor: pointer;';
  for (const [value, text] of SENTENCE_ENDING_CHOICES) {
    const option = doc.createElement('option');
    option.value = value;
    option.textContent = text;
    select.appendChild(option);
  }
  row.append(label, select);
  return { row, select };
}

function joinToneAndEnding(tone: HTMLSelectElement, ending: HTMLSelectElement): void {
  const native = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(tone) as object, 'value');
  if (!native?.get || !native.set) throw new Error(`${tone.id}: 말투 칸의 값을 읽을 수 없습니다`);
  const { get, set } = native;
  Object.defineProperty(tone, 'value', {
    configurable: true,
    enumerable: true,
    get(): string {
      const base = String(get.call(tone) ?? '');
      return base && ending.value ? `${base}${SENTENCE_ENDING_SEPARATOR}${ending.value}` : base;
    },
    set(next: unknown) {
      const parts = splitToneAndEnding(next);
      set.call(tone, parts.tone);
      ending.value = parts.ending;
    },
  });
}

/** Idempotent. Returns how many tone drop-downs got their ending choice. */
export function initSentenceEndingControl(doc: Document = document): number {
  return SENTENCE_ENDING_TONE_SELECTS.filter((id) => {
    const tone = doc.getElementById(id) as HTMLSelectElement | null;
    if (!tone?.parentElement || doc.getElementById(sentenceEndingSelectId(id))) return false;
    const { row, select } = buildSentenceEndingRow(doc, tone);
    // On the main page the drop-down sits in a positioned box with its own arrow; the new row goes under that box.
    const box = tone.parentElement.style.position === 'relative' ? tone.parentElement : tone;
    box.insertAdjacentElement('afterend', row);
    joinToneAndEnding(tone, select);
    // Whoever listens to the tone (page ↔ dialog sync) has to hear about the ending as well.
    select.addEventListener('change', () => tone.dispatchEvent(new (doc.defaultView ?? window).Event('change', { bubbles: true })));
    return true;
  }).length;
}
