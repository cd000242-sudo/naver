import { calculateSimilarity } from './contentDuplicateHeuristics.js';

/** "1인 가구는 월 71만 원" and "2인 가구는 월 117만 원" share every word: lines that differ in a number are two facts (2026-12-26). */
const sameNumbers = (a: string, b: string): boolean => (a.match(/\d+/g) ?? []).join() === (b.match(/\d+/g) ?? []).join();

type HeadingLike = {
  title?: string;
};

/**
 * Placeholder for a decimal point while sentences are split on periods.
 *
 * A private-use codepoint: it cannot occur in article text, so restoring is exact.
 */
const DECIMAL_POINT_PLACEHOLDER = '';

/** Hides "7.2" so the sentence splitter cannot mistake the dot for a full stop. */
function protectDecimalPoints(value: string): string {
  return value.replace(/(\d)\.(\d)/g, `$1${DECIMAL_POINT_PLACEHOLDER}$2`);
}

function restoreDecimalPoints(value: string): string {
  return value.split(DECIMAL_POINT_PLACEHOLDER).join('.');
}

/** A line this short is a heading line or a spoken aside ("ㅋㅋㅋㅋ", "이게 진짜예요?"), never a repeated paragraph. */
const SHORT_LINE_CHARS = 20;
/** Below this, two sentences share words by chance, so they are not compared as duplicates. */
const MIN_COMPARABLE_SENTENCE_CHARS = 12;
const HAS_LETTERS = /[\p{L}\p{N}]/u;

