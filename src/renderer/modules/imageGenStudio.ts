/**
 * imageGenStudio.ts
 *
 * "이미지 관리 → 🎨 이미지 생성" 서브탭: 멀티엔진 대량(batch) 이미지 생성 스튜디오 오케스트레이션.
 * 순수 로직/엔진/비용 → imageGenStudioCore, 결과 뷰(lightbox/모달/진행률/다운로드) → imageGenStudioLightbox.
 */

import {
  openStudioLightbox,
  initStudioLightbox,
  openResults,
  setProgress,
  resetResultsUi,
  downloadAll,
} from './imageGenStudioLightbox.js';
import { wireSelectDropshotRow, wireSelectFlowRow } from './dropshotLoginUi.js';
import { gsWireSelectRow } from './gensparkLoginUi.js';
import { ensureMuseWebReady } from './museWebConnect.js';
import {
  getSelectedEngine,
  populateEngineSelect,
  updateEngineNote,
  updateCostPreview,
  readCount,
  buildStudioItems,
  parseBatchPromptList,
} from './imageGenStudioCore.js';

/** 비용 확인 모달을 띄우는 추가비용 임계값 (KRW). */
const COST_CONFIRM_THRESHOLD = 1000;

let _busy = false;
/** 현재 결과 그리드의 이미지 src 목록 (lightbox 네비게이션용). */
let _resultSrcs: string[] = [];

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------

export function initImageGenStudio(): void {
  const panel = document.getElementById('images-subpanel-generate');
  if (!panel) {
    console.warn('[ImageGenStudio] generate subpanel not found — skipping init');
    return;
  }
  populateEngineSelect();
  _bindControls();
  initStudioLightbox();
  wireSelectDropshotRow({
    selectId: 'imgstudio-engine',
    rowId: 'imgstudio-dropshot-login',
    loginBtnId: 'imgstudio-ds-login-btn',
    checkBtnId: 'imgstudio-ds-check-btn',
    statusId: 'imgstudio-ds-status',
  });
  // [2026-10-10] 젠스파크 로그인·모델 행
  gsWireSelectRow({ selectId: 'imgstudio-engine', prefix: 'imgstudio' });
  wireSelectFlowRow({
    selectId: 'imgstudio-engine',
    rowId: 'imgstudio-flow-login',
    loginBtnId: 'imgstudio-flow-login-btn',
    checkBtnId: 'imgstudio-flow-check-btn',
    statusId: 'imgstudio-flow-status',
  });
  (window as any).switchImagesSubtab = _switchSubtab;
}

function _switchSubtab(name: 'manage' | 'generate'): void {
  const panels: Array<{ key: string; panel: string; btn: string }> = [
    { key: 'manage', panel: 'images-subpanel-manage', btn: 'images-subtab-manage' },
    { key: 'generate', panel: 'images-subpanel-generate', btn: 'images-subtab-generate' },
  ];
  for (const p of panels) {
    const panelEl = document.getElementById(p.panel);
    const btnEl = document.getElementById(p.btn);
    if (!panelEl || !btnEl) continue;
    const isActive = p.key === name;
    panelEl.style.display = isActive ? 'block' : 'none';
    btnEl.style.background = isActive ? 'var(--accent-primary)' : 'transparent';
    btnEl.style.color = isActive ? 'white' : 'var(--text-muted)';
  }
}

function _bindControls(): void {
  document.getElementById('imgstudio-engine')?.addEventListener('change', () => {
    updateEngineNote();
    updateCostPreview();
  });
  document.getElementById('imgstudio-prompt')?.addEventListener('input', updateCostPreview);
  document.getElementById('imgstudio-count')?.addEventListener('input', updateCostPreview);
  document.getElementById('imgstudio-generate-btn')?.addEventListener('click', () => void _run());
  document.getElementById('imgstudio-open-folder-btn')?.addEventListener('click', () => void _openSaveFolder());
  // 큰 미리보기 클릭 → 전체화면 라이트박스
  document.getElementById('imgstudio-preview-img')?.addEventListener('click', () => {
    if (_previewIndex >= 0) openStudioLightbox(_resultSrcs, _previewIndex);
  });
  // 결과 모달 열기/닫기 + 전체 다운로드 (helpers in imageGenStudioLightbox)
  document.getElementById('imgstudio-open-results-btn')?.addEventListener('click', openResults);
  document.getElementById('imgstudio-download-all-btn')?.addEventListener('click', () => downloadAll(_resultSrcs));
  updateCostPreview();
}

// ---------------------------------------------------------------------------
// Generate
// ---------------------------------------------------------------------------

