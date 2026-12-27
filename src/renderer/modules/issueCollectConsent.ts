// src/renderer/modules/issueCollectConsent.ts
// Copyright self-responsibility consent gate for the issue endgame collector.
// Blocking modal, shown once; agreement persists in localStorage.
// NOTE: inline bundle = single scope. Every top-level identifier here is
// prefixed with issueConsent* to avoid collisions (see memory: identifier clash).

import { photoCheckReadConnection, type PhotoCheckConnection, type PhotoCheckConnectionState } from './photoCheckChoice.js';

const ISSUE_CONSENT_STORAGE_KEY = 'issueCollectCopyrightConsentV3';
const ISSUE_CONSENT_OVERLAY_ID = 'issue-consent-overlay';

export function hasIssueCopyrightConsent(): boolean {
    try {
        return localStorage.getItem(ISSUE_CONSENT_STORAGE_KEY) === 'agreed';
    } catch {
        return false;
    }
}

/**
 * [2026-11-03] The "관련 사진 찾기" engine stores its agreement (same notice text) in the main config. Honour it here so
 * the URL / issue collection paths do not ask a second time. Version 3 = the notice below (the image tab's AI auto-collect
 * now also searches blog / cafe / community / SNS photos by itself for headings still empty; it used to be a switch);
 * a newer notice raises it, and the localStorage key above is bumped with it so old agreements ask again.
 */
const ISSUE_CONSENT_CONFIG_MIN_VERSION = 3;
async function issueConsentRecordedInConfig(): Promise<boolean> {
    try {
        const record = (await (window as any).api?.getConfig?.())?.imageCollectConsent;
        return !!record && typeof record.version === 'number' && record.version >= ISSUE_CONSENT_CONFIG_MIN_VERSION
            && typeof record.agreedAt === 'string' && record.agreedAt.length > 0;
    } catch {
        return false;
    }
}

function issueConsentBuildOverlay(): HTMLDivElement {
    const overlay = document.createElement('div');
    overlay.id = ISSUE_CONSENT_OVERLAY_ID;
    // Colors live in the theme classes (theme-naver-components.css section 2); only the stacking order stays inline.
    overlay.className = 'nv-scrim';
    overlay.style.zIndex = '100000';

    overlay.innerHTML = `
    <div class="nv-modal nv-modal--warn">
      <div class="nv-modal__title">⚠️ 이슈 이미지 수집 — 저작권 안내</div>
      <div class="nv-modal__text">
        이 기능은 뉴스·공식 사이트·일반 웹에 공개된 사진을 검색·수집합니다.<br>
        뉴스·공식 사진을 먼저 찾고, 빈 소제목이 남으면 블로그·카페·커뮤니티·SNS 사진까지 넓혀 찾습니다.<br>
        <b>워터마크가 없는 이미지라도 저작권이 있을 수 있으며,
        수집한 이미지의 사용에 대한 모든 법적 책임은 사용자 본인에게 있습니다.</b><br>
        본 기능은 사용자의 편의를 위한 도구일 뿐, 이미지 사용 권한을 부여하지 않습니다.
      </div>
      <label class="nv-check nv-check--top">
        <input type="checkbox" id="issue-consent-check">
        <span>위 내용을 확인했으며, 수집 이미지 사용에 대한 책임이 본인에게 있음에 동의합니다.</span>
      </label>
      <div class="nv-modal__actions">
        <button id="issue-consent-cancel" class="nv-btn">취소</button>
        <button id="issue-consent-agree" class="nv-btn nv-btn--primary" disabled>동의하고 시작</button>
      </div>
    </div>`;
    return overlay;
}

/**
 * Resolve true only after explicit agreement (checkbox + button).
 * Already-agreed users pass through instantly.
 */
export async function ensureIssueCopyrightConsent(): Promise<boolean> {
    if (hasIssueCopyrightConsent() || await issueConsentRecordedInConfig()) return true;
    if (document.getElementById(ISSUE_CONSENT_OVERLAY_ID)) return Promise.resolve(false);

    return new Promise<boolean>((resolve) => {
        const overlay = issueConsentBuildOverlay();
        document.body.appendChild(overlay);

        const check = overlay.querySelector('#issue-consent-check') as HTMLInputElement;
        const agreeBtn = overlay.querySelector('#issue-consent-agree') as HTMLButtonElement;
        const cancelBtn = overlay.querySelector('#issue-consent-cancel') as HTMLButtonElement;

        check?.addEventListener('change', () => {
            agreeBtn.disabled = !check.checked;
        });
        agreeBtn?.addEventListener('click', () => {
            try { localStorage.setItem(ISSUE_CONSENT_STORAGE_KEY, 'agreed'); } catch { /* ignore */ }
            // [2026-11-03] Also record it in the main config so 관련 사진 찾기 / unattended flows do not ask again.
            try { void (window as any).api?.saveConfig?.({ imageCollectConsent: { version: ISSUE_CONSENT_CONFIG_MIN_VERSION, agreedAt: new Date().toISOString() } }); } catch { /* ignore */ }
            overlay.remove();
            resolve(true);
        });
        cancelBtn?.addEventListener('click', () => {
            overlay.remove();
            resolve(false);
        });
    });
}