export function removeDuplicateHeadings(bodyPlain: string, headings: HeadingLike[]): string {
  if (!bodyPlain || !headings || headings.length === 0) return bodyPlain;

  let cleaned = bodyPlain;

  headings.forEach((heading) => {
    // [2026-08-23] A model can answer with headings that carry no `title` (plain strings, or
    // `heading`/`name` aliases). Reading `.title` off those threw
    // "Cannot read properties of undefined (reading 'replace')" and killed the whole post.
    const headingTitle = typeof heading?.title === 'string' ? heading.title : '';
    if (!headingTitle.trim()) return;
    // [2026-12-31 live] A heading stands on a line of its own. Its words inside a sentence are the article: under the heading "문의 시 확인",
    //   "주소는 문의 시 확인해 주세요." was cut to "주소는 " together with the rest of its paragraph.
    const escapedTitle = headingTitle.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`^[ \\t#*>-]*(?:\\d{1,2}[.)][ \\t]*)?${escapedTitle}[ \\t*:]*$`, 'gm');
    const matches = cleaned.match(regex);

    if (matches && matches.length > 1) {
      console.warn(`[중복 소제목 감지]"${headingTitle}"이(가) ${matches.length}번 반복됨.첫 번째만 유지합니다.`);

      let firstOccurrenceFound = false;
      cleaned = cleaned.replace(regex, (match) => {
        if (!firstOccurrenceFound) {
          firstOccurrenceFound = true;
          return match;
        }

        return '[[REMOVE_DUPLICATE]]';
      });

      cleaned = cleaned.replace(/\[\[REMOVE_DUPLICATE\]\][^\n]*(?:\n(?!\n)[^\n]*)*\n\n/g, '');
      cleaned = cleaned.replace(/\[\[REMOVE_DUPLICATE\]\][^\n]*(?:\n(?!\n)[^\n]*)*$/g, '');
    }
  });

  // [2026-12-25 live] Every paragraph of 20 characters or less used to be dropped here. That removed the heading lines
  //   themselves, so the review step read two sections as one and the last section was published twice.
  const headingLines = new Set(headings.map((h) => (typeof h?.title === 'string' ? h.title.trim() : '')).filter(Boolean));
  const paragraphs = cleaned.split(/\n\n+/);
  const seenParagraphs = new Set<string>();
  const uniqueParagraphs: string[] = [];

  const closingPatterns = [
    /도움이\s*되(었|셧|셨)으면\s*좋겠(습니다|어요|다)/gi,
    /도움이\s*되(었|셧|셨)으면\s*(합니다|해요|한다)/gi,
    /도움이\s*되(었|셧|셨)으면/gi,
    /도움이\s*되(었|셧|셨)기를\s*바랍니다/gi,
    /이\s*정보가\s*도움이\s*되(었|셧|셨)기를\s*바랍니다/gi,
    /도움이\s*되었으면\s*좋겠습니다/gi,
    /참고하시길\s*바랍니다/gi,
    /함께\s*응원해요/gi,
    /화이팅/gi,
    /응원합니다/gi,
    /응원하[며겠해]/gi,
    /앞날에\s*[\s\S]{0,40}바라/gi,
    /좋은\s*일만\s*가득/gi,
    /다음에\s*또\s*만나요/gi,
    /다음에\s*또\s*봬요/gi,
    /글을\s*마무리하겠습니다/gi,
    /글을\s*마칩니다/gi,
    /마무리하겠습니다/gi,
    /마무리합니다/gi,
    /기대하며\s*글을/gi,
    /기대하며\s*마무리/gi,
    /기대하며\s*마칩니다/gi,
    /승리를\s*기대하며/gi,
    /활약을\s*기대하며/gi,
    /앞으로의\s*전개를\s*지켜봐야겠습니다/gi,
    /앞으로\s*어떻게\s*전개될지\s*지켜봐야겠습니다/gi,
    /이\s*정도\s*기대.*괜찮겠죠/gi,
    /사건의\s*진상이\s*명확히\s*밝혀지길\s*기대합니다/gi,
    /이번\s*사건이\s*좋은\s*방향으로\s*해결되길\s*바랍니다/gi,
    /이번\s*사건이\s*좋은\s*방향으로\s*해결되길\s*기대합니다/gi,
    /지켜봐야겠습니다/gi,
    /기대됩니다/gi,
    /기대해봅니다/gi,
    /기대해봐야겠습니다/gi,
    /이번\s*사건의\s*진실이\s*밝혀지길\s*바랍니다/gi,
    /앞으로의\s*전개를\s*주목해야겠습니다/gi,
    /리스크\s*관리를\s*철저히\s*하시길\s*바랍니다/gi,
    /현명한\s*투자\s*결정\s*하시길\s*바랍니다/gi,
    /투자는\s*신중한\s*판단이\s*필요합니다/gi,
    /신중한\s*투자\s*결정에\s*도움이\s*되길\s*바랍니다/gi,
    /재테크에\s*도움이\s*되었으면\s*좋겠습니다/gi,
    /재태크에\s*도움되셧으면\s*좋겠습니다/gi,
    /재태크에\s*도움이\s*되었으면\s*좋겠습니다/gi,
    /재테크에\s*도움되셧으면\s*좋겠습니다/gi,
    /OOO/g,
    /XXX/g,
    /○○○/g,
    /□□□/g,
    /\{키워드\}/g,
    /\{서브키워드\}/g,
    /\{인물명\}/g,
    /\{메인키워드\}/g,
  ];

  const ctaRemovalPatterns = [
    /🔗\s*더\s*알아보기/gi,
    /더\s*알아보기/gi,
    /🔗\s*관련\s*기사\s*보기/gi,
    /관련\s*기사\s*보기/gi,
    /🔗\s*자세히\s*보기/gi,
    /자세히\s*보기/gi,
  ];

  let closingParagraphFound = false;

  for (const paragraph of paragraphs) {
    if (!HAS_LETTERS.test(paragraph)) continue;
    if (headingLines.has(paragraph.trim())) {
      uniqueParagraphs.push(paragraph);
      continue;
    }
    const normalized = paragraph.trim().toLowerCase().replace(/\s+/g, ' ');
    // [2026-08-05] 비교용은 불릿 마커·문장부호까지 제거한다(문장 dedupe와 동일 규칙).
    //   실측: 같은 내용이 불릿판("- …")과 평문판("….")으로 2벌 발행 — 토큰 끝 문장부호
    //   차이("반복됩니다" vs "반복됩니다.")로 유사도가 0.85 밑으로 떨어져 못 잡았다.
    const comparable = normalized.replace(/[^\w\s가-힣]/g, '').replace(/\s+/g, ' ').trim();
    const isClosingParagraph = closingPatterns.some((pattern) => {
      pattern.lastIndex = 0;
      return pattern.test(paragraph);
    });

    if (isClosingParagraph) {
      if (closingParagraphFound) {
        console.warn('[중복 마무리 감지]마무리 문구 반복 제거');
        continue;
      }
      closingParagraphFound = true;
    }

    if (normalized.length <= SHORT_LINE_CHARS) {
      uniqueParagraphs.push(paragraph);
      continue;
    }

    let isDuplicate = false;
    for (const seen of seenParagraphs) {
      const similarity = calculateSimilarity(comparable, seen);
      if (similarity > 0.85 && sameNumbers(comparable, seen)) {
        isDuplicate = true;
        console.warn(`[중복 내용 감지]유사도 ${(similarity * 100).toFixed(1)}% - 중복 문단 제거`);
        break;
      }
    }

    const words = normalized.split(/\s+/).filter((word) => word.length > 2);
    if (words.length > 10) {
      const uniqueWords = new Set(words);
      const repetitionRatio = uniqueWords.size / words.length;
      if (repetitionRatio < 0.3) {
        isDuplicate = true;
        console.warn(`[단어 반복 감지] 반복률 ${((1 - repetitionRatio) * 100).toFixed(1)}% - 중복 문단 제거`);
      }
    }

    if (!isDuplicate) {
      seenParagraphs.add(comparable);
      uniqueParagraphs.push(paragraph);
    }
  }

  cleaned = uniqueParagraphs.join('\n\n');

  // [2026-08-05] 꼬리 중복 제거를 문단 단위로 재작성.
  //   기존 slice(-1000) 재구성은 (a) 경계를 구분자 없이 이어붙여 "…있습니다.서로를"
  //   이음새를 만들고 (b) 꼬리 1000자 안의 문단 경계·불릿 줄바꿈을 전부 파괴했다(라이브 실측).
  //   경계를 문단 시작점으로 당기고, 중복이 실제로 제거된 문단만 다시 조립한다.
  const TAIL_WINDOW = 1000;
  let tailStart = 0;
  if (cleaned.length > TAIL_WINDOW) {
    const boundary = cleaned.lastIndexOf('\n\n', cleaned.length - TAIL_WINDOW);
    tailStart = boundary === -1 ? 0 : boundary + 2;
  }
  const tailParagraphs = cleaned.slice(tailStart).split(/\n\n+/);
  const seenSentences = new Set<string>();
  const rebuiltParagraphs: string[] = [];
  let totalSentenceCount = 0;
  let removedSentenceCount = 0;

  for (const paragraph of tailParagraphs) {
    /*
     * [2026-08-27 사장님 실측] "이거 문단정리 어색해. 이런 게 네이버봇에 걸리면 AI 티가 난다고."
     *
     * 화면에 이렇게 나왔다.
     *   가장 무거운 볼링공이 16파운드(약
     *                                     ← 빈 문단
     *   7. 2kg) 정도인데, 서인영은 무려
     *
     * 문장 분리가 소수점을 종결로 오인해 "7.2kg" 을 "7" 과 "2kg" 으로 쪼갰고,
     * 다시 붙일 때 ". " 를 끼워 "7. 2kg" 이 됐다. 그러자 붙여넣기가 벌어진 자리를
     * 문장 끝으로 보고 문단까지 갈랐다 — 한 문장이 두 문단이 됐다.
     *
     * 앞선 글들에도 같은 자국이 있었다: "10. 8km/L", "30. 6kgf·m", "4. 50%", "47. 2억원".
     * 사람은 이렇게 쓰지 않는다.
     *
     * 소수점을 자리표로 감춰 두고 쪼갠 뒤 되돌린다. richTextPaste 의 순서 점(1. 2. 3.)
     * 보호와 같은 방식이다.
     */
    if (headingLines.has(paragraph.trim())) {
      rebuiltParagraphs.push(paragraph);
      continue;
    }
    // Each piece keeps its own punctuation and line break, so removing one sentence leaves the others untouched.
    const pieces = (protectDecimalPoints(paragraph).match(/[^.!?。！？]*[.!?。！？]+\s*|[^.!?。！？]+$/g) || [])
      .map(restoreDecimalPoints);
    totalSentenceCount += pieces.length;
    const keptPieces: string[] = [];

    for (const piece of pieces) {
      const sentence = piece.replace(/[.!?。！？]+\s*$/, '');
      const normalized = sentence.trim().toLowerCase().replace(/\s+/g, ' ').replace(/[^\w\s가-힣]/g, '');
      const hasClosingPattern = closingPatterns.some((pattern) => {
        pattern.lastIndex = 0;
        return pattern.test(sentence);
      });

      if (hasClosingPattern) {
        const patternKey = closingPatterns.find((pattern) => pattern.test(sentence))?.source || '';
        if (seenSentences.has(`closing_${patternKey} `)) continue;
        seenSentences.add(`closing_${patternKey} `);
      }

      if (normalized.trim().length < MIN_COMPARABLE_SENTENCE_CHARS) {
        keptPieces.push(piece);
        continue;
      }

      let isDuplicate = false;
      for (const seen of seenSentences) {
        if (seen.startsWith('closing_')) continue;
        const similarity = calculateSimilarity(normalized, seen);
        if (similarity > 0.6 && sameNumbers(normalized, seen)) {
          isDuplicate = true;
          break;
        }
      }

      if (!isDuplicate) {
        seenSentences.add(normalized);
        keptPieces.push(piece);
      }
    }

    if (keptPieces.length === pieces.length) {
      // 중복이 없는 문단은 원문 그대로 보존한다(불릿·물음표 등 서식 유지).
      rebuiltParagraphs.push(paragraph);
      continue;
    }

    removedSentenceCount += pieces.length - keptPieces.length;
    if (keptPieces.length > 0) rebuiltParagraphs.push(keptPieces.join('').trim());
  }

  if (removedSentenceCount > 0) {
    cleaned = cleaned.slice(0, tailStart) + rebuiltParagraphs.join('\n\n');
    console.warn(`[마무리 반복 제거] ${totalSentenceCount}개 문장 중 ${totalSentenceCount - removedSentenceCount}개만 유지`);
  }

  cleaned = cleaned.replace(/(.{20,}?)(\s*\1){2,}/g, '$1');

  const unwantedPhrases = [
    /리스크\s*관리를\s*철저히\s*하시길\s*바랍니다/gi,
    /현명한\s*투자\s*결정\s*하시길\s*바랍니다/gi,
    /투자는\s*신중한\s*판단이\s*필요합니다/gi,
    /신중한\s*투자\s*결정에\s*도움이\s*되길\s*바랍니다/gi,
    /재테크에\s*도움이\s*되었으면\s*좋겠습니다/gi,
    /재태크에\s*도움되셧으면\s*좋겠습니다/gi,
    /재태크에\s*도움이\s*되었으면\s*좋겠습니다/gi,
    /재테크에\s*도움되셧으면\s*좋겠습니다/gi,
    /도움이\s*되(었|셧|셨)으면\s*좋겠(습니다|어요|다)/gi,
    /도움이\s*되(었|셧|셨)으면\s*(합니다|해요|한다)/gi,
    /도움이\s*되(었|셧|셨)으면/gi,
    /도움이\s*되(었|셧|셨)기를\s*바랍니다/gi,
    /이\s*정보가\s*도움이\s*되(었|셧|셨)기를\s*바랍니다/gi,
    /참고하시길\s*바랍니다/gi,
    /정보가\s*도움이\s*되었으면\s*좋겠습니다/gi,
    /정보가\s*도움이\s*되셧으면\s*좋겠습니다/gi,
    /정보가\s*도움이\s*되셨으면\s*좋겠습니다/gi,
  ];

  for (const pattern of unwantedPhrases) {
    cleaned = cleaned.replace(pattern, '');
  }

  const formalClosingPatterns = [
    /앞으로의\s*전개를\s*지켜봐야겠습니다/gi,
    /앞으로\s*어떻게\s*전개될지\s*지켜봐야겠습니다/gi,
    /이\s*정도\s*기대.*괜찮겠죠/gi,
    /사건의\s*진상이\s*명확히\s*밝혀지길\s*기대합니다/gi,
    /이번\s*사건이\s*좋은\s*방향으로\s*해결되길\s*바랍니다/gi,
    /이번\s*사건이\s*좋은\s*방향으로\s*해결되길\s*기대합니다/gi,
    /지켜봐야겠습니다/gi,
    /기대됩니다/gi,
    /기대해봅니다/gi,
    /기대해봐야겠습니다/gi,
    /이번\s*사건의\s*진실이\s*밝혀지길\s*바랍니다/gi,
    /앞으로의\s*전개를\s*주목해야겠습니다/gi,
    /OOO/g,
    /XXX/g,
    /○○○/g,
    /□□□/g,
  ];

  for (const pattern of formalClosingPatterns) {
    cleaned = cleaned.replace(pattern, '');
  }

  for (const pattern of ctaRemovalPatterns) {
    cleaned = cleaned.replace(pattern, '');
  }

  cleaned = cleaned.replace(/\n{3,}/g, '\n\n');

  return cleaned.trim();
}
