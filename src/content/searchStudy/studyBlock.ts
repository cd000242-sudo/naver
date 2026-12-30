/**
 * The study as the writer reads it (2026-12-27). Only questions that have an answer reach the writer: told about an open one, it writes
 * around the hole ("this could not be confirmed").
 */
import { buildCitedBlock } from '../citedAnswers/citedStudy.js';
import { describeScreen } from './studyPrompt.js';
import type { SearchStudy } from './studyTypes.js';

const answered = (study: SearchStudy) => study.gaps.filter((gap) => gap.answer !== 'open');

function gapLines(study: SearchStudy): string {
  return answered(study).map((gap, index) => `${index + 1}. ${gap.question}${gap.why ? ` — ${gap.why}` : ''}`).join('\n');
}

/** For posts people find by searching. */
export function buildStudyBlock(study: SearchStudy | null | undefined, today: string): string {
  if (!study) return '';
  const screen = describeScreen(study.screen, false);
  const gaps = gapLines(study);
  const asked = buildCitedBlock(study.cited);
  return [
    screen && `[지금 검색 화면 — ${today}에 이 말을 치면 나오는 것. 형편을 아는 데만 쓰고 사실의 근거로는 쓰지 않는다]\n${screen}`,
    study.reader && `[찾아온 사람] ${study.reader}`,
    gaps && `[빈자리 — 검색 화면이 답하지 않은 것. 이 글이 있어야 하는 까닭이다]\n${gaps}\n답은 자료에 있다. ${asked ? '아래 [많이 묻는 물음]에 모두 답한 다음에 들어가는, 이 글에서만 볼 수 있는 대목이다.' : '이 글에서 제일 정성 들여 길게 쓰는 대목이 여기다.'} 자료를 찾아봐도 답이 반쪽이면 있는 데까지만 말한다.`,
    asked,
    study.conflict && `[어긋나는 값] ${study.conflict}\n자료 쪽 값을 쓴다.`,
  ].filter(Boolean).join('\n\n');
}

/**
 * For homefeed posts. First these questions were offered as the angle to build the title on; read among the titles really on the page, the
 * article written without them was pressed first four times of six, with them once ("데뷔골은 언제?" was called bait). What the study does
 * well is facts nobody has told yet, so it feeds the body, and the angle stays with the writer (compactAngleRules.ts).
 */
export function buildHookBlock(study: SearchStudy | null | undefined): string {
  const gaps = study ? gapLines(study) : '';
  return gaps && `[보다가 궁금해질 것 — 글 안에서 풀어 준다]\n${gaps}\n답은 자료에 있다. 이야기가 그리로 갈 때 자연스럽게 풀고, 이 물음을 제목이나 소제목으로 옮기지 않는다. 고른 각도와 안 어울리는 것은 버린다.`;
}

/** Titles on the result page, for the list of angles that are already taken. */
export const screenTitles = (study: SearchStudy | null | undefined): readonly string[] => (study?.screen?.posts ?? []).filter((post) => post.place !== 'video').map((post) => post.title);
