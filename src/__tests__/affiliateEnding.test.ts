import puppeteer, { type Page } from 'puppeteer';
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { insertPreviousPostTailBlock, insertTailLinkCardBlock } from '../automation/editorTailActions.js';
import { planEditorTail, resolvePreviousPostCardList } from '../automation/editorTailPlan.js';
import { attachRuntimePreviousPostCards } from '../automation/previousPostCardsRuntime.js';
import { pickPreviousPostHook } from '../automation/previousPostHookPhrases.js';

vi.mock('../automation/richTextPaste.js', () => ({
  ensureTailTypingReady: async (page: Page) => page.evaluate(() => {
    const last = document.querySelector<HTMLElement>('main > :last-child .se-text-paragraph');
    if (!last || document.querySelector('.se-popup-container:not([hidden])')) return false;
    last.focus();
    return true;
  }),
  pasteTypingStyleReset: async () => false,
}));
vi.mock('../automation/typingUtils.js', () => ({
  safeKeyboardType: async (page: Page, text: string) => page.keyboard.sendCharacter(text),
}));

const GOODS = 'https://naver.me/5yhT6Pix';
const POST = (n: number) => `https://blog.naver.com/fixtureblog/22300000000${n}`;

/**
 * A page that behaves like SmartEditor where it matters here: what gets published is the document model, and only real
 * keyboard edits reach it. Removing a paragraph from the page by script leaves the address in the published post.
 */
const editor = (dialog: boolean) => `<!doctype html><meta charset="utf-8">
${dialog ? '<button class="se-oglink-toolbar-button">링크</button>' : ''}
<section class="se-popup-container" hidden><div class="se-popup-oglink">
  <input class="se-popup-oglink-input"><button class="se-popup-oglink-search-button">조회</button></div>
  <button class="se-popup-button-confirm" disabled>확인</button></section>
<main></main>
<script>
const main = document.querySelector('main');
const model = [];
const find = (el) => model.find((b) => b.el === el);
function paragraph(text = '') {
  const block = document.createElement('div');
  block.className = 'se-component se-text';
  const p = document.createElement('p');
  p.className = 'se-text-paragraph se-align-center';
  p.contentEditable = 'true';
  p.textContent = text;
  block.append(p);
  main.append(block);
  model.push({ el: block, '@ctype': 'text', text });
  p.focus();
}
function card(url) {
  const el = document.createElement('div');
  el.className = 'se-component se-oglink se-align-center';
  const a = document.createElement('a');
  a.href = url; a.textContent = '카드';
  el.append(a); main.append(el);
  model.push({ el, '@ctype': 'oglink', link: url, align: 'center' });
  paragraph();
}
window.SmartEditor = { _editors: { one: { getDocumentData: () => ({ document: { components: model.map((b) => b['@ctype'] === 'text'
  ? { '@ctype': 'text', value: [{ nodes: [{ value: b.text }] }] } : { '@ctype': 'oglink', link: b.link, align: b.align }) } }) } } };
document.addEventListener('input', (e) => {
  const entry = e.target.closest && find(e.target.closest('.se-component'));
  if (entry) entry.text = e.target.textContent;
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || !e.target.isContentEditable) return;
  e.preventDefault();
  const typed = e.target.textContent.trim();
  paragraph();
  if (/^https?:/.test(typed)) setTimeout(() => card(typed), 300);
});
paragraph('원래 본문');
const popup = document.querySelector('section');
const field = popup.querySelector('input');
const confirmLink = popup.querySelector('.se-popup-button-confirm');
const open = document.querySelector('.se-oglink-toolbar-button');
if (open) open.onclick = () => { popup.hidden = false; field.value = ''; confirmLink.disabled = true; field.focus(); };
popup.querySelector('.se-popup-oglink-search-button').onclick = () => { confirmLink.disabled = !field.value; };
confirmLink.onclick = () => { popup.hidden = true; card(field.value); };
</script>`;

