/** What was answered on Knowledge iN from this browser. Both answer desks (질문 탭, 레이더) write to the same two lists. */
const LEDGER_KEY = 'leaderspro.leword.kinAnswerLedger.v1';
const WORKED_KEY = 'leaderspro.leword.kinWorked.v1';
/** Owner's rule from experience: one answer in ten may carry a link. */
const LINK_EVERY = 10;

interface LedgerEntry { at: string; withLink: boolean }
export interface WorkedAnswer { title: string; link: string; summary?: string; views: number | null; answers: number | null; askedAt?: string; draft: string; savedAt: string; copied?: boolean }

const read = <T,>(key: string): T[] => {
    try { const saved: unknown = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(saved) ? saved as T[] : []; } catch { return []; }
};
const write = (key: string, list: readonly unknown[]) => { try { localStorage.setItem(key, JSON.stringify(list)); } catch { /* the answer is still on the screen */ } };
const docId = (link: string) => (link.match(/docId=(\d+)/) || [])[1] || link;

export const linkTurn = (): boolean => !read<LedgerEntry>(LEDGER_KEY).slice(0, LINK_EVERY - 1).some((entry) => entry.withLink);
export const noteAnswer = (withLink: boolean, now = new Date()): void => write(LEDGER_KEY, [{ at: now.toISOString(), withLink }, ...read<LedgerEntry>(LEDGER_KEY)].slice(0, 50));

export const savedAnswer = (link: string): WorkedAnswer | undefined => read<WorkedAnswer>(WORKED_KEY).find((item) => docId(item.link) === docId(link));
export function keepAnswer(answer: Omit<WorkedAnswer, 'savedAt'>, now = new Date()): void {
    const others = read<WorkedAnswer>(WORKED_KEY).filter((item) => docId(item.link) !== docId(answer.link));
    write(WORKED_KEY, [{ ...answer, copied: answer.copied ?? savedAnswer(answer.link)?.copied ?? false, savedAt: now.toISOString() }, ...others].slice(0, 200));
}
