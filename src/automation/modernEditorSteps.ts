/**
 * [2026-11-29] Editor steps for the modern article format (articleBodyStyle.ts).
 *
 * Subheading: pasted as an ordinary paragraph whose span carries size, weight and colour — the same
 *   clipboard-HTML route the FTC notice already uses (span style survives the paste; QUALITY_HARNESS P19-2),
 *   followed by the typing-style reset paragraph so nothing typed afterwards inherits the colour.
 *   The toolbar size (the old 28px subheading route) is set first as a second guarantee for the size.
 *   No document-data rewrite and no centre alignment (v2.11.406 incident, editorDocumentRewriteGate.ts).
 * Pull quote: NAVER quotation 1, typed through the existing quotation subtitle routine.
 */
import type { Frame, Page } from 'puppeteer';
import { PARAGRAPH_ALIGN_STYLE } from './paragraphAlign.js';
import { buildTypingStyleResetHtml, pasteRichHtmlAtCursor } from './richTextPaste.js';
import { normalizeEditorSubtitleText } from './editorWriterTextSemantics.js';
import { MODERN_ACCENT_COLOR, consumePullQuote, dividerEnabledFor, type ArticleFormatState } from './articleBodyStyle.js';
import { modernAccentStyle } from './modernInlineFormat.js';
import { splitPullQuoteSegments } from './pullQuoteSegments.js';

export const PULL_QUOTE_FONT_SIZE = 24;

type TypeBody = (frame: Frame, page: Page, text: string, fontSize: number) => Promise<string>;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildModernSubtitleHtml(
  title: string,
  accentColor: string,
  fontSizePx: number,
): { html: string; plainText: string } {
  const paragraph = [
    PARAGRAPH_ALIGN_STYLE,
    'margin:0 auto 14px',
    'max-width:520px',
    'line-height:1.5',
    'word-break:keep-all',
    'overflow-wrap:break-word',
  ].join(';');
  const span = `font-size:${fontSizePx}px;${modernAccentStyle(accentColor)}`;
  return {
    html: `<p data-rich-heading="true" style="${paragraph}"><span style="${span}">${escapeHtml(title)}</span></p>${buildTypingStyleResetHtml()}`,
    plainText: title,
  };
}

function formatStateOf(self: any): ArticleFormatState | null {
  return (self?.__articleFormat as ArticleFormatState | undefined) ?? null;
}

export async function typeModernSubtitle(self: any, frame: Frame, page: Page, title: string, fontSize: number): Promise<string> {
  const normalized = normalizeEditorSubtitleText(title);
  const accent = formatStateOf(self)?.accentColor ?? MODERN_ACCENT_COLOR;
  const { html, plainText } = buildModernSubtitleHtml(normalized, accent, fontSize);
  self.log(`   → 소제목(색 글씨) 입력 시작: "${normalized}"`);
  await self.setFontSize(fontSize, false);
  const result = await pasteRichHtmlAtCursor(page, frame, html, plainText, 0, (message: string) => self.log(message));
  if (result.ok) {
    self.log('   ✅ 소제목(색 글씨) 입력 완료');
    return normalized;
  }
  if (result.safeToFallback === false) {
    throw new Error(`EDITOR_PARTIAL_INSERT_UNRECOVERED: ${result.reason || '소제목 붙여넣기 위치 또는 롤백을 확인할 수 없습니다.'}`);
  }
  self.log(`   ⚠️ 색 소제목 붙여넣기 실패(${result.reason || '원인 미상'}) → 이 소제목은 인용구 소제목으로 입력합니다`);
  return self.typeSubtitleWithRetry(frame, page, title, fontSize, 'line');
}

async function liveFrame(self: any, fallback: Frame): Promise<Frame> {
  if (typeof self.getAttachedFrame !== 'function') return fallback;
  return self.getAttachedFrame().catch(() => fallback);
}

/**
 * The divider after the introduction or between sections. The format plan decides whether it is inserted
 * (the recommended format has none); the cursor handling around it stays in the caller either way.
 * Returns true when a divider was inserted.
 */
export async function insertDividerForFormat(self: any, where: 'intro' | 'section'): Promise<boolean> {
  if (!dividerEnabledFor(formatStateOf(self))) {
    self.log(`   ⏭️ 구분선 생략 — ${where === 'intro' ? '서론 뒤' : '소제목 사이'}(글 서식)`);
    return false;
  }
  if (where === 'section') self.log('   → 구분선 생성 중...');
  await self.insertHorizontalLine();
  return true;
}

/** Body text with standalone remarks lifted into quotation 1 blocks (posts whose plan has pull quotes, body stage only). */
export async function typeBodyWithPullQuotes(
  self: any,
  frame: Frame,
  page: Page,
  text: string,
  fontSize: number,
  typeBody: TypeBody,
): Promise<string> {
  const state = formatStateOf(self);
  if (!state || !state.plan.pullQuote || state.stage !== 'body' || state.pullQuoteLeft <= 0) {
    return typeBody(frame, page, text, fontSize);
  }
  const segments = splitPullQuoteSegments(text, state.pullQuoteLeft);
  if (!segments.some((segment) => segment.kind === 'quote')) return typeBody(frame, page, text, fontSize);

  const applied: string[] = [];
  for (const [index, segment] of segments.entries()) {
    self.ensureNotCancelled?.();
    const target = index === 0 ? frame : await liveFrame(self, frame);
    if (segment.kind === 'text') {
      applied.push(await typeBody(target, page, segment.text, fontSize));
      continue;
    }
    const quote = await self.typeSubtitleWithRetry(target, page, segment.text, PULL_QUOTE_FONT_SIZE, 'bracket');
    self.__articleFormat = consumePullQuote(formatStateOf(self) ?? state);
    self.log(`   💬 인용구(따옴표) 한 줄: "${quote}"`);
    applied.push(quote);
  }
  return applied.filter(Boolean).join('\n\n');
}
