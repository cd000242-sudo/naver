// src/image/engineSiteLogout.ts
// [로그아웃] of the image engines' saved logins (2026-12-01 "로그인 연결" 구역): Dropshot, Genspark and Flow.
// Each clears only its own site's cookies and storage in its own dedicated profile; the folder stays. When the engine
// already has its browser open, the clearing happens there. Dropshot and Genspark refuse while a generation or a
// login holds their gate (their own login gate is taken for the moment of clearing).

import * as fs from 'node:fs';
import type { BrowserContext } from 'playwright';
import { isBrowserProfileOwnedByRunningBrowser } from './browserProfileLock.js';
import {
  launchPlainHeadlessProfile, logoutProfileSite, siteLogoutMessage, SITE_TARGETS, type ProfileLogoutDeps, type SiteDataTarget,
} from './siteDataLogout.js';

export type EngineLogoutKind = 'dropshot' | 'genspark' | 'flow';

export interface EngineLogoutPlan {
  label: string;
  profileDir: string;
  openContext: () => BrowserContext | null;
  /** false = the engine is generating or logging in right now. */
  begin: () => boolean;
  end: () => void;
  /** Set when this app must not clear the profile at all (it belongs to another tool); shown to the user as is. */
  refuse?: string;
}

export interface EngineLogoutReply { success: boolean; message: string; code?: 'BUSY' }

const LABELS: Record<EngineLogoutKind, string> = { dropshot: '드롭샷', genspark: '젠스파크', flow: 'Flow' };

async function defaultPlan(kind: EngineLogoutKind): Promise<EngineLogoutPlan> {
  if (kind === 'dropshot') {
    const browser = await import('./dropshotBrowser.js');
    const session = await import('./dropshotSession.js');
    return { label: LABELS.dropshot, profileDir: browser.getProfileDir(), openContext: () => (session.getCachedContext() as BrowserContext | null) ?? null,
      begin: session.tryBeginDropshotLogin, end: session.endDropshotLogin };
  }
  if (kind === 'genspark') {
    const browser = await import('./genspark/gensparkBrowser.js');
    const session = await import('./genspark/gensparkSession.js');
    return { label: LABELS.genspark, profileDir: browser.getGensparkProfileDir(), openContext: () => (session.getGensparkCachedContext() as BrowserContext | null) ?? null,
      begin: session.tryBeginGensparkLogin, end: session.endGensparkLogin };
  }
  const { getFlowLogoutTarget, isFlowAdsPowerEnabled, isFlowAdsPowerSessionDisabled } = await import('./flowGenerator.js');
  const target = getFlowLogoutTarget();
  // With AdsPower on, Flow runs in the user's AdsPower browser: its Google login is not ours to clear.
  const external = isFlowAdsPowerEnabled() && !isFlowAdsPowerSessionDisabled();
  return { label: LABELS.flow, profileDir: target.profileDir, openContext: () => target.context, begin: () => true, end: () => undefined,
    ...(external ? { refuse: 'Flow 가 AdsPower 브라우저로 연결돼 있습니다. 로그아웃은 AdsPower 에서 직접 해 주세요.' } : {}) };
}

export async function logoutEngineSite(
  kind: EngineLogoutKind,
  overrides: { plan?: EngineLogoutPlan; deps?: Partial<ProfileLogoutDeps> } = {},
): Promise<EngineLogoutReply> {
  const plan = overrides.plan ?? (await defaultPlan(kind));
  if (plan.refuse) return { success: false, message: plan.refuse };
  if (!plan.begin()) {
    return { success: false, code: 'BUSY', message: `${plan.label} 작업(이미지 생성 · 로그인)이 진행 중입니다. 끝난 뒤 다시 눌러 주세요.` };
  }
  try {
    const target: SiteDataTarget = SITE_TARGETS[kind];
    const result = await logoutProfileSite(target, {
      openContext: plan.openContext,
      profileExists: () => fs.existsSync(plan.profileDir),
      profileBusy: () => isBrowserProfileOwnedByRunningBrowser(plan.profileDir),
      launchHeadless: () => launchPlainHeadlessProfile(plan.profileDir),
      ...overrides.deps,
    });
    return { success: result !== 'busy', message: siteLogoutMessage(plan.label, result) };
  } catch (error) {
    const detail = error instanceof Error ? error.message.split('\n')[0].slice(0, 100) : '';
    return { success: false, message: `${plan.label} 로그인을 지우지 못했습니다${detail ? ` (${detail})` : ''}.` };
  } finally {
    plan.end();
  }
}