async function withEditor<T>(dialog: boolean, run: (page: Page, self: any) => Promise<T>): Promise<T> {
  const browser = await puppeteer.launch({ headless: true, timeout: 90_000 });
  try {
    const page = await browser.newPage();
    await page.setOfflineMode(true);
    await page.setContent(editor(dialog));
    const self = {
      delay: (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
      getAttachedFrame: async () => page.mainFrame(),
      ensureNotCancelled: () => undefined, log: vi.fn(), DELAYS: { MEDIUM: 5 },
    };
    return await run(page, self);
  } finally {
    await browser.close();
  }
}

const published = (page: Page) => page.evaluate(() => {
  const editorOf = (window as any).SmartEditor._editors.one;
  return editorOf.getDocumentData().document.components
    .map((b: any) => (b['@ctype'] === 'text' ? b.value[0].nodes[0].value.trim() : `[카드] ${b.link}`)).filter(Boolean) as string[];
});

describe('쇼핑커넥트 글의 끝', () => {
  it('앱이 CTA 칸에 이전글을 채워도 제휴 링크 카드가 맨 먼저 온다', () => {
    // The 2026-12-29 post: the only CTA was the previous post, so no affiliate card was planned and nothing was left.
    const plan = planEditorTail({
      affiliateLink: GOODS, previousPostUrl: POST(1), ctas: [{ text: '📖 추천 글: 지난 글', link: POST(1) }], ctaPosition: 'bottom',
    });
    expect(plan.bottomCtas.map((cta) => cta.link)).toEqual([GOODS]);
    expect(plan.effectiveCtas.map((cta) => cta.link)).toEqual([GOODS]);
    expect(String(plan.bottomCtas[0].text)).not.toBe('');
  });

  it('직접 넣은 CTA 는 제휴 카드 다음에 남고, 같은 링크는 한 번만 들어간다', () => {
    const plan = planEditorTail({
      affiliateLink: GOODS,
      ctas: [{ text: '설명서', link: 'https://example.com/a' }, { text: '구매', link: `${GOODS}?from=me` }], ctaPosition: 'bottom',
    });
    expect(plan.bottomCtas.map((cta) => cta.link)).toEqual([GOODS, 'https://example.com/a']);
  });

  it('소제목 아래 자리를 골라도 글 끝의 제휴 카드는 있다', () => {
    const plan = planEditorTail({ affiliateLink: GOODS, ctas: [], ctaPosition: 'heading-2', headingCount: 4 });
    expect(plan.bottomCtas.map((cta) => cta.link)).toEqual([GOODS]);
  });

  it('CTA 없이 발행을 고르면 넣지 않고, 제휴 글이 아니면 아무것도 바뀌지 않는다', () => {
    expect(planEditorTail({ affiliateLink: GOODS, ctas: [], skipCta: true }).bottomCtas).toEqual([]);
    expect(planEditorTail({ ctas: [], ctaPosition: 'bottom' }).bottomCtas).toEqual([]);
  });

  it('이전글은 한 개만 붙인다', async () => {
    const cards = [1, 2, 3].map((n) => ({ url: POST(n), title: `${n}` }));
    const base = { previousPostUrl: POST(1), previousPostCards: cards };
    expect(resolvePreviousPostCardList({ ...base, contentMode: 'affiliate' })).toHaveLength(1);
    expect(resolvePreviousPostCardList({ ...base, affiliateLink: GOODS })).toHaveLength(1);
    expect(resolvePreviousPostCardList({ ...base, contentMode: 'seo' })).toHaveLength(3);

    const candidate = (n: number) => ({
      id: `p${n}`, title: `지난 글 ${n}`, publishedUrl: POST(n), publishedBlogId: 'fixtureblog', publishedCategoryId: '7',
      publishedAt: `2026-12-0${n}T00:00:00.000Z`, publishMode: 'publish', isPublished: true,
    });
    const all = [candidate(1), candidate(2), candidate(3)];
    const attach = (contentMode: string) => attachRuntimePreviousPostCards(
      { contentMode, categoryId: '7', previousPostUrl: POST(3), previousPostTitle: '지난 글 3', previousPostCandidate: all[2] } as any,
      { blogId: 'fixtureblog', sameCategory: all, lookup: async () => all, log: () => undefined, sources: {} },
    );
    expect((await attach('affiliate') as any).previousPostCards).toHaveLength(1);
    expect((await attach('seo') as any).previousPostCards).toHaveLength(3);
  });

  it('안내문은 그림 글자 없이 말하듯 쓴다', () => {
    const line = pickPreviousPostHook({ contentMode: 'affiliate' }, ['👀 놓치면 아까운 추천 글!'], () => 0);
    expect(line).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(pickPreviousPostHook({ contentMode: 'seo' }, ['👀 놓치면 아까운 추천 글!'], () => 0)).toBe('👀 놓치면 아까운 추천 글!');
  });

  for (const dialog of [true, false]) {
    it(`${dialog ? '링크 창으로' : '주소를 쳐서'} 넣어도 발행될 글에는 카드만 남고 주소는 없다`, async () => {
      await withEditor(dialog, async (page, self) => {
        const goods = await insertTailLinkCardBlock({ self, page, label: '가격과 옵션은 상품 페이지에서 확인해보세요', url: GOODS });
        expect(goods.cardReady).toBe(true);
        await insertPreviousPostTailBlock(self, page, {
          contentMode: 'affiliate', affiliateLink: GOODS, previousPostUrl: POST(1),
          previousPostCards: [1, 2, 3].map((n) => ({ url: POST(n) })),
        });
        const lines = (await published(page)).filter((line) => !/^━+$/.test(line));
        expect(lines[0]).toBe('원래 본문');
        expect(lines.slice(1, 3)).toEqual(['가격과 옵션은 상품 페이지에서 확인해보세요', `[카드] ${GOODS}`]);
        expect(lines).toHaveLength(5);
        expect(lines[4]).toBe(`[카드] ${POST(1)}`);
        expect(lines.filter((line) => /^https?:|^👉/.test(line))).toEqual([]);
      });
    }, 300_000);
  }

  it('본문 가운데 배너가 이미 들어갔으면 글 끝에 같은 배너를 또 넣지 않는다', () => {
    const helpers = readFileSync('src/automation/editorHelpers.ts', 'utf8');
    expect(helpers).toContain('affiliateBannerPlaced = true;');
    expect(helpers).toMatch(/insertEnhancedCta\([\s\S]{0,700}affiliateBannerPlaced/);
  });
});
