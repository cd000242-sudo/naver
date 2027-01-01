import { angleFor } from './readerAngles';
import { searchInstruction } from './searchWriting';
import type { BestRow } from './todayBest.mjs';

/** What to answer first, what to cover next and what to check for one word of the day. */
export interface BestPlan { question: string; next: string[]; reader?: string; check?: string; revisit?: string; prompt: string }

/**
 * The list already knows the question of the reader and the words people type around it, so they lead the plan.
 * The general rules only add who reads and what to check, and stay out when no rule knows the word.
 */
export function bestPlan(row: BestRow, topic: string): BestPlan {
    const angle = angleFor(row.keyword, topic);
    const known = angle.strength > 0;
    const question = `${row.want}?`;
    return {
        question, next: row.also,
        ...(known ? { reader: angle.reader, check: angle.check, revisit: angle.revisit } : {}),
        prompt: searchInstruction({
            keyword: row.keyword,
            source: [
                `분야: ${topic}`,
                ...(known ? [`읽는 사람: ${angle.reader}`] : []),
                `첫 문단에서 답할 질문: ${question}`,
                ...(known ? [`대표 사진: ${angle.scene}`, `글 끝에 남길 것: ${angle.revisit}`] : []),
                ...(row.own ? ['이 말은 직접 써 봤거나 가 본 사람의 글이 맞습니다. 제 경험이 들어갈 자리를 [내 경험: 무엇을 적을지]로 비워 두세요.'] : []),
                `시점 참고: ${row.why} (본문에 검색 통계를 넣지 않습니다)`,
            ],
            next: row.also,
            care: known ? [angle.check] : [],
        }),
    };
}
