// src/renderer/modules/customerNeedsSheet.ts
// [2027-01-01] 「손님이 찾는 글감」 of the shop mode: looks for the topics, then fills the keyword box and the request box of the publish tab.
// The person presses the write button themselves. Identifiers: custNeeds / CUST_NEEDS_.
import type { NeedsCard } from '../../content/customerNeeds/customerNeeds.js';
import type { KeptNeeds } from '../../main/services/customerNeedsStore.js';
import { todayHomeFillCustomer, todayHomeOpenPublishTab } from './todayHomeApply.js';
import { todayHomeAskLeftovers, todayHomeBusy, todayHomeWhenPublished } from './todayHomeRun.js';
import { CUST_NEEDS_PAGE, custNeedsHtml, custNeedsKey, custNeedsTime, type CustNeedsFilter, type CustNeedsState } from './customerNeedsView.js';

declare const UnifiedDOMCache: { getGenerator(): string };

const CUST_NEEDS_USED_KEY = 'customer-needs-used-v1';
const CUST_NEEDS_USED_MAX = 200;

interface CustNeedsShop { readonly industry?: string; readonly region?: string; readonly serviceArea?: string; readonly name?: string }
interface CustNeedsApi {
  findCustomerNeeds?: (request: unknown) => Promise<{ ok: boolean; kept?: KeptNeeds; error?: string; stopped?: boolean }>;
  stopCustomerNeeds?: () => Promise<unknown>;
  savedCustomerNeeds?: () => Promise<KeptNeeds | null>;
  onCustomerNeedsStep?: (listener: (step: number, note: string) => void) => () => void;
  openExternalUrl?: (url: string) => Promise<unknown>;
}

const custNeedsApi = (): CustNeedsApi => ((window as any).api ?? {}) as CustNeedsApi;
const custNeedsShop = (): CustNeedsShop => ((window as any)._businessInfo ?? {}) as CustNeedsShop;
const custNeedsRoot = (): HTMLDialogElement | null => document.getElementById('customer-needs') as HTMLDialogElement | null;
const custNeedsToast = (kind: 'success' | 'warning', message: string): void => { (window as any).toastManager?.[kind]?.(message, 6000); };

function custNeedsReadUsed(): ReadonlySet<string> {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(CUST_NEEDS_USED_KEY) || '[]');
    return new Set(Array.isArray(list) ? list.map(String) : []);
  } catch { return new Set(); }
}
function custNeedsMarkUsed(card: NeedsCard): void {
  const used = [...new Set([custNeedsKey(card), ...custNeedsReadUsed()])].slice(0, CUST_NEEDS_USED_MAX);
  try { localStorage.setItem(CUST_NEEDS_USED_KEY, JSON.stringify(used)); } catch (error) { console.warn('[손님이 찾는 글감] 쓴 글감을 적어 두지 못했습니다:', (error as Error).message); }
  custNeedsPaint({ used: new Set(used) });
}

let custNeedsState: CustNeedsState = { jobs: '', kept: null, filter: 'all', shown: CUST_NEEDS_PAGE, used: new Set(), run: null, problem: '' };

function custNeedsPaint(next: Partial<CustNeedsState> = {}): void {
  custNeedsState = { ...custNeedsState, ...next };
  const root = custNeedsRoot();
  if (!root?.open) return;
  const top = root.querySelector('.today-home-sheet-body')?.scrollTop ?? 0;
  root.innerHTML = custNeedsHtml(custNeedsState);
  const body = root.querySelector('.today-home-sheet-body');
  if (body) body.scrollTop = top;
}
function custNeedsTop(): void {
  const body = custNeedsRoot()?.querySelector('.today-home-sheet-body');
  if (body) body.scrollTop = 0;
}
function custNeedsHide(): void {
  const root = custNeedsRoot();
  if (root?.open) root.close();
}

