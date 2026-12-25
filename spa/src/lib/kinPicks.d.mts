export interface KinQuestion {
    title: string;
    link: string;
    summary?: string;
    views: number | null;
    answers: number | null;
    askedAt?: string;
    viewsDelta?: number | null;
    perHour?: number;
    keyword?: string;
}
export interface KinPick extends KinQuestion { views: number; group: string; perDay: number }
export interface KinLanes { realtime?: KinQuestion[]; rising?: KinQuestion[]; hidden?: KinQuestion[] }
export const KIN_GROUPS: readonly { name: string; words: RegExp }[];
export function cleanKinTitle(title: string): string;
export function kinGroup(title: string): string;
export function isWorthAnswering(title: string): boolean;
export function kinDocId(link: string): string;
/** The fewer answers there are, the more room a new one has. */
export function roomOf(answers: number | null | undefined): number;
export function viewsPerDay(question: Pick<KinQuestion, 'views' | 'askedAt'>, now: number): number;
export function pickKinQuestions(data: KinLanes | null | undefined, now: number): KinPick[];
