// src/automation/bareUrlCleanupDom.ts
// Browser-context helper: after SmartEditor turns a bare URL into a link card, find the leftover URL paragraphs.
// Runs inside frame.evaluate(fn, targetUrl), so it must stay self-contained (no imports, only `document`).
// [2026-10-13] Only paragraphs holding `targetUrl` count (all URL-only paragraphs when no target is given). SmartEditor keeps many
//   paragraphs in one text component, so touching the component wiped the 1st CTA's separator + label.
// [2026-12-29] This used to call paragraph.remove(). That clears the screen only: the editor's document kept the address and the
//   published post showed "👉 https://naver.me/…" above its card. It now only finds the lines; the caller deletes them with real keys.

export type BareUrlLine = { index: number; value: string };

/** Lines are numbered over '.se-component.se-text .se-text-paragraph', the same list deleteAddressLine() works on. */
export function findBareUrlLines(targetUrl?: string): BareUrlLine[] {
  const cardSelectors = [
    '.se-oglink', '.se-module-oglink', '.se-oembed', '.se-module-oembed', '.se-link-preview',
    '[data-module="oglink"]', '[class*="oglink"]', '[class*="oembed"]', '.se-section-oglink',
  ];
  const hasLinkCard = cardSelectors.some((selector) => document.querySelector(selector));
  if (!hasLinkCard) return [];

  const comparable = (value: string): string => String(value || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '')
    .toLowerCase();
  const target = comparable(String(targetUrl || ''));
  const decoration = '(?:\\s|👉|▶|→|:|-|｜|\\||\\(|\\)|\\[|\\]|바로가기|보기|자세히|관련|공식|사이트|이전글|보러가기|더보기)*';
  const urlOnlyPattern = new RegExp(`^${decoration}https?:\\/\\/\\S+${decoration}$`, 'i');
  const lines: BareUrlLine[] = [];
  Array.from(document.querySelectorAll('.se-component.se-text .se-text-paragraph')).forEach((paragraph, index) => {
    const value = (paragraph.textContent || '').replace(/[\u200b\ufeff]/g, '').trim();
    if (!urlOnlyPattern.test(value)) return;
    const match = value.match(/https?:\/\/\S+/i);
    if (target && (!match || comparable(match[0]) !== target)) return;
    lines.push({ index, value });
  });
  return lines;
}