async function _run(): Promise<void> {
  if (_busy) return;

  // 무료 체험판/체험(trial) 차단 → Pro 전환 유도 (window 전역 = minify 충돌 회피).
  if ((await (window as any).checkFeatureLockAndShow?.('image-gen')) === false) return;
  const api = (window as any).api;
  if (!api?.generateImages) {
    _setStatus('이미지 생성 API를 사용할 수 없습니다.', 'error');
    return;
  }

  const raw = (document.getElementById('imgstudio-prompt') as HTMLTextAreaElement | null)?.value ?? '';
  const prompts = parseBatchPromptList(raw);
  if (prompts.length === 0) {
    _setStatus('프롬프트를 한 줄 이상 입력하세요.', 'error');
    return;
  }

  const engine = getSelectedEngine();
  if (engine.value === 'muse-web-image' && !(await ensureMuseWebReady(api))) return;
  const count = readCount();
  const includeText = (document.getElementById('imgstudio-include-text') as HTMLInputElement | null)?.checked ?? false;
  const total = prompts.length * count;

  if (!(await _ensureStudioFlowLogin(engine.value))) return;

  const estimate = total * engine.costKrw;
  if (estimate >= COST_CONFIRM_THRESHOLD) {
    const ok = window.confirm(
      `${engine.label}로 총 ${total}장을 생성합니다.\n예상 추가비용 약 ₩${estimate.toLocaleString()}.\n계속할까요?`
    );
    if (!ok) return;
  }

  // Items describe the prompt itself (heading/title/subject/evidence) — the fixed studio label used to
  // become the drawn text. With text on, main names a short phrase from the prompt for the engine.
  const items = buildStudioItems(prompts, count, includeText);

  _busy = true;
  _resultSrcs = [];
  _previewIndex = -1;
  _clearGrid();
  _clearLog();
  resetResultsUi(total); // 이전 결과(그리드/미리보기/진행률) 초기화 후 새로 준비
  // 결과 모달 자동 오픈(진행 과정을 실시간으로 보여줌) + 결과 버튼 노출
  const resultsBtnEl = document.getElementById('imgstudio-open-results-btn');
  if (resultsBtnEl) resultsBtnEl.style.display = 'block';
  openResults();
  _studioLog(`${engine.label} · 프롬프트 ${prompts.length}개 × ${count}장 = 총 ${total}장 생성 시작`);
  if (includeText) _studioLog('텍스트 포함: 각 프롬프트의 첫 구절(최대 16자)을 엔진이 이미지에 그립니다.');
  _setStatus(`${engine.label} · 총 ${total}장 생성 중…`, 'info');
  _setGenerateDisabled(true);

  let cleanup: (() => void) | undefined;
  let received = 0;
  try {
    cleanup = api.onImageGenerated?.((data: { image: any }) => {
      const src = _imageSrc(data?.image);
      if (src) {
        _appendImage(src);
        received += 1;
        _setStatus(`${engine.label} · ${received}/${total}장 생성됨…`, 'info');
        setProgress(received, total);
      }
    });

    const imageFallbackPolicy = localStorage.getItem('imageFallbackPolicy') || 'engine-only';
    const res = await api.generateImages({ provider: engine.value, items, isFullAuto: false, imageFallbackPolicy });

    // onImageGenerated가 없는 엔진 폴백: 최종 결과로 그리드 채움.
    if (received === 0 && res?.images?.length) {
      for (const img of res.images) {
        const src = _imageSrc(img);
        if (src) _appendImage(src);
      }
    }
    setProgress(_resultSrcs.length, total);

    const done = _resultSrcs.length;
    if (done === 0) {
      const msg = `생성 실패: ${res?.message || '이미지를 받지 못했습니다.'}`;
      _setStatus(msg, 'error');
      _studioLog(`❌ ${msg}`);
    } else {
      _setStatus(`✅ ${done}장 생성 완료. 결과는 저장 폴더에 자동 저장됩니다.`, 'success');
      _studioLog(`✅ ${done}/${total}장 생성 완료`);
      // 생성 결과 버튼 + 전체 다운로드 버튼 노출
      const resultsBtn = document.getElementById('imgstudio-open-results-btn');
      if (resultsBtn) resultsBtn.style.display = 'block';
      const dlAllBtn = document.getElementById('imgstudio-download-all-btn');
      if (dlAllBtn) dlAllBtn.style.display = 'inline-block';
      openResults();
    }
  } catch (err) {
    console.error('[ImageGenStudio] generate failed:', err);
    const msg = `생성 중 오류: ${(err as Error)?.message ?? err}`;
    _setStatus(msg, 'error');
    _studioLog(`❌ ${msg}`);
  } finally {
    cleanup?.();
    _busy = false;
    _setGenerateDisabled(false);
  }
}

