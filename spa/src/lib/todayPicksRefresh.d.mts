export function watchPickEdition<T>(options: {
    day: string | null;
    receive: (data: T) => void;
    fail: (reason: string) => void;
    clock: (nowMs: number) => void;
}): () => void;
