import { GAS_URL } from './siteOps';
import { matchesNoticeFile, normalizeNoticeFiles, type NoticeFile } from './noticeFiles.mjs';

const INVALID = '파일을 확인할 수 없습니다. 공지를 새로고침해 주세요.';
const RETRY = '다운로드에 실패했습니다. 잠시 후 다시 시도해 주세요.';

function decodeFile(expected: NoticeFile, file: unknown): Blob {
    const [received] = normalizeNoticeFiles([file]);
    if (!received || received.id !== expected.id || received.name !== expected.name || received.size !== expected.size) {
        throw new Error(INVALID);
    }
    const { data } = file as { data?: unknown };
    if (typeof data !== 'string' || data.length !== Math.ceil(expected.size / 3) * 4) throw new Error(INVALID);
    let binary: string;
    try { binary = atob(data); } catch { throw new Error(INVALID); }
    if (binary.length !== expected.size) throw new Error(INVALID);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
    if (!matchesNoticeFile(expected.name, bytes)) throw new Error(INVALID);
    return new Blob([bytes], { type: 'application/octet-stream' });
}

/** Never use an address from the post or edge cache for file contents. */
export async function fetchNoticeFile(file: NoticeFile, signal?: AbortSignal): Promise<Blob> {
    const [safe] = normalizeNoticeFiles([file]);
    if (!safe) throw new Error(INVALID);
    let reply;
    try {
        const response = await fetch(GAS_URL + '?action=notice-file&id=' + safe.id, {
            cache: 'no-store', credentials: 'omit', signal,
        });
        if (!response.ok) throw new Error(RETRY);
        reply = await response.json();
    } catch { throw new Error(RETRY); }
    if (reply?.success !== true) throw new Error(RETRY);
    return decodeFile(safe, reply.file);
}

export function saveNoticeFile(file: NoticeFile, blob: Blob) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = file.name;
    try {
        document.body.append(link);
        link.click();
    } finally {
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    }
}
