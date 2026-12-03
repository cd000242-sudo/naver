type BodyEmphasisChoice = 'important' | 'profile' | 'none';
interface BodyEmphasisConfig { bodyEmphasis?: string }
interface BodyEmphasisControlApi {
  getConfig(): Promise<BodyEmphasisConfig>;
  saveConfig(patch: { bodyEmphasis: BodyEmphasisChoice }): Promise<unknown>;
}
function bodyEmphasisChoice(value?: string): BodyEmphasisChoice {
  return value === 'profile' || value === 'none' ? value : 'important';
}
const BODY_EMPHASIS_DESCRIPTIONS = {
  important: '글 전체에서 중요한 문장 최대 4곳을 굵게·형광펜으로 표시합니다.',
  profile: '매일 갱신되는 추천 서식의 강조 여부를 따릅니다.',
  none: '자동 강조를 넣지 않습니다. 원고에 직접 지정한 굵게 표시는 유지합니다.',
};

/** Partial saves preserve API keys, the article and unrelated settings. */
export function mountBodyEmphasisControl(root: HTMLElement, api: BodyEmphasisControlApi): { refresh: () => Promise<void>; destroy: () => void } {
  root.innerHTML = `<div class="body-emphasis-row"><label for="body-emphasis-select">본문 강조</label>
    <select id="body-emphasis-select" aria-describedby="body-emphasis-status" disabled>
      <option value="important">중요 문장 · 굵게 + 형광펜</option>
      <option value="profile">추천 서식 따름</option><option value="none">자동 강조 끔</option>
    </select></div><p id="body-emphasis-status" role="status"></p>`;
  const select = root.querySelector('select')!;
  const note = root.querySelector('p')!;
  let committed: BodyEmphasisChoice = 'important', busy = false, alive = true, sequence = 0;
  function say(message: string, failed = false): void {
    if (!alive) return;
    note.textContent = message; note.dataset.error = String(failed);
  }
  async function refresh(): Promise<void> {
    if (!alive || busy) return;
    const request = ++sequence;
    try {
      const config = await api.getConfig();
      if (!alive || request !== sequence) return;
      committed = bodyEmphasisChoice(config.bodyEmphasis); select.value = committed; select.disabled = false;
      say(`${BODY_EMPHASIS_DESCRIPTIONS[committed]} 모든 발행 모드의 다음 글부터 적용됩니다.`);
    } catch {
      if (alive && request === sequence) { select.disabled = true; say('강조 설정을 불러오지 못했습니다. 창을 다시 활성화해 재시도해 주세요.', true); }
    }
  }
  async function save(): Promise<void> {
    if (!alive || busy) return;
    const choice = bodyEmphasisChoice(select.value);
    busy = true; ++sequence; select.disabled = true; select.value = committed;
    say('강조 설정을 저장하고 있습니다.');
    try {
      await api.saveConfig({ bodyEmphasis: choice });
      const confirmed = await api.getConfig();
      if (!alive) return;
      if (confirmed.bodyEmphasis !== choice) throw new Error('Unconfirmed emphasis save');
      committed = choice; select.value = choice;
      say(`저장 완료 · ${BODY_EMPHASIS_DESCRIPTIONS[choice]} 다음 글부터 적용됩니다.`);
      window.dispatchEvent(new Event('body-emphasis-saved'));
    } catch { say('저장 확인을 완료하지 못했습니다. 창을 다시 활성화해 확인하거나 다시 선택해 주세요.', true); }
    finally { busy = false; if (alive) select.disabled = false; }
  }
  const changed = () => { void save(); };
  const focused = () => { void refresh(); };
  select.addEventListener('change', changed); window.addEventListener('focus', focused);
  void refresh();
  return { refresh, destroy: () => { alive = false; select.removeEventListener('change', changed); window.removeEventListener('focus', focused); } };
}

export function initBodyEmphasisControl(): ReturnType<typeof mountBodyEmphasisControl> | undefined {
  const anchor = document.getElementById('publish-flow-chooser');
  const api = (window as unknown as { api?: BodyEmphasisControlApi }).api;
  if (!anchor || !api || document.getElementById('body-emphasis-control')) return;
  const root = document.createElement('section'); root.id = 'body-emphasis-control';
  root.setAttribute('aria-label', '본문 강조 설정'); anchor.after(root);
  const style = document.createElement('style');
  style.textContent = `#body-emphasis-control{margin:0 0 18px;padding:12px 14px;border:1px solid var(--nv-line,var(--border-light));border-radius:10px;background:var(--nv-card,var(--bg-secondary))}
    .body-emphasis-row{display:flex;align-items:center;flex-wrap:wrap;gap:10px}.body-emphasis-row label{font-weight:700;color:var(--nv-ink,var(--text-strong))}
    #body-emphasis-select{min-width:210px;max-width:100%;padding:8px;border:1px solid var(--nv-line,var(--border-light));border-radius:7px;background:var(--nv-card,var(--bg-secondary));color:var(--nv-ink,var(--text-strong))}
    #body-emphasis-status{font-size:12px;line-height:1.5;color:var(--text-muted);margin:7px 0 0}#body-emphasis-status[data-error=true]{color:var(--nv-red,#b42318)}`;
  style.id = 'body-emphasis-style'; document.head.appendChild(style);
  return mountBodyEmphasisControl(root, api);
}
