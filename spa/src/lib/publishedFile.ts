const WAIT_MS = 8000;

/** One JSON file that was published with the site. Never throws; null when it is not there or takes too long. */
export async function getPublished(address: string): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), WAIT_MS);
    try {
        const reply = await fetch(address, { signal: controller.signal });
        return reply.ok ? await reply.json() : null;
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
    }
}
