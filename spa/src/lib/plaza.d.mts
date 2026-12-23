export type ReviewLine = { author: string; text: string };
export type ProductStep = { id: 'find' | 'write' | 'post'; label: string; by: string; says: string };
export function reviewLines(reviews: readonly { author?: string; text?: string }[]): ReviewLine[];
export const PRODUCT_STEPS: readonly ProductStep[];
