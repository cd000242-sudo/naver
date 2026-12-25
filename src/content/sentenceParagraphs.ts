/**
 * 문단을 2~3문장 묶음으로 유지한다.
 *
 * [2026-09-02 사장님 결정] "문단정리 기본값을 2~3줄에서 줄바꿈 띄우기로."
 * 이전 규칙은 "마침표가 있다면 한 번 띄운다" 였다(쇼핑글이 벽처럼 보이던 실측에서 나온 지시).
 * 그 규칙을 모든 모드에 걸었더니 이번엔 문장 하나가 문단 하나가 되어, 4편이 전부 한 줄씩 끊긴
 * 글로 나왔다. 모바일 2~3줄(대략 2~3문장)이 한 문단이고 그 사이가 빈 줄이다.
 *
 * 규칙은 형태다.
 *   · 한 문단이 3문장을 넘으면 2~3문장씩 고르게 나눈다(4→2+2, 5→3+2, 7→3+2+2). 혼자 남는 문장을 만들지 않는다.
 *   · 3문장 이하면 손대지 않는다. 모델이 한 문장으로 끊은 문단도 그대로 둔다 — 리듬은 모델 몫이다.
 *   · 기존 빈 줄(문단 경계)은 절대 합치지 않는다. 나누기만 한다.
 *
 * 마침표는 문장 끝에만 있는 게 아니다. 소수점("45.5%"), 번호 목록("1."), 말줄임표, 표 구분자가
 * 전부 이 자리를 지나간다. 끊지 않을 줄을 먼저 걸러낸 뒤 남은 줄에만 적용한다.
 */

