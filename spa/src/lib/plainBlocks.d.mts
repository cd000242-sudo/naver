export type PlainBlock =
    | { t: 'h'; x: string }
    | { t: 'p'; lines: string[] }
    | { t: 'ul'; items: string[] }
    | { t: 'ol'; start: number; items: string[] };
export function plainBlocks(body: unknown): PlainBlock[];
