import type { BenchmarkBoard } from './homefeedBenchmarkModel.mjs';

export function sharesSubject(headline: string, text: string): boolean;
export function dropMisfits<T extends BenchmarkBoard | null>(board: T): T;
