// src/crawler/pageCapture/readLayout.ts
// Runs inside the page: reports where headings and tables sit and the text of each visible line.
// Fixed and sticky layers (cookie notices, chat buttons, headers) are hidden first so they do not cover the content.
// Nothing on the page is clicked or accepted.

import type { PageLayout } from './clipPlan.js';

/** Self-contained on purpose: the function body is sent to the browser. */
export function readLayoutInPage(): PageLayout {
  const styleOf = (el: Element) => window.getComputedStyle(el);
  const width = document.documentElement.scrollWidth; // before the overflow is opened below, or every carousel would count
  for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
    const position = styleOf(el).position;
    if (position !== 'fixed' && position !== 'sticky') continue;
    if (el.querySelector('main, article') || (el.innerText || '').length > 4000) continue;
    el.style.setProperty('display', 'none', 'important');
  }
  document.documentElement.style.setProperty('overflow', 'visible', 'important');
  document.body.style.setProperty('overflow', 'visible', 'important');
  const top = (el: Element) => el.getBoundingClientRect().top + window.scrollY;
  const visible = (el: Element) => {
    const box = el.getBoundingClientRect();
    const style = styleOf(el);
    return box.width > 8 && box.height > 4 && style.visibility !== 'hidden' && style.display !== 'none' && Number(style.opacity) > 0.05;
  };
  const anchors = Array.from(document.querySelectorAll('h1,h2,h3,h4,table,[role="table"]')).filter(visible).slice(0, 120).map(top);
  const lines: Array<{ y: number; text: string; x: number; right: number }> = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node && lines.length < 3000; node = walker.nextNode()) {
    const text = (node.textContent || '').replace(/\s+/g, ' ').trim();
    const parent = node.parentElement;
    if (!text || !parent || /^(?:SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(parent.tagName) || !visible(parent)) continue;
    const box = parent.getBoundingClientRect();
    lines.push({ y: top(parent), text: text.slice(0, 400), x: box.left, right: box.right });
  }
  const height = Math.max(document.body.scrollHeight, document.documentElement.scrollHeight);
  return { title: document.title || '', height, width, anchors, lines };
}
