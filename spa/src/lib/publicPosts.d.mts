export const PUBLIC_BOARDS: readonly string[];
export const EMBED_ID: string;
export function publicPostPath(post: { id?: string; board?: string; isPrivate?: boolean; locked?: boolean; hidden?: boolean } | null | undefined): string;
export function readEmbeddedPost(id: string, doc?: unknown): Record<string, unknown> | null;
export function embeddedPictures(raw: unknown): Record<string, string>;
