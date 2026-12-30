/**
 * 「쿠팡 화면 가져오기」 (2026-12-30). Coupang does not show its product page to the app, so the person opens it in their own browser and copies it.
 * The button stands under the link box and only while a Coupang link is in it.
 */
type CoupangGrabState = { readonly kind: 'idle' | 'waiting' | 'done' | 'problem'; readonly text?: string };

const COUPANG_GRAB_BAR = 'coupang-grab-bar';
const COUPANG_GRAB_HOST = /(?:^|\.)(?:coupang\.com|coupa\.ng)$/i;
const coupangGrabbed = new Map<string, string>();
let coupangGrabWaiting = '';

const coupangGrabEsc = (value: unknown): string => String(value ?? '').replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
const coupangGrabKeys = (letter: string): string => `<kbd>${/mac/i.test(navigator.platform) ? '⌘' : 'Ctrl'} + ${letter}</kbd>`;

export function coupangGrabLink(): string {
  const links = Array.from(document.querySelectorAll<HTMLInputElement>('#unified-url-fields-container .unified-url-input')).map((field) => field.value.trim());
  return links.find((link) => { try { return COUPANG_GRAB_HOST.test(new URL(link).hostname); } catch { return false; } }) ?? '';
}

export function coupangGrabHtml({ kind, text }: CoupangGrabState): string {
  if (kind === 'waiting') {
    return `<strong>열린 쿠팡 상품 화면에서</strong><ol><li>빈 곳을 한 번 누르고</li><li>${coupangGrabKeys('A')} 다음 ${coupangGrabKeys('C')} 를 누르세요</li></ol>
      <p>복사하면 앱이 바로 가져옵니다.</p><button type="button" class="coupang-grab-stop">그만두기</button>`;
  }
  if (kind === 'done') return `<p class="coupang-grab-done">✅ ${coupangGrabEsc(text)}</p><button type="button" class="coupang-grab-go">다시 가져오기</button>`;
  return `${text ? `<p role="alert">${coupangGrabEsc(text)}</p>` : '<p>상품 화면을 가져오면 제품 정보와 문의 답변까지 보고 씁니다.</p>'}
    <button type="button" class="coupang-grab-go">🛒 쿠팡 화면 가져오기</button>`;
}

function coupangGrabDraw(state?: CoupangGrabState): void {
  const container = document.getElementById('unified-url-fields-container');
  if (!container) return;
  const link = coupangGrabLink();
  const old = document.getElementById(COUPANG_GRAB_BAR);
  if (!link) { old?.remove(); if (coupangGrabWaiting) void (window as any).api?.stopCoupangWait?.(); return; }
  const bar = old ?? Object.assign(document.createElement('div'), { id: COUPANG_GRAB_BAR });
  if (!old) container.after(bar);
  const known = coupangGrabbed.get(link);
  const next = state ?? (coupangGrabWaiting === link ? { kind: 'waiting' as const } : known ? { kind: 'done' as const, text: known } : { kind: 'idle' as const });
  const html = coupangGrabHtml(next);
  if (bar.dataset.shown === `${link}|${html}`) return;
  bar.dataset.shown = `${link}|${html}`;
  bar.innerHTML = html;
}

async function coupangGrabStart(): Promise<void> {
  const link = coupangGrabLink();
  const api = (window as any).api;
  if (!link || !api?.openCoupangPage) return;
  const opened = await api.openCoupangPage(link);
  if (!opened?.success) { coupangGrabDraw({ kind: 'problem', text: opened?.message || '쿠팡 화면을 열지 못했습니다.' }); return; }
  coupangGrabWaiting = link;
  coupangGrabDraw();
  const found = await api.waitCoupangPage(link).catch((error: Error) => ({ ok: false, stopped: error.message }));
  // Pressed again meanwhile: the newer wait answers for the box.
  if (found?.stopped === 'cancelled' && coupangGrabWaiting !== link) return;
  coupangGrabWaiting = '';
  if (!found?.ok) {
    const text = found?.stopped === 'other-product' ? `링크와 다른 상품이 복사됐어요: ${found.name}` : found?.stopped === 'timeout' ? '10분 동안 복사된 화면이 없어 멈췄어요.' : '';
    coupangGrabDraw(text ? { kind: 'problem', text } : undefined);
    return;
  }
  const extras = [found.price, found.questions ? `문의 답변 ${found.questions}개` : ''].filter(Boolean).join(' · ');
  coupangGrabbed.set(link, `${found.name}${extras ? ` · ${extras}` : ''}`);
  const words = document.getElementById('unified-keywords') as HTMLInputElement | null;
  if (words && !words.value.trim()) { words.value = found.name; words.dispatchEvent(new Event('input', { bubbles: true })); }
  coupangGrabDraw();
}

export function initCoupangGrab(): void {
  const container = document.getElementById('unified-url-fields-container');
  if (!container || container.dataset.coupangGrab) return;
  container.dataset.coupangGrab = 'true';
  for (const type of ['input', 'change', 'focusin']) container.addEventListener(type, () => coupangGrabDraw());
  new MutationObserver(() => coupangGrabDraw()).observe(container, { childList: true });
  document.addEventListener('click', (event) => {
    const button = (event.target as Element | null)?.closest?.(`#${COUPANG_GRAB_BAR} button`);
    if (!button) return;
    if (button.classList.contains('coupang-grab-stop')) { void (window as any).api?.stopCoupangWait?.(); return; }
    void coupangGrabStart();
  });
  coupangGrabDraw();
}
