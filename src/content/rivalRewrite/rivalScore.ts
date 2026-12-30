/**
 * The same sheet for the article and the posts on the first page, before and after the mend (2026-12-30), so the two numbers on the card
 * can be put side by side. The points are this app's own sheet: they say what is missing in the text, never how high it will rank.
 */
import type { StructuredContent } from '../../contentGenerator';
import { analyzeBenchmark, type BenchmarkReport } from '../../analytics/benchmarkAnalyzer.js';
import type { SerpProbeReport } from '../../analytics/serpProbe.js';
import { evaluateForComparison } from '../../analytics/comparisonSheet.js';
import type { EvaluationResult, Mode } from '../qualityEvaluator.js';

export interface RivalScore { readonly evaluation: EvaluationResult; readonly benchmark: BenchmarkReport }

/** The sheet the posts on the first page were marked on for this article. */
export const sheetOf = (mode: string): Mode => (mode === 'homefeed' || mode === 'affiliate' || mode === 'business' ? mode : 'seo');

const textOf = (value: unknown): string => String(value ?? '').trim();

/** The article as it stands in the edit box: opening, heading lines with their text, closing. */
export function wholeText(content: StructuredContent): string {
  return [textOf(content.introduction), ...(content.headings ?? []).flatMap((h) => [textOf(h.title), textOf(h.content)]), textOf(content.conclusion)].filter(Boolean).join('\n\n')
    || textOf(content.bodyPlain);
}

export function scoreAgainst(content: StructuredContent, report: SerpProbeReport, keyword: string): RivalScore {
  const mode = report.mode;
  const body = wholeText(content);
  const title = textOf(content.selectedTitle);
  const evaluation = evaluateForComparison({
    body, title, mode, keyword, headings: (content.headings ?? []).map((h) => ({ title: textOf(h.title), content: textOf(h.content) })),
  });
  const concrete = Number((evaluation.modeScore.details as Record<string, number>).concreteNumberCount ?? 0);
  const experience = Number((evaluation.humanlikeScore.details as Record<string, number>).directExperience ?? 0);
  return { evaluation, benchmark: analyzeBenchmark(evaluation, body.length, concrete, experience, report, mode === 'homefeed' ? undefined : title) };
}

/**
 * The card compared the first draft, marked with our own material in hand, with posts that were marked without theirs. The finished article
 * goes on the same sheet as the posts, so the number on the card is the number the mend starts from.
 */
export function finishedBenchmark(content: StructuredContent, report: SerpProbeReport): Partial<BenchmarkReport> {
  const { benchmark } = scoreAgainst(content, report, report.keyword);
  const { ourFinalScore, serpAvgFinalScore, serpMedianFinalScore, ranking, summary, topPriorityFix, strengths } = benchmark;
  return { ourFinalScore, serpAvgFinalScore, serpMedianFinalScore, ranking, summary, topPriorityFix, strengths };
}

/** Things a mend of single lines cannot change, or that are not a reason to change a line. */
const NOT_FOR_LINES = /제목|키워드|글자\s*수|길이가?\s*짧|체크리스트|표나|경험/u;

/** What the sheet marks down, as notes for the mend. The length and the total are left out: neither names anything to write. */
export function scoreNotes({ evaluation, benchmark }: RivalScore): string[] {
  const behind = new Set(benchmark.signalGaps.filter((gap) => gap.recommendation === 'urgent' || gap.recommendation === 'improve').map((gap) => gap.signal));
  const numbers = benchmark.signalGaps.find((gap) => gap.signal === '구체 수치(단위)');
  return [
    ...(numbers && behind.has(numbers.signal)
      ? [`채점: 값, 기간, 조건이 든 줄이 ${Math.round(numbers.ourValue)}개뿐이다(상위 글은 평균 ${Math.round(numbers.serpAverage)}개). 자료에 있는 것만 그 이야기가 나온 자리에 넣는다`] : []),
    ...(behind.has('모드 적합도') ? evaluation.modeScore.issues : []).filter((issue) => !NOT_FOR_LINES.test(issue)).slice(0, 3).map((issue) => `채점: ${issue}`),
    ...(behind.has('사람다움') ? evaluation.humanlikeScore.issues : []).filter((issue) => !NOT_FOR_LINES.test(issue)).slice(0, 3).map((issue) => `채점: ${issue}`),
  ];
}
