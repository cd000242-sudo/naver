/**
 * imageGenStudioCore.ts
 *
 * Pure logic + engine/cost helpers for the image-generation studio.
 * Split from imageGenStudio.ts to keep each file under the 300-line limit.
 *
 * Ports from DROPSHOT_PORTING_KIT.md §12.9 (parseBatchPromptList) and §12.8 (variation seed).
 * Engine list mirrors src/runtime/imageEngineCatalog.ts (renderer inline convention).
 */

export interface StudioEngine {
  readonly value: string;
  readonly label: string;
  /** 1장당 추가 비용 (KRW). dropshot = 0 (구독자 무제한). */
  readonly costKrw: number;
  readonly note: string;
}

// Mirror of IMAGE_ENGINE_CATALOG (나노바나나2 · 덕테이프 · flow · dropshot · genspark).
const STUDIO_ENGINES: readonly StudioEngine[] = [
  { value: 'nano-banana-2', label: '🍌 나노바나나3 (Nano Banana 3)', costKrw: 46, note: '1K 출력 예상 비용 · 입력·사고 비용 별도 · API 유료 · 한글 가능' },
  { value: 'openai-image', label: '🦆 덕테이프 (OpenAI gpt-image-2.6 Flare / Sunburst)', costKrw: 18, note: '한글 텍스트 가능 · 계정에 따라 Org 인증 필요할 수 있음 · 기본 2.6 Sunburst·Medium 단가' },
  { value: 'flow', label: '🍌 Flow (Google Labs)', costKrw: 0, note: 'Google Labs UI 자동화 · 로그인 필요 · 순차 생성' },
  { value: 'dropshot', label: '🍌 리더스 나노바나나 무제한', costKrw: 0, note: '구독자 무제한 · 추가비용 0원 (Pro 월 구독료 별도)' },
  { value: 'genspark', label: '✨ 젠스파크 (모델 선택)', costKrw: 0, note: '로그인 필요 · 4장씩 병렬' },
  { value: 'muse-web-image', label: '🎨 Muse 이미지', costKrw: 0, note: '기존 Muse 웹 로그인 · 계정 사용 한도 적용 · LDB 워커 연결 필요 · 순차 생성' },
];

/**
 * [NAVER FULL AUTO] Per-image price (KRW) of an engine in this list, or null when the engine is not
 * listed (the full-auto cost line then says "단가 미집계" instead of guessing).
 */
export function studioEngineCostKrw(value: string): number | null {
  if (value === 'muse-web-image') return null; // Consumer tokens do not have a verified per-image KRW price.
  const engine = STUDIO_ENGINES.find((e) => e.value === String(value || '').trim());
  return engine ? engine.costKrw : null;
}

/** 한 번에 생성 가능한 최대 프롬프트 수 (kit §12.9 slice 50과 동일). */
const MAX_PROMPTS = 50;

// ---------------------------------------------------------------------------
// §12.9 — prompt 파싱 자동 감지 (1줄 vs N줄)
// ---------------------------------------------------------------------------

/**
 * 빈 줄 구분 → explicit / 평균 길이 ≥80자 또는 150자+ 줄 → 단일 prompt / 그 외 → 각 줄 = 1 prompt.
 */
export function parseBatchPromptList(raw: string): string[] {
  const text = String(raw || '');
  if (!text.trim()) return [];
  if (/\n\s*\n/.test(text)) {
    return text.split(/\n\s*\n+/).map((s) => s.trim()).filter(Boolean).slice(0, MAX_PROMPTS);
  }
  const lines = text.split('\n').map((s) => s.trim()).filter(Boolean);
  if (lines.length <= 1) return lines;
  const avgLen = lines.reduce((sum, l) => sum + l.length, 0) / lines.length;
  const hasLongLine = lines.some((l) => l.length >= 150);
  if (avgLen >= 80 || hasLongLine) return [lines.join(' ')];
  return lines.slice(0, MAX_PROMPTS);
}

// ---------------------------------------------------------------------------
// §12.8 — 매 호출 unique variation seed (모든 엔진 공통, dispatcher 외부 강제)
// ---------------------------------------------------------------------------

export function variationTail(includeText: boolean): string {
  const nonce = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36);
  const variation = `\n\n[Gen-${ts}-${nonce}: unique composition, fresh angle, different subjects/setting/lighting — never duplicate previous outputs / 매번 완전히 다른 구도와 시점]`;
  const textTail = includeText
    ? `\n\n[IMPORTANT: Include clear, legible Korean text overlay on the image that visually summarizes the topic]`
    : '';
  return `${textTail}${variation}`;
}

// ---------------------------------------------------------------------------
// Studio items — the item must describe the user's prompt, not the studio
// ---------------------------------------------------------------------------

