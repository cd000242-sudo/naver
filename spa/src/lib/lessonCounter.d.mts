export type LessonCounterSnapshot = {position: number; watched: number; played: boolean};

export function createLessonCounter(duration: number): {
  sample(positionSeconds: number, playing: boolean, nowMilliseconds: number, playbackRate?: number): void;
  snapshot(): LessonCounterSnapshot;
  suspend(): void;
};
