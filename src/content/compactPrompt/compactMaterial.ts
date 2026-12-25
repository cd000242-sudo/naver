/**
 * The collected material without the app's own writing rules.
 *
 * rawText opens with rule blocks ([최신성 규칙], [주제 고정 규칙]) and carries "※" usage notes ("기관·매체 이름으로 귀속한다") written for
 * the long instruction. Inside a one-page instruction they are the loudest rules on the page and push the article back to a
 * reporter's voice, so they are taken out here; the one-page rules say the same facts-only things in one place.
 * Only the app's exact headings and notes are removed. Source text is never edited.
 */
const RULE_HEADINGS = ['[최신성 규칙]', '[주제 고정 규칙]'];
const COLLECTED_HEADING = /^\[실시간 수집된 최신 정보[^\]]*\]$/u;
const APP_NOTES = [
  '※ 아래 항목은 자료에서 그대로 뽑은 문장이다',
  '※ "⚠ 단일 출처" 수치·날짜는',
  '※ 아래 [자료 Sxx] 번호표는 내부 식별자다',
  "※ '[자료 N]' 같은 번호표와 이 안내문은 내부 표기다",
];

export function stripMaterialRules(rawText: string): string {
  let inRuleBlock = false;
  const kept = rawText.split('\n').filter((line) => {
    const text = line.trim();
    if (RULE_HEADINGS.includes(text)) { inRuleBlock = true; return false; }
    if (COLLECTED_HEADING.test(text)) { inRuleBlock = false; return false; }
    // A rule block is its heading plus the "- " lines right under it.
    if (inRuleBlock && text.startsWith('- ')) return false;
    if (text) inRuleBlock = false;
    return !APP_NOTES.some((note) => text.startsWith(note));
  });
  return kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
