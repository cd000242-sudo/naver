/**
 * What a contest title stands on (2026-12-27).
 *
 * Numbers and quotations of a title must be in the finished article and in the collected material: the app's last check compares the
 * published title with exactly those lines, so the lines are found here and written into the session's title record together with the title.
 */
import { assertTitleGrounding, normalizeTitleEvidence } from '../../main/services/dailyPublishingTitleReviewContract.js';
import type { HarmonyPacket } from '../agentHarmony/harmonyPacketTypes.js';
import { followDeskEdits } from '../deskEdit/deskHarmony.js';

export interface TitleGround { readonly source: readonly string[]; readonly body: readonly string[] }

const MAX_ANCHORS = 6;
/** Collected text often comes as one endless line: it is read in pieces that overlap by more than any quotation of a title is long. */
const PIECE = 400;
const OVERLAP = 160;
/** "두 주 뒤", worked out from two dates of the material: it stands in the article and nowhere in the source. */
const TIME_SPAN = /\d+(?:[,.]\d+)*\s*(?:년|개월|달|주|일|시간|분|살|세)/gu;

const piecesOf = (text: string): string[] => String(text || '').split('\n').map((line) => line.trim()).filter((line) => line.length >= 6)
  .flatMap((line) => (line.length <= PIECE ? [line] : Array.from({ length: Math.ceil((line.length - OVERLAP) / (PIECE - OVERLAP)) }, (_v, i) => line.slice(i * (PIECE - OVERLAP), i * (PIECE - OVERLAP) + PIECE).trim())));

/** The quotations and the numbers with what they count. */
function evidenceOf(title: string): string[] {
  const quotes = [...title.matchAll(/[“"‘']([^“”"‘’']{2,120})[”"’']/gu)].map((m) => String(m[1]));
  const numbers = title.match(/\d+(?:[,.]\d+)*\s*(?:조|억|만|천)?\s*[가-힣%a-z]?/giu) ?? [];
  return [...quotes, ...numbers].map((piece) => normalizeTitleEvidence(piece)).filter(Boolean);
}

/** One piece of text per piece of evidence, the first that carries it. A number falls back to the digits alone ("5개인데" → "5개"). */
function anchorsFor(evidence: readonly string[], text: string): string[] {
  const pieces = piecesOf(text).map((piece) => ({ piece, key: normalizeTitleEvidence(piece) }));
  const found = evidence.flatMap((wanted) => {
    const digits = /^\d+(?:[,.]\d+)*/u.exec(wanted)?.[0] ?? '';
    const hit = pieces.find(({ key }) => key.includes(wanted)) ?? (digits ? pieces.find(({ key }) => new Set<string>(key.match(/\d+(?:[,.]\d+)*/gu) ?? []).has(digits)) : undefined);
    return hit ? [hit.piece] : [];
  });
  return [...new Set(found)].slice(0, MAX_ANCHORS);
}

const stands = (title: string, source: readonly string[], body: readonly string[]): boolean => {
  try { assertTitleGrounding(title, source, body); return true; } catch { return false; }
};

/** null = the title says a number or quotes words that the article or the material does not carry. */
export function groundTitle(title: string, material: string, article: string): TitleGround | null {
  const evidence = evidenceOf(title);
  const ground: TitleGround = { source: anchorsFor(evidence, material), body: anchorsFor(evidence, article) };
  if (stands(title, ground.source, ground.body)) return ground;
  return stands(title, ground.body, ground.body) && stands(title.replace(TIME_SPAN, ''), ground.source, ground.body) ? ground : null;
}

/** The session's record follows the new title, with the lines it stands on. */
export function followContestTitle(packet: HarmonyPacket, oldTitle: string, newTitle: string, ground: TitleGround): HarmonyPacket {
  const followed = followDeskEdits(packet, oldTitle, newTitle, [{ why: '제목', find: oldTitle, replace: newTitle, proof: '' }]);
  const key = normalizeTitleEvidence(newTitle);
  const merged = (found: readonly string[], old: readonly string[]): string[] => [...new Set([...found, ...old])].slice(0, MAX_ANCHORS);
  return {
    ...followed,
    titles: {
      ...followed.titles,
      candidates: followed.titles.candidates.map((candidate) => (normalizeTitleEvidence(candidate.title) === key
        ? { ...candidate, sourceAnchors: merged(ground.source, candidate.sourceAnchors), bodyAnchors: merged(ground.body, candidate.bodyAnchors) }
        : candidate)),
    },
  };
}
