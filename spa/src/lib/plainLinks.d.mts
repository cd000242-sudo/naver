export type TextPart = { x: string; href?: string };
export function splitLinks(text: unknown): TextPart[];
