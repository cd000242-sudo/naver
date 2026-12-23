/**
 * Log in with Kakao / Naver / Google: the server calls (the trip itself: socialTrip.ts, pure rules: socialLogin.mjs).
 * The server exchanges the one-time code; this browser never sees a token of the company.
 */
import { callCommunity, callWithToken } from './communityApi';
import { enterCommunity, type AuthOutcome } from './communityAuth';
import { sendOutcome, type SendCodeOutcome } from './communityAccount';
import { COMMUNITY_ACTIONS } from './communityContract.mjs';
import { describePhoneFailure, normalizeCode, normalizePhone, validatePhone } from './phoneAuthModel.mjs';
import { socialList, type SocialId, type SocialTrip } from './socialLogin.mjs';

export type SocialStep =
    | { kind: 'in' }
    | { kind: 'join'; provider: SocialId; ticket: string }
    | { kind: 'linked' }
    | { kind: 'error'; message: string };

/** The exchange may run once only (the code dies with it), however often the screen is drawn. */
const running = new WeakMap<object, Promise<SocialStep>>();

export function finishTrip(done: Extract<SocialTrip, { ok: true }>): Promise<SocialStep> {
    const known = running.get(done);
    if (known) return known;
    const work = done.intent === 'link' ? link(done) : login(done);
    running.set(done, work);
    return work;
}

async function login({ provider, code, state }: Extract<SocialTrip, { ok: true }>): Promise<SocialStep> {
    const result = await callCommunity(COMMUNITY_ACTIONS.socialLogin, { provider, code, state });
    if (!result.ok) return { kind: 'error', message: result.message };
    if (result.needsJoin === true && typeof result.ticket === 'string') return { kind: 'join', provider, ticket: result.ticket };
    const outcome = await enterCommunity(result);
    return outcome.ok ? { kind: 'in' } : { kind: 'error', message: outcome.message };
}

async function link({ provider, code, state }: Extract<SocialTrip, { ok: true }>): Promise<SocialStep> {
    const result = await callWithToken(COMMUNITY_ACTIONS.socialLink, { provider, code, state });
    return result.ok ? { kind: 'linked' } : { kind: 'error', message: result.message };
}

export async function sendSocialCode(ticket: string, phone: string): Promise<SendCodeOutcome> {
    const problem = validatePhone(phone);
    if (problem) return { ok: false, kind: 'phone', message: problem, retryAfterSec: 0 } as SendCodeOutcome;
    return sendOutcome(await callCommunity(COMMUNITY_ACTIONS.socialSendCode, { ticket, phone: normalizePhone(phone) }) as never);
}

/** `code` LOGIN_TO_LINK = the number belongs to a buyer who has to log in once with the id and password. */
export async function joinSocial(input: { ticket: string; phone: string; code: string; nickname: string }): Promise<AuthOutcome> {
    const result = await callCommunity(COMMUNITY_ACTIONS.socialJoin, {
        ticket: input.ticket, phone: normalizePhone(input.phone), code: normalizeCode(input.code), nickname: input.nickname.trim(),
    });
    if (result.ok) return enterCommunity(result);
    const phone = describePhoneFailure(result);
    return phone.kind === 'other'
        ? { ok: false, code: result.code, message: result.message }
        : { ok: false, code: result.code, message: phone.message, kind: phone.kind, retryAfterSec: phone.retryAfterSec ?? 0 };
}

export async function linkTicket(ticket: string): Promise<string> {
    const result = await callWithToken(COMMUNITY_ACTIONS.socialLink, { ticket });
    return result.ok ? '' : result.message;
}

export async function unlinkSocial(provider: SocialId): Promise<{ ok: true; social: SocialId[] } | { ok: false; message: string }> {
    const result = await callWithToken(COMMUNITY_ACTIONS.socialUnlink, { provider });
    return result.ok ? { ok: true, social: socialList(result.social) } : { ok: false, message: result.message };
}