/*
 * [2026-09-17 owner] "검사비용은 제일 싼 걸로 해주고 … 수집하는데 돈이 들면 생성하고 말지 누가 쓰니."
 * [2026-12-05 owner] "에이전트로 개입할지 ai로 개입할지 정할수있게" — asked at every collection, whatever the text engine is.
 *
 * The window lists both subscriptions (no extra charge), the paid AIs whose key is saved (that vendor's cheapest
 * vision model) and the free caption judgement. A paid check never runs unless it was picked here.
 * The pick is remembered for this app run only (when ticked) — after a restart it asks again, so nothing is billed silently.
 */
const ISSUE_VISION_CHOICE_OVERLAY_ID = 'issue-vision-choice-overlay';
export type IssueVisionPick = 'agent-codex' | 'agent-claude' | 'api-openai' | 'api-gemini' | 'api-claude' | 'caption';
export interface IssueVisionChoice { paid: boolean; mode: IssueVisionPick; line: string }
export interface IssueVisionOption { pick: IssueVisionPick; label: string; note: string; disabled: boolean; primary: boolean }
interface IssueVisionKeys { openai: boolean; gemini: boolean; claude: boolean }
let issueVisionChoiceRemembered: IssueVisionChoice | null = null;

const ISSUE_VISION_PAID: ReadonlyArray<{ pick: IssueVisionPick; key: keyof IssueVisionKeys; label: string }> = [
    { pick: 'api-openai', key: 'openai', label: 'GPT (유료)' },
    { pick: 'api-gemini', key: 'gemini', label: 'Gemini (유료)' },
    { pick: 'api-claude', key: 'claude', label: 'Claude API (유료)' },
];

function issueVisionAgentOption(pick: 'agent-codex' | 'agent-claude', state: PhotoCheckConnectionState): IssueVisionOption {
    const label = pick === 'agent-codex' ? 'Codex 구독' : 'Claude 구독';
    if (state === 'disconnected') return { pick, label, note: '연결 안 됨', disabled: true, primary: false };
    return { pick, label, note: `${state === 'connected' ? '연결됨' : '연결 확인 못 함'} · 추가 비용 없음`, disabled: false, primary: false };
}

/** Rows of the window. Highlighted = the text engine's own subscription when it can be picked, otherwise the free check. */
export function buildIssueVisionOptions(input: { textEngine: string; keys: IssueVisionKeys; connection: PhotoCheckConnection }): IssueVisionOption[] {
    const options: IssueVisionOption[] = [
        issueVisionAgentOption('agent-codex', input.connection.codex),
        issueVisionAgentOption('agent-claude', input.connection.claude),
        ...ISSUE_VISION_PAID.filter((paid) => input.keys[paid.key]).map((paid) => ({
            pick: paid.pick, label: paid.label, note: '가장 싼 모델이 사진을 직접 봅니다. API 사용량이 청구돼요.', disabled: false, primary: false,
        })),
        { pick: 'caption', label: '무료 판정', note: '사진 설명 글만 보고 고릅니다. 정확도가 떨어져요.', disabled: false, primary: false },
    ];
    const preferred = options.find((option) => option.pick === input.textEngine && !option.disabled) ?? options[options.length - 1];
    return options.map((option) => ({ ...option, primary: option === preferred }));
}

function issueVisionChoiceOf(option: IssueVisionOption): IssueVisionChoice {
    const paid = option.pick.startsWith('api-');
    const icon = paid ? '💳' : option.pick === 'caption' ? '🆓' : '🤝';
    return { paid, mode: option.pick, line: `${icon} 사진 검사: ${option.label}` };
}

/** Same test as the collector's key lookup: a value still stored encrypted ("enc:…") cannot be used, so it does not count. */
function issueVisionHasKey(...values: unknown[]): boolean {
    return values.some((value) => (Array.isArray(value) ? value : [value])
        .some((key) => typeof key === 'string' && key.trim().length > 0 && !key.trim().startsWith('enc:')));
}

