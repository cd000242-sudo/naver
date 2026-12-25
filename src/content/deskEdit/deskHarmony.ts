/**
 * Keeps the session's title record in step with the desk's changes (2026-12-26).
 *
 * The record names the chosen title and copies the sentence that answers it. After the desk rewrote either one, the last check
 * compared the new article with the old words and told the person to check a title that was fine.
 */
import type { HarmonyPacket } from '../agentHarmony/harmonyPacketTypes.js';
import { locate, squash, type DeskEdit } from './deskPatch.js';

const MIN_SHARED = 0.4;

const pairsOf = (text: string): readonly string[] => { const s = squash(text); return [...s].slice(1).map((char, i) => s[i] + char); };

/** Share of the old sentence's letter pairs that are still in the new line. */
function likeness(old: string, next: string): number {
  const wanted = pairsOf(old);
  const has = new Set(pairsOf(next));
  return wanted.length === 0 ? 0 : wanted.filter((pair) => has.has(pair)).length / wanted.length;
}

/** The sentence as it reads after the changes; unchanged when no change touched it or nothing of it is left. */
export function followSentence(sentence: string, edits: readonly DeskEdit[]): string {
  return edits.reduce((text, { find, replace }) => {
    const inside = locate(text, find);
    if (inside && squash(find).length < squash(text).length) return replace ? `${text.slice(0, inside.at)}${replace}${text.slice(inside.at + inside.length)}` : text;
    if (!locate(find, text)) return text;
    const [best] = [replace, ...replace.split('\n')].map((line) => line.trim()).filter(Boolean)
      .map((line) => ({ line, score: likeness(text, line) - squash(line).length / 10_000 })).sort((a, b) => b.score - a.score);
    return best && best.score >= MIN_SHARED ? best.line : text;
  }, sentence);
}

export function followDeskEdits(packet: HarmonyPacket, oldTitle: string, newTitle: string, edits: readonly DeskEdit[]): HarmonyPacket {
  if (edits.length === 0) return packet;
  const renamed = squash(oldTitle) !== squash(newTitle);
  // Only a factual change had its proof checked against the material (deskPatch.ts).
  const checked = edits.filter((edit) => (edit.why === '사실' || edit.why === '알맹이') && squash(edit.find) === squash(oldTitle));
  const proofs = renamed ? checked.map((edit) => edit.proof) : [];
  const candidates = packet.titles.candidates.map((candidate) => {
    const mine = squash(candidate.title) === squash(oldTitle);
    return {
      ...candidate,
      title: mine && renamed ? newTitle : candidate.title,
      sourceAnchors: mine ? [...candidate.sourceAnchors, ...proofs] : candidate.sourceAnchors,
      bodyAnchors: candidate.bodyAnchors.map((anchor) => followSentence(anchor, edits)),
    };
  });
  return {
    ...packet,
    titles: { ...packet.titles, candidates },
    payoff: { ...packet.payoff, answerSentence: followSentence(packet.payoff.answerSentence, edits) },
  };
}
