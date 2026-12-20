// Only server IDs are actionable. Do not copy extra properties (URLs, upload fields or base64) into feeds and caches.
const FILE_ID = /^nf_[a-f0-9]{32}$/;
const EXTENSION = /\.(pdf|txt|csv|zip|hwp|hwpx|docx|xlsx|pptx|jpe?g|png|webp)$/i;
const UNSAFE = /[<>:"/\\|?*\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/;
const MAX_TOTAL = 10 * 1024 * 1024;

export function normalizeNoticeFiles(input) {
    if (!Array.isArray(input) || input.length > 5) return [];
    const files = [];
    for (const raw of input) {
        if (!raw || typeof raw !== 'object') continue;
        const { id, name, size } = raw;
        if (typeof id !== 'string' || !FILE_ID.test(id) || files.some(file => file.id === id)) continue;
        if (typeof name !== 'string' || name.length > 120 || name !== name.trim() || name.startsWith('.')
            || UNSAFE.test(name) || !EXTENSION.test(name)) continue;
        if (Number.isSafeInteger(size) && size > 0 && size <= MAX_TOTAL) files.push({ id, name, size });
    }
    return files.reduce((sum, file) => sum + file.size, 0) <= MAX_TOTAL ? files : [];
}

// Check only the header. A download stays an opaque file, never HTML embedded in the page.
export function matchesNoticeFile(name, bytes) {
    const starts = (...header) => header.every((n, i) => bytes[i] === n);
    const text = String.fromCharCode(...bytes.subarray(0, 96));
    const zip = starts(0x50, 0x4b, 3, 4);
    switch (name.split('.').pop().toLowerCase()) {
        case 'pdf': return text.startsWith('%PDF-');
        case 'jpg': case 'jpeg': return starts(0xff, 0xd8, 0xff);
        case 'png': return starts(137, 80, 78, 71, 13, 10, 26, 10);
        case 'webp': return text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP';
        case 'zip': return zip || starts(0x50, 0x4b, 5, 6);
        case 'hwpx': case 'docx': case 'xlsx': case 'pptx': return zip;
        case 'hwp': return starts(208, 207, 17, 224, 161, 177, 26, 225);
        case 'txt': case 'csv':
            if (text.startsWith('MZ') || /<svg\b/i.test(text)) return false;
            return starts(255, 254) || starts(254, 255) || !bytes.subarray(0, 24).includes(0);
        default: return false;
    }
}
