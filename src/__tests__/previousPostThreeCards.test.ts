import puppeteer, { type Page } from 'puppeteer';
import { expect, it, vi } from 'vitest';
import { insertPreviousPostTailBlock, applyTailHashtagsAfterCards } from '../automation/editorTailActions.js';

// The fixture supplies SmartEditor's paragraph and cursor surface. Use the real
// dialog, URL lookup, card identity/read-back and end-of-post orchestration.
vi.mock('../automation/richTextPaste.js', () => ({
  ensureTailTypingReady: async (page: Page) => page.evaluate(() => {
    const last = document.querySelector<HTMLElement>('main > :last-child .se-text-paragraph');
    if (!last || document.querySelector('.se-popup-container:not([hidden])')) return false;
    last.focus();
    return true;
  }),
}));
vi.mock('../automation/typingUtils.js', () => ({
  safeKeyboardType: async (page: Page, text: string) => page.keyboard.sendCharacter(text),
}));

const editor = `<!doctype html><meta charset="utf-8">
<button class="se-oglink-toolbar-button">링크</button>
<section class="se-popup-container" hidden>
  <div class="se-popup-oglink">
    <input class="se-popup-oglink-input">
    <button class="se-popup-oglink-search-button">조회</button>
  </div>
  <button class="se-popup-button-confirm" disabled>확인</button>
</section>
<style>
.se-popup-button-confirm { position: relative; }
.se-popup-button-confirm::after { content: ''; }
.se-oglink-thumbnail-frame { position: absolute; z-index: 4; }
</style>
<main></main>
<script>
const main = document.querySelector('main');
const popup = document.querySelector('section');
const field = popup.querySelector('input');
const confirmLink = popup.querySelector('.se-popup-button-confirm');
function paragraph(text = '') {
  const block = document.createElement('div');
  block.className = 'se-component se-text';
  const p = document.createElement('p');
  p.className = 'se-text-paragraph se-align-center';
  p.contentEditable = 'true';
  p.textContent = text;
  block.append(p);
  main.append(block);
  p.focus();
}
paragraph('원래 본문');
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.isContentEditable) {
    e.preventDefault();
    paragraph();
  }
});
let count = 0;
document.querySelector('.se-oglink-toolbar-button').onclick = () => {
  if (!popup.hidden) throw new Error('dialog overlap');
  popup.hidden = false;
  field.value = '';
  confirmLink.disabled = true;
  field.focus();
};
popup.querySelector('.se-popup-oglink-search-button').onclick = () => {
  confirmLink.disabled = !field.value;
  const overlay = document.createElement('span');
  overlay.className = 'se-oglink-thumbnail-frame';
  const box = confirmLink.getBoundingClientRect();
  Object.assign(overlay.style, {left:box.x+'px',top:box.y+'px',width:box.width+'px',height:box.height+'px'});
  popup.append(overlay);
  overlay.onclick=()=>{throw new Error('thumbnail intercepted confirmation')};
};
confirmLink.onclick = () => {
  count++;
  const url = field.value;
  const start = performance.now();
  confirmLink.disabled = true;
  const card = document.createElement('div');
  card.className = 'se-component se-oglink se-align-center';
  const a = document.createElement('a');
  a.href = url;
  a.textContent = '추천글 ' + count;
  card.append(a);
  main.append(card);
  setTimeout(() => {
    popup.hidden = true;
    card.dataset.elapsed = String(performance.now() - start);
    paragraph();
  }, count === 1 ? 1050 : 50);
};
</script>`;

it('waits for the first preview to close before inserting the next two unique cards and hashtags', async () => {
  const browser = await puppeteer.launch({ headless: true, timeout: 90_000 });
  try {
    const page = await browser.newPage();
    await page.setOfflineMode(true);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(String(error)));
    await page.setContent(editor);
    const urls = [1, 2, 3].map(i => 'https://blog.naver.com/fixtureblog/22300000000' + i);
    const hashtags = ['#경주', '#석굴암'];
    const applyHashtagsInBody = vi.fn(async (tags: string[]) => page.keyboard.sendCharacter(tags.join(' ')));
    const self = {
      delay: (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)),
      getAttachedFrame: async () => page.mainFrame(),
      log: vi.fn(), applyHashtagsInBody, DELAYS: { MEDIUM: 5 },
    };
    const result = await insertPreviousPostTailBlock(self, page, {
      previousPostUrl: urls[0],
      previousPostCards: [urls[0], urls[1], urls[1], urls[2]].map(url => ({ url })),
    });
    expect(result).toMatchObject({ inserted: true, cardReady: true, cardCount: 3, cardUrls: urls });
    await applyTailHashtagsAfterCards({
      self, page, previousPostTailInserted: result.inserted,
      previousPostCardReady: result.cardReady, hashtagsToApply: hashtags,
    });
    expect(applyHashtagsInBody).toHaveBeenCalledTimes(1);
    expect(applyHashtagsInBody).toHaveBeenCalledWith(hashtags, expect.objectContaining({ previousPostTailInserted: true }));
    const actual = await page.evaluate(() => ({
      links: Array.from(document.querySelectorAll<HTMLAnchorElement>('main .se-oglink a'), a => a.href),
      firstDelay: Number(document.querySelector<HTMLElement>('.se-oglink')?.dataset.elapsed),
      text: document.querySelector('main')!.textContent,
      tail: document.querySelector('main > :last-child')!.textContent,
      closed: document.querySelector('section')!.hidden,
    }));
    expect(errors).toEqual([]);
    expect(actual.links).toEqual(urls);
    expect(actual.firstDelay).toBeGreaterThanOrEqual(600);
    expect(actual.closed).toBe(true);
    expect(actual.text).toContain('원래 본문');
    expect(actual.text).not.toContain('https://');
    expect(actual.tail).toBe(hashtags.join(' '));
  } finally {
    await browser.close();
  }
}, 300_000);