/** 이 꼴로 시작하는 줄은 통째로 둔다 — 표 · 목록 · 소제목 · 인용. */
const KEEP_WHOLE = /^\s*(?:\||#{1,6}\s|[-*+]\s|\d+[.)]\s|>\s)/u;

/**
 * 문장 경계 — 마침표·물음표·느낌표 뒤의 공백. 구두점은 앞 문장에 남는다.
 *   · 구두점 앞이 숫자면 소수점이다 — (?<!\d) 로 막는다.
 *   · 점이 연달아 있으면 말줄임표다 — (?<!\.) 와 (?!\.) 로 막는다.
 */
const SENTENCE_BOUNDARY = /(?<=(?<!\d)(?<!\.)[.!?])(?!\.)\s+(?=\S)/u;

export const DEFAULT_MAX_SENTENCES_PER_PARAGRAPH = 3;

/** n 문장을 max 이하 크기의 묶음으로 고르게 나눈다 — 마지막 묶음이 혼자 남지 않게. */
export function paragraphGroupSizes(sentenceCount: number, maxSentences: number = DEFAULT_MAX_SENTENCES_PER_PARAGRAPH): number[] {
  const n = Math.max(0, Math.floor(sentenceCount));
  const max = Math.max(1, Math.floor(maxSentences));
  if (n === 0) return [];
  if (n <= max) return [n];
  const groups = Math.ceil(n / max);
  const base = Math.floor(n / groups);
  const extra = n % groups;
  return Array.from({ length: groups }, (_, i) => base + (i < extra ? 1 : 0));
}

/** Longer lines count as spoken only when they end like a sentence: hard-wrapped prose breaks in the middle of one. */
const SPOKEN_LINE_CHARS = 60;
/** How a line without a period still ends a sentence: "~했어요", "~셈이죠 ㅎㄷㄷ", a closing quotation mark. */
const SPOKEN_END = /(?:[요다죠까네고데][.~!?…]*\s*[ㄱ-ㅎㅏ-ㅣ]*|[”"’'])[.~!?…]*$/u;
const MIN_SPOKEN_LINES = 2;
/** A full stop that ends a Korean sentence. Dots of an ellipsis, a number or an address do not count. */
const KOREAN_FULL_STOP = /(?<=[가-힣]["”’)]?)\.(?!\.)/gu;

/**
 * [2026-12-25 사장님 "실제 사람이 쓴 것처럼"] A block written in short lines without periods ("허경환 씨 결혼 소식 보셨나요 /
 * 혼전임신까지 같이 터졌더라고요") keeps its line breaks: the break is the only sentence mark it has. Prose blocks, whose
 * sentences end with periods, are still joined into one flowing paragraph (2026-09-02 decision).
 */
export function isSpokenLineBlock(lines: readonly string[]): boolean {
  const prose = lines.map((line) => line.trim()).filter(Boolean);
  if (prose.length < MIN_SPOKEN_LINES) return false;
  if (prose.some((line) => KEEP_WHOLE.test(line))) return false;
  // [2026-12-25 live] One long quotation in the block used to glue every line together: "정리된 건 아니에요 정책 신뢰성을 …".
  const isLong = prose.some((line) => line.length > SPOKEN_LINE_CHARS);
  if (isLong && prose.filter((line) => SPOKEN_END.test(line)).length * 2 <= prose.length) return false;
  // Full stops inside a quotation belong to the speaker, not to the writer's paragraph.
  const own = prose.join('\n').replace(/“[^”]*”|"[^"]*"/gu, '“”');
  return (own.match(KOREAN_FULL_STOP) || []).length * 2 <= prose.length;
}

/** Spoken lines that stay together on screen: two to four lines, then a blank line. */
export function groupSpokenLines(lines: readonly string[]): string[] {
  const maxLines = 4;
  if (lines.length <= maxLines + 1) return [lines.join('\n')];
  const sizes = paragraphGroupSizes(lines.length, maxLines);
  return sizes.map((size, i) => {
    const from = sizes.slice(0, i).reduce((sum, n) => sum + n, 0);
    return lines.slice(from, from + size).join('\n');
  });
}

/** A line where a spoken sentence stops. "필요", "그보다", "날마다", "다음", "쓰니까" end in the same letters without ending anything. */
const SPOKEN_STOP = /(?:(?<![필중소수])요|(?<![보마])다|(?<!니)까|(?<![다처마])음|(?<!동)네|[죠끝]|[.!?…~])["”'’)\]]*(?:\s*[ㅎㅋㅠㅜ]+)?["”'’)\]]*[.!?…~]*$/u;
const MAX_MARKED_LINES = 2;

/** One sentence of a spoken block: its first and last line, and its words on one line. */
export interface SpokenSentence { readonly from: number; readonly to: number; readonly text: string }

/** The whole sentences of a spoken block that fit in two lines; the only ones a highlighter may mark (2026-12-26). */
export function completeSpokenSentences(lines: readonly string[]): SpokenSentence[] {
  const stops = lines.flatMap((line, i) => (SPOKEN_STOP.test(line.trim()) ? [i] : []));
  return stops.flatMap((to, k) => {
    const from = k === 0 ? 0 : stops[k - 1] + 1;
    return to - from < MAX_MARKED_LINES ? [{ from, to, text: lines.slice(from, to + 1).map((line) => line.trim()).join(' ') }] : [];
  });
}

function regroupLine(line: string, maxSentences: number): string {
  if (KEEP_WHOLE.test(line)) return line;
  const sentences = line.split(SENTENCE_BOUNDARY).filter((s) => s.length > 0);
  // [2026-09-03 5차 실측] 인용문 안 "!" 에서 갈려 따옴표가 두 문단에 걸쳤다 — 여는 따옴표가 닫히기 전에는 붙인다.
  for (let i = 1; i < sentences.length; i += 1) {
    if (((sentences[i - 1].match(/["“”]/g) || []).length % 2) === 1) {
      sentences.splice(i - 1, 2, `${sentences[i - 1]} ${sentences[i]}`);
      i -= 1;
    }
  }
  if (sentences.length <= maxSentences) return line;
  const sizes = paragraphGroupSizes(sentences.length, maxSentences);
  const paragraphs: string[] = [];
  let cursor = 0;
  for (const size of sizes) {
    paragraphs.push(sentences.slice(cursor, cursor + size).join(' '));
    cursor += size;
  }
  return paragraphs.join('\n\n');
}

export function enforceSentenceParagraphs(
  text: string | undefined,
  maxSentences: number = DEFAULT_MAX_SENTENCES_PER_PARAGRAPH,
): string {
  const input = String(text ?? '');
  if (!input.trim()) return input;

  // 문단 구분자를 캡처해 그대로 돌려놓는다 — 나누려다 기존 경계를 잃으면 안 된다.
  return input
    .split(/(\n{2,})/u)
    .map((segment) => {
      if (/^\n{2,}$/u.test(segment)) return segment;
      if (isSpokenLineBlock(segment.split('\n'))) return segment;
      return segment
        .split('\n')
        // [2026-09-02 사장님 참고글] 빈 줄이 문단 경계다. 그 안의 홑 줄바꿈(모델이 문장마다 넣은 것)은 같은 문단이라
        //   평문 줄끼리 먼저 잇고 나서 2~3문장씩 묶는다. 표·목록·소제목·인용 줄은 따로 둔다.
        .reduce<string[]>((acc, line) => {
          const prev = acc.length ? acc[acc.length - 1] : undefined;
          if (prev !== undefined && line.trim() && !KEEP_WHOLE.test(line) && !KEEP_WHOLE.test(prev) && prev.trim()) {
            acc[acc.length - 1] = `${prev.trim()} ${line.trim()}`;
          } else {
            acc.push(line);
          }
          return acc;
        }, [])
        .map((line) => regroupLine(line, maxSentences))
        .join('\n');
    })
    .join('');
}
