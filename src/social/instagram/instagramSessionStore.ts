// src/social/instagram/instagramSessionStore.ts
// The last Instagram session verdict, kept in a small json under userData so the status read never starts a browser
// (Chrome keeps cookies in its own database while it runs). Only the state, the check time and the session cookie's
// expiry date are written — never a cookie value, a user id or an account name.

import { promises as fsp } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { InstagramConnectionState } from './instagramSignals.js';

export interface InstagramSessionRecord {
  state: InstagramConnectionState;
  checkedAt: number;
  expiresAt?: number;
}

const FILE_NAME = 'instagram-session.json';
const STATES: readonly InstagramConnectionState[] = ['connected', 'login-required', 'challenge', 'unavailable'];

export async function instagramSessionStorePath(): Promise<string> {
  try {
    const { app } = await import('electron');
    if (app && typeof app.getPath === 'function') return path.join(app.getPath('userData'), FILE_NAME);
  } catch {
    // Not inside Electron (scripts, tests): use the app's home folder.
  }
  return path.join(os.homedir(), '.better-life-naver', FILE_NAME);
}

/** Validated record, or null when nothing (usable) was written yet. */
export function parseInstagramSessionRecord(raw: unknown): InstagramSessionRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  const state = value.state as InstagramConnectionState;
  if (!STATES.includes(state) || typeof value.checkedAt !== 'number' || !Number.isFinite(value.checkedAt)) return null;
  const expiresAt = typeof value.expiresAt === 'number' && Number.isFinite(value.expiresAt) ? value.expiresAt : undefined;
  return expiresAt === undefined ? { state, checkedAt: value.checkedAt } : { state, checkedAt: value.checkedAt, expiresAt };
}

export async function readInstagramSessionRecord(file?: string): Promise<InstagramSessionRecord | null> {
  try {
    const target = file ?? (await instagramSessionStorePath());
    return parseInstagramSessionRecord(JSON.parse(await fsp.readFile(target, 'utf-8')));
  } catch {
    return null;
  }
}

/** Writes only the three allowed fields. Never throws: a failed write only means the next status read says less. */
export async function writeInstagramSessionRecord(record: InstagramSessionRecord, file?: string): Promise<void> {
  const clean = parseInstagramSessionRecord(record);
  if (!clean) return;
  try {
    const target = file ?? (await instagramSessionStorePath());
    await fsp.mkdir(path.dirname(target), { recursive: true });
    await fsp.writeFile(target, JSON.stringify(clean), 'utf-8');
  } catch {
    // Display data only.
  }
}
