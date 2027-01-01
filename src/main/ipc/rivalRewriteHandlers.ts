/**
 * 「고쳐서 다시 쓰기」 (2026-12-30): the button on the card that compares the article with the first page. Runs on the engine the person chose,
 * never on another one, and answers with a reason instead of throwing. Nothing is published and nothing is saved here.
 */
import { ipcMain } from 'electron';
import type { StructuredContent } from '../../contentGenerator';
import type { CompactMode } from '../../content/compactPrompt/compactOutput.js';
import { fetchSerpTitles, probeSerp } from '../../analytics/serpProbe.js';
import { loadConfig } from '../../configManager.js';
import { findProbe, findWriting, rememberProbe } from '../../content/rivalRewrite/recentWriting.js';
import { sheetOf, wholeText } from '../../content/rivalRewrite/rivalScore.js';
import { wordsForFirstPage } from '../../content/rivalRewrite/rivalWords.js';
import { runRivalRewrite, type RivalRewriteResult } from '../../content/rivalRewrite/runRivalRewrite.js';
import { searchWith } from '../../content/searchStudy/studySource.js';
import type { Mode } from '../../content/qualityEvaluator.js';
import { failureReason } from '../../content/deskEdit/passTime.js';
import { resolveSelectedEngineRoute } from './paraphraseAnalysisHandlers.js';
import { loadSerpApiKeys } from './serpProbeHandlers.js';

const MODES: readonly Mode[] = ['seo', 'homefeed', 'affiliate', 'business', 'custom', 'mate'];
const CALL_TIMEOUT_MS = 5 * 60 * 1000;
const MAX_TOKENS = 8000;
const MIN_CHARS = 200;
const MAX_CHARS = 40_000;

export interface RewriteRequest {
  readonly keyword?: unknown;
  readonly mode?: unknown;
  readonly generator?: unknown;
  readonly content?: unknown;
}
export type RewriteResponse = ({ readonly ok: true; readonly engine: string } & RivalRewriteResult) | { readonly ok: false; readonly error: string; readonly stopped?: boolean };

const text = (value: unknown, limit: number): string => (typeof value === 'string' ? value.trim().slice(0, limit) : '');

/** The screen sends the article only: title, opening, headings with their text, closing. */
export function readRewriteRequest(raw: unknown): { readonly keyword: string; readonly mode: Mode; readonly generator: string; readonly content: StructuredContent } | string {
  const request = (raw && typeof raw === 'object' ? raw : {}) as RewriteRequest;
  const given = (request.content && typeof request.content === 'object' ? request.content : {}) as Record<string, unknown>;
  const headings = (Array.isArray(given.headings) ? given.headings : []).map((h: Record<string, unknown>) => ({ title: text(h?.title, 200), content: text(h?.content, MAX_CHARS) }));
  const content = {
    selectedTitle: text(given.selectedTitle, 300), introduction: text(given.introduction, MAX_CHARS), conclusion: text(given.conclusion, MAX_CHARS),
    bodyPlain: text(given.bodyPlain, MAX_CHARS), headings, hashtags: [],
  } as unknown as StructuredContent;
  const keyword = text(request.keyword, 100);
  if (!keyword) return '견줄 키워드가 없습니다. 키워드를 넣고 다시 눌러 주세요.';
  if ([content.introduction, ...headings.map((h) => h.content), content.conclusion].join('').length < MIN_CHARS) return '고칠 글이 너무 짧습니다.';
  return { keyword, content, generator: text(request.generator, 60), mode: MODES.find((mode) => mode === request.mode) ?? 'seo' };
}

export function registerRivalRewriteHandlers(): void {
  let running: AbortController | null = null;

  ipcMain.handle('serp:rewriteStop', () => { running?.abort(new Error('REWRITE_STOPPED')); return { ok: true }; });

  ipcMain.handle('serp:rewrite', async (event, raw: unknown): Promise<RewriteResponse> => {
    if (running) return { ok: false, error: '이미 글을 고치고 있습니다.' };
    const request = readRewriteRequest(raw);
    if (typeof request === 'string') return { ok: false, error: request };
    const controller = new AbortController();
    running = controller;
    const { signal } = controller;
    try {
      const config = (await loadConfig()) as unknown as Record<string, unknown>;
      const route = resolveSelectedEngineRoute(request.generator || String(config.primaryGeminiTextModel || ''), config, { tier: 'quality' });
      if (!route) return { ok: false, error: '고른 글쓰기 엔진이 연결되어 있지 않습니다. 엔진 연결을 먼저 확인해 주세요.' };
      const keys = await loadSerpApiKeys();
      if (!keys) return { ok: false, error: '네이버 검색 키가 없어 상위 글을 읽을 수 없습니다. 환경 설정에서 네이버 검색 키를 넣어 주세요.' };
      const source = findWriting(request.content);
      const mode = source?.mode || request.mode;
      const sheet = sheetOf(mode);
      const words = findProbe(request.keyword, sheet) ? request.keyword
        : await wordsForFirstPage(request.keyword, { title: request.content.selectedTitle || '', text: wholeText(request.content) }, fetchSerpTitles);
      const known = findProbe(words, sheet);
      const report = known ?? await probeSerp(words, keys.clientId, keys.clientSecret, { display: 10, mode: sheet });
      if (!known) rememberProbe(report);
      signal.throwIfAborted();
      const now = new Date();
      const result = await runRivalRewrite({
        content: request.content, keyword: report.keyword, mode, report, signal, source,
        today: `${now.getFullYear()}년 ${now.getMonth() + 1}월 ${now.getDate()}일`,
        subscription: route.subscription === true,
        ask: (prompt) => route.callModel(prompt, { timeoutMs: CALL_TIMEOUT_MS, maxTokens: MAX_TOKENS, signal }),
        search: searchWith({ mode: mode as CompactMode, credentials: keys }, console.log),
        onStep: (step) => { try { event.sender.send('serp:rewriteStep', step); } catch { /* the window may be gone */ } },
      });
      return { ok: true, engine: route.engine, ...result };
    } catch (error: unknown) {
      if (signal.aborted) return { ok: false, stopped: true, error: '고치기를 멈췄습니다. 글은 그대로입니다.' };
      const why = failureReason(error);
      console.warn(`[고쳐서 다시 쓰기] 실패: ${why}`);
      return { ok: false, error: why || '글을 고치지 못했습니다.' };
    } finally {
      running = null;
    }
  });
}