export interface StudioImageItem {
  readonly heading: string;
  readonly prompt: string;
  readonly allowText: boolean;
  readonly articleTitle: string;
  readonly globalSubject: string;
  readonly sectionContent: string;
  readonly isThumbnail: boolean;
}

const STUDIO_FALLBACK_HEADING = '이미지 생성 스튜디오';
const HEADING_MAX_CHARS = 40;
const HEADING_CLAUSE_SPLIT = /[\n,，.。!?…|]|\s[-–—]\s/u;

/** Short label for the brief's SECTION HEADING: the prompt's first clause, cut at a word boundary. */
export function studioItemHeading(prompt: string): string {
  const clean = String(prompt || '').replace(/\s+/gu, ' ').trim();
  if (!clean) return STUDIO_FALLBACK_HEADING;
  const clause = (clean.split(HEADING_CLAUSE_SPLIT)[0] || '').trim() || clean;
  if (clause.length <= HEADING_MAX_CHARS) return clause;
  const kept: string[] = [];
  for (const word of clause.split(' ')) {
    if ([...kept, word].join(' ').length > HEADING_MAX_CHARS) break;
    kept.push(word);
  }
  return kept.join(' ') || clause.slice(0, HEADING_MAX_CHARS);
}

/**
 * [2026-09-30] The studio used to send `heading: '이미지 생성 스튜디오'` and nothing else about the prompt,
 * so the contextual brief (imageGenerator → contextualImagePrompt) read "Untitled article" /
 * "이미지 생성 스튜디오" as the scene facts and, with text on, the engine drew that label. Every field the
 * brief treats as authoritative now carries the prompt. With text on, the item is a text-bearing cover:
 * main then names an exact phrase from the prompt (resolveThumbnailOverlayText(articleTitle)) instead of
 * "render the requested title text" with no text named.
 * §12.8: every item still gets its own unique variation seed.
 */
export function buildStudioItems(prompts: readonly string[], count: number, includeText: boolean): StudioImageItem[] {
  return prompts.flatMap((rawPrompt) => {
    const prompt = String(rawPrompt || '').trim();
    return Array.from({ length: count }, () => ({
      heading: studioItemHeading(prompt),
      prompt: `${prompt}${variationTail(includeText)}`,
      allowText: includeText,
      articleTitle: prompt,
      globalSubject: prompt,
      sectionContent: prompt,
      isThumbnail: includeText,
    }));
  });
}

// ---------------------------------------------------------------------------
// Engine select + cost preview (DOM helpers)
// ---------------------------------------------------------------------------

export function getSelectedEngine(): StudioEngine {
  const value = (document.getElementById('imgstudio-engine') as HTMLSelectElement | null)?.value;
  return STUDIO_ENGINES.find((e) => e.value === value) ?? STUDIO_ENGINES[0];
}

export function updateEngineNote(): void {
  const note = document.getElementById('imgstudio-engine-note');
  if (note) note.textContent = `💡 ${getSelectedEngine().note}`;
}

export function populateEngineSelect(): void {
  const select = document.getElementById('imgstudio-engine') as HTMLSelectElement | null;
  if (!select) return;
  select.innerHTML = STUDIO_ENGINES.map((e) => `<option value="${e.value}">${e.label}</option>`).join('');
  updateEngineNote();
}

export function readCount(): number {
  const raw = (document.getElementById('imgstudio-count') as HTMLInputElement | null)?.value;
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) && n > 0 ? Math.min(n, 20) : 1;
}

function plannedTotal(): { prompts: number; total: number } {
  const raw = (document.getElementById('imgstudio-prompt') as HTMLTextAreaElement | null)?.value ?? '';
  const prompts = parseBatchPromptList(raw).length;
  return { prompts, total: prompts * readCount() };
}

export function updateCostPreview(): void {
  const el = document.getElementById('imgstudio-cost');
  if (!el) return;
  const { prompts, total } = plannedTotal();
  const engine = getSelectedEngine();
  if (total === 0) {
    el.textContent = '프롬프트를 입력하세요.';
    return;
  }
  if (engine.value === 'muse-web-image') {
    el.textContent = `프롬프트 ${prompts}개 → 총 ${total}장 · Muse 웹 계정의 사용 한도 적용`;
  } else if (engine.costKrw === 0) {
    el.textContent = `프롬프트 ${prompts}개 → 총 ${total}장 · 구독자 무제한 · 추가비용 0원`;
  } else {
    el.textContent = `프롬프트 ${prompts}개 → 총 ${total}장 · 예상 추가비용 약 ₩${(total * engine.costKrw).toLocaleString()}`;
  }
}