async function custNeedsFind(): Promise<void> {
  if (custNeedsState.run) return;
  const jobs = custNeedsState.jobs.trim();
  if (jobs.length < 2) {
    custNeedsPaint({ problem: '어떤 일을 하시는지 먼저 적어 주세요.' });
    document.getElementById('cust-needs-jobs')?.focus();
    return;
  }
  const api = custNeedsApi();
  if (!api.findCustomerNeeds) { custNeedsPaint({ problem: '앱을 다시 켠 뒤 눌러 주세요.' }); return; }
  const startedAt = Date.now();
  const seconds = (): number => Math.floor((Date.now() - startedAt) / 1000);
  custNeedsPaint({ run: { step: 0, notes: [], seconds: 0 }, problem: '' });
  custNeedsTop();
  // Only the clock is written each second: a repaint would close what the person has open.
  const clock = setInterval(() => { const label = document.getElementById('cust-needs-clock'); if (label) label.textContent = custNeedsTime(seconds()); }, 1000);
  const off = api.onCustomerNeedsStep?.((step, note) => {
    const notes = [...(custNeedsState.run?.notes ?? [])];
    notes[step] = note;
    custNeedsPaint({ run: { step, notes, seconds: seconds() } });
  });
  try {
    const reply = await api.findCustomerNeeds({ jobs, info: custNeedsShop(), generator: UnifiedDOMCache.getGenerator() });
    if (reply.ok && reply.kept) {
      custNeedsPaint({ run: null, kept: reply.kept, filter: 'all', shown: CUST_NEEDS_PAGE });
      custNeedsTop();
      if (!custNeedsRoot()?.open) custNeedsToast('success', `글감 ${reply.kept.cards.length}개를 찾았습니다. 「손님이 찾는 글감」을 눌러 보세요.`);
    } else {
      custNeedsPaint({ run: null, problem: reply.stopped ? '' : reply.error || '글감을 찾지 못했습니다.' });
      if (!reply.stopped && !custNeedsRoot()?.open) custNeedsToast('warning', reply.error || '글감을 찾지 못했습니다.');
    }
  } catch (error) {
    custNeedsPaint({ run: null, problem: `글감을 찾지 못했습니다. (${(error as Error).message})` });
  } finally {
    clearInterval(clock);
    if (typeof off === 'function') off();
  }
}

async function custNeedsUse(card: NeedsCard): Promise<void> {
  const busy = todayHomeBusy();
  if (busy) { custNeedsPaint({ problem: busy }); custNeedsTop(); return; }
  // Hidden first: the question and the publish tab stand behind this window.
  custNeedsHide();
  if (!todayHomeAskLeftovers()) { custNeedsToast('warning', '쓰던 것을 그대로 두었습니다.'); return; }
  await todayHomeFillCustomer(card.keyword, card.request);
  todayHomeWhenPublished(card.keyword, () => custNeedsMarkUsed(card));
  todayHomeOpenPublishTab(true);
  custNeedsToast('success', `키워드와 추가 요청사항을 채웠습니다: ${card.keyword}`);
}

function custNeedsBind(root: HTMLDialogElement): void {
  root.addEventListener('click', (event) => {
    if (event.target === root) { custNeedsHide(); return; }
    const button = (event.target as HTMLElement).closest<HTMLElement>('[data-act]');
    const act = button?.dataset.act;
    if (act === 'close') custNeedsHide();
    else if (act === 'find') void custNeedsFind();
    else if (act === 'stop') void custNeedsApi().stopCustomerNeeds?.();
    else if (act === 'filter') custNeedsPaint({ filter: (button?.dataset.filter as CustNeedsFilter) || 'all', shown: CUST_NEEDS_PAGE });
    else if (act === 'more') custNeedsPaint({ shown: custNeedsState.kept?.cards.length ?? CUST_NEEDS_PAGE });
    else if (act === 'source') void custNeedsApi().openExternalUrl?.(button?.dataset.url || '');
    // The shop form is an ordinary overlay and would open behind this window.
    else if (act === 'shop') { custNeedsHide(); document.getElementById('open-business-info-btn')?.click(); }
    else if (act === 'use') { const card = custNeedsState.kept?.cards[Number(button?.dataset.index)]; if (card) void custNeedsUse(card); }
  });
  root.addEventListener('input', (event) => {
    const field = event.target as HTMLInputElement;
    if (field.id === 'cust-needs-jobs') custNeedsState = { ...custNeedsState, jobs: field.value };
  });
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing && (event.target as HTMLElement).id === 'cust-needs-jobs') { event.preventDefault(); void custNeedsFind(); }
  });
}

async function custNeedsOpen(): Promise<void> {
  const root = custNeedsRoot();
  if (!root || root.open) return;
  if (!custNeedsState.kept && !custNeedsState.run) {
    const kept = await custNeedsApi().savedCustomerNeeds?.().catch(() => null) ?? null;
    custNeedsState = { ...custNeedsState, kept, jobs: custNeedsState.jobs || kept?.jobs || '' };
  }
  custNeedsState = { ...custNeedsState, jobs: custNeedsState.jobs || custNeedsShop().industry || '', used: custNeedsReadUsed(), problem: '' };
  if (root.open) return;
  root.showModal();
  custNeedsPaint();
}

export function initCustomerNeeds(): void {
  const root = custNeedsRoot();
  if (!root) return;
  custNeedsBind(root);
  document.getElementById('open-customer-needs-btn')?.addEventListener('click', () => { void custNeedsOpen(); });
}