async function _ensureStudioFlowLogin(engineValue: string): Promise<boolean> {
  if (engineValue !== 'flow') return true;

  const api = (window as any).api;
  if (!api?.flowLogin) {
    _setStatus('Flow 로그인 API를 사용할 수 없습니다.', 'error');
    return false;
  }

  _setGenerateDisabled(true);
  _setStatus('Flow 로그인 확인 중... 필요한 경우 Chrome 로그인 창이 열립니다.', 'info');
  try {
    const result = await api.flowLogin();
    if (result?.loggedIn) {
      const user = result.userInfo?.email || result.userInfo?.name || '';
      _setStatus(`Flow 로그인 확인 완료${user ? `: ${user}` : ''}`, 'info');
      return true;
    }

    const message = result?.message || 'Flow 로그인이 필요합니다.';
    _setStatus(message, 'error');
    window.alert?.(`Flow 이미지 생성을 위해 Google Flow 로그인이 필요합니다.\n\n${message}`);
    _setGenerateDisabled(false);
    return false;
  } catch (err: any) {
    const message = err?.message || String(err);
    _setStatus(`Flow 로그인 확인 실패: ${message}`, 'error');
    window.alert?.(`Flow 로그인 상태를 확인하지 못했습니다.\n\n${message}`);
    _setGenerateDisabled(false);
    return false;
  }
}

function _imageSrc(img: any): string | null {
  if (!img) return null;
  return img.previewDataUrl || img.url || (img.filePath ? `file://${img.filePath}` : null);
}

async function _openSaveFolder(): Promise<void> {
  const api = (window as any).api;
  try {
    const path = await api?.getDefaultImageSavePath?.();
    if (path) await api?.openPath?.(path);
  } catch (err) {
    console.warn('[ImageGenStudio] open folder failed:', err);
  }
}

// ---------------------------------------------------------------------------
// Grid + status
// ---------------------------------------------------------------------------

function _clearGrid(): void {
  const grid = document.getElementById('imgstudio-grid');
  if (grid) grid.innerHTML = '';
}

function _appendImage(src: string): void {
  const grid = document.getElementById('imgstudio-grid');
  if (!grid) return;
  const index = _resultSrcs.length;
  _resultSrcs.push(src);

  const cell = document.createElement('div');
  cell.className = 'imgstudio-cell';
  const img = document.createElement('img');
  img.src = src;
  img.loading = 'lazy';
  img.alt = `생성 이미지 ${index + 1}`;
  img.addEventListener('click', () => _showPreview(index));
  const dl = document.createElement('a');
  dl.href = src;
  dl.download = `studio-${Date.now()}-${index + 1}.png`;
  dl.className = 'imgstudio-dl';
  dl.textContent = '💾 저장';
  cell.appendChild(img);
  cell.appendChild(dl);
  grid.appendChild(cell);

  // 첫 이미지는 자동으로 큰 미리보기에 표시.
  if (index === 0) _showPreview(0);
}

function _setStatus(msg: string, kind: 'info' | 'error' | 'success'): void {
  const el = document.getElementById('imgstudio-status');
  if (!el) return;
  el.textContent = msg;
  el.dataset.kind = kind;
}

function _setGenerateDisabled(disabled: boolean): void {
  const btn = document.getElementById('imgstudio-generate-btn') as HTMLButtonElement | null;
  if (btn) btn.disabled = disabled;
}

// ---------------------------------------------------------------------------
// 큰 인라인 미리보기 (그리드 아래)
// ---------------------------------------------------------------------------

let _previewIndex = -1;

function _showPreview(index: number): void {
  const src = _resultSrcs[index];
  if (!src) return;
  _previewIndex = index;
  const wrap = document.getElementById('imgstudio-preview');
  const img = document.getElementById('imgstudio-preview-img') as HTMLImageElement | null;
  const caption = document.getElementById('imgstudio-preview-caption');
  if (img) img.src = src;
  if (caption) caption.textContent = `${index + 1} / ${_resultSrcs.length} · 클릭하면 전체화면`;
  if (wrap) wrap.style.display = 'block';
}

// ---------------------------------------------------------------------------
// 로그 (그리드 아래)
// ---------------------------------------------------------------------------

function _clearLog(): void {
  const log = document.getElementById('imgstudio-log');
  if (log) log.innerHTML = '';
}

function _studioLog(message: string): void {
  const log = document.getElementById('imgstudio-log');
  if (!log) return;
  const line = document.createElement('div');
  const time = new Date().toLocaleTimeString('ko-KR', { hour12: false });
  line.textContent = `[${time}] ${message}`;
  log.appendChild(line);
  log.scrollTop = log.scrollHeight;
}