async function issueVisionReadSettings(): Promise<{ textEngine: string; keys: IssueVisionKeys }> {
    try {
        const config = (await (window as any).api?.getConfig?.()) || {};
        return {
            textEngine: String(config.primaryGeminiTextModel || ''),
            keys: {
                openai: issueVisionHasKey(config.openaiApiKey),
                gemini: issueVisionHasKey(config.geminiApiKey, config.geminiApiKeys),
                claude: issueVisionHasKey(config.claudeApiKey, config.anthropicApiKey),
            },
        };
    } catch {
        return { textEngine: '', keys: { openai: false, gemini: false, claude: false } };
    }
}

function issueVisionBuildRow(option: IssueVisionOption, onPick: (option: IssueVisionOption) => void): HTMLDivElement {
    const row = document.createElement('div');
    row.style.marginTop = '8px';
    const button = document.createElement('button');
    button.className = `nv-btn nv-btn--block${option.primary ? ' nv-btn--primary' : ''}`;
    button.dataset.issueVisionPick = option.pick;
    button.textContent = option.label;
    button.disabled = option.disabled;
    button.addEventListener('click', () => onPick(option));
    const note = document.createElement('div');
    note.className = 'nv-modal__text';
    note.textContent = option.note;
    row.append(button, note);
    return row;
}

/**
 * Resolve the pick ({ paid, mode, line }) or the remembered one. null = cancelled.
 */
export async function ensureIssueVisionChoice(): Promise<IssueVisionChoice | null> {
    if (issueVisionChoiceRemembered) {
        // A remembered paid pick holds only while its key can still be read; otherwise ask again instead of failing every run.
        const paidRow = ISSUE_VISION_PAID.find((paid) => paid.pick === issueVisionChoiceRemembered?.mode);
        if (!paidRow || (await issueVisionReadSettings()).keys[paidRow.key]) return issueVisionChoiceRemembered;
        issueVisionChoiceRemembered = null;
    }
    if (document.getElementById(ISSUE_VISION_CHOICE_OVERLAY_ID)) return null;
    const [settings, connection] = await Promise.all([issueVisionReadSettings(), photoCheckReadConnection()]);
    if (document.getElementById(ISSUE_VISION_CHOICE_OVERLAY_ID)) return null;

    return new Promise<IssueVisionChoice | null>((resolve) => {
        const overlay = document.createElement('div');
        overlay.id = ISSUE_VISION_CHOICE_OVERLAY_ID;
        overlay.className = 'nv-scrim';
        overlay.style.zIndex = '100000';
        overlay.innerHTML = `
    <div class="nv-modal nv-modal--info">
      <div class="nv-modal__title">🖼️ 사진 검사를 누가 할까요?</div>
      <div class="nv-modal__text">구독은 추가 비용이 없습니다. 유료 AI는 한 편에 사진 100장 안팎을 봅니다.</div>
      <div id="issue-vision-options"></div>
      <label class="nv-check" style="margin: 1rem 0;">
        <input type="checkbox" id="issue-vision-remember">
        <span>이번 실행 동안 다시 묻지 않기</span>
      </label>
      <div class="nv-modal__actions">
        <button id="issue-vision-cancel" class="nv-btn">취소</button>
      </div>
    </div>`;
        const remember = overlay.querySelector('#issue-vision-remember') as HTMLInputElement | null;
        const finish = (choice: IssueVisionChoice | null) => {
            if (choice && remember?.checked) issueVisionChoiceRemembered = choice;
            overlay.remove();
            resolve(choice);
        };
        const list = overlay.querySelector('#issue-vision-options') as HTMLDivElement;
        for (const option of buildIssueVisionOptions({ ...settings, connection })) {
            list.append(issueVisionBuildRow(option, (picked) => finish(issueVisionChoiceOf(picked))));
        }
        overlay.querySelector('#issue-vision-cancel')?.addEventListener('click', () => finish(null));
        document.body.appendChild(overlay);
    });
}

/**
 * [2026-12-27 owner] "풀오토발행처럼 바로" — the box in front of the generate button already said yes, so a writer whose own
 * subscription can look at the photos (no extra charge) starts at once. Anything else still asks: a paid check is never picked here,
 * and the caption judgement is less exact, so neither is chosen silently. The image tab button keeps asking every time.
 */
export async function issueVisionChoiceDirect(): Promise<IssueVisionChoice | null> {
    if (issueVisionChoiceRemembered) return ensureIssueVisionChoice();
    const [settings, connection] = await Promise.all([issueVisionReadSettings(), photoCheckReadConnection()]);
    const own = buildIssueVisionOptions({ ...settings, connection })
        .find((option) => option.pick === settings.textEngine && option.pick.startsWith('agent-') && !option.disabled);
    return own ? issueVisionChoiceOf(own) : ensureIssueVisionChoice();
}
