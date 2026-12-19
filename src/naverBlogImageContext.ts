import type { Cheerio, CheerioAPI } from 'cheerio';
import type { AnyNode, Element } from 'domhandler';

const CAPTION = 'figcaption, .se-caption, .se-module-caption, .se-image-caption';
const EXCLUDED = [
  'aside', 'form', 'button', 'input', 'select', 'textarea', '[role="button"]', '[hidden]', '[aria-hidden="true"]',
  '[class*="comment"]', '[id*="comment"]', '[class*="u_cbox"]', '[id*="u_cbox"]',
  '.se-oglink', '.se-module-oglink', '.se-documentTitle', '.se-profile', '.se-sticker', '.se-shopping',
  '.se-map', '.se-video', '.se-place', '.se-link-preview', '.se-toolbar',
].join(', ');
const BODY = '.se-text, .se-section-text, .se-module-text, .se-text-paragraph';
const MAX_CONTEXTS = 40;

/** Read only explicit picture captions and a directly adjacent editor sentence. */
export function createBlogImageContexts($: CheerioAPI, skip: (text: string) => boolean) {
  const entries = new Map<string, string>();

  function snippet(node: Cheerio<Element>, limit: number): string {
    if (!node.length || node.closest(EXCLUDED).length) return '';
    const copy = node.clone();
    copy.find(EXCLUDED).remove();
    const text = copy.text().replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\s+/g, ' ').trim().slice(0, limit);
    return skip(text) || /^(?:사진|이미지) 설명을 입력하세요\.?$/.test(text) ? '' : text;
  }

  function adjacent(block: Cheerio<AnyNode>, after: boolean): string {
    const neighbor = after ? block.next() : block.prev();
    if (!neighbor.is(BODY) || neighbor.is(CAPTION) || neighbor.find('img, figure').length) return '';
    const paragraphs = neighbor.is('.se-text-paragraph') ? neighbor : neighbor.find('.se-text-paragraph, p');
    if (!paragraphs.length) return snippet(neighbor, 133);
    // SmartEditor inserts blank lines around images. Only pass whitespace in this
    // component, never a caption, control, rejected snippet or another component.
    for (let i = 0; i < paragraphs.length; i++) {
      const near = paragraphs.eq(after ? i : paragraphs.length - i - 1);
      if (near.closest(CAPTION + ', ' + EXCLUDED).length || near.find(EXCLUDED).length) return '';
      if (!near.text().replace(/[\s\u200B-\u200D\uFEFF]/g, '')) continue;
      const first = snippet(near, 133);
      if (!after || !first || first.length >= 65 || !/(?:고|는|은|를|을|에서|에게|며|면서|지만|의|와|과)$/.test(first)) return first;
      // A sentence may wrap onto a second line, never follow a link or cross a gap.
      const next = near.next();
      if (!next.is('p.se-text-paragraph') || next[0] !== paragraphs.get(i + 1) ||
          next.is(CAPTION + ', ' + EXCLUDED) || next.find(CAPTION + ', ' + EXCLUDED + ', a').length) return first;
      const rest = snippet(next, 132 - first.length).split(/(?<=[.!?。])\s/)[0];
      return rest ? first + ' ' + rest : first;
    }
    return '';
  }

  function add(url: string, element: Element): void {
    if (entries.size >= MAX_CONTEXTS || entries.has(url)) return;
    const image = $(element);
    const main = image.closest('.se-main-container');
    if (!main.length || image.closest(EXCLUDED).length) return;
    const component = image.closest('.se-component');
    const frame = image.closest('figure, .se-section-image, .se-image, .se-component-image');
    const block = component.length ? component : frame;
    if (!block.length || block.closest('.se-main-container')[0] !== main[0]) return;
    const scope = frame.length ? frame : block;
    // Never assign a group caption to a single photo in a gallery.
    const caption = scope.find('img').length <= 1 ? snippet(scope.find(CAPTION).first(), 88) : '';
    const nearby = adjacent(block, true) || adjacent(block, false);
    const parts = [caption && '사진 설명: ' + caption, nearby && nearby !== caption && '인접 본문: ' + nearby];
    const context = parts.filter(Boolean).join(' · ');
    if (context) entries.set(url, context);
  }

  return {
    add,
    result: (): Record<string, string> | undefined => entries.size ? Object.fromEntries(entries) : undefined,
  };
}
